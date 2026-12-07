import React, { useCallback, useEffect, useState } from 'react';
import { Plus, LogOut, Copy, ArrowLeft, Trash2 } from 'lucide-react';
import { api, resizePhoto } from './api';
import { isDemo } from './demo';
import { estimateDepthPng } from './depth';
const DepthView = React.lazy(() => import('./DepthView'));
import { TourStudio } from '../components/TourStudio';
import { computeIntent, buildAgentSummary } from '../intentScore';
import type { TrackedEvent } from '../analytics';

type L = { id: string; slug: string; title: string; suburb: string; city: string; price: string; beds: number; baths: number; size: number; lat: number | null; lng: number | null; description: string; whatsapp: string; published: boolean };
type P = { id: string; name: string; position: number; has3d?: number };
const SITE = typeof window !== 'undefined' ? window.location.origin : '';
const field = 'w-full h-12 px-3 rounded-xl bg-[#0f1a14] border border-[#355241] text-[16px] text-[#EFE9DB] placeholder:text-[#7f8f85] outline-none focus:border-[#C8AE82]';
const btn = 'min-h-[48px] px-4 rounded-xl font-semibold text-sm';
const gold = `${btn} bg-[#C8AE82] text-[#0b0f0d] disabled:opacity-40`;
const ghost = `${btn} border border-[#355241] text-[#EFE9DB]`;
const TIER: Record<string, string> = { hot: 'bg-[#FBF0D1] text-[#6B4E0C] border-[#C4A052]', warm: 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]', cold: 'bg-[#E6EAE7] text-[#3E4641] border-[#C5CCC7]' };

function Auth({ onDone }: { onDone: (u: { name: string; email: string }) => void }) {
  const [mode, setMode] = useState<'signup' | 'login' | 'reset'>('signup');
  const [f, setF] = useState({ name: '', email: '', password: '', code: '' });
  const [rec, setRec] = useState<{ code: string; user: { name: string; email: string } } | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const r = await api(`/auth/${mode}`, 'POST', f); if (r.recoveryCode) setRec({ code: r.recoveryCode, user: r.user }); else onDone(r.user); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  if (rec) return (
    <div className="p-4 max-w-sm mx-auto space-y-3 pt-10">
      <h1 className="text-2xl font-semibold">Save your recovery code</h1>
      <p className="text-[13px] text-[#9aa89f]">If you forget your password, this code is the only way back in (we do not send emails yet). It is shown once.</p>
      <div data-testid="recovery-code" className="p-4 rounded-xl border border-[#C8AE82] text-center text-xl tracking-widest font-mono">{rec.code}</div>
      <button className={`${gold} w-full`} onClick={() => onDone(rec.user)}>I saved it, continue</button>
    </div>);
  return (
    <form onSubmit={go} className="p-4 max-w-sm mx-auto space-y-3">
      <p className="text-[11px] tracking-widest text-[#C8AE82] font-semibold pt-6">NAHALABS · PROPERTY VISION</p>
      <h1 className="text-2xl font-semibold">{mode === 'signup' ? 'Create your agent account' : mode === 'reset' ? 'Reset your password' : 'Agent login'}</h1>
      <p className="text-[13px] text-[#9aa89f]">Turn listing photos into a map, a photo tour and a video, then share one link with buyers.</p>
      <div className="rounded-xl border border-[#355241] p-3 text-[12.5px] text-[#c9d3cc] space-y-1" data-testid="living-interface-pitch"><p className="font-semibold text-[#C8AE82]">Living Interface</p><p>Every buyer page also gets neighbourhood information, a saved shortlist and six AI employees: PropertyBot, ValuationBot, FinanceBot, LocationBot, ViewingBot and SalesBot.</p><p>Sold to estate agencies, property developers and property portals. For a team or portal rollout, email <a className="underline" href="mailto:ai-solutions@nahalabs.co.za">ai-solutions@nahalabs.co.za</a>.</p></div>
      {mode === 'signup' && <input className={field} placeholder="Your name" aria-label="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" />}
      <input className={field} placeholder="Email" aria-label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" />
      {mode === 'reset' && <input className={field} placeholder="Recovery code (XXXX-XXXX-XX)" aria-label="Recovery code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} autoComplete="off" />}
      <input className={field} placeholder={mode === 'reset' ? 'New password (8+ characters)' : 'Password (8+ characters)'} aria-label="Password" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
      {err && <p role="alert" className="text-[13px] text-[#f0c9b0]">{err}</p>}
      <button className={`${gold} w-full`} disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Sign up' : mode === 'reset' ? 'Reset password' : 'Log in'}</button>
      <button type="button" className="w-full min-h-[44px] text-[13px] text-[#C8AE82] underline" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setErr(''); }}>{mode === 'signup' ? 'I already have an account' : 'Create an account'}</button>
      {mode === 'login' && <button type="button" className="w-full min-h-[44px] text-[13px] text-[#C8AE82] underline" onClick={() => { setMode('reset'); setErr(''); }}>Forgot password? Use recovery code</button>}
      <p className="text-[11px] text-[#7f8f85]">Email verification is not built yet. Accounts created before 7 Dec 05:55 have no recovery code.</p>
    </form>
  );
}

