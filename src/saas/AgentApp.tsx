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
  const [ls, setLs] = useState<L[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [mapMsg, setMapMsg] = useState('');
  const [view, setView] = useState<'overview' | 'listings' | 'insights'>('overview');
  const demo = isDemo();
  const refresh = useCallback(async () => {
    try { const r = await api('/listings'); setLs(r.listings); setErr(''); }
    catch (e: any) { setErr(e.message); }
  }, []);
  const mapPins: PinListing[] = React.useMemo(() => [
    ...ls.filter((x) => x.lat != null && x.lng != null).map((x) => ({
      slug: x.slug, title: x.title, suburb: x.suburb, city: x.city, price: x.price,
      beds: x.beds, baths: x.baths, size: x.size, lat: x.lat as number, lng: x.lng as number,
      status: asStatus(x.status), coverUrl: x.coverUrl || (x.cover ? `/api/photos/${x.cover}` : null), whatsapp: x.whatsapp
    })),
    ...(demo ? SAMPLE_PINS : [])
  ], [ls, demo]);
  useEffect(() => { api('/me').then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);
  useEffect(() => { if (user) refresh(); }, [user, refresh]);

  const create = async () => {
    setErr('');
    try { const r = await api('/listings', 'POST', { title: 'New listing' }); await refresh(); setOpen(r.id); }
    catch (e: any) { setErr(e.message); }
  };
  const logout = async () => {
    await api('/auth/logout', 'POST');
    setUser(null); setOpen(null); setLs([]); setView('overview');
  };
  const totalLeads = ls.reduce((a, x) => a + (x.leads || 0), 0);
  const totalVis = ls.reduce((a, x) => a + (x.visitors || 0), 0);
  const liveCount = ls.filter((x) => x.published).length;
  const draftCount = ls.length - liveCount;
  const mappedCount = ls.filter((x) => x.lat != null && x.lng != null).length;
  const leadRate = totalVis > 0 ? `${((totalLeads / totalVis) * 100).toFixed(1)}%` : '—';
  const initial = (user?.name || user?.email || 'A').trim().charAt(0).toUpperCase();
  const firstName = (user?.name || 'there').trim().split(/\s+/)[0];
  const title = view === 'overview' ? 'Overview' : view === 'listings' ? 'Listings' : 'Insights';

  const openListing = (id: string) => setOpen(id);
  const navItem = (key: 'overview' | 'listings' | 'insights', label: string, Icon: React.ComponentType<{ className?: string }>) => (
    <button type="button" className="pv-nav-item" aria-current={view === key ? 'page' : undefined} onClick={() => { setOpen(null); setView(key); }} key={key}>
      <Icon />{label}
    </button>
  );
  const listingTable = (items: L[]) => (
    <div className="pv-table-wrap">
      <table className="pv-table">
        <thead><tr><th>Property</th><th>Publishing</th><th>Views</th><th>Enquiries</th><th></th></tr></thead>
        <tbody>
          {items.map((x) => {
            const cover = x.coverUrl || (x.cover ? `/api/photos/${x.cover}` : null);
            return (
              <tr key={x.id}>
                <td>
                  <button type="button" className="flex items-center gap-3 min-w-[210px] text-left" onClick={() => openListing(x.id)} data-testid="listing-card">
                    {cover ? <img src={cover} alt="" className="pv-list-thumb" /> : <span className="pv-list-thumb grid place-items-center"><Home className="w-4 h-4 text-[var(--pv-subtle)]" /></span>}
                    <span className="min-w-0"><strong className="pv-list-title block">{x.title}</strong><span className="pv-list-sub block">{[x.suburb, x.city].filter(Boolean).join(', ') || 'Location not set'}</span></span>
                  </button>
                </td>
                <td><span className={`pv-status ${x.published ? 'pv-status-live' : 'pv-status-draft'}`}>{x.published ? 'Published' : 'Draft'}</span></td>
                <td>{x.visitors || 0}</td>
                <td>{x.leads || 0}</td>
                <td><button type="button" className="pv-row-action" onClick={() => openListing(x.id)}>Manage</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  const emptyState = (
    <div className="pv-empty">
      <span className="pv-empty-icon"><Building2 className="w-5 h-5" /></span>
      <h2>Your first property starts here.</h2>
      <p>Create a listing, add the property's real photographs and location, then publish one shareable buyer page. You can update it at any time.</p>
      <button type="button" className="pv-primary-btn" onClick={create}><Plus className="w-4 h-4" />Create your first listing</button>
    </div>
  );
  const valuePanel = (
    <section className="pv-value-panel" data-testid="buyer-experience-value">
      <h2>A better buyer experience, from one link.</h2>
      <p>Help buyers explore the property and its surroundings before they contact you. You stay in control of the listing and the conversations.</p>
      <div className="pv-value-feature"><MapPin /><div><strong>Location exploration</strong><span>Interactive map, nearby places and routes using open map data.</span></div></div>
      <div className="pv-value-feature"><ImagePlus /><div><strong>Room-led photo experience</strong><span>Organised agent photos, cinematic tours and optional depth effects.</span></div></div>
      <div className="pv-value-feature"><Sparkles /><div><strong>Six focused AI assistants</strong><span>Property, valuation, finance, location, viewing and sales support.</span></div></div>
      <div className="pv-value-feature"><Users /><div><strong>Consent-led enquiries</strong><span>See aggregate buyer activity and receive contact details only when buyers share them.</span></div></div>
    </section>
  );
  const tasks = ls.flatMap((x) => {
    const missing: string[] = [];
    if (!x.cover && !x.coverUrl) missing.push('Add property photographs');
    if (x.lat == null || x.lng == null) missing.push('Set the property location');
    if (!x.whatsapp) missing.push('Add your WhatsApp contact');
    if (!x.published) missing.push('Publish the buyer page');
    return missing.slice(0, 2).map((task) => ({ id: x.id, title: x.title, task }));
  }).slice(0, 4);

  if (user === undefined) return <div className="pv-agent-app pv-loading">Preparing your workspace…</div>;
  if (user === null) return <div className="pv-agent-app"><Auth onDone={setUser} /></div>;

  return (
    <div className="pv-agent-app">
      {demo && <div className="pv-demo-banner" data-testid="demo-banner">You are exploring sample data. Nothing here is saved or sent. <a className="underline font-bold" href="?view=agent">Create a real account</a></div>}
      <div className="pv-app-frame">
        <aside className="pv-sidebar" aria-label="Workspace navigation">
          <div className="pv-brand">
            <div className="pv-brand-mark">PV</div>
            <div><div className="pv-brand-name">Property Vision</div><div className="pv-brand-caption">Agent workspace</div></div>
          </div>
          <div className="pv-workspace-chip">
            <div className="pv-workspace-label">Workspace</div>
            <div className="pv-workspace-name">My property business</div>
          </div>
          <div className="pv-nav-label">Manage your business</div>
          <nav className="pv-sidebar-nav">
            {navItem('overview', 'Overview', LayoutDashboard)}
            {navItem('listings', 'Listings', FileText)}
            {navItem('insights', 'Buyer insights', ChartNoAxesCombined)}
          </nav>
          <div className="pv-sidebar-bottom">
            <ThemeToggle />
            <a className="pv-logout" href="mailto:ai-solutions@nahalabs.co.za"><MessageSquareText className="w-4 h-4" />Contact NahaLabs</a>
            <button type="button" onClick={logout} className="pv-logout"><LogOut className="w-4 h-4" />Sign out</button>
            <div className="pv-user-row">
              <div className="pv-user-avatar">{initial}</div>
              <div className="pv-user-meta"><div className="pv-user-name">{user.name}</div><div className="pv-user-email">{user.email}</div></div>
            </div>
          </div>
        </aside>

        <div className="pv-main-area">
          <header className="pv-topbar">
            <div>
              <div className="pv-topbar-kicker">Property Vision / Workspace</div>
              <div className="pv-topbar-title">{open ? 'Listing editor' : title}</div>
            </div>
            <div className="pv-topbar-actions">
              <span className="hidden sm:inline text-[11px] font-semibold text-[var(--pv-muted)]">{user.name}</span>
              <div className="hidden md:block"><ThemeToggle compact /></div>
              <div className="pv-user-avatar sm:hidden">{initial}</div>
              <button type="button" onClick={logout} className="pv-secondary-btn"><LogOut className="w-3.5 h-3.5" /><span className="hidden sm:inline">Sign out</span></button>
            </div>
          </header>
          <nav className="pv-mobile-nav" aria-label="Workspace navigation">
            {navItem('overview', 'Overview', LayoutDashboard)}
            {navItem('listings', 'Listings', FileText)}
            {navItem('insights', 'Insights', ChartNoAxesCombined)}
          </nav>

          {open ? (
            <main className="pv-main-content">
              <Editor id={open} onBack={() => { setOpen(null); refresh(); }} />
            </main>
          ) : view === 'overview' ? (
            <main className="pv-main-content">
              <div className="pv-page-heading">
                <div>
                  <div className="pv-eyebrow">Your workspace</div>
                  <h1>Good morning, {firstName}.</h1>
                  <p>Keep your properties ready to share, understand buyer interest and make the next follow-up count.</p>
                </div>
                <button type="button" className="pv-primary-btn" onClick={create}><Plus className="w-4 h-4" />New listing</button>
              </div>
              {err && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
              <section className="pv-metrics" aria-label="Business performance" data-testid="agent-metrics">
                <div className="pv-metric"><div className="pv-metric-top"><span>Total listings</span><span className="pv-metric-icon"><Building2 className="w-4 h-4" /></span></div><div className="pv-metric-value">{ls.length}</div><div className="pv-metric-note">{liveCount} published · {draftCount} drafts</div></div>
                <div className="pv-metric"><div className="pv-metric-top"><span>Buyer visits</span><span className="pv-metric-icon"><Eye className="w-4 h-4" /></span></div><div className="pv-metric-value">{totalVis}</div><div className="pv-metric-note">Recorded across your listings</div></div>
                <div className="pv-metric"><div className="pv-metric-top"><span>Enquiries</span><span className="pv-metric-icon"><Users className="w-4 h-4" /></span></div><div className="pv-metric-value">{totalLeads}</div><div className="pv-metric-note">Buyers who shared their details</div></div>
                <div className="pv-metric"><div className="pv-metric-top"><span>Enquiry rate</span><span className="pv-metric-icon"><ChartNoAxesCombined className="w-4 h-4" /></span></div><div className="pv-metric-value">{leadRate}</div><div className="pv-metric-note">Enquiries divided by recorded visits</div></div>
              </section>
              {ls.length === 0 ? (
                <section className="pv-panel mb-4">{emptyState}</section>
              ) : (
                <div className="pv-grid-main">
                  <div className="space-y-4 min-w-0">
                    <section className="pv-panel">
                      <div className="pv-panel-header"><div><div className="pv-panel-title">Your listings</div><div className="pv-panel-subtitle">A clear view of what's live and where buyers are engaging.</div></div><button type="button" className="pv-row-action" onClick={() => setView('listings')}>View all</button></div>
                      {listingTable(ls.slice(0, 5))}
                    </section>
                    {mappedCount > 0 && (
                      <section className="pv-panel overflow-hidden" data-testid="agent-map">
                        <div className="pv-panel-header"><div><div className="pv-panel-title">Your property locations</div><div className="pv-panel-subtitle">{mappedCount} listing{mappedCount === 1 ? '' : 's'} with map coordinates.</div></div></div>
                        <div className="p-3"><PinMap listings={mapPins} heightClass="h-[330px]" viewLabel="OPEN LISTING" sampleNote={demo ? 'SAMPLE DATA · demo only' : undefined} onView={(p) => { if (p.sample) setMapMsg('This is sample neighbour data.'); else { const x = ls.find((q) => q.slug === p.slug); if (x) setOpen(x.id); } }} onRequest={(p) => setMapMsg(p.sample ? 'Sample listing: no message is sent.' : 'Open this listing to check its buyer contact settings.')} /></div>
                        {mapMsg && <p className="px-4 pb-3 text-[10px] text-[var(--pv-muted)]">{mapMsg}</p>}
                      </section>
                    )}
                  </div>
                  <div className="space-y-4">
                    {valuePanel}
                    <section className="pv-panel">
                      <div className="pv-panel-header"><div><div className="pv-panel-title">Ready for the next step?</div><div className="pv-panel-subtitle">Small improvements that make a buyer page more useful.</div></div></div>
                      <div className="pv-panel-body">
                        {tasks.length === 0 ? <div className="pv-task"><CheckCircle2 /><span>Your listings have the key setup details. Keep them current as properties change.</span></div> : <div className="pv-task-list">{tasks.map((task, i) => <button type="button" key={`${task.id}-${task.task}-${i}`} className="pv-task text-left" onClick={() => openListing(task.id)}><ArrowUpRight /><span><strong className="block">{task.task}</strong><span className="text-[var(--pv-muted)]">{task.title}</span></span></button>)}</div>}
                      </div>
                    </section>
                  </div>
                </div>
              )}
            </main>
          ) : view === 'listings' ? (
            <main className="pv-main-content">
              <div className="pv-page-heading">
                <div><div className="pv-eyebrow">Property portfolio</div><h1>Listings</h1><p>Manage details, photographs, maps, buyer pages and enquiries from one place.</p></div>
                <button type="button" className="pv-primary-btn" onClick={create}><Plus className="w-4 h-4" />New listing</button>
              </div>
              {err && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
              {ls.length === 0 ? <section className="pv-panel">{emptyState}</section> : <section className="pv-panel"><div className="pv-panel-header"><div><div className="pv-panel-title">All properties</div><div className="pv-panel-subtitle">{ls.length} listing{ls.length === 1 ? '' : 's'} in this workspace.</div></div><span className="text-[10px] text-[var(--pv-muted)]">{liveCount} published</span></div>{listingTable(ls)}</section>}
            </main>
          ) : (
            <main className="pv-main-content">
              <div className="pv-page-heading"><div><div className="pv-eyebrow">Performance</div><h1>Buyer insights</h1><p>Understand which listings are attracting attention and where enquiries are being generated.</p></div></div>
              <section className="pv-metrics" aria-label="Buyer insights">
                <div className="pv-metric"><div className="pv-metric-top"><span>Buyer visits</span><span className="pv-metric-icon"><Eye className="w-4 h-4" /></span></div><div className="pv-metric-value">{totalVis}</div><div className="pv-metric-note">Recorded across published buyer pages</div></div>
                <div className="pv-metric"><div className="pv-metric-top"><span>Enquiries</span><span className="pv-metric-icon"><Users className="w-4 h-4" /></span></div><div className="pv-metric-value">{totalLeads}</div><div className="pv-metric-note">Buyer details shared with consent</div></div>
                <div className="pv-metric"><div className="pv-metric-top"><span>Enquiry rate</span><span className="pv-metric-icon"><ChartNoAxesCombined className="w-4 h-4" /></span></div><div className="pv-metric-value">{leadRate}</div><div className="pv-metric-note">Enquiries divided by recorded visits</div></div>
                <div className="pv-metric"><div className="pv-metric-top"><span>Mapped listings</span><span className="pv-metric-icon"><MapPin className="w-4 h-4" /></span></div><div className="pv-metric-value">{mappedCount}</div><div className="pv-metric-note">Properties with a saved map location</div></div>
              </section>
              <section className="pv-panel">
                <div className="pv-panel-header"><div><div className="pv-panel-title">Listing performance</div><div className="pv-panel-subtitle">Ranked by recorded visits. No visitor or enquiry figures are estimated.</div></div></div>
                {ls.length === 0 ? emptyState : <div className="divide-y divide-[var(--pv-border)]">
                  {[...ls].sort((a, b) => (b.visitors || 0) - (a.visitors || 0)).map((x) => {
                    const max = Math.max(1, ...ls.map((it) => it.visitors || 0));
                    const percent = Math.min(100, ((x.visitors || 0) / max) * 100);
                    return <div className="px-5 py-4 grid grid-cols-[minmax(0,1fr)_70px_70px] gap-4 items-center" key={x.id}>
                      <div className="min-w-0"><button type="button" className="text-left text-[11px] font-bold text-[var(--pv-text)] truncate max-w-full" onClick={() => openListing(x.id)}>{x.title}</button><div className="pv-insight-bar mt-2"><span style={{ width: `${percent}%` }} /></div><div className="text-[9px] text-[var(--pv-muted)] mt-1">{x.published ? 'Published' : 'Draft'}</div></div>
                      <div className="text-right"><div className="text-[15px] font-bold tabular-nums text-[var(--pv-text)]">{x.visitors || 0}</div><div className="text-[9px] text-[var(--pv-muted)]">Visits</div></div>
                      <div className="text-right"><div className="text-[15px] font-bold tabular-nums text-[var(--pv-text)]">{x.leads || 0}</div><div className="text-[9px] text-[var(--pv-muted)]">Enquiries</div></div>
                    </div>;
                  })}
                </div>}
              </section>
              <p className="mt-4 max-w-3xl text-[10px] leading-relaxed text-[var(--pv-muted)]">These are aggregate counts currently available in your workspace. Buyer contact information is shown only when a buyer submits it with consent. This page does not yet provide time-series analytics or appointment outcomes.</p>
            </main>
          )}
        </div>
      </div>
    </div>
  );
}
export default AgentApp;
