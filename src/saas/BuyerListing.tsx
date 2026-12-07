import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { SAMPLE_LISTINGS, buildWhatsAppUrl, PropertyListing } from '../listingData';
import { OsmMap } from '../components/OsmMap';
import { buildAgentSummary, computeIntent } from '../intentScore';
import { getEvents, getSessionId, setEventSink, track, TrackedEvent } from '../analytics';
import { api } from './api';
import { LivingInterface, Neighbourhood, SaveButton, ShortlistPanel, useNeighbourhood, useShortlist } from './LivingInterface';
import type { Comp } from './bots';
import { PinMap } from './PinMap';
import { CommandMap, priceNum } from './CommandMap';
import { RoomExplorer } from './RoomExplorer';
import { SAMPLE_PINS, asStatus, PinListing } from './samplePins';
import { ThemeToggle } from './ThemeProvider';
const DepthView = React.lazy(() => import('./DepthView'));

interface Pub { title: string; suburb: string; city: string; price: string; beds: number; baths: number; size: number; lat: number | null; lng: number | null; description: string; whatsapp: string; slug: string }
interface Ph { id: string; name: string; position: number; has3d?: number; room?: string | null; room_conf?: number | null; room_src?: string | null }

function PhotoTour({ photos, onClose }: { photos: Ph[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [d3, setD3] = useState(false);
  const start = useRef(Date.now());
  useEffect(() => { track('rooms_open'); return () => { track('rooms_close'); }; }, []);
  useEffect(() => {
    if (d3) return;
    const t = setTimeout(() => setI((x) => (x + 1) % photos.length), 3500);
    return () => clearTimeout(t);
  }, [i, photos.length, d3]);
  useEffect(() => { start.current = Date.now(); return () => { track('room_view', { room: `room-${i + 1}`, dwellSeconds: Math.round((Date.now() - start.current) / 1000) }); }; }, [i]);
  const p = photos[i];
  const can3d = !!p.has3d;
  return (
    <div className="fixed inset-0 z-[80] bg-[#0b0f0d] flex flex-col" role="dialog" aria-label="Photo tour">
      <div className="h-12 shrink-0 flex items-center justify-between px-2 bg-[#0f1a14] border-b border-[#355241] text-[#EFE9DB]">
        <span className="px-2 text-sm font-medium">Cinematic photo tour</span>
        <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 flex items-center justify-center"><X className="w-5 h-5" /></button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        {d3 && can3d ? <React.Suspense fallback={null}><DepthView key={p.id} photoUrl={`/api/public/photo?id=${p.id}`} depthUrl={`/api/public/photo?id=${p.id}&depth=1`} /></React.Suspense> : <img key={p.id} src={`/api/public/photo?id=${p.id}`} alt={p.name} className="absolute inset-0 w-full h-full object-cover" style={{ animation: `pvzoom 4.2s ease-out forwards` }} />}
        {can3d && <button type="button" data-testid="toggle3d" onClick={() => { setD3(!d3); track('room_view', { room: 'depth-3d' }); }} className="absolute top-3 right-3 min-h-[44px] px-3.5 rounded-full bg-black/60 border border-[#C8AE82] text-[#EFE9DB] text-[13px] font-semibold">{d3 ? 'Back to animation' : 'Look around in 3D'}</button>}
        <style>{`@keyframes pvzoom{from{transform:scale(1.02)}to{transform:scale(1.14)}}`}</style>
        <div className="absolute left-0 right-0 bottom-0 p-4 bg-gradient-to-t from-black/80 to-transparent text-[#EFE9DB]">
          <div className="text-xl font-semibold">{p.name || `Room ${i + 1}`}</div>
          <div className="text-[11px] text-[#C8AE82]">{d3 && can3d ? 'Depth effect estimated from one photo by AI. Drag to look around. Not a true 3D reconstruction.' : 'Animated photo tour. This is a simulated camera move, not a 3D model.'}</div>
          <div className="flex gap-1.5 mt-3">{photos.map((_, k) => <button key={k} type="button" aria-label={`Room ${k + 1}`} onClick={() => setI(k)} className={`h-2 flex-1 rounded ${k === i ? 'bg-[#C8AE82]' : 'bg-white/30'}`} />)}</div>
        </div>
      </div>
    </div>
  );
}

export function BuyerListing({ slug }: { slug: string }) {
  const [data, setData] = useState<{ listing: Pub; photos: Ph[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tour, setTour] = useState(false);
  const [consent, setConsent] = useState(false);
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [leadConsent, setLeadConsent] = useState(false); const [sent, setSent] = useState<string | null>(null);
  const queue = useRef<TrackedEvent[]>([]);
  const sl = useShortlist();
  const nb = useNeighbourhood(slug, data?.listing.lat ?? null, data?.listing.lng ?? null);
  const [compsList, setCompsList] = useState<Comp[] | null>(null);
  const sample = typeof window !== 'undefined' && (() => { const q = new URLSearchParams(window.location.search); return q.get('sample') === '1' || q.get('l') === 'new-listing-a43f69'; })();
  const [pins, setPins] = useState<PinListing[] | null>(null); const [pinMsg, setPinMsg] = useState('');
  useEffect(() => { api(`/public/pins?slug=${encodeURIComponent(slug)}`).then((r) => setPins(r.pins.map((p: any) => ({ ...p, status: asStatus(p.status) })))).catch(() => setPins([])); }, [slug]);
  const allPins = useMemo(() => [...(pins || []), ...(sample ? SAMPLE_PINS : [])], [pins, sample]);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const pinMapRef = useRef<any>(null);
  const propertyMapRef = useRef<any>(null);
  const mapPins = useMemo(() => (maxPrice == null ? allPins : allPins.filter((p) => { const v = priceNum(p.price); return v !== null && v <= maxPrice; })), [allPins, maxPrice]);
  useEffect(() => { api(`/public/comps?slug=${encodeURIComponent(slug)}`).then((r) => setCompsList(r.listings)).catch(() => setCompsList([])); }, [slug]);

  useEffect(() => {
    api(`/public/listing?slug=${encodeURIComponent(slug)}`).then(setData).catch(() => setErr('This listing is not available.'));
  }, [slug]);

  useEffect(() => {
    setEventSink((r) => { queue.current.push(r); });
    const flush = () => {
      if (!queue.current.length) return;
      const events = queue.current.splice(0, 40);
      api('/public/event', 'POST', { slug, sid: getSessionId(), events }).catch(() => {});
    };
    const t = setInterval(flush, 3000);
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    track('listing_page_view');
    return () => { clearInterval(t); setEventSink(null); document.removeEventListener('visibilitychange', onHide); };
  }, [slug]);

  const listing: PropertyListing | null = useMemo(() => {
    if (!data || data.listing.lat == null || data.listing.lng == null) return null;
    const l = data.listing; const base = SAMPLE_LISTINGS[0];
    const c = { lat: l.lat as number, lng: l.lng as number };
    return { ...base, id: slug, reference: slug.slice(-8).toUpperCase(), isDemo: false, title: l.title, suburb: l.suburb, city: l.city, priceDisplay: l.price, features: { bedrooms: l.beds, bathrooms: l.baths, floorSizeSqm: l.size }, publicLocationPrecision: 'exact', coordinates: { exact: c, approximateCentre: c, approximateRadiusMetres: 300 }, agent: { displayName: 'Agent', whatsappNumber: l.whatsapp || '' } } as PropertyListing;
  }, [data, slug]);

  if (err) return <div className="min-h-screen flex items-center justify-center bg-[#F5F5F7] text-[#1D1D1F] p-6 text-center">{err}</div>;
  if (!data) return <div className="min-h-screen flex items-center justify-center bg-[#F5F5F7] text-[#1D1D1F]">Loading…</div>;
  const l = data.listing;
  const withSummary = (url: string) => (consent && listing ? `${url}${encodeURIComponent('\n\n' + buildAgentSummary(computeIntent(getEvents()), listing.reference))}` : url);
  const hasWa = !!listing && !!l.whatsapp;

  const sendLead = async () => {
    try {
      await api('/public/lead', 'POST', { slug, sid: getSessionId(), name, phone, consent: true, summary: listing ? buildAgentSummary(computeIntent(getEvents()), listing.reference) : '' });
      setSent('Thanks. The agent can now contact you about this property.');
    } catch (e: any) { setSent(e.message); }
  };

  return (
    <div className="pv-buyer-app min-h-screen bg-[#F5F5F7] text-[#1D1D1F] font-sans antialiased">
      <div className="pv-buyer-topbar">
        <div className="pv-buyer-brand">Property Vision<small>Powered by NahaLabs</small></div>
        <ThemeToggle />
      </div>
      <main className="max-w-2xl mx-auto px-3 py-3 sm:px-6 flex flex-col gap-3">
        <section className="bg-white rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-4">
          <h1 className="text-[24px] leading-7 font-bold tracking-tight">{l.title}</h1>
          <p className="text-sm text-[#4B544F]">{[l.suburb, l.city].filter(Boolean).join(' · ')}</p>
          <div className="mt-2 flex items-baseline justify-between"><span className="text-[22px] font-bold text-[#355241]">{l.price}</span><span className="text-xs text-[#4B544F]">{[l.beds ? `${l.beds} bed` : '', l.baths ? `${l.baths} bath` : '', l.size ? `${l.size} m²` : ''].filter(Boolean).join(' · ')}</span></div>
          <div className="mt-2.5 flex gap-2 items-stretch"><div className="flex-1"><SaveButton l={l} sl={sl} /></div><div className="mt-2.5"><ShortlistPanel sl={sl} /></div></div>
        </section>
        {mapPins.length > 0 && (
          <section aria-label="Homes on the map" className="flex flex-col gap-2" data-testid="homes-map">
            <div className="px-1"><p className="text-[11px] tracking-[0.14em] font-semibold text-[#8A6D33]">NEARBY HOMES</p><h2 className="text-[21px] font-bold tracking-tight">Homes on the map</h2></div>
            <PinMap onReady={(m) => { pinMapRef.current = m; }} listings={mapPins} sampleNote={sample ? 'SAMPLE DATA · demo neighbours' : undefined}
              onView={(p) => { if (p.sample) setPinMsg('This is a sample neighbour listing, there is no page behind it.'); else if (p.current) window.scrollTo({ top: 0, behavior: 'smooth' }); else window.location.href = `?l=${encodeURIComponent(p.slug)}${sample ? '&sample=1' : ''}`; }}
              onRequest={(p) => { const wa = p.whatsapp || l.whatsapp; if (p.sample) setPinMsg('Sample listing: nothing is sent.'); else if (!wa) setPinMsg('This agent has not added a WhatsApp number. Use the form below.'); else window.open(`https://wa.me/${wa.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, I would like more information about "${p.title}"${p.price ? ` (${p.price})` : ''}.`)}`, '_blank', 'noopener'); }} />
            {pinMsg && <p className="px-1 text-[12.5px] text-[#6E6E73]" data-testid="pin-msg">{pinMsg}</p>}
          </section>
        )}
        {data && data.photos.length > 0 && <RoomExplorer photos={data.photos} />}
        <section aria-label="Property location map" className="relative w-full h-[calc(100dvh-9rem)] min-h-[440px] max-h-[820px] rounded-3xl overflow-hidden shadow-[0_8px_30px_rgba(0,0,0,0.08)] bg-[#EAE5DA]" data-testid="primary-property-map">
          {listing ? (
            <OsmMap
              listing={listing}
              testPin={false}
              onOpenRooms={() => data.photos.length ? setTour(true) : alert('The agent has not added room photos yet.')}
              onMapReady={(map) => { propertyMapRef.current = map; }}
              showCommandUI={false}
            />
          ) : <div className="p-6 text-sm">The agent has not set the map location yet.</div>}
        </section>
        {listing && (
          <section aria-label="AI property map assistant" className="bg-white rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-4 space-y-2" data-testid="primary-map-assistant">
            <div>
              <p className="text-[11px] tracking-[0.14em] font-semibold text-[#8A6D33]">ASK THE PROPERTY MAP</p>
              <h2 className="text-[21px] font-bold tracking-tight">Explore this location by command</h2>
              <p className="text-[13px] text-[#6E6E73] mt-1">Ask for nearby schools, routes, property comparisons or an aerial trip to another place. Your commands control the map above.</p>
            </div>
            <CommandMap getMap={() => propertyMapRef.current} getListingsMap={() => pinMapRef.current} pins={allPins} photos={data.photos} maxPrice={maxPrice} setMaxPrice={setMaxPrice} onSelect={() => {}} />
          </section>
        )}
        {l.description && <section className="bg-white rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-4 text-sm leading-relaxed whitespace-pre-line">{l.description}</section>}
        <Neighbourhood nb={nb} hasCoords={l.lat != null && l.lng != null} />
        <LivingInterface l={l} slug={slug} nb={nb} sl={sl} compsList={compsList} getEventsSummary={() => (listing ? buildAgentSummary(computeIntent(getEvents()), listing.reference) : '')} />
        {hasWa && (
          <section className="bg-white rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-4">
            <label className="flex items-start gap-2 mb-2.5 text-[12px] leading-snug text-[#3E4641] cursor-pointer">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#355241]" data-testid="consent" />
              <span>Share what I looked at (map commands, rooms viewed, time spent) with the agent in my WhatsApp message. Off by default.</span>
            </label>
            <a href={withSummary(buildWhatsAppUrl(listing!, 'ask'))} target="_blank" rel="noopener noreferrer" onClick={() => track('whatsapp_cta_click', { button: 'ask' })} className="w-full min-h-[50px] px-4 py-2.5 rounded-full bg-[#355241] text-white font-semibold text-[15px] shadow-[0_6px_16px_rgba(53,82,65,0.28)] flex items-center justify-center gap-2"><MessageCircle className="w-4 h-4 text-[#DFC58A]" />Ask about this property on WhatsApp</a>
            <a href={withSummary(buildWhatsAppUrl(listing!, 'viewing'))} target="_blank" rel="noopener noreferrer" onClick={() => track('viewing_cta_click')} className="mt-2 w-full min-h-[50px] px-4 py-2.5 rounded-full bg-white shadow-[0_1px_8px_rgba(0,0,0,0.12)] font-semibold text-[15px] flex items-center justify-center">Request a viewing</a>
          </section>
        )}
        <section className="bg-white rounded-3xl shadow-[0_8px_30px_rgba(0,0,0,0.06)] p-4" data-testid="lead-form">
          <h2 className="text-sm font-semibold mb-2">Want the agent to contact you?</h2>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" className="w-full h-12 px-3.5 mb-2 rounded-xl bg-[#F5F5F7] text-[16px] outline-none border border-transparent focus:border-[#355241] focus:bg-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your phone number" aria-label="Your phone number" inputMode="tel" className="w-full h-12 px-3.5 mb-2 rounded-xl bg-[#F5F5F7] text-[16px] outline-none border border-transparent focus:border-[#355241] focus:bg-white" />
          <label className="flex items-start gap-2 text-[12px] leading-snug text-[#3E4641]"><input type="checkbox" checked={leadConsent} onChange={(e) => setLeadConsent(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#355241]" data-testid="lead-consent" /><span>I agree the agent may contact me about this property, and see what I looked at on this page. I can ask them to delete my details.</span></label>
          <button type="button" disabled={!leadConsent || (!name && !phone)} onClick={sendLead} className="mt-2.5 w-full min-h-[50px] rounded-full bg-[#355241] text-white font-semibold text-[15px] shadow-[0_6px_16px_rgba(53,82,65,0.28)] disabled:opacity-40 disabled:shadow-none">Send my details</button>
          {sent && <p role="status" className="mt-2 text-xs">{sent}</p>}
        </section>
        <p className="text-[11px] text-center text-[#6B746E] pb-4">Powered by NahaLabs Property Vision</p>
      </main>
      {tour && <PhotoTour photos={data.photos} onClose={() => setTour(false)} />}
    </div>
  );
}
export default BuyerListing;
