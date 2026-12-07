// Command-driven map. The buyer types or speaks a command; an AI model (Cloudflare Workers AI, free tier) or a rule parser
// picks ONE action from a fixed whitelist (flyTo, showNearbyPlaces, drawRoute, compareProperties, filterProperties, reset).
// The app executes the action on MapLibre with free data (Nominatim, Overpass, OSRM). The result panel is an A2UI surface
// drawn by the real Google A2UI renderer. The AI never runs code or touches the map directly.
import React, { useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Mic, Send } from 'lucide-react';
import { api } from './api';
import { A2Host, A2Handle, T, Col, CardC, Btn, Field, Choice, comps, begin, data, setp } from './a2ui';
import { finance, rand as rnd, parsePrice } from './bots';
import { PinListing } from './samplePins';
import { ROOM_LABEL, type RoomPhoto } from './RoomExplorer';

export const priceNum = (s: string) => { const n = parseInt(String(s || '').replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? n : null; };
const rand = (n: number) => 'R ' + Math.round(n).toLocaleString('en-ZA').replace(/,/g, ' ');
const hav = (a: [number, number], b: [number, number]) => { const R = 6371000, r = Math.PI / 180, dLa = (b[1] - a[1]) * r, dLo = (b[0] - a[0]) * r; const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const km = (m: number) => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km');
const S = 'cmd';
const CHIPS = ['What would I pay monthly?', 'Book a viewing', 'Fly me to Sandton', 'Schools within 5km', 'Properties below R2m', 'Compare with nearby', 'Route to nearest shops'];
const CAT_LABEL: Record<string, string> = { schools: 'Schools', shops: 'Shops', hospitals: 'Hospitals and clinics', pharmacies: 'Pharmacies', restaurants: 'Restaurants and cafes', parks: 'Parks', transport: 'Transport', police: 'Police' };

interface Props {
  getMap: () => maplibregl.Map | null;
  getListingsMap?: () => maplibregl.Map | null;
  pins: PinListing[];
  photos?: RoomPhoto[];
  maxPrice: number | null;
  setMaxPrice: (n: number | null) => void;
  onSelect: (slug: string) => void;
}

export function CommandMap({ getMap, getListingsMap, pins, photos = [], maxPrice, setMaxPrice, onSelect }: Props) {
  const host = useRef<A2Handle>(null);
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [via, setVia] = useState('');
  const [listening, setListening] = useState(false);
  const overlay = useRef<maplibregl.Marker[]>([]);
  const origin = useRef<[number, number] | null>(null);
  const SR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;

  const clearOverlay = () => { overlay.current.forEach((m) => m.remove()); overlay.current = []; const map = getMap(); if (map?.getLayer('route')) map.removeLayer('route'); if (map?.getSource('route')) map.removeSource('route'); };
  const panel = (title: string, lines: string[], cards: string[][] = []) => {
    const ids = ['t', ...lines.map((_, i) => 'l' + i), ...cards.map((_, i) => 'k' + i), 'clr'];
    const c = [Col('root', ids), T('t', title, 'h4'), ...lines.map((x, i) => T('l' + i, x)), ...cards.flatMap((ls, i) => [CardC('k' + i, 'kc' + i), Col('kc' + i, ls.map((_, j) => `k${i}t${j}`)), ...ls.map((x, j) => T(`k${i}t${j}`, x))]), T('clrL', 'Clear'), Btn('clr', 'clrL', 'clear', false)];
    host.current?.reset(); host.current?.apply([comps(S, c), begin(S, 'root')]);
  };
  const dot = (lng: number, lat: number, label: string, color = '#2563eb') => {
    const map = getMap(); if (!map) return;
    const el = document.createElement('div'); el.title = label; el.setAttribute('data-place', label);
    el.style.cssText = `width:14px;height:14px;border-radius:50%;background:${color};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.6)`;
    overlay.current.push(new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map));
  };
  const here = (): [number, number] => { if (origin.current) return origin.current; const c = pins.find((p) => p.current && !p.sample) || pins.find((p) => !p.sample) || pins[0]; if (c) return [c.lng, c.lat]; const m = getMap()!.getCenter(); return [m.lng, m.lat]; };
  const places = async (cat: string, r: number) => { const [lo, la] = here(); const res = await api(`/public/places?cat=${cat}&lat=${la}&lng=${lo}&r=${Math.round(r)}`); return (res.items as { lat: number; lng: number; name: string }[]).map((i) => ({ ...i, d: hav([lo, la], [i.lng, i.lat]) })).sort((a, b) => a.d - b.d); };

  const exec = async (a: any) => {
    const map = getMap(); if (!map) return;
    if (a.action === 'showRoomPhotos' || a.action === 'compareRooms') {
      const room = String(a.room || '');
      const label = ROOM_LABEL[room] || 'Room';
      const items = photos.filter((photo) => photo.room === room);
      if (!items.length) {
        panel(`No ${label.toLowerCase()} photos`, [`The agent has not uploaded a photo classified as ${label.toLowerCase()}.`, `Rooms with uploaded photos: ${Array.from(new Set(photos.map((photo) => photo.room).filter(Boolean))).map((key) => ROOM_LABEL[String(key)] || String(key)).join(', ') || 'none'}.`]);
        return;
      }
      const comparing = a.action === 'compareRooms';
      const ids = ['room-title', 'room-intro', ...items.flatMap((_, i) => [`room-image-${i}`, `room-caption-${i}`]), 'room-note', 'room-clear'];
      const image = (id: string, url: string) => ({ id, component: { Image: { url: { literalString: url }, usageHint: 'mediumFeature', fit: 'cover' } } });
      const components = [
        Col('root', ids),
        T('room-title', comparing ? `Reviewing ${label.toLowerCase()} photos` : `${label}: ${items.length} photo${items.length === 1 ? '' : 's'}`, 'h4'),
        T('room-intro', comparing
          ? `Review all ${items.length} agent-uploaded photos together. This is a photo comparison, not a verified camera-position comparison.`
          : `Showing the actual ${items.length} photo${items.length === 1 ? '' : 's'} uploaded and classified as ${label.toLowerCase()}.`),
        ...items.flatMap((photo, i) => [
          image(`room-image-${i}`, `/api/public/photo?id=${encodeURIComponent(photo.id)}`),
          T(`room-caption-${i}`, `${label} · Photo ${i + 1} of ${items.length} · Agent-uploaded${photo.room_src === 'ai-objects' ? ' · AI classified' : photo.room_src === 'agent-named' ? ' · Agent named' : ''}${photo.room_conf && photo.room_conf < 1 ? ` · ${Math.round(photo.room_conf * 100)}% classification confidence` : ''}`)
        ]),
        T('room-note', 'These are real listing photos. Similar-looking photos do not prove different camera positions, and a single photo cannot reveal a new corner.'),
        T('room-clear-label', 'Clear'),
        Btn('room-clear', 'room-clear-label', 'clear', false)
      ];
      host.current?.reset();
      host.current?.apply([comps(S, components), begin(S, 'root')]);
      return;
    }
    if (a.action === 'calculateAffordability' || a.action === 'scheduleViewing') {
      const cur = pins.find((p) => p.current && !p.sample); if (!cur) { panel('No home selected', ['Open a listing first.']); return; }
      const aff = a.action === 'calculateAffordability';
      const c = aff
        ? [Col('root', ['t', 'i', 'f1', 'f2', 'f3', 'f4', 'go', 'out', 'ca']), T('t', `Repayments on ${cur.title}`, 'h4'), T('i', cur.price ? `Asking price ${cur.price}. Set your own deposit and rate.` : 'This listing has no readable price, so I cannot calculate.'), Field('f1', 'Deposit (R)', 'deposit', 'number'), Field('f2', 'Interest rate (% a year)', 'rate', 'number'), Field('f3', 'Term (years)', 'years', 'number'), Field('f4', 'Gross monthly income (R, optional)', 'income', 'number'), T('goL', 'Calculate'), Btn('go', 'goL', 'calc', true, ['deposit', 'rate', 'years', 'income'].map((k) => ({ key: k, value: { path: '/' + k } }))), T('out', { path: '/out' }), T('ca', 'Plain bond maths. Ask your bank for the rate you would really get. Banks also check credit record and expenses. Not financial advice.')]
        : [Col('root', ['t', 'i', 'f1', 'ch', 'f2', 'go', 'out', 'ca']), T('t', `Viewing: ${cur.title}`, 'h4'), T('i', 'Pick a day and time. I prepare a WhatsApp message to the agent for you to send.'), Field('f1', 'Preferred date', 'date', 'date'), Choice('ch', 'Time of day', 'slot', [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['late', 'Late afternoon']]), Field('f2', 'Your name', 'name'), T('goL', 'Request viewing on WhatsApp'), Btn('go', 'goL', 'request', true, ['date', 'slot', 'name'].map((k) => ({ key: k, value: { path: '/' + k } }))), T('out', { path: '/out' }), T('ca', cur.whatsapp ? 'Opens WhatsApp with the message ready. Nothing is sent until you tap send there.' : 'This agent has not added a WhatsApp number.')];
      host.current?.reset(); host.current?.apply([comps(S, c), data(S, aff ? { deposit: 0, rate: 11.5, years: 20, income: '', out: '' } : { date: '', slot: '', name: '', out: '' }), begin(S, 'root')]); return;
    }
    if (a.action === 'reset') { clearOverlay(); setMaxPrice(null); origin.current = null; host.current?.reset(); map.flyTo({ center: here(), zoom: 17.6 }); return; }
    if (a.action === 'flyTo') {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=za&q=${encodeURIComponent(a.place)}`).then((x) => x.json());
      if (!r[0]) { panel('Place not found', [`I could not find "${a.place}" in South Africa on OpenStreetMap.`]); return; }
      const lng = Number(r[0].lon), lat = Number(r[0].lat); origin.current = [lng, lat]; clearOverlay();
      map.flyTo({ center: [lng, lat], zoom: 15.5, duration: 1800 }); dot(lng, lat, a.place, '#C8AE82');
      panel(`Flying to ${String(r[0].display_name).split(',').slice(0, 2).join(',')}`, ['Imagery shown is satellite. Ask for schools, shops or clinics here.']); return;
    }
    if (a.action === 'showNearbyPlaces') {
      clearOverlay(); const list = await places(a.category, a.radiusKm * 1000);
      list.slice(0, 40).forEach((p) => dot(p.lng, p.lat, p.name || CAT_LABEL[a.category]));
      const [lo, la] = here(); const b = new maplibregl.LngLatBounds([lo, la], [lo, la]); list.slice(0, 40).forEach((p) => b.extend([p.lng, p.lat]));
      if (list.length) map.fitBounds(b, { padding: 50, maxZoom: 16.5, duration: 1200 });
      panel(`${CAT_LABEL[a.category]} within ${a.radiusKm} km`, list.length ? [`${list.length} found on OpenStreetMap (may be incomplete).`] : ['None found in OpenStreetMap within that distance. OSM may be incomplete here.'], list.slice(0, 4).map((p) => [p.name || CAT_LABEL[a.category], km(p.d) + ' away'])); return;
    }
    if (a.action === 'drawRoute') {
      clearOverlay(); const list = await places(a.category, 5000);
      if (!list.length) { panel('No route', [`No ${CAT_LABEL[a.category].toLowerCase()} found within 5 km in OpenStreetMap.`]); return; }
      const [lo, la] = here(); const to = list[0]; const prof = a.mode === 'foot' ? 'routed-foot/route/v1/foot' : 'route/v1/driving';
      const host_ = a.mode === 'foot' ? 'https://routing.openstreetmap.de/' : 'https://router.project-osrm.org/';
      const r = await fetch(`${host_}${prof}/${lo},${la};${to.lng},${to.lat}?overview=full&geometries=geojson`).then((x) => x.json());
      const rt = r.routes?.[0]; if (!rt) { panel('No route', ['The free routing service returned no route.']); return; }
      map.addSource('route', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: rt.geometry } });
      map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#C8AE82', 'line-width': 5, 'line-opacity': 0.95 } });
      dot(to.lng, to.lat, to.name || 'Destination', '#2563eb'); dot(lo, la, 'Start', '#355241');
      const b = new maplibregl.LngLatBounds([lo, la], [lo, la]); (rt.geometry.coordinates as [number, number][]).forEach((c) => b.extend(c)); map.fitBounds(b, { padding: 50, duration: 1200 });
      panel(`Route to nearest ${CAT_LABEL[a.category].toLowerCase().replace(/s$/, '')}`, [`${to.name || 'Nearest match'}`, `${km(rt.distance)} by ${a.mode === 'foot' ? 'foot' : 'car'}, about ${Math.max(1, Math.round(rt.duration / 60))} min. Route: OSRM on OpenStreetMap.`]); return;
    }
    if (a.action === 'filterProperties') {
      setMaxPrice(a.maxPrice); const n = pins.filter((p) => { const v = priceNum(p.price); return v !== null && v <= a.maxPrice; });
      panel(`Homes up to ${rand(a.maxPrice)}`, [`${n.length} of ${pins.length} homes on the map match. Others are hidden. Say "reset" to show all.`], n.slice(0, 4).map((p) => [p.title, p.price, [p.beds && p.beds + ' beds', p.baths && p.baths + ' baths'].filter(Boolean).join(' / ')])); return;
    }
    if (a.action === 'compareProperties') {
      const [lo, la] = here(); const c = pins.filter((p) => !p.sample || true).map((p) => ({ p, d: hav([lo, la], [p.lng, p.lat]) })).sort((x, y) => x.d - y.d).slice(0, 4);
      const sale = c.map((x) => x.p).filter((p) => priceNum(p.price) && p.size);
      const rows = c.map(({ p, d }) => { const v = priceNum(p.price); return [`${p.title}${p.sample ? ' (sample)' : ''}`, `${p.price || 'No price'}  ·  ${STATUS_L[p.status]}`, [p.beds && p.beds + ' beds', p.baths && p.baths + ' baths', p.size && p.size + ' m²'].filter(Boolean).join(' / '), v && p.size ? `${rand(v / p.size)} per m²` : 'Price per m² not available', km(d) + ' away']; });
      c.forEach(({ p }) => { /* keep pins in view */ void p; });
      const listingsMap = getListingsMap?.();
      if (listingsMap && c.length) {
        const b = new maplibregl.LngLatBounds([lo, la], [lo, la]);
        c.forEach(({ p }) => b.extend([p.lng, p.lat]));
        listingsMap.fitBounds(b, { padding: 60, maxZoom: 18, duration: 1000 });
      }
      panel(`Comparing ${c.length} homes near you`, [sale.length ? 'Figures come from the agent listings. Sample homes are made-up demo data.' : 'Some homes have no price or size, so those figures are blank.'], rows); return;
    }
  };

  const run = async (t: string) => {
    t = t.trim(); if (!t || busy) return;
    if (!getMap()) {
      panel('Map is still loading', ['The property map is not ready yet. Try the command again once the map has finished loading.']);
      return;
    }
    setBusy(true); setVia('');
    try {
      const a = await api('/public/mapcmd', 'POST', { text: t });
      if (!a.ok) { panel('Try one of these', [a.message]); setVia(a.via); return; }
      setVia(a.via); await exec(a);
    } catch (e: any) { panel('That did not work', ['The free map services did not answer. Please try again in a moment.']); }
    finally { setBusy(false); }
  };
  const mic = () => { if (!SR) return; const r = new SR(); r.lang = 'en-ZA'; r.onresult = (e: any) => { const v = e.results[0][0].transcript; setText(v); run(v); }; r.onend = () => setListening(false); setListening(true); r.start(); };
  const say = (t: string) => host.current?.apply([setp(S, 'out', t)]);
  const cNum = (v: any) => { const n = parseFloat(String(v ?? '').replace(/[\s,]/g, '')); return Number.isFinite(n) ? n : null; };
  const onAction = (name: string, c: Record<string, any> = {}) => {
    if (name === 'clear') { run('reset'); return; }
    const cur = pins.find((p) => p.current && !p.sample); if (!cur) return;
    if (name === 'calc') {
      const price = parsePrice(cur.price); if (!price) return say('This listing has no readable price.');
      const f = finance(price, cNum(c.deposit) ?? 0, cNum(c.rate) ?? NaN, cNum(c.years) ?? NaN, cNum(c.income)); if (!f.ok) return say(f.error!);
      const ok = f.affordable === null ? '' : f.affordable ? '\nYour income covers this on the 30% rule of thumb.' : '\nYour income is below what the 30% rule of thumb asks for.';
      return say(`Bond ${rnd(f.bond!)}\nMonthly repayment ${rnd(f.monthly!)}\nIncome usually needed ${rnd(f.incomeNeeded!)} a month.\nTotal repaid ${rnd(f.totalRepaid!)}, interest ${rnd(f.interest!)}.${ok}`);
    }
    if (name === 'request') {
      if (!c.date) return say('Pick a date first.'); if (!c.slot) return say('Pick a time of day.');
      if (!cur.whatsapp) return say('This agent has not added a WhatsApp number. Use the form lower on the page.');
      const d = new Date(String(c.date) + 'T12:00:00'); if (isNaN(d.getTime()) || d.getTime() < Date.now() - 864e5) return say('Pick a date that is today or later.');
      const slot = ({ morning: 'in the morning', afternoon: 'in the afternoon', late: 'late afternoon' } as any)[c.slot];
      const when = d.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' });
      say(`Ready: ${when}, ${slot}. WhatsApp should open now. Nothing is sent until you tap send there.`);
      window.open(`https://wa.me/${cur.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, I would like to view "${cur.title}"${cur.suburb ? ` in ${cur.suburb}` : ''} on ${when}, ${slot}.${c.name ? ` My name is ${c.name}.` : ''} Is that possible?`)}`, '_blank', 'noopener');
    }
  };

  return (
    <div className="flex flex-col gap-2" data-testid="cmd-map">
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(text); }}>
        <input data-testid="cmd-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Try: schools within 5km" maxLength={200} className="flex-1 min-w-0 h-12 px-4 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.08)] text-[15px] text-[#1D1D1F] outline-none focus:bg-white focus:ring-4 focus:ring-[#355241]/15" />
        {SR && <button type="button" aria-label="Speak a command" data-testid="cmd-mic" onClick={mic} className={`w-12 h-12 rounded-full flex items-center justify-center ${listening ? 'bg-red-500 text-white' : 'bg-[#F5F5F7] text-[#355241]'}`}><Mic className="w-5 h-5" /></button>}
        <button type="submit" aria-label="Run command" data-testid="cmd-go" disabled={busy} className="w-12 h-12 rounded-full bg-[#355241] text-white flex items-center justify-center disabled:opacity-50"><Send className="w-5 h-5" /></button>
      </form>
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {CHIPS.map((c) => <button key={c} type="button" data-testid="cmd-chip" onClick={() => { setText(c); run(c); }} className="shrink-0 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.1)] text-[#1D1D1F] text-[12.5px] font-medium px-3.5 py-2">{c}</button>)}
      </div>
      {busy && <p className="px-1 text-[12.5px] text-[#6E6E73]">Working on it...</p>}
      {via && <p className="px-1 text-[10.5px] text-[#86868B]" data-testid="cmd-via">{via === 'ai' ? 'Command interpreted by Cloudflare Workers AI. It can only choose from the approved property-map actions.' : 'Command read by the built-in rule parser (the AI model was unavailable or unsure).'}</p>}
      <div data-testid="cmd-panel" className="a2ui-host"><A2Host ref={host} surfaceId={S} onAction={onAction} /></div>
    </div>
  );
}
const STATUS_L: Record<string, string> = { for_sale: 'For sale', under_offer: 'Under offer', sold: 'Sold' };
