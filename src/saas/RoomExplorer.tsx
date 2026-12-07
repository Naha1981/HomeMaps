// Interior Explorer, Level 1. The buyer asks for a room; the app shows the agent's REAL uploaded photos of that room.
// An AI model only picks the action (showRoomPhotos / compareRooms) from a fixed whitelist; photos are sorted into rooms
// by Workers AI object detection or the agent's own photo names. Nothing is generated or reconstructed: one photo cannot
// show a new corner, so we only show angles the agent actually shot, and we say so.
import React, { useRef, useState } from 'react';
import { api } from './api';
import { A2Host, A2Handle, T, Col, comps, begin, Btn } from './a2ui';

export interface RoomPhoto { id: string; name?: string; room?: string | null; room_conf?: number | null; room_src?: string | null }
export const ROOM_LABEL: Record<string, string> = { living_room: 'Living room', kitchen: 'Kitchen', bedroom: 'Bedroom', bathroom: 'Bathroom', dining_room: 'Dining room', outdoor: 'Outdoor', other: 'Other photos' };
const SRC: Record<string, string> = { 'agent-named': 'named by the agent', 'ai-objects': 'sorted by AI object detection', 'agent-set': 'set by the agent', unsorted: 'not sorted' };
const S = 'room';
const CHIPS = ['Show me the kitchen', 'Living room from all angles', 'Show the bedrooms', 'Compare the bathrooms', 'Show all rooms'];
// Viewpoint grouping, free and on the buyer's device: each photo becomes a tiny 12x9 colour thumbnail and photos that look
// alike (same view, similar framing) are grouped. This is visual similarity only, not a measured camera position.
const sigOf = (url: string) => new Promise<number[] | null>((ok) => {
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => { try { const c = document.createElement('canvas'); c.width = 12; c.height = 9; const x = c.getContext('2d')!; x.drawImage(im, 0, 0, 12, 9); const d = x.getImageData(0, 0, 12, 9).data; const v: number[] = []; for (let i = 0; i < d.length; i += 4) v.push(d[i], d[i + 1], d[i + 2]); const m = v.reduce((a, b) => a + b, 0) / v.length; ok(v.map((q) => q - m)); } catch { ok(null); } };
  im.onerror = () => ok(null); im.src = url;
});
const sigDist = (a: number[], b: number[]) => { let t = 0; for (let i = 0; i < a.length; i++) t += (a[i] - b[i]) ** 2; return Math.sqrt(t / a.length); };
export const SAME_VIEW = 38;
export function groupByView(sigs: (number[] | null)[]): number[] {
  const g = sigs.map((_, i) => i);
  const find = (i: number): number => (g[i] === i ? i : (g[i] = find(g[i])));
  for (let i = 0; i < sigs.length; i++) for (let j = i + 1; j < sigs.length; j++) { const a = sigs[i], b = sigs[j]; if (a && b && sigDist(a, b) < SAME_VIEW) g[find(j)] = find(i); }
  const ids = new Map<number, number>(); return sigs.map((_, i) => { const r = find(i); if (!ids.has(r)) ids.set(r, ids.size); return ids.get(r)!; });
}
const img = (id: string, url: string) => ({ id, component: { Image: { url: { literalString: url }, usageHint: 'mediumFeature', fit: 'cover' } } });

