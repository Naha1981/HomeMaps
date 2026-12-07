import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus, LogOut, Copy, ArrowLeft, Trash2, Home, Eye, Users, ChevronRight,
  LayoutDashboard, FileText, ChartNoAxesCombined, MapPin, ImagePlus, Sparkles,
  CheckCircle2, ArrowUpRight, Search, Sun, Building2, MessageSquareText,
} from 'lucide-react';
import { ThemeToggle } from './ThemeProvider';
import { BOT_META } from './LivingInterface';
import { PinMap } from './PinMap';
import { STATUS, SAMPLE_PINS, asStatus, PinListing, PinStatus } from './samplePins';
import { api, resizePhoto } from './api';
import { isDemo, photoSrc } from './demo';
import { estimateDepthPng } from './depth';
const DepthView = React.lazy(() => import('./DepthView'));
import { TourStudio } from '../components/TourStudio';
import { computeIntent, buildAgentSummary } from '../intentScore';
import type { TrackedEvent } from '../analytics';

type L = { status?: PinStatus; id: string; slug: string; title: string; suburb: string; city: string; price: string; beds: number; baths: number; size: number; lat: number | null; lng: number | null; description: string; whatsapp: string; published: boolean; cover?: string | null; coverUrl?: string; leads?: number; visitors?: number };
type P = { id: string; name: string; position: number; has3d?: number; room?: string | null; room_conf?: number | null; room_src?: string | null };
const ROOM_OPTS: [string, string][] = [['living_room', 'Living room'], ['kitchen', 'Kitchen'], ['bedroom', 'Bedroom'], ['bathroom', 'Bathroom'], ['dining_room', 'Dining room'], ['outdoor', 'Outdoor'], ['other', 'Other']];
const SITE = typeof window !== 'undefined' ? window.location.origin : '';
const field = 'w-full h-12 px-3.5 rounded-xl bg-white border border-black/10 text-[16px] text-[#1D1D1F] placeholder:text-[#86868B] outline-none focus:border-[#355241] focus:ring-4 focus:ring-[#355241]/10';
const btn = 'min-h-[48px] px-5 rounded-full font-semibold text-[15px] transition active:scale-[0.98]';
const gold = `${btn} bg-[#355241] text-white shadow-[0_6px_16px_rgba(53,82,65,0.28)] disabled:opacity-40`;
const ghost = `${btn} bg-white text-[#1D1D1F] shadow-[0_1px_8px_rgba(0,0,0,0.08)]`;
const TIER: Record<string, string> = { hot: 'bg-[#FDECD0] text-[#8A4B00] border-transparent', warm: 'bg-[#FFF4CC] text-[#7A5B00] border-transparent', cold: 'bg-[#ECEFEE] text-[#4B544F] border-transparent' };

