// Close satellite map with coloured status pins and a floating listing card.
// Free stack: MapLibre GL (BSD-3) + Esri World Imagery tiles (attribution shown on the map).
import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Home, X } from 'lucide-react';
import { PinListing, STATUS } from './samplePins';

const STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: { sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' } },
  layers: [{ id: 'sat', type: 'raster', source: 'sat' }],
};
let cssDone = false;
function ensureCss() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `.pv-pin{display:flex;flex-direction:column;align-items:center;cursor:pointer;filter:drop-shadow(0 2px 3px rgba(0,0,0,.55));transition:transform .15s}
.pv-pin:active{transform:scale(.94)}
.pv-pin-l{color:#fff;font:700 8.5px/1 system-ui,sans-serif;letter-spacing:.03em;padding:4px 6px;border-radius:6px;border:1.5px solid #fff;white-space:nowrap}
.pv-pin-t{width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid;margin-top:-1px}
.pv-pin.cur .pv-pin-l{font-size:9.5px;padding:5px 8px;box-shadow:0 0 0 2.5px #C8AE82}
.pv-pin.sel{transform:scale(1.15);z-index:5}
.maplibregl-ctrl-attrib{font-size:9px!important}`;
  document.head.appendChild(s);
}

interface Props { listings: PinListing[]; onView: (l: PinListing) => void; onRequest: (l: PinListing) => void; sampleNote?: string; heightClass?: string; viewLabel?: string; onReady?: (m: maplibregl.Map) => void }

