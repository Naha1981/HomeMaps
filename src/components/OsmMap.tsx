import React, { useCallback, useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ArrowLeftRight, DoorOpen, Layers, Maximize2, Minimize2, Minus, Plus, RotateCcw, Send, Orbit,
} from 'lucide-react';
import { PropertyListing, getPublicCoordinates, getViewpointCoordinates } from '../listingData';
import { track } from '../analytics';
import { parseDeterministicCommand } from './PropertyLocationMap';
import { areaM2, centroidOf, distanceToBuilding, geocodeNear, haversineM } from '../lib/osmGeo';

// Free / open-source map stack: MapLibre GL (BSD-3), OpenFreeMap vector tiles (OSM data, ODbL),
// optional EOX Sentinel-2 cloudless imagery (CC BY 4.0, 2016 edition, 10 m, regional context only).
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const IMAGERY_TILES = ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'];
const MAX_SNAP_M = 120;

const POI_CLASSES: Array<{ re: RegExp; label: string; classes: string[] }> = [
  { re: /\b(school|schools|creche|college)\b/, label: 'school', classes: ['school', 'college', 'kindergarten'] },
  { re: /\b(clinic|hospital|doctor|medical)\b/, label: 'clinic or hospital', classes: ['hospital', 'doctors', 'clinic'] },
  { re: /\b(shop|shops|shopping|supermarket|mall|grocery|store)\b/, label: 'shop', classes: ['grocery', 'shop', 'supermarket'] },
  { re: /\b(park|playground)\b/, label: 'park', classes: ['park', 'playground'] },
  { re: /\b(bus|taxi|station|train|transport)\b/, label: 'transport stop', classes: ['bus', 'railway'] },
  { re: /\b(pharmacy|chemist)\b/, label: 'pharmacy', classes: ['pharmacy'] },
  { re: /\b(bank|atm)\b/, label: 'bank', classes: ['bank', 'atm'] },
];

interface Props {
  listing: PropertyListing;
  testPin?: boolean;
  onOpenRooms: () => void;
  onMapReady?: (map: maplibregl.Map | null) => void;
  showCommandUI?: boolean;
}