function Auth({ onDone }: { onDone: (u: { name: string; email: string }) => void }) {
  const [mode, setMode] = useState<'signup' | 'login' | 'reset'>('signup');
  const [f, setF] = useState({ name: '', email: '', password: '', code: '' });
  const [rec, setRec] = useState<{ code: string; user: { name: string; email: string } } | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api(`/auth/${mode}`, 'POST', f);
      if (r.recoveryCode) setRec({ code: r.recoveryCode, user: r.user });
      else onDone(r.user);
    } catch (x: any) { setErr(x.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="pv-auth-layout">
      <aside className="pv-auth-story">
        <div className="pv-auth-brand">
          <div className="pv-auth-brand-mark">PV</div>
          <div><div className="pv-auth-brand-name">Property Vision</div><div className="pv-auth-brand-sub">A NahaLabs product</div></div>
        </div>
        <div className="pv-auth-copy">
          <h1>Make every property easier to understand — and easier to enquire about.</h1>
          <p>Give buyers more than a listing page. Give them an interactive way to explore the home, understand the location and ask better questions.</p>
          <div className="pv-auth-feature">
            <MapPin />
            <div><strong>Location that buyers can explore</strong><span>Interactive maps, nearby places and routes around each published property.</span></div>
          </div>
          <div className="pv-auth-feature">
            <ImagePlus />
            <div><strong>Room photos that tell a clearer story</strong><span>Organise real uploaded photos, create a cinematic tour and offer a depth-based look-around effect.</span></div>
          </div>
          <div className="pv-auth-feature">
            <MessageSquareText />
            <div><strong>Helpful assistants on the buyer page</strong><span>Six focused assistants for property questions, finance, location, valuation and viewing requests.</span></div>
          </div>
        </div>
        <div className="pv-auth-foot">PROPERTY VISION · INTELLIGENT PROPERTY EXPERIENCE</div>
      </aside>
      <main className="pv-auth-form-side">
        <div className="pv-auth-top"><ThemeToggle /></div>
        <section className="pv-auth-card">
          {rec ? (
            <>
              <h2>Keep your recovery code safe.</h2>
              <p>This code is shown once. Store it somewhere safe; it is currently the only way to reset a forgotten password.</p>
              <div data-testid="recovery-code" className="my-6 rounded-xl border border-[var(--pv-gold)] bg-[var(--pv-surface-soft)] px-4 py-5 text-center text-xl tracking-[.22em] font-mono">{rec.code}</div>
              <button className="pv-auth-submit" type="button" onClick={() => onDone(rec.user)}>I saved it — continue</button>
            </>
          ) : (
            <>
              <h2>{mode === 'signup' ? 'Create your agent account' : mode === 'reset' ? 'Reset your password' : 'Welcome back'}</h2>
              <p>{mode === 'signup' ? 'Set up your workspace and publish your first interactive property experience.' : mode === 'reset' ? 'Enter your email, recovery code and a new password.' : 'Sign in to manage your listings and understand buyer activity.'}</p>
              <form onSubmit={go} className="pv-auth-form">
                {mode === 'signup' && (
                  <label className="grid gap-1.5 text-[11px] font-bold text-[var(--pv-text)]">
                    Your name
                    <input className="pv-auth-field" placeholder="e.g. Thandi Mokoena" aria-label="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" required />
                  </label>
                )}
                <label className="grid gap-1.5 text-[11px] font-bold text-[var(--pv-text)]">
                  Work email
                  <input className="pv-auth-field" placeholder="you@agency.co.za" aria-label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" required />
                </label>
                {mode === 'reset' && (
                  <label className="grid gap-1.5 text-[11px] font-bold text-[var(--pv-text)]">
                    Recovery code
                    <input className="pv-auth-field" placeholder="XXXX-XXXX-XX" aria-label="Recovery code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} autoComplete="off" required />
                  </label>
                )}
                <label className="grid gap-1.5 text-[11px] font-bold text-[var(--pv-text)]">
                  {mode === 'reset' ? 'New password' : 'Password'}
                  <input className="pv-auth-field" placeholder="At least 8 characters" aria-label="Password" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required />
                </label>
                {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-[11px] text-red-700">{err}</p>}
                <button className="pv-auth-submit mt-1" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Reset password' : 'Sign in'}</button>
              </form>
              <div className="pv-auth-switch">
                {mode === 'signup' ? <>Already have an account? <button type="button" onClick={() => { setMode('login'); setErr(''); }}>Sign in</button></> :
                  mode === 'login' ? <>New to Property Vision? <button type="button" onClick={() => { setMode('signup'); setErr(''); }}>Create an account</button></> :
                  <>Remembered your password? <button type="button" onClick={() => { setMode('login'); setErr(''); }}>Back to sign in</button></>}
              </div>
              {mode === 'login' && <button type="button" className="mt-4 w-full text-center text-[10px] font-semibold text-[var(--pv-muted)] underline underline-offset-4" onClick={() => { setMode('reset'); setErr(''); }}>Use recovery code to reset password</button>}
              <div className="pv-auth-note">Account recovery currently uses a one-time recovery code. Email verification and team-member accounts are not yet enabled. For agency or portal deployments, contact <a className="font-bold underline underline-offset-2" href="mailto:ai-solutions@nahalabs.co.za">NahaLabs</a>.</div>
            </>
          )}
        </section>
      </main>
    </div>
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
    <div className="pv-editor space-y-4" data-testid="listing-editor">
      <button type="button" onClick={onBack} className="min-h-[44px] inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="w-4 h-4" />All listings</button>
      <h1 className="text-lg font-semibold">{l.title} {l.published ? <span className="text-[10.5px] font-semibold rounded-full px-2 py-0.5 bg-[#E4F3E8] text-[#1E7B3A] align-middle">LIVE</span> : <span className="text-[10.5px] font-semibold rounded-full px-2 py-0.5 bg-[#EEE] text-[#6E6E73] align-middle">DRAFT</span>}</h1>
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">{tabs.map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`shrink-0 min-h-[44px] px-3.5 rounded-full text-[13.5px] font-medium transition ${tab === k ? 'bg-[#355241] text-white shadow-[0_4px_12px_rgba(53,82,65,0.3)]' : 'bg-white text-[#1D1D1F] shadow-[0_1px_6px_rgba(0,0,0,0.08)]'}`}>{n}</button>)}</div>
      {msg && <p role="status" className="text-[13px] text-[#8A6D33]">{msg}</p>}

      {tab === 'details' && (
        <div className="space-y-2">
          <input className={field} aria-label="Title" placeholder="Title, e.g. 3 bed house in Rosebank" value={l.title} onChange={(e) => set('title', e.target.value)} />
          <div className="grid grid-cols-2 gap-2"><input className={field} aria-label="Suburb" placeholder="Suburb" value={l.suburb || ''} onChange={(e) => set('suburb', e.target.value)} /><input className={field} aria-label="City" placeholder="City" value={l.city || ''} onChange={(e) => set('city', e.target.value)} /></div>
          <input className={field} aria-label="Price" placeholder="Price, e.g. R 2 450 000" value={l.price || ''} onChange={(e) => set('price', e.target.value)} />
          <div className="grid grid-cols-3 gap-2"><input className={field} aria-label="Beds" placeholder="Beds" inputMode="numeric" value={l.beds ?? ''} onChange={(e) => set('beds', e.target.value)} /><input className={field} aria-label="Baths" placeholder="Baths" inputMode="numeric" value={l.baths ?? ''} onChange={(e) => set('baths', e.target.value)} /><input className={field} aria-label="Size m2" placeholder="m²" inputMode="numeric" value={l.size ?? ''} onChange={(e) => set('size', e.target.value)} /></div>
          <textarea className={`${field} h-28 py-2`} aria-label="Description" placeholder="Description" value={l.description || ''} onChange={(e) => set('description', e.target.value)} />
          <input className={field} aria-label="WhatsApp number" placeholder="Your WhatsApp number, e.g. 27821234567" inputMode="tel" value={l.whatsapp || ''} onChange={(e) => set('whatsapp', e.target.value.replace(/[^\d]/g, ''))} />
          <p className="text-[11px] text-[#6E6E73]">Buyers tap a WhatsApp link that opens a chat with this number (free click-to-chat). No WhatsApp Business API is used.</p>
          <div className="flex items-center gap-2"><button type="button" className={ghost} onClick={findOnMap}>Find on map</button><span className="text-[12px] text-[#6E6E73]">{l.lat != null ? `${l.lat.toFixed(5)}, ${l.lng?.toFixed(5)}` : 'No map location yet'}</span></div>
          <div className="space-y-1.5" data-testid="status-picker"><p className="text-[12.5px] font-medium text-[#6E6E73]">Status on the map</p><div className="flex gap-1.5">{(['for_sale', 'under_offer', 'sold'] as const).map((k) => <button key={k} type="button" aria-pressed={asStatus(l.status) === k} data-status={k} onClick={() => set('status', k)} className="flex-1 min-h-[44px] rounded-full text-[12px] font-bold transition" style={asStatus(l.status) === k ? { background: STATUS[k].color, color: '#fff', boxShadow: '0 4px 12px rgba(0,0,0,0.2)' } : { background: '#fff', color: '#1D1D1F', boxShadow: '0 1px 6px rgba(0,0,0,0.1)' }}>{STATUS[k].label}</button>)}</div></div>
          <button type="button" className={`${gold} w-full`} disabled={busy} onClick={() => save()}>Save details</button>
        </div>
      )}

      {tab === 'photos' && (
        <div className="space-y-2">
          <label className="flex items-center justify-center min-h-[56px] rounded-xl border border-dashed border-[#C8AE82] text-sm font-medium cursor-pointer">Add room photos (max 12, resized on your phone)<input type="file" accept="image/*" multiple className="hidden" data-testid="photo-input" onChange={(e) => upload(e.target.files)} /></label>
          <p className="text-[11px] text-[#6E6E73]">Photos are private until you publish the listing. Name each room: the name appears on the buyer tour.</p>
          {photos.some((p) => !p.has3d) && <button type="button" data-testid="make3d-all" className={`${ghost} w-full`} disabled={busy} onClick={() => make3d(photos.filter((p) => !p.has3d).map((p) => p.id))}>Make 3D for all photos (runs on this device, free)</button>}
          {photos.length > 0 && <button type="button" data-testid="sort-rooms" className={`${ghost} w-full`} disabled={busy} onClick={async () => { setBusy(true); try { await api(`/listings/${id}/rooms`, 'POST'); await load(); setMsg('Photos sorted into rooms by free AI object detection. Check each room and fix any it got wrong.'); } catch (er: any) { setMsg(er.message); } finally { setBusy(false); } }}>Sort photos into rooms with AI (free)</button>}
          {photos.map((p) => (
            <div key={p.id} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <img src={photoSrc(p.id, isDemo())} alt="" className="w-16 h-12 shrink-0 object-cover rounded-lg" />
              <input className={`${field} !h-11`} aria-label="Room name" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && api(`/photos/${p.id}`, 'PUT', { name: e.target.value })} />
              <button type="button" aria-label="Suggest room name" disabled={busy} onClick={() => suggest(p.id)} className="shrink-0 min-h-[44px] px-2 rounded-lg border border-black/10 text-[12px]">Name</button>
              <button type="button" data-testid={`make3d-${p.id}`} disabled={busy} onClick={() => (p.has3d ? setPrev(p.id) : make3d([p.id]))} className="shrink-0 min-h-[44px] px-2 rounded-lg border border-[#C8AE82] text-[12px]">{p.has3d ? 'View 3D' : 'Make 3D'}</button>
              <button type="button" aria-label="Delete photo" className="w-11 h-11" onClick={async () => { await api(`/photos/${p.id}`, 'DELETE'); load(); }}><Trash2 className="w-4 h-4 mx-auto" /></button>
            </div>
            <div className="flex items-center gap-2 pl-[72px]">
              <select data-testid="room-select" aria-label="Room" value={p.room || 'other'} onChange={async (e) => { try { await api(`/photos/${p.id}`, 'PUT', { name: p.name, room: e.target.value }); await load(); } catch (er: any) { setMsg(er.message); } }} className="h-10 flex-1 min-w-0 rounded-lg bg-[#F5F5F7] px-2 text-[13px]">{ROOM_OPTS.map(([v, lb]) => <option key={v} value={v}>{lb}</option>)}</select>
              <span className="text-[10.5px] text-[#6E6E73] shrink-0" data-testid="room-src">{p.room_src === 'agent-set' || p.room_src === 'agent-named' ? 'set by you' : p.room_src === 'ai-objects' ? `AI ${Math.round((p.room_conf || 0) * 100)}%` : 'not sorted'}</span>
            </div>
            </div>))}
        </div>
      )}

      {tab === 'tour' && (
        <div className="space-y-2 text-[13px]">
          <p><b>Photo tour (live on your buyer link):</b> animated pan and zoom over your room photos with room names. Simulated camera, labelled as such. Built from the Photos tab automatically.</p>
          <p><b>Video:</b> make a downloadable MP4 with captions and NahaLabs branding to post on WhatsApp or social.</p>
          <button type="button" className={`${gold} w-full`} disabled={photos.length === 0} onClick={() => setStudio(true)}>{photos.length ? 'Create cinematic video' : 'Add photos first'}</button>
          <p className="p-3 rounded-xl bg-[#FDECEA] border border-[#F5C6C2] text-[#B3261E] text-[12px]">Look-around 3D: use Make 3D on the Photos tab. An AI model estimates depth from each photo on your own device. It is an effect, not a true 3D reconstruction or walkthrough.</p>
          <p className="text-[12px] text-[#6E6E73]">The map on your buyer link is real: satellite and 3D buildings from open data, with the pin snapped to the building.</p>
        </div>
      )}

      {tab === 'share' && (
        <div className="space-y-2">
          {!l.published ? <p className="text-[13px]">Not published. Buyers cannot open the link yet.</p> : <p className="text-[13px] text-[#1E7B3A]">Published. Anyone with this link can see the listing.</p>}
          <div className="p-3 rounded-xl border border-black/10 text-[13px] break-all" data-testid="share-link">{link}</div>
          <button type="button" className={`${ghost} w-full inline-flex items-center justify-center gap-2`} onClick={() => { navigator.clipboard?.writeText(link); setMsg('Link copied.'); }}><Copy className="w-4 h-4" />Copy buyer link</button>
          <a className={`${ghost} w-full flex items-center justify-center`} href={link} target="_blank" rel="noreferrer">Open buyer page</a>
          {l.published ? <button type="button" className={`${ghost} w-full`} onClick={() => save(false)}>Unpublish</button> : <button type="button" className={`${gold} w-full`} disabled={busy || !l.lat} onClick={() => save(true)}>{l.lat ? 'Publish listing' : 'Set map location first (Details > Find on map)'}</button>}
        </div>
      )}

      {tab === 'leads' && <Leads id={id} wa={l.whatsapp} />}
      {prev && <div className="fixed inset-0 z-[90] bg-black"><React.Suspense fallback={null}><DepthView photoUrl={`/api/photos/${prev}`} depthUrl={`/api/photos/${prev}/depth`} /></React.Suspense><button type="button" onClick={() => setPrev(null)} className="absolute top-3 right-3 min-h-[44px] px-4 rounded-full bg-black/70 border border-[#C8AE82] text-sm">Close</button><p className="absolute bottom-3 left-3 right-3 text-[11px] text-[#8A6D33]">Depth estimated from one photo by AI. Drag to look. Not a true 3D reconstruction.</p></div>}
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
      <p className="text-[11px] text-[#6E6E73]">Sessions are anonymous. Name and phone appear only when a buyer ticked the consent line and sent their details.</p>
      {rows.length === 0 && <p className="text-[13px]">No buyer visits yet. Publish the listing and share the link.</p>}
      {rows.map((r) => (
        <div key={r.sid} className="rounded-2xl bg-white shadow-[0_2px_16px_rgba(0,0,0,0.06)] p-3.5">
          <div className="flex justify-between items-center"><span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase ${TIER[r.intent.tier]}`}>{r.intent.tier} · {r.intent.score}/100</span><span className="text-[11px] text-[#6E6E73]">{new Date(r.last).toLocaleString('en-ZA', { hour12: false })}</span></div>
          <p className="text-[12px] mt-2">{buildAgentSummary(r.intent, 'listing')}</p>
          {r.lead ? <p className="text-[13px] mt-2 text-[#1E7B3A]">Consented contact: {r.lead.name || 'no name'} {r.lead.phone ? <a className="underline" href={`https://wa.me/${String(r.lead.phone).replace(/\D/g, '')}`}>{r.lead.phone}</a> : ''}</p> : <p className="text-[11px] mt-2 text-[#86868B]">No contact details shared.</p>}
        </div>))}
    </div>
  );
}