export function PinMap({ listings, onView, onRequest, sampleNote, heightClass = 'h-[480px]', viewLabel = 'VIEW LISTING', onReady }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [ready, setReady] = useState(false);
  const selL = listings.find((x) => x.slug === sel) || null;

  useEffect(() => {
    ensureCss();
    if (!box.current) return;
    const first = listings.find((x) => x.current) || listings[0];
    const map = new maplibregl.Map({ container: box.current, style: STYLE, center: first ? [first.lng, first.lat] : [28.0436, -26.1591], zoom: 17.6, maxZoom: 19.4, attributionControl: { compact: true }, cooperativeGestures: true } as any);
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', () => setReady(true));
    map.on('click', () => setSel(null));
    mapRef.current = map; onReady?.(map);
    return () => { map.remove(); mapRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current; if (!map) return;
    markers.current.forEach((m) => m.remove()); markers.current = [];
    for (const l of listings) {
      const st = STATUS[l.status];
      const el = document.createElement('div');
      el.className = 'pv-pin' + (l.current ? ' cur' : '');
      el.setAttribute('data-pin', l.slug); el.setAttribute('data-status', l.status); el.setAttribute('role', 'button'); el.setAttribute('aria-label', `${st.label}: ${l.title}`);
      el.innerHTML = `<span class="pv-pin-l" style="background:${st.color}">${st.label}</span><span class="pv-pin-t" style="border-top-color:${st.color}"></span>`;
      el.addEventListener('click', (e) => { e.stopPropagation(); setSel(l.slug); });
      markers.current.push(new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([l.lng, l.lat]).addTo(map));
    }
    const pts = listings.filter((x) => Number.isFinite(x.lat));
    if (pts.length > 1) {
      const b = new maplibregl.LngLatBounds(); pts.forEach((p) => b.extend([p.lng, p.lat]));
      map.fitBounds(b, { padding: { top: 60, bottom: 50, left: 36, right: 36 }, maxZoom: 18.2, duration: 0 });
    } else if (pts[0]) map.jumpTo({ center: [pts[0].lng, pts[0].lat], zoom: 18 });
  }, [listings, ready]);

  useEffect(() => {
    markers.current.forEach((m) => m.getElement().classList.toggle('sel', m.getElement().getAttribute('data-pin') === sel));
    const map = mapRef.current; if (!map || !selL) { setPos(null); return; }
    const upd = () => { const p = map.project([selL.lng, selL.lat]); setPos({ x: p.x, y: p.y }); };
    map.easeTo({ center: [selL.lng, selL.lat], offset: [0, 130], duration: 350 });
    upd(); map.on('move', upd);
    return () => { map.off('move', upd); };
  }, [sel, selL?.lat, selL?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const W = box.current?.clientWidth || 360;
  const CW = Math.min(236, W - 20);
  const left = pos ? Math.max(10, Math.min(W - CW - 10, pos.x - CW / 2)) : 0;
  const caretX = pos ? Math.max(22, Math.min(CW - 22, pos.x - left)) : CW / 2;
  const st = selL ? STATUS[selL.status] : null;

  return (
    <div className={`relative w-full ${heightClass} rounded-3xl overflow-hidden shadow-[0_8px_30px_rgba(0,0,0,0.08)] bg-[#2b3a2f]`} data-testid="pin-map">
      <div className="absolute inset-0"><div ref={box} style={{width:"100%",height:"100%"}} /></div>
      {sampleNote && <div data-testid="sample-badge" className="absolute left-3 top-3 z-10 rounded-full bg-[#C8AE82] text-[#2a2415] text-[10.5px] font-bold tracking-wide px-2.5 py-1 shadow max-w-[calc(100%-70px)]">{sampleNote}</div>}
      {selL && pos && st && (
        <div data-testid="pin-card" className="absolute z-20" style={{ left, width: CW, bottom: `calc(100% - ${pos.y - 34}px)` }} onClick={(e) => e.stopPropagation()}>
          <div className="rounded-2xl bg-white shadow-[0_12px_36px_rgba(0,0,0,0.35)] overflow-hidden">
            <div className="relative h-[104px] bg-gradient-to-br from-[#355241] to-[#5f7d6b]">
              {selL.coverUrl ? <img src={selL.coverUrl} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <Home className="absolute inset-0 m-auto w-9 h-9 text-[#E3CFA3]" />}
              <button type="button" aria-label="Close" onClick={() => setSel(null)} className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center"><X className="w-4 h-4" /></button>
              {selL.sample && <span className="absolute left-2 top-2 rounded-full bg-[#C8AE82] text-[#2a2415] text-[9px] font-bold px-2 py-0.5">SAMPLE</span>}
            </div>
            <div className="p-3">
              <p className="text-[10.5px] tracking-wide text-[#6E6E73] uppercase truncate">{[selL.title, selL.suburb].filter(Boolean).join(', ')}</p>
              <p className="text-[21px] leading-tight font-bold text-[#1D1D1F]">{selL.price || 'Price on request'}</p>
              <p className="text-[11.5px] text-[#424245] mt-0.5">{[selL.beds ? `${selL.beds} beds` : '', selL.baths ? `${selL.baths} baths` : '', selL.size ? `${selL.size} m²` : ''].filter(Boolean).join(' / ')}</p>
              <span className="inline-block mt-1.5 rounded px-1.5 py-0.5 text-[9.5px] font-bold" style={{ background: st.soft, color: st.text }}>{st.label}</span>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <button type="button" data-testid="pin-view" onClick={() => onView(selL)} className="min-h-[40px] rounded-lg border border-black/20 text-[10.5px] font-bold tracking-wide text-[#1D1D1F] bg-white">{viewLabel}</button>
                <button type="button" data-testid="pin-request" onClick={() => onRequest(selL)} className="min-h-[40px] rounded-lg bg-[#355241] text-[10.5px] font-bold tracking-wide text-white">REQUEST INFO</button>
              </div>
            </div>
          </div>
          <div className="w-0 h-0 mx-0" style={{ marginLeft: caretX - 8, borderLeft: '8px solid transparent', borderRight: '8px solid transparent', borderTop: '9px solid #fff', filter: 'drop-shadow(0 4px 3px rgba(0,0,0,.25))' }} />
        </div>
      )}
      <div className="absolute left-3 right-3 bottom-3 z-10 flex justify-center">
        <div className="rounded-full bg-white/95 shadow px-3 py-1.5 flex gap-3 text-[10.5px] font-semibold text-[#1D1D1F]">
          {(['for_sale', 'under_offer', 'sold'] as const).map((k) => <span key={k} className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: STATUS[k].color }} />{STATUS[k].label.charAt(0) + STATUS[k].label.slice(1).toLowerCase()}</span>)}
        </div>
      </div>
    </div>
  );
}