export function RoomExplorer({ photos }: { photos: RoomPhoto[] }) {
  const host = useRef<A2Handle>(null);
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [via, setVia] = useState('');
  const rooms = Array.from(new Set(photos.map((p) => p.room).filter((r): r is string => !!r && r !== 'other')));
  const caption = (p: RoomPhoto, i: number, n: number, vg?: number, vn?: number) => `${ROOM_LABEL[p.room || 'other']}, photo ${i + 1} of ${n}${vn && vn > 1 ? `, visual group ${String.fromCharCode(65 + (vg || 0))} of ${vn}` : ''}. Real photo uploaded by the agent (${SRC[p.room_src || 'unsorted']}${p.room_conf && p.room_conf < 1 ? ', ' + Math.round(p.room_conf * 100) + '% sure' : ''}).`;
  const show = (title: string, intro: string, items: { p: RoomPhoto; i: number; n: number; vg?: number; vn?: number }[]) => {
    const ids = ['t', 'in', ...items.flatMap((_, k) => [`im${k}`, `ca${k}`]), 'note', 'clrB'];
    const c = [Col('root', ids), T('t', title, 'h4'), T('in', intro),
      ...items.flatMap(({ p, i, n, vg, vn }, k) => [img(`im${k}`, `/api/public/photo?id=${p.id}`), T(`ca${k}`, caption(p, i, n, vg, vn))]),
      T('note', items.some((x) => x.vn && x.vn > 1) ? 'Visual groups are based on thumbnail similarity, not measured camera positions. A group is not proof of a different corner or viewpoint. One photo cannot reveal a new corner. Nothing here is generated.' : 'One photo cannot show a new corner, so you only see angles the agent actually shot. Nothing here is generated.'), T('clrL', 'Clear'), Btn('clrB', 'clrL', 'clear', false)];
    host.current?.reset(); host.current?.apply([comps(S, c), begin(S, 'root')]);
  };
  const forRoom = async (r: string) => { const l = photos.filter((p) => p.room === r); const sg = l.length > 1 ? groupByView(await Promise.all(l.map((p) => sigOf(`/api/public/photo?id=${p.id}`)))) : l.map(() => 0); const vn = new Set(sg).size; const o = l.map((p, i) => ({ p, i, n: l.length, vg: sg[i], vn })); return o.sort((a, b) => (a.vg ?? 0) - (b.vg ?? 0) || a.i - b.i); };
  const run = async (t: string) => {
    t = t.trim(); if (!t || busy) return; setBusy(true); setVia('');
    try {
      if (/^(clear|reset)/i.test(t)) { host.current?.reset(); return; }
      if (/all rooms|every room|whole (house|home|place)|tour|overview/i.test(t)) {
        const items = (await Promise.all(rooms.map(async (r) => (await forRoom(r))[0]))).filter(Boolean);
        if (!items.length) show('No sorted rooms yet', 'The agent has photos but they are not sorted into rooms yet.', []); else show(`All rooms (${items.length})`, 'One real photo per room. Ask for a room to see every angle the agent shot.', items);
        setVia('rules'); return;
      }
      const a = await api('/public/mapcmd', 'POST', { text: t }); setVia(a.via || '');
      if (a.ok && (a.action === 'showRoomPhotos' || a.action === 'compareRooms')) {
        const items = await forRoom(a.room);
        if (!items.length) { show(`No ${ROOM_LABEL[a.room].toLowerCase()} photos`, `The agent has not uploaded a photo that was sorted as ${ROOM_LABEL[a.room].toLowerCase()}. Available: ${rooms.map((r) => ROOM_LABEL[r]).join(', ') || 'none'}.`, []); return; }
        if (a.action === 'compareRooms') show(`Comparing ${ROOM_LABEL[a.room].toLowerCase()} photos`, items.length < 2 ? `Only one ${ROOM_LABEL[a.room].toLowerCase()} photo exists, so there is nothing to compare yet.` : `${items.length} real photos, one under the other.`, items);
        else show(`${ROOM_LABEL[a.room]}: ${items.length} photo${items.length > 1 ? 's' : ''}`, items.length > 1 ? 'These are the photos the agent uploaded for this room. They may show different views, but their camera positions have not been verified.' : 'The agent uploaded one photo of this room. It cannot reveal views the agent did not photograph.', items);
      } else if (a.ok) show('That is a map command', ['Use the map box above for places, routes and prices.'].join(' '), []);
      else show('Try one of these', `Ask for a room: ${rooms.map((r) => ROOM_LABEL[r].toLowerCase()).join(', ') || 'no rooms sorted yet'}.`, []);
    } catch { show('That did not work', 'Please try again in a moment.', []); } finally { setBusy(false); }
  };
  if (!photos.length) return null;
  return (
    <section aria-label="Explore the rooms" className="flex flex-col gap-2" data-testid="room-explorer">
      <div className="px-1"><p className="text-[11px] tracking-[0.14em] font-semibold text-[#8A6D33]">INSIDE THE HOME</p><h2 className="text-[21px] font-bold tracking-tight">Explore the rooms</h2></div>
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(text); }}>
        <input data-testid="room-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Try: show me the kitchen" maxLength={200} className="flex-1 min-w-0 h-12 px-4 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.08)] text-[15px] text-[#1D1D1F] outline-none focus:ring-4 focus:ring-[#355241]/15" />
        <button type="submit" data-testid="room-go" disabled={busy} className="h-12 px-5 rounded-full bg-[#355241] text-white text-[14px] font-semibold disabled:opacity-50">Show</button>
      </form>
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">{CHIPS.map((c) => <button key={c} type="button" data-testid="room-chip" onClick={() => { setText(c); run(c); }} className="shrink-0 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.1)] text-[#1D1D1F] text-[12.5px] font-medium px-3.5 py-2">{c}</button>)}</div>
      {busy && <p className="px-1 text-[12.5px] text-[#6E6E73]">Working on it...</p>}
      {via && <p className="px-1 text-[10.5px] text-[#86868B]" data-testid="room-via">{via === 'ai' ? 'Command read by a free AI model (Cloudflare Workers AI). It can only pick from fixed actions.' : 'Command read by the built-in rule parser.'}</p>}
      <div data-testid="room-panel" className="a2ui-host"><A2Host ref={host} surfaceId={S} onAction={(n) => { if (n === 'clear') host.current?.reset(); }} /></div>
    </section>
  );
}