export const OsmMap: React.FC<Props> = ({
  listing,
  onOpenRooms,
  onMapReady,
  showCommandUI = true,
  testPin = true,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const tmpRef = useRef<maplibregl.Marker | null>(null);
  const pinPos = useRef(getPublicCoordinates(listing));
  const [ready, setReady] = useState(false);
  const [snap, setSnap] = useState<string>('Locating the building footprint…');
  const [imagery, setImagery] = useState(true);
  const [full, setFull] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [fb, setFb] = useState<{ text: string; err?: boolean } | null>(null);
  const spinning = useRef(false);

  const vps = listing.viewpoints.filter((v) => v.id !== 'street-approach' || true);

  const snapPin = useCallback(async (map: maplibregl.Map) => {
    const stated = getPublicCoordinates(listing);
    // make sure building tiles around the stated point are loaded
    map.jumpTo({ center: [stated.lng, stated.lat], zoom: 16.2, pitch: 0, bearing: 0 });
    await new Promise<void>((r) => { map.once('idle', () => r()); setTimeout(r, 6000); });
    const feats = map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' }) as any[];
    let best: any = null;
    let bestD = Infinity;
    // Prefer house-sized footprints (30 to 600 m2); fall back to any building.
    for (const houseOnly of [true, false]) {
      for (const f of feats) {
        const a = areaM2(f.geometry);
        if (houseOnly && (a < 30 || a > 600)) continue;
        const d = distanceToBuilding(stated, f.geometry);
        if (d < bestD) { bestD = d; best = f; }
      }
      if (best && bestD <= MAX_SNAP_M) break;
      best = null; bestD = Infinity;
    }
    if (best && bestD <= MAX_SNAP_M) {
      const c = centroidOf(best.geometry);
      if (c) {
        pinPos.current = c;
        const src = map.getSource('footprint') as maplibregl.GeoJSONSource;
        src?.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { h: Number(best.properties?.render_height) || 6 }, geometry: best.geometry }] });
        const moved = Math.round(haversineM(stated, c));
        setSnap(
          bestD === 0
            ? `Pin sits inside an OpenStreetMap building footprint (centred, moved ${moved} m).`
            : `Pin snapped to the nearest OpenStreetMap building footprint, ${Math.round(bestD)} m from the listed point.`,
        );
        return;
      }
    }
    pinPos.current = stated;
    setSnap(`No building footprint within ${MAX_SNAP_M} m of the listed point. Pin stays on the listed coordinates.`);
  }, [listing]);

  const home = useCallback((animate = true) => {
    const m = mapRef.current;
    if (!m) return;
    const p = pinPos.current;
    const o = { center: [p.lng, p.lat] as [number, number], zoom: 17.3, pitch: 55, bearing: 20, duration: animate ? 1800 : 0 };
    animate ? m.flyTo({ ...o, essential: true }) : m.jumpTo(o);
  }, []);

  useEffect(() => {
    if (!hostRef.current) return;
    const stated = getPublicCoordinates(listing);
    const map = new maplibregl.Map({
      container: hostRef.current,
      style: STYLE_URL,
      center: [stated.lng, stated.lat],
      zoom: 16.2,
      pitch: 0,
      maxPitch: 85,
      preserveDrawingBuffer: true,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.on('load', async () => {
      map.addSource('footprint', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('imagery', { type: 'raster', tiles: IMAGERY_TILES, tileSize: 256, maxzoom: 14, attribution: 'Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), contains modified Copernicus Sentinel data' });
      const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      map.addLayer({ id: 'imagery', type: 'raster', source: 'imagery', layout: { visibility: 'none' } }, map.getStyle().layers[1]?.id);
      map.setPaintProperty('imagery', 'raster-resampling', 'linear');
      map.setPaintProperty('imagery', 'raster-saturation', 0.15);
      map.addLayer({ id: 'footprint-3d', type: 'fill-extrusion', source: 'footprint', paint: { 'fill-extrusion-color': '#C8AE82', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0.95 } }, firstSymbol);
      map.addLayer({ id: 'footprint-line', type: 'line', source: 'footprint', paint: { 'line-color': '#355241', 'line-width': 3 } }, firstSymbol);
      const el = document.createElement('div');
      el.setAttribute('aria-label', 'Property pin');
      el.style.cssText = 'width:26px;height:26px;border-radius:50% 50% 50% 0;background:#163A2E;border:3px solid #C8AE82;transform:rotate(-45deg);box-shadow:0 2px 8px #0008';
      pinRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom-left', offset: [-4, -4] }).setLngLat([stated.lng, stated.lat]).addTo(map);
      await snapPin(map);
      pinRef.current.setLngLat([pinPos.current.lng, pinPos.current.lat]);
      home(false);
      setReady(true);
      onMapReady?.(map);
      track('map_ready');
    });
    return () => {
      onMapReady?.(null);
      map.remove();
      mapRef.current = null;
    };
  }, [listing.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m) return;
    m.setLayoutProperty('imagery', 'visibility', imagery ? 'visible' : 'none');
    // Satellite mode: hide flat landuse fills so natural colour shows, make roads and buildings readable over imagery.
    for (const l of m.getStyle().layers as any[]) {
      const id: string = l.id;
      const sl: string = l['source-layer'] || '';
      try {
        if (l.type === 'background') m.setPaintProperty(id, 'background-color', imagery ? '#2f3a2c' : '#f8f4f0');
        else if (l.type === 'fill' && /^(landuse|landcover|park|aeroway)/.test(sl)) m.setLayoutProperty(id, 'visibility', imagery ? 'none' : 'visible');
        else if (l.type === 'fill' && sl === 'building') m.setLayoutProperty(id, 'visibility', imagery ? 'none' : 'visible');
        else if (l.type === 'line' && /^(transportation)$/.test(sl) && /casing/.test(id)) m.setPaintProperty(id, 'line-color', imagery ? 'rgba(20,20,20,0.55)' : '#cfcdca');
        else if (l.type === 'line' && sl === 'transportation' && /^(road_|bridge_)/.test(id) && !/casing|rail|path|pier/.test(id)) m.setPaintProperty(id, 'line-color', imagery ? '#f4efe3' : '#ffffff');
        else if (l.type === 'fill-extrusion' && id === 'building-3d') {
          m.setPaintProperty(id, 'fill-extrusion-color', imagery ? '#ece6d8' : '#ddd8cd');
          m.setPaintProperty(id, 'fill-extrusion-opacity', imagery ? 0.92 : 0.8);
        } else if (l.type === 'symbol' && /(name|label|ref|shield)/.test(id)) {
          m.setPaintProperty(id, 'text-halo-color', imagery ? 'rgba(10,14,12,0.9)' : '#ffffff');
          m.setPaintProperty(id, 'text-color', imagery ? '#ffffff' : '#333333');
          m.setPaintProperty(id, 'text-halo-width', imagery ? 1.6 : 1);
        }
      } catch { /* layer lacks this property */ }
    }
  }, [imagery, ready]);

  useEffect(() => { mapRef.current?.resize(); }, [full]);

  const stopSpin = () => { spinning.current = false; };
  const stopOnTouch = () => stopSpin();

  const fly = (c: { lng: number; lat: number }, o: Partial<{ zoom: number; pitch: number; bearing: number; duration: number }> = {}) => {
    stopSpin();
    mapRef.current?.flyTo({ center: [c.lng, c.lat], zoom: o.zoom ?? 17.3, pitch: o.pitch ?? 55, bearing: o.bearing ?? mapRef.current.getBearing(), duration: o.duration ?? 2200, essential: true });
  };

  const flyViewpoint = (id: string) => {
    const vp = listing.viewpoints.find((v) => v.id === id);
    const m = mapRef.current;
    if (!vp || !m) return false;
    const base = pinPos.current;
    const dN = vp.offsetNorthM / 111320;
    const dE = vp.offsetEastM / (111320 * Math.cos((base.lat * Math.PI) / 180));
    const c = { lat: base.lat + dN, lng: base.lng + dE };
    if (vp.cameraMode === 'ground') fly(c, { zoom: 19.6, pitch: 80, bearing: vp.heading });
    else fly(c, { zoom: vp.tilt === 0 ? 18.4 : 17.3, pitch: vp.tilt === 0 ? 0 : 55, bearing: vp.heading });
    track('fly_to_viewpoint', { viewpointId: vp.id, cameraMode: vp.cameraMode });
    return vp.label;
  };

  const orbitAround = () => {
    const m = mapRef.current;
    if (!m) return;
    const p = pinPos.current;
    m.jumpTo({ center: [p.lng, p.lat], zoom: 18, pitch: 62 });
    spinning.current = true;
    const t0 = performance.now();
    const b0 = m.getBearing();
    const step = (t: number) => {
      if (!spinning.current || !mapRef.current) return;
      const k = (t - t0) / 14000;
      if (k >= 1) { spinning.current = false; return; }
      mapRef.current.setBearing(b0 + 360 * k);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const poiSearch = async (label: string, classes: string[]) => {
    const m = mapRef.current;
    if (!m) return;
    const p = pinPos.current;
    m.jumpTo({ center: [p.lng, p.lat], zoom: 14.4, pitch: 0, bearing: 0 });
    await new Promise<void>((r) => { m.once('idle', () => r()); setTimeout(r, 6000); });
    const feats = (m.querySourceFeatures('openmaptiles', { sourceLayer: 'poi' }) as any[])
      .filter((f) => classes.includes(String(f.properties?.class)) || classes.includes(String(f.properties?.subclass)))
      .filter((f, _i, all) => !all.some((g) => g.properties?.name) || f.properties?.name)
      .map((f) => ({ f, d: haversineM(p, { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }) }))
      .filter((x) => Number.isFinite(x.d))
      .sort((a, b) => a.d - b.d);
    if (!feats.length) {
      const hit = await geocodeNear(label, p, 0.05).catch(() => null);
      if (!hit) { m.jumpTo({ center: [p.lng, p.lat], zoom: 17.3, pitch: 55, bearing: 20 }); return null; }
      return { name: hit.name, lat: hit.lat, lng: hit.lng, d: hit.distanceM };
    }
    const b = feats[0];
    return { name: String(b.f.properties?.name || label), lat: b.f.geometry.coordinates[1], lng: b.f.geometry.coordinates[0], d: b.d };
  };

  const showTmp = (c: { lat: number; lng: number }) => {
    const m = mapRef.current;
    if (!m) return;
    tmpRef.current?.remove();
    tmpRef.current = new maplibregl.Marker({ color: '#C8AE82' }).setLngLat([c.lng, c.lat]).addTo(m);
  };

  const runCommand = async (raw: string) => {
    const text = raw.trim();
    const m = mapRef.current;
    if (!text || !m) return;
    const n = text.toLowerCase().replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    setBusy(true);
    setFb(null);
    try {
      if (/\b(inside|enter|rooms?|interior|walk in|go in|step in|living room|kitchen|bedroom)\b/.test(n) && !/\bnear\b/.test(n)) {
        track('command_used', { outcome: 'ok', action: 'enterRooms' });
        setFb({ text: 'Going inside. Drag to look around, tap a room photo to move.' });
        onOpenRooms();
        return;
      }
      if (/\b(fly|go|orbit|circle|spin|look)\s+(all\s+)?around\b/.test(n) || /\borbit\b/.test(n) && !/left|right/.test(n)) {
        orbitAround();
        track('command_used', { outcome: 'ok', action: 'orbit360' });
        track('rotate_right');
        setFb({ text: 'Flying a full circle around the property.' });
        return;
      }
      const rest = n.replace(/\b(show|find|fly|take|bring|go|navigate|me|to|the|a|an|any|where|is|are|nearest|closest|nearby|near|here|my|property|home|house)\b/g, ' ').replace(/\s+/g, ' ').trim();
      const poi = POI_CLASSES.find((p) => p.re.test(n) && rest.split(" ").every((w) => p.re.test(w)));
      if (poi) {
        const hit = await poiSearch(poi.label, poi.classes);
        track('poi_search', { category: poi.label });
        if (!hit) {
          track('command_used', { outcome: 'rejected', action: 'poi' });
          setFb({ text: `No ${poi.label} found within about 5 km of this property in OpenStreetMap.`, err: true });
          return;
        }
        showTmp(hit);
        fly(hit, { zoom: 17, pitch: 50 });
        track('command_used', { outcome: 'ok', action: 'poi' });
        setFb({ text: `Nearest ${poi.label}: ${hit.name}, about ${hit.d < 1000 ? Math.round(hit.d) + ' m' : (hit.d / 1000).toFixed(1) + ' km'} from the property.` });
        return;
      }
      const act = parseDeterministicCommand(text, listing.viewpoints);
      if (act) {
        const a: any = act;
        if (a.name === 'flyToViewpoint') { const l = flyViewpoint(a.args.id); setFb({ text: `Flying to ${l}.` }); }
        else if (a.name === 'openStreetView') { flyViewpoint('street-approach'); setFb({ text: 'Flying to street level at the front of the property.' }); }
        else if (a.name === 'zoom') { stopSpin(); m.easeTo({ zoom: m.getZoom() + (a.args.direction === 'in' ? 1.2 : -1.2), duration: 800 }); track(a.args.direction === 'in' ? 'zoom_in' : 'zoom_out'); setFb({ text: a.args.direction === 'in' ? 'Closer.' : 'Further out.' }); }
        else if (a.name === 'orbit') { stopSpin(); const s = a.args.direction === 'left' ? -1 : 1; m.easeTo({ bearing: m.getBearing() + s * a.args.degrees, duration: 1400 }); track(s < 0 ? 'rotate_left' : 'rotate_right'); setFb({ text: `Turning ${a.args.direction} ${a.args.degrees}°.` }); }
        else if (a.name === 'resetView') { home(true); track('reset_view'); setFb({ text: 'Back to the property.' }); }
        else if (a.name === 'setView') { stopSpin(); const p = pinPos.current; m.flyTo({ center: [p.lng, p.lat], zoom: a.args.mode === 'top_down' ? 18.3 : 17.3, pitch: a.args.mode === 'top_down' ? 0 : 60, duration: 1600 }); if (a.args.mode === 'top_down') track('top_down_view'); else track('tilt_up'); setFb({ text: a.args.mode === 'top_down' ? 'Top-down view.' : 'Angled 3D view.' }); }
        else if (a.name === 'enterFullScreen') { setFull(true); track('full_screen_enter'); setFb({ text: 'Full screen.' }); }
        else if (a.name === 'exitFullScreen') { setFull(false); setFb({ text: 'Exited full screen.' }); }
        else { setFb({ text: 'That command is not available here.', err: true }); track('command_used', { outcome: 'rejected' }); return; }
        track('command_used', { outcome: 'ok', action: a.name });
        return;
      }
      const pm = n.match(/^(?:fly|take|show|go|navigate|bring)(?: me)?(?: to| over to| around)?(?: the)?\s+(.{3,60})$/);
      if (pm) {
        const hit = await geocodeNear(pm[1], pinPos.current, 0.3);
        track('place_search');
        if (!hit) {
          track('command_used', { outcome: 'rejected', action: 'place' });
          setFb({ text: `I could not find "${pm[1]}" within about 30 km of this property, so I did not move the map. Try a suburb, school or shop name.`, err: true });
          return;
        }
        showTmp(hit);
        fly(hit, { zoom: 16.8, pitch: 50 });
        track('command_used', { outcome: 'ok', action: 'place' });
        setFb({ text: `${hit.name}, ${(hit.distanceM / 1000).toFixed(1)} km from the property.` });
        return;
      }
      track('command_used', { outcome: 'rejected' });
      setFb({ text: 'Try: "fly around", "front gate", "back garden", "from above", "nearest school", "fly to Maponya Mall" or "go inside".', err: true });
    } catch (e: any) {
      track('command_used', { outcome: 'rejected' });
      setFb({ text: 'The place lookup is busy. Try again in a moment.', err: true });
    } finally {
      setBusy(false);
    }
  };

  const chip = 'shrink-0 min-h-[44px] px-3.5 rounded-full text-[13px] font-medium border border-[#355241] bg-[#0f1a14]/90 text-[#EFE9DB] active:bg-[#355241]';
  const ctl = 'w-11 h-11 rounded-xl bg-[#0f1a14]/90 border border-[#355241] text-[#EFE9DB] flex items-center justify-center active:bg-[#355241]';

  return (
    <div
      ref={wrapRef}
      className={full ? 'fixed inset-0 z-[70] bg-[#0b0f0d]' : 'relative w-full h-full bg-[#0b0f0d]'}
      onPointerDown={stopOnTouch}
    >
      <div className="absolute inset-0"><div ref={hostRef} style={{ width: '100%', height: '100%' }} data-testid="osm-map" /></div>

      <div className="absolute top-2 right-2 flex flex-col gap-2 z-10">
        <button type="button" aria-label="Zoom in" className={ctl} onClick={() => { stopSpin(); mapRef.current?.easeTo({ zoom: mapRef.current.getZoom() + 1, duration: 500 }); track('zoom_in'); }}><Plus className="w-5 h-5" /></button>
        <button type="button" aria-label="Zoom out" className={ctl} onClick={() => { stopSpin(); mapRef.current?.easeTo({ zoom: mapRef.current.getZoom() - 1, duration: 500 }); track('zoom_out'); }}><Minus className="w-5 h-5" /></button>
        <button type="button" aria-label="Rotate" className={ctl} onClick={() => { stopSpin(); mapRef.current?.easeTo({ bearing: mapRef.current.getBearing() + 45, duration: 700 }); track('rotate_right'); }}><ArrowLeftRight className="w-5 h-5" /></button>
        <button type="button" aria-label="Fly a circle around the property" className={ctl} onClick={() => { orbitAround(); track('rotate_right'); track('command_used', { outcome: 'ok', action: 'orbit360' }); }}><Orbit className="w-5 h-5" /></button>
        <button type="button" aria-label="Reset view" className={ctl} onClick={() => { home(true); track('reset_view'); }}><RotateCcw className="w-5 h-5" /></button>
        <button type="button" aria-label="Toggle satellite or street style" aria-pressed={imagery} className={ctl} onClick={() => setImagery((v) => !v)}><Layers className="w-5 h-5" /></button>
        <button type="button" aria-label="Full screen" className={ctl} onClick={() => { setFull((v) => !v); if (!full) track('full_screen_enter'); }}>{full ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}</button>
      </div>

      <div className="absolute top-2 left-2 right-16 z-10 pointer-events-none">
        <span className="inline-block text-[11px] leading-snug px-2 py-1 rounded-lg bg-[#0f1a14]/90 text-[#EFE9DB] border border-[#355241]"><b className="text-[#C8AE82]">OPEN MAP DATA (MapLibre + OpenStreetMap).</b> Buildings are map extrusions; the regional Sentinel-2 imagery is not a photorealistic 3D model. {testPin ? 'TEST PIN: ' : 'PIN: '}{snap}</span>
      </div>

      {showCommandUI && (
      <div className="absolute left-0 right-0 bottom-0 z-10 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#0b0f0d] via-[#0b0f0dcc] to-transparent">
        {fb && (
          <p role="status" className={`mb-2 text-[13px] leading-snug px-3 py-2 rounded-xl border ${fb.err ? 'bg-[#2a1a14] border-[#7a3e1d] text-[#f0c9b0]' : 'bg-[#0f1a14] border-[#355241] text-[#EFE9DB]'}`}>{fb.text}</p>
        )}
        <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
          <button type="button" className={`${chip} !bg-[#C8AE82] !text-[#0b0f0d] !border-[#C8AE82] font-semibold inline-flex items-center gap-1.5`} onClick={() => runCommand('go inside')}><DoorOpen className="w-4 h-4" />Go inside</button>
          <button type="button" className={chip} onClick={() => runCommand('fly around')}>Fly around</button>
          {vps.filter((v) => v.id !== 'overview' && v.id !== 'street-approach').map((v) => (
            <button key={v.id} type="button" className={chip} onClick={() => runCommand(v.label)}>{v.label}</button>
          ))}
          <button type="button" className={chip} onClick={() => runCommand('nearest school')}>Nearest school</button>
          <button type="button" className={chip} onClick={() => runCommand('nearest shop')}>Nearest shop</button>
          <button type="button" className={chip} onClick={() => runCommand('nearest clinic')}>Nearest clinic</button>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = input; setInput(''); runCommand(v); }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label="Command the map"
            placeholder='Command the map: "fly to the back garden"'
            enterKeyHint="go"
            className="flex-1 min-w-0 h-12 px-3 rounded-xl bg-[#0f1a14] border border-[#355241] text-[16px] text-[#EFE9DB] placeholder:text-[#7f8f85] outline-none focus:border-[#C8AE82]"
          />
          <button type="submit" disabled={busy} aria-label="Send command" className="w-12 h-12 rounded-xl bg-[#355241] text-[#EFE9DB] flex items-center justify-center disabled:opacity-50"><Send className="w-5 h-5" /></button>
        </form>
      </div>
      )}
      {!ready && <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0b0f0d] text-[#C8AE82] text-sm">Loading map…</div>}
    </div>
  );
};

export default OsmMap;