function Editor({ id, onBack }: { id: string; onBack: () => void }) {
  const [l, setL] = useState<L | null>(null);
  const [photos, setPhotos] = useState<P[]>([]);
  const [tab, setTab] = useState<'details' | 'photos' | 'tour' | 'share' | 'leads'>('details');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [studio, setStudio] = useState(false);
  const [prev, setPrev] = useState<string | null>(null);
  const suggest = async (pid: string) => {
    setBusy(true);
    try {
      const r = await api(`/photos/${pid}/detect`, 'POST');
      const o: string[] = r.objects || [];
      const has = (...k: string[]) => k.some((x) => o.includes(x));
      const name = has('bed') ? 'Bedroom' : has('toilet', 'sink') && !has('oven', 'refrigerator') ? 'Bathroom' : has('oven', 'refrigerator', 'microwave') ? 'Kitchen' : has('couch', 'tv') ? 'Living room' : has('dining table') ? 'Dining room' : '';
      setMsg(name ? `AI saw: ${o.join(', ')}. Suggested name: ${name}.` : `AI saw: ${o.join(', ') || 'nothing clear'}. No room name suggested.`);
      if (name) { await api(`/photos/${pid}`, 'PUT', { name }); await load(); }
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const make3d = async (ids: string[]) => {
    setBusy(true);
    try {
      for (const pid of ids) {
        const png = await estimateDepthPng(`/api/photos/${pid}`, setMsg);
        await api(`/photos/${pid}/depth`, 'PUT', { data: png });
      }
      await load(); setMsg('3D depth ready. Buyers see a "Look around in 3D" button on those photos once published.');
    } catch (e: any) { setMsg('3D failed: ' + (e.message || 'unknown')); } finally { setBusy(false); }
  };
  const load = useCallback(async () => { const r = await api(`/listings/${id}`); setL(r.listing); setPhotos(r.photos); }, [id]);
  useEffect(() => { load(); }, [load]);
  if (!l) return <p className="p-4">Loading…</p>;
  const set = (k: keyof L, v: any) => setL({ ...l, [k]: v });
  const save = async (pub?: boolean) => {
    setBusy(true); setMsg('');
    try { await api(`/listings/${id}`, 'PUT', { ...l, published: pub ?? l.published }); if (pub !== undefined) set('published', pub); setMsg('Saved.'); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const findOnMap = async () => {
    setMsg('Searching…');
    const tries = [[l.title, l.suburb, l.city], [l.suburb, l.city], [l.city]].map((x) => x.filter(Boolean).join(', ')).filter((x, i, a) => x && a.indexOf(x) === i);
    try {
      let hit: any = null; let used = '';
      for (const q of tries) {
        const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=za&q=' + encodeURIComponent(q));
        const j = await r.json(); if (j[0]) { hit = j[0]; used = q; break; }
      }
      if (!hit) { setMsg('Not found in South Africa. Put the street address in the title, or fill suburb and city.'); return; }
      setL({ ...l, lat: Number(hit.lat), lng: Number(hit.lon) }); setMsg(`Found "${used}": ${String(hit.display_name).slice(0, 70)}. Save to keep it. The buyer map snaps the pin to the nearest building.`);
    } catch { setMsg('Place lookup is busy. Try again.'); }
  };
  const upload = async (files: FileList | null) => {
    if (!files) return; setBusy(true); setMsg('');
    try {
      for (const f of [...files].slice(0, 12)) {
        const { data, mime } = await resizePhoto(f);
        await api(`/listings/${id}/photos`, 'POST', { name: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 40), mime, data });
      }
      await load(); setMsg('Photos uploaded.');
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const link = `${SITE}/?l=${l.slug}`;
  const tabs: [typeof tab, string][] = [['details', 'Details'], ['photos', `Photos (${photos.length})`], ['tour', 'Tour'], ['share', 'Share'], ['leads', 'Leads']];
  return (
    <div className="p-3 max-w-xl mx-auto space-y-3">
      <button type="button" onClick={onBack} className="min-h-[44px] inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="w-4 h-4" />All listings</button>
      <h1 className="text-lg font-semibold">{l.title} {l.published ? <span className="text-[11px] text-[#9fd8a8] border border-[#355241] rounded px-1.5">LIVE</span> : <span className="text-[11px] text-[#C8AE82] border border-[#355241] rounded px-1.5">DRAFT</span>}</h1>
      <div className="flex gap-1.5 overflow-x-auto" role="tablist">{tabs.map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`shrink-0 min-h-[44px] px-3.5 rounded-full text-[13px] border ${tab === k ? 'bg-[#355241] border-[#C8AE82]' : 'border-[#355241]'}`}>{n}</button>)}</div>
      {msg && <p role="status" className="text-[13px] text-[#C8AE82]">{msg}</p>}

      {tab === 'details' && (
        <div className="space-y-2">
          <input className={field} aria-label="Title" placeholder="Title, e.g. 3 bed house in Rosebank" value={l.title} onChange={(e) => set('title', e.target.value)} />
          <div className="grid grid-cols-2 gap-2"><input className={field} aria-label="Suburb" placeholder="Suburb" value={l.suburb || ''} onChange={(e) => set('suburb', e.target.value)} /><input className={field} aria-label="City" placeholder="City" value={l.city || ''} onChange={(e) => set('city', e.target.value)} /></div>
          <input className={field} aria-label="Price" placeholder="Price, e.g. R 2 450 000" value={l.price || ''} onChange={(e) => set('price', e.target.value)} />
          <div className="grid grid-cols-3 gap-2"><input className={field} aria-label="Beds" placeholder="Beds" inputMode="numeric" value={l.beds ?? ''} onChange={(e) => set('beds', e.target.value)} /><input className={field} aria-label="Baths" placeholder="Baths" inputMode="numeric" value={l.baths ?? ''} onChange={(e) => set('baths', e.target.value)} /><input className={field} aria-label="Size m2" placeholder="m²" inputMode="numeric" value={l.size ?? ''} onChange={(e) => set('size', e.target.value)} /></div>
          <textarea className={`${field} h-28 py-2`} aria-label="Description" placeholder="Description" value={l.description || ''} onChange={(e) => set('description', e.target.value)} />
          <input className={field} aria-label="WhatsApp number" placeholder="Your WhatsApp number, e.g. 27821234567" inputMode="tel" value={l.whatsapp || ''} onChange={(e) => set('whatsapp', e.target.value.replace(/[^\d]/g, ''))} />
          <p className="text-[11px] text-[#9aa89f]">Buyers tap a WhatsApp link that opens a chat with this number (free click-to-chat). No WhatsApp Business API is used.</p>
          <div className="flex items-center gap-2"><button type="button" className={ghost} onClick={findOnMap}>Find on map</button><span className="text-[12px] text-[#9aa89f]">{l.lat != null ? `${l.lat.toFixed(5)}, ${l.lng?.toFixed(5)}` : 'No map location yet'}</span></div>
          <button type="button" className={`${gold} w-full`} disabled={busy} onClick={() => save()}>Save details</button>
        </div>
      )}

      {tab === 'photos' && (
        <div className="space-y-2">
          <label className="flex items-center justify-center min-h-[56px] rounded-xl border border-dashed border-[#C8AE82] text-sm font-medium cursor-pointer">Add room photos (max 12, resized on your phone)<input type="file" accept="image/*" multiple className="hidden" data-testid="photo-input" onChange={(e) => upload(e.target.files)} /></label>
          <p className="text-[11px] text-[#9aa89f]">Photos are private until you publish the listing. Name each room: the name appears on the buyer tour.</p>
          {photos.some((p) => !p.has3d) && <button type="button" data-testid="make3d-all" className={`${ghost} w-full`} disabled={busy} onClick={() => make3d(photos.filter((p) => !p.has3d).map((p) => p.id))}>Make 3D for all photos (runs on this device, free)</button>}
          {photos.map((p) => (
            <div key={p.id} className="flex items-center gap-2">
              <img src={`/api/photos/${p.id}`} alt="" className="w-16 h-12 object-cover rounded-lg" />
              <input className={`${field} !h-11`} aria-label="Room name" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && api(`/photos/${p.id}`, 'PUT', { name: e.target.value })} />
              <button type="button" aria-label="Suggest room name" disabled={busy} onClick={() => suggest(p.id)} className="shrink-0 min-h-[44px] px-2 rounded-lg border border-[#355241] text-[12px]">Name</button>
              <button type="button" data-testid={`make3d-${p.id}`} disabled={busy} onClick={() => (p.has3d ? setPrev(p.id) : make3d([p.id]))} className="shrink-0 min-h-[44px] px-2 rounded-lg border border-[#C8AE82] text-[12px]">{p.has3d ? 'View 3D' : 'Make 3D'}</button>
              <button type="button" aria-label="Delete photo" className="w-11 h-11" onClick={async () => { await api(`/photos/${p.id}`, 'DELETE'); load(); }}><Trash2 className="w-4 h-4 mx-auto" /></button>
            </div>))}
        </div>
      )}

      {tab === 'tour' && (
        <div className="space-y-2 text-[13px]">
          <p><b>Photo tour (live on your buyer link):</b> animated pan and zoom over your room photos with room names. Simulated camera, labelled as such. Built from the Photos tab automatically.</p>
          <p><b>Video:</b> make a downloadable MP4 with captions and NahaLabs branding to post on WhatsApp or social.</p>
          <button type="button" className={`${gold} w-full`} disabled={photos.length === 0} onClick={() => setStudio(true)}>{photos.length ? 'Create cinematic video' : 'Add photos first'}</button>
          <p className="p-3 rounded-xl bg-[#2a1a14] border border-[#7a3e1d] text-[#f0c9b0] text-[12px]">Look-around 3D: use Make 3D on the Photos tab. An AI model estimates depth from each photo on your own device. It is an effect, not a true 3D reconstruction or walkthrough.</p>
          <p className="text-[12px] text-[#9aa89f]">The map on your buyer link is real: satellite and 3D buildings from open data, with the pin snapped to the building.</p>
        </div>
      )}

      {tab === 'share' && (
        <div className="space-y-2">
          {!l.published ? <p className="text-[13px]">Not published. Buyers cannot open the link yet.</p> : <p className="text-[13px] text-[#9fd8a8]">Published. Anyone with this link can see the listing.</p>}
          <div className="p-3 rounded-xl border border-[#355241] text-[13px] break-all" data-testid="share-link">{link}</div>
          <button type="button" className={`${ghost} w-full inline-flex items-center justify-center gap-2`} onClick={() => { navigator.clipboard?.writeText(link); setMsg('Link copied.'); }}><Copy className="w-4 h-4" />Copy buyer link</button>
          <a className={`${ghost} w-full flex items-center justify-center`} href={link} target="_blank" rel="noreferrer">Open buyer page</a>
          {l.published ? <button type="button" className={`${ghost} w-full`} onClick={() => save(false)}>Unpublish</button> : <button type="button" className={`${gold} w-full`} disabled={busy || !l.lat} onClick={() => save(true)}>{l.lat ? 'Publish listing' : 'Set map location first (Details > Find on map)'}</button>}
        </div>
      )}

      {tab === 'leads' && <Leads id={id} wa={l.whatsapp} />}
      {prev && <div className="fixed inset-0 z-[90] bg-black"><React.Suspense fallback={null}><DepthView photoUrl={`/api/photos/${prev}`} depthUrl={`/api/photos/${prev}/depth`} /></React.Suspense><button type="button" onClick={() => setPrev(null)} className="absolute top-3 right-3 min-h-[44px] px-4 rounded-full bg-black/70 border border-[#C8AE82] text-sm">Close</button><p className="absolute bottom-3 left-3 right-3 text-[11px] text-[#C8AE82]">Depth estimated from one photo by AI. Drag to look. Not a true 3D reconstruction.</p></div>}
      {studio && <TourStudio title={`${l.title}${l.suburb ? ', ' + l.suburb : ''}`} onClose={() => setStudio(false)} initialRooms={photos.map((p) => ({ url: `/api/photos/${p.id}`, name: p.name }))} />}
    </div>
  );
}

function Leads({ id, wa }: { id: string; wa: string }) {
  const [d, setD] = useState<{ events: TrackedEvent[]; leads: any[] } | null>(null);
  useEffect(() => { api(`/listings/${id}/leads`).then(setD).catch(() => setD({ events: [], leads: [] })); }, [id]);
  if (!d) return <p>Loading…</p>;
  const by: Record<string, TrackedEvent[]> = {};
  for (const e of d.events) (by[e.sid] ||= []).push(e);
  const rows = Object.entries(by).map(([sid, evs]) => { evs.sort((a, b) => a.ts - b.ts); return { sid, evs, intent: computeIntent(evs, evs[evs.length - 1].ts), last: evs[evs.length - 1].ts, lead: d.leads.find((x) => x.sid === sid) }; }).sort((a, b) => b.last - a.last);
  const cnt = (t: string) => rows.filter((r) => r.intent.tier === t).length;
  return (
    <div className="space-y-2" data-testid="leads">
      <div className="grid grid-cols-3 gap-2 text-center text-[12px]">{['hot', 'warm', 'cold'].map((t) => <div key={t} className={`rounded-xl border p-2 ${TIER[t]}`}><div className="text-xl font-bold">{cnt(t)}</div>{t.toUpperCase()}</div>)}</div>
      <p className="text-[11px] text-[#9aa89f]">Sessions are anonymous. Name and phone appear only when a buyer ticked the consent line and sent their details.</p>
      {rows.length === 0 && <p className="text-[13px]">No buyer visits yet. Publish the listing and share the link.</p>}
      {rows.map((r) => (
        <div key={r.sid} className="rounded-xl border border-[#355241] p-3">
          <div className="flex justify-between items-center"><span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase ${TIER[r.intent.tier]}`}>{r.intent.tier} · {r.intent.score}/100</span><span className="text-[11px] text-[#9aa89f]">{new Date(r.last).toLocaleString('en-ZA', { hour12: false })}</span></div>
          <p className="text-[12px] mt-2">{buildAgentSummary(r.intent, 'listing')}</p>
          {r.lead ? <p className="text-[13px] mt-2 text-[#9fd8a8]">Consented contact: {r.lead.name || 'no name'} {r.lead.phone ? <a className="underline" href={`https://wa.me/${String(r.lead.phone).replace(/\D/g, '')}`}>{r.lead.phone}</a> : ''}</p> : <p className="text-[11px] mt-2 text-[#7f8f85]">No contact details shared.</p>}
        </div>))}
    </div>
  );
}

export function AgentApp() {
  const [user, setUser] = useState<{ name: string; email: string } | null | undefined>(undefined);
  const [ls, setLs] = useState<L[]>([]); const [open, setOpen] = useState<string | null>(null); const [err, setErr] = useState('');
  const refresh = useCallback(async () => { try { const r = await api('/listings'); setLs(r.listings); } catch (e: any) { setErr(e.message); } }, []);
  useEffect(() => { api('/me').then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);
  useEffect(() => { if (user) refresh(); }, [user, refresh]);
  const create = async () => { setErr(''); try { const r = await api('/listings', 'POST', { title: 'New listing' }); await refresh(); setOpen(r.id); } catch (e: any) { setErr(e.message); } };
  const logout = async () => { await api('/auth/logout', 'POST'); setUser(null); setOpen(null); setLs([]); };
  return (
    <div className="min-h-screen bg-[#0b0f0d] text-[#EFE9DB]">
      {isDemo() && <div data-testid="demo-banner" className="px-4 py-2 bg-[#C8AE82] text-[#0b0f0d] text-[12.5px] font-semibold text-center">DEMO with sample data. Nothing you do here is saved or sent. <a className="underline" href="?view=agent">Create a real account</a></div>}
      {user === undefined && <p className="p-6">Loading…</p>}
      {user === null && <Auth onDone={setUser} />}
      {user && (
        <>
          <header className="px-4 py-3 bg-[#0f1a14] border-b border-[#355241] flex items-center justify-between">
            <div><p className="text-[11px] tracking-widest text-[#C8AE82] font-semibold">PROPERTY VISION</p><p className="text-sm">{user.name}</p></div>
            <button type="button" onClick={logout} aria-label="Log out" className="min-h-[44px] px-3 inline-flex items-center gap-1.5 text-sm"><LogOut className="w-4 h-4" />Log out</button>
          </header>
          {open ? <Editor id={open} onBack={() => { setOpen(null); refresh(); }} /> : (
            <main className="p-3 max-w-xl mx-auto space-y-3">
              <div className="flex items-center justify-between"><h1 className="text-lg font-semibold">Your listings</h1><button type="button" className={`${gold} inline-flex items-center gap-1.5`} onClick={create}><Plus className="w-4 h-4" />New listing</button></div>
              <div className="rounded-xl border border-[#355241] p-3 text-[12.5px] space-y-1.5" data-testid="living-interface-agent">
                <p className="font-semibold text-[#C8AE82]">Living Interface on every buyer page</p>
                <p className="text-[#c9d3cc]">Each published listing gives buyers neighbourhood information, a saved shortlist and six AI employees:</p>
                <ul className="text-[#c9d3cc] space-y-0.5"><li>PropertyBot finds matching properties</li><li>ValuationBot gives a valuation estimate</li><li>FinanceBot calculates affordability</li><li>LocationBot analyses the neighbourhood</li><li>ViewingBot coordinates viewings, by WhatsApp to you</li><li>SalesBot qualifies enquiries and sends consented leads to your Leads tab</li></ul>
                <p className="text-[#9aa89f]">Open a listing, publish it, and share its buyer link.</p>
              </div>
              {err && <p role="alert" className="text-[13px] text-[#f0c9b0]">{err}</p>}
              {ls.length === 0 && <p className="text-[13px] text-[#9aa89f]">No listings yet. Create one, add photos, set the map location, publish, then share the link with buyers.</p>}
              {ls.map((x) => <button key={x.id} type="button" onClick={() => setOpen(x.id)} className="w-full text-left rounded-xl border border-[#355241] p-3 min-h-[64px]"><div className="font-medium">{x.title}</div><div className="text-[12px] text-[#9aa89f]">{[x.suburb, x.city].filter(Boolean).join(', ') || 'No location yet'} · {x.published ? 'LIVE' : 'DRAFT'}</div></button>)}
            </main>
          )}
        </>
      )}
    </div>
  );
}
export default AgentApp;