export function AgentApp() {
  const [user, setUser] = useState<{ name: string; email: string } | null | undefined>(undefined);
  const [ls, setLs] = useState<L[]>([]); const [open, setOpen] = useState<string | null>(null); const [err, setErr] = useState('');
  const [mapMsg, setMapMsg] = useState(''); const demo = isDemo();
  const refresh = useCallback(async () => { try { const r = await api('/listings'); setLs(r.listings); } catch (e: any) { setErr(e.message); } }, []);
  const mapPins: PinListing[] = React.useMemo(() => [...ls.filter((x) => x.lat != null && x.lng != null).map((x) => ({ slug: x.slug, title: x.title, suburb: x.suburb, city: x.city, price: x.price, beds: x.beds, baths: x.baths, size: x.size, lat: x.lat as number, lng: x.lng as number, status: asStatus(x.status), coverUrl: x.coverUrl || (x.cover ? `/api/photos/${x.cover}` : null), whatsapp: x.whatsapp })), ...(demo ? SAMPLE_PINS : [])], [ls, demo]);
  useEffect(() => { api('/me').then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);
  useEffect(() => { if (user) refresh(); }, [user, refresh]);
  const create = async () => { setErr(''); try { const r = await api('/listings', 'POST', { title: 'New listing' }); await refresh(); setOpen(r.id); } catch (e: any) { setErr(e.message); } };
  const logout = async () => { await api('/auth/logout', 'POST'); setUser(null); setOpen(null); setLs([]); };
  const totalLeads = ls.reduce((a, x) => a + (x.leads || 0), 0); const totalVis = ls.reduce((a, x) => a + (x.visitors || 0), 0);
  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] antialiased">
      {isDemo() && <div data-testid="demo-banner" className="px-4 py-2.5 bg-[#355241] text-white text-[12.5px] text-center">Demo with sample data. Nothing here is saved or sent. <a className="underline font-semibold text-[#E3CFA3]" href="?view=agent">Create a real account</a></div>}
      {user === undefined && <p className="p-6">Loading…</p>}
      {user === null && <Auth onDone={setUser} />}
      {user && (
        <>
          <header className="sticky top-0 z-30 px-4 py-2.5 bg-white/80 backdrop-blur-xl border-b border-black/[0.06] flex items-center justify-between">
            <div className="leading-tight"><img src="https://www.nahalabs.co.za/nahalabs-logo.svg" alt="NahaLabs" className="h-7 w-auto" /><p className="mt-0.5 text-[11.5px] text-[#6E6E73]"><span className="tracking-[0.12em] font-semibold text-[#8A6D33]">PROPERTY VISION</span> · {user.name}</p></div>
            <button type="button" onClick={logout} aria-label="Log out" className="min-h-[44px] px-3 inline-flex items-center gap-1.5 text-[13px] text-[#6E6E73]"><LogOut className="w-4 h-4" />Log out</button>
          </header>
          {open ? <Editor id={open} onBack={() => { setOpen(null); refresh(); }} /> : (
            <main className="px-4 pt-5 pb-10 max-w-xl mx-auto space-y-5">
              <div className="flex items-end justify-between gap-3">
                <div><h1 className="text-[28px] leading-8 font-bold tracking-tight">Your listings</h1><p className="text-[13.5px] text-[#6E6E73] mt-1" data-testid="stats">{ls.length} {ls.length === 1 ? 'listing' : 'listings'} · {totalVis} {totalVis === 1 ? 'visitor' : 'visitors'} · {totalLeads} {totalLeads === 1 ? 'lead' : 'leads'}</p></div>
                <button type="button" className={`${gold} inline-flex items-center gap-1.5 shrink-0`} onClick={create}><Plus className="w-4 h-4" />New</button>
              </div>
              {err && <p role="alert" className="text-[13px] text-[#B3261E]">{err}</p>}
              {ls.length === 0 && <div className="rounded-3xl bg-white shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-6 text-center"><Home className="w-8 h-8 mx-auto text-[#355241]" /><p className="mt-2 text-[15px] font-semibold">No listings yet</p><p className="text-[13px] text-[#6E6E73] mt-1">Create one, add photos, set the map location, publish, then share the link with buyers.</p></div>}
              <div className="space-y-3">
                {ls.map((x) => { const cover = x.coverUrl || (x.cover ? `/api/photos/${x.cover}` : null); return (
                  <button key={x.id} type="button" onClick={() => setOpen(x.id)} data-testid="listing-card" className="w-full text-left rounded-3xl bg-white shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-3 flex gap-3.5 items-center active:scale-[0.99] transition">
                    <div className="relative w-[92px] h-[92px] shrink-0 rounded-2xl overflow-hidden bg-gradient-to-br from-[#355241] to-[#5f7d6b]">{cover ? <img src={cover} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <Home className="absolute inset-0 m-auto w-8 h-8 text-[#E3CFA3]" />}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2"><span className={`text-[10.5px] font-semibold tracking-wide rounded-full px-2 py-0.5 ${x.published ? 'bg-[#E4F3E8] text-[#1E7B3A]' : 'bg-[#EEE] text-[#6E6E73]'}`}>{x.published ? 'LIVE' : 'DRAFT'}</span><span className="text-[10.5px] font-bold tracking-wide rounded-full px-2 py-0.5" style={{ background: STATUS[asStatus(x.status)].soft, color: STATUS[asStatus(x.status)].text }}>{STATUS[asStatus(x.status)].label}</span></div>
                      <div className="mt-1 text-[16px] font-semibold leading-snug truncate">{x.title}</div>
                      <div className="text-[12.5px] text-[#6E6E73] truncate">{[x.suburb, x.city].filter(Boolean).join(', ') || 'No location yet'}</div>{x.price && <div className="text-[14px] font-semibold text-[#355241]">{x.price}</div>}
                      <div className="mt-1.5 flex gap-3 text-[12px] text-[#424245]"><span className="inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5 text-[#86868B]" />{x.visitors || 0}</span><span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5 text-[#86868B]" />{x.leads || 0} {(x.leads || 0) === 1 ? 'lead' : 'leads'}</span></div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-[#C7C7CC] shrink-0" />
                  </button>); })}
              </div>
              {ls.some((x) => x.lat != null && x.lng != null) && (
                <section className="rounded-3xl bg-white shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-3 space-y-2.5" data-testid="agent-map">
                  <div className="px-1"><p className="text-[11px] tracking-[0.14em] font-semibold text-[#8A6D33]">MAP</p><h2 className="text-[19px] font-bold tracking-tight mt-0.5">Your listings on the map</h2><p className="text-[13px] text-[#6E6E73] mt-1">Buyers see these pins on your link. Set For sale, Under offer or Sold inside each listing.</p></div>
                  <PinMap listings={mapPins} heightClass="h-[440px]" viewLabel="OPEN LISTING" sampleNote={demo ? 'SAMPLE DATA · demo only' : undefined} onView={(p) => { if (p.sample) setMapMsg('This is a sample neighbour listing, there is no page behind it.'); else { const x = ls.find((q) => q.slug === p.slug); if (x) setOpen(x.id); } }} onRequest={(p) => setMapMsg(p.sample ? 'Sample listing: nothing is sent. On a real buyer link this opens WhatsApp to your number with the message ready.' : 'On your buyer link this opens WhatsApp to your number with the message ready.')} />
                  {mapMsg && <p className="px-1 text-[12.5px] text-[#6E6E73]" data-testid="map-msg">{mapMsg}</p>}
                </section>
              )}
              <section className="rounded-3xl bg-gradient-to-b from-white to-[#F3F6F4] shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-4" data-testid="living-interface-agent">
                <p className="text-[11px] tracking-[0.14em] font-semibold text-[#8A6D33]">LIVING INTERFACE</p>
                <h2 className="text-[19px] font-bold tracking-tight mt-0.5">Six AI employees on every buyer page</h2>
                <p className="text-[13px] text-[#6E6E73] mt-1">Plus neighbourhood information and a saved shortlist. Publish a listing and share its link.</p>
                <div className="grid grid-cols-2 gap-2.5 mt-3.5">
                  {BOT_META.map((b) => (<div key={b.id} className="rounded-2xl bg-white shadow-[0_1px_10px_rgba(0,0,0,0.06)] p-3"><div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: b.tint }}><b.Icon className="w-5 h-5 text-white" /></div><p className="mt-2 text-[14px] font-semibold">{b.name}</p><p className="text-[12px] leading-snug text-[#6E6E73]">{b.agentRole}</p></div>))}
                </div>
              </section>
            </main>
          )}
        </>
      )}
    </div>
  );
}
export default AgentApp;
