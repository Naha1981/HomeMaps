import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, X } from 'lucide-react';
import { api } from './api';
import { A2Surface, A2Msg, Btn, Check, Choice, Col, Field, T, begin, comps, data, useSurface, CardC } from './a2ui';
import { Comp, NearEl, NbRow, Saved, finance, fmtDist, matchProperties, parsePrice, qualify, rand, readSaved, summariseNearby, toggleSaved, valuation, writeSaved } from './bots';

export interface Pub { title: string; suburb: string; city: string; price: string; beds: number; baths: number; size: number; lat: number | null; lng: number | null; description: string; whatsapp: string; slug: string }

// ---------- shortlist ----------
export function useShortlist() {
  const [list, setList] = useState<Saved[]>(() => readSaved());
  useEffect(() => { const f = () => setList(readSaved()); window.addEventListener('pv-shortlist', f); window.addEventListener('storage', f); return () => { window.removeEventListener('pv-shortlist', f); window.removeEventListener('storage', f); }; }, []);
  const toggle = (l: Pub) => setList((cur) => { const n = toggleSaved(cur, { slug: l.slug, title: l.title, price: l.price, suburb: l.suburb, city: l.city, beds: l.beds, baths: l.baths, size: l.size }); writeSaved(n); return n; });
  const remove = (slug: string) => setList((cur) => { const n = cur.filter((x) => x.slug !== slug); writeSaved(n); return n; });
  return { list, toggle, remove, has: (slug: string) => list.some((x) => x.slug === slug) };
}

export function SaveButton({ l, sl }: { l: Pub; sl: ReturnType<typeof useShortlist> }) {
  const on = sl.has(l.slug);
  return (
    <div className="mt-2.5 flex gap-2">
      <button type="button" data-testid="save-listing" aria-pressed={on} onClick={() => sl.toggle(l)} className={`min-h-[44px] flex-1 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 ${on ? 'bg-[#163A2E] text-white border-[#163A2E]' : 'bg-[#FAF8F4] border-[#C9C1B2] text-[#1C221F]'}`}>
        <Heart className={`w-4 h-4 ${on ? 'fill-[#DFC58A] text-[#DFC58A]' : ''}`} />{on ? 'Saved to shortlist' : 'Save to shortlist'}
      </button>
    </div>
  );
}

export function ShortlistPanel({ sl }: { sl: ReturnType<typeof useShortlist> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-testid="open-shortlist" onClick={() => setOpen(true)} className="min-h-[44px] px-3 rounded-xl border border-[#C9C1B2] bg-[#FAF8F4] text-sm font-medium">Shortlist ({sl.list.length})</button>
      {open && (
        <div className="fixed inset-0 z-[90] bg-black/50 flex items-end sm:items-center justify-center" role="dialog" aria-label="Saved properties">
          <div className="w-full sm:max-w-md max-h-[85dvh] overflow-auto bg-[#F5F2EB] rounded-t-2xl sm:rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2"><h2 className="text-base font-semibold">Saved properties</h2><button type="button" aria-label="Close" onClick={() => setOpen(false)} className="w-11 h-11 flex items-center justify-center"><X className="w-5 h-5" /></button></div>
            {sl.list.length === 0 && <p className="text-sm text-[#4B544F]">Nothing saved yet. Tap "Save to shortlist" on a property. Saved items stay on this device only.</p>}
            <ul className="flex flex-col gap-2">
              {sl.list.map((x) => (
                <li key={x.slug} className="rounded-xl border border-[#E3DDD1] bg-[#FDFCF9] p-3" data-testid="saved-item">
                  <div className="text-sm font-semibold">{x.title}</div>
                  <div className="text-xs text-[#4B544F]">{[x.suburb, x.city].filter(Boolean).join(' · ')}</div>
                  <div className="text-xs mt-0.5"><b>{x.price}</b> {[x.beds ? `${x.beds} bed` : '', x.baths ? `${x.baths} bath` : '', x.size ? `${x.size} m²` : ''].filter(Boolean).join(' · ')}</div>
                  <div className="mt-2 flex gap-2"><a href={`?l=${encodeURIComponent(x.slug)}`} className="min-h-[40px] px-3 rounded-lg bg-[#163A2E] text-white text-[13px] font-semibold flex items-center">Open</a><button type="button" onClick={() => sl.remove(x.slug)} className="min-h-[40px] px-3 rounded-lg border border-[#C9C1B2] text-[13px]">Remove</button></div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-[#6B746E]">Your shortlist is saved in this browser only. It is not sent to anyone.</p>
          </div>
        </div>
      )}
    </>
  );
}

// ---------- neighbourhood ----------
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
async function loadNearby(slug: string, lat: number, lng: number): Promise<NearEl[]> {
  try { const r = await api<{ elements: NearEl[] }>(`/public/nearby?slug=${encodeURIComponent(slug)}`); return r.elements; } catch { /* fall back to the browser */ }
  const la = lat.toFixed(4), lo = lng.toFixed(4);
  const q = `[out:json][timeout:25];(nwr(around:1500,${la},${lo})[amenity~"^(school|kindergarten|hospital|clinic|doctors|pharmacy|restaurant|cafe|fast_food|police|taxi)$"];nwr(around:1500,${la},${lo})[shop~"^(supermarket|mall|convenience)$"];nwr(around:1500,${la},${lo})[highway=bus_stop];nwr(around:1500,${la},${lo})[railway~"^(station|halt)$"];nwr(around:1500,${la},${lo})[leisure~"^(park|playground)$"];);out tags center 400;`;
  for (const ep of ENDPOINTS) {
    try {
      const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
      const t = await r.text(); if (!r.ok || t[0] !== '{') continue;
      return (JSON.parse(t).elements || []).map((e: any) => ({ lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, tags: e.tags || {} })).filter((e: NearEl) => e.lat != null);
    } catch { /* next */ }
  }
  // Last resort in the browser: Nominatim bounded searches, one per second.
  const dl = 1500 / 111320, dg = dl / Math.cos((lat * Math.PI) / 180);
  const vb = [lng - dg, lat + dl, lng + dg, lat - dl].join(',');
  const els: NearEl[] = []; let okN = 0;
  for (const term of ['school', 'clinic', 'pharmacy', 'hospital', 'supermarket', 'restaurant', 'cafe', 'bus stop', 'park', 'police station']) {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&bounded=1&limit=40&q=${encodeURIComponent(term)}&viewbox=${vb}`);
      if (r.ok) { okN++; for (const x of await r.json()) els.push({ lat: Number(x.lat), lng: Number(x.lon), tags: { [x.category]: x.type, name: x.name || '' } }); }
    } catch { /* skip term */ }
    await new Promise((ok) => setTimeout(ok, 1100));
  }
  if (okN >= 8) return els;
  throw new Error('unavailable');
}

export function useNeighbourhood(slug: string, lat: number | null, lng: number | null) {
  const [st, setSt] = useState<{ status: 'idle' | 'loading' | 'ok' | 'error'; rows?: NbRow[]; covered?: number; total?: number }>({ status: 'idle' });
  const run = () => {
    if (lat == null || lng == null) return;
    setSt({ status: 'loading' });
    loadNearby(slug, lat, lng).then((els) => { const s = summariseNearby({ lat, lng }, els); setSt({ status: 'ok', ...s }); }).catch(() => setSt({ status: 'error' }));
  };
  return { ...st, run };
}

export function Neighbourhood({ nb, hasCoords }: { nb: ReturnType<typeof useNeighbourhood>; hasCoords: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!hasCoords || nb.status !== 'idle') return;
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) { nb.run(); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(el); return () => io.disconnect();
  }, [hasCoords, nb.status]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section ref={ref} className="bg-[#FDFCF9] border border-[#E3DDD1] rounded-2xl p-3.5" data-testid="neighbourhood" aria-label="Neighbourhood information">
      <h2 className="text-sm font-semibold mb-1">Neighbourhood within 1.5 km</h2>
      {!hasCoords && <p className="text-xs text-[#4B544F]">The agent has not set the map location yet, so there is nothing to look up.</p>}
      {hasCoords && (nb.status === 'idle' || nb.status === 'loading') && <p className="text-xs text-[#4B544F]" role="status">Loading nearby places from OpenStreetMap… this can take about 15 seconds.</p>}
      {nb.status === 'error' && <div><p className="text-xs text-[#8A2C1B]" role="status">Neighbourhood data could not be loaded right now. Nothing is shown rather than guessing.</p><button type="button" onClick={nb.run} className="mt-2 min-h-[40px] px-3 rounded-lg border border-[#C9C1B2] text-[13px]">Try again</button></div>}
      {nb.status === 'ok' && (
        <>
          <p className="text-xs text-[#4B544F] mb-2" data-testid="nb-summary">{nb.covered} of {nb.total} everyday categories have something within 1.5 km.</p>
          <ul className="divide-y divide-[#EEE8DB]">
            {nb.rows!.map((r) => (
              <li key={r.key} className="py-1.5 flex items-baseline justify-between gap-3 text-[13px]" data-testid="nb-row">
                <span>{r.label}</span>
                <span className="text-right text-[#3E4641]">{r.count ? <><b>{r.count}</b>{r.nearestM != null ? `, nearest ${fmtDist(r.nearestM)}` : ''}{r.nearestName ? ` (${r.nearestName})` : ''}</> : 'none mapped'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-2 text-[11px] text-[#6B746E]">Source: OpenStreetMap contributors (ODbL). Maps can be incomplete. This shows what is nearby, not crime, school quality or noise.</p>
    </section>
  );
}

// ---------- AI employees (rendered as an A2UI surface) ----------
const BOTS = [
  { id: 'property', name: 'PropertyBot', role: 'Finds matching properties' },
  { id: 'valuation', name: 'ValuationBot', role: 'Gives a valuation estimate' },
  { id: 'finance', name: 'FinanceBot', role: 'Calculates affordability' },
  { id: 'location', name: 'LocationBot', role: 'Analyses the neighbourhood' },
  { id: 'viewing', name: 'ViewingBot', role: 'Coordinates property viewings' },
  { id: 'sales', name: 'SalesBot', role: 'Qualifies buyer enquiries' },
] as const;
type BotId = (typeof BOTS)[number]['id'];

const ctxNum = (v: any): number | null => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const CAP = (id: string, text: string) => T(id, text, 'caption');
const waUrl = (num: string, text: string) => `https://wa.me/${num.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

export function LivingInterface({ l, slug, nb, sl, compsList, getEventsSummary }: { l: Pub; slug: string; nb: ReturnType<typeof useNeighbourhood>; sl: ReturnType<typeof useShortlist>; compsList: Comp[] | null; getEventsSummary: () => string }) {
  const [bot, setBot] = useState<BotId>('property');
  const { surface, apply, set, reset } = useSurface();
  const price = useMemo(() => parsePrice(l.price), [l.price]);
  const S = bot;

  const initial = (id: BotId): A2Msg[] => {
    switch (id) {
      case 'property': return [comps(S, [Col('root', ['i1', 'f1', 'f2', 'go', 'out', 'c1']), T('i1', 'Tell me what you want and I will search this agent\'s other published listings.'), Field('f1', 'Maximum price (R)', 'maxPrice', 'number'), Field('f2', 'Minimum bedrooms', 'minBeds', 'number'), T('goL', 'Find properties'), Btn('go', 'goL', 'find', true, [{ key: 'maxPrice', value: { path: '/maxPrice' } }, { key: 'minBeds', value: { path: '/minBeds' } }]), T('out', { path: '/out' }), CAP('c1', 'Searches only listings this agent has published on Property Vision. It does not search the whole market.')]), data(S, { maxPrice: '', minBeds: '', out: '' }), begin(S, 'root')];
      case 'valuation': return [comps(S, [Col('root', ['i1', 'go', 'out', 'c1']), T('i1', `Estimate for "${l.title}" from this agent's other listings in the same area (median price per m² × ${l.size || '?'} m²).`), T('goL', 'Estimate value'), Btn('go', 'goL', 'value', true), T('out', { path: '/out' }), CAP('c1', 'Indicative only, built from asking prices, not sold prices. It is not a formal valuation or bank valuation.')]), data(S, { out: '' }), begin(S, 'root')];
      case 'finance': return [comps(S, [Col('root', ['i1', 'f1', 'f2', 'f3', 'f4', 'go', 'out', 'c1']), T('i1', price ? `Repayments on ${rand(price)}.` : 'This listing has no readable price, so affordability cannot be calculated.'), Field('f1', 'Deposit (R)', 'deposit', 'number'), Field('f2', 'Interest rate (% a year)', 'rate', 'number'), Field('f3', 'Term (years)', 'years', 'number'), Field('f4', 'Gross monthly income (R, optional)', 'income', 'number'), T('goL', 'Calculate'), Btn('go', 'goL', 'calc', true, ['deposit', 'rate', 'years', 'income'].map((k) => ({ key: k, value: { path: '/' + k } }))), T('out', { path: '/out' }), CAP('c1', 'Plain bond maths. The rate is yours to set: ask your bank for the rate you would actually get. Banks also look at your credit record and expenses. Not financial advice.')]), data(S, { deposit: 0, rate: 11.5, years: 20, income: '', out: '' }), begin(S, 'root')];
      case 'location': return [comps(S, [Col('root', ['i1', 'go', 'out', 'c1']), T('i1', 'What is within 1.5 km, from OpenStreetMap.'), T('goL', 'Analyse neighbourhood'), Btn('go', 'goL', 'analyse', true), T('out', { path: '/out' }), CAP('c1', 'Counts of mapped places only. No crime, school-quality or noise data.')]), data(S, { out: '' }), begin(S, 'root')];
      case 'viewing': return [comps(S, [Col('root', ['i1', 'f1', 'ch', 'f2', 'go', 'out', 'c1']), T('i1', 'Pick a day and time. I will prepare a WhatsApp message to the agent for you to send.'), Field('f1', 'Preferred date', 'date', 'date'), Choice('ch', 'Time of day', 'slot', [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['late', 'Late afternoon']]), Field('f2', 'Your name', 'name'), T('goL', 'Request viewing on WhatsApp'), Btn('go', 'goL', 'request', true, ['date', 'slot', 'name'].map((k) => ({ key: k, value: { path: '/' + k } }))), T('out', { path: '/out' }), CAP('c1', l.whatsapp ? 'Opens WhatsApp with the message ready. Nothing is sent until you tap send there. The agent confirms the time.' : 'This agent has not added a WhatsApp number.')]), data(S, { date: '', slot: '', name: '', out: '' }), begin(S, 'root')];
      case 'sales': return [comps(S, [Col('root', ['i1', 'f1', 'ch1', 'ch2', 'go', 'out', 'f2', 'f3', 'ck', 'send', 'out2', 'c1']), T('i1', 'Four quick questions show how ready you are, and let the agent prepare for you.'), Field('f1', 'Your budget (R)', 'budget', 'number'), Choice('ch1', 'When do you want to buy?', 'timeline', [['now', 'Now'], ['1-3', '1 to 3 months'], ['3-6', '3 to 6 months'], ['looking', 'Just looking']]), Choice('ch2', 'How will you pay?', 'finance', [['approved', 'Bond approved'], ['cash', 'Cash'], ['need', 'Need a bond'], ['unsure', 'Not sure']]), T('goL', 'Check my fit'), Btn('go', 'goL', 'qualify', false, ['budget', 'timeline', 'finance'].map((k) => ({ key: k, value: { path: '/' + k } }))), T('out', { path: '/out' }), Field('f2', 'Your name', 'name'), Field('f3', 'Your phone number', 'phone', 'tel'), Check('ck', 'I agree the agent may contact me about this property and see my answers above and what I looked at on this page.', 'consent'), T('sendL', 'Send my details to the agent'), Btn('send', 'sendL', 'submit', true, ['budget', 'timeline', 'finance', 'name', 'phone', 'consent'].map((k) => ({ key: k, value: { path: '/' + k } }))), T('out2', { path: '/out2' }), CAP('c1', 'Nothing is sent unless you tick the box and tap send.')]), data(S, { budget: '', timeline: '', finance: '', name: '', phone: '', consent: false, out: '', out2: '' }), begin(S, 'root')];
    }
  };

  useEffect(() => { reset(); apply(initial(bot)); }, [bot]); // eslint-disable-line react-hooks/exhaustive-deps

  const say = (k: 'out' | 'out2', text: string) => apply([data(S, { [k]: text })]);

  const onAction = (name: string, c: Record<string, any>) => {
    if (name === 'find') {
      if (!compsList) return say('out', 'Loading this agent\'s listings, try again in a moment.');
      const r = matchProperties(l, compsList, ctxNum(c.maxPrice), ctxNum(c.minBeds));
      if (!r.length) { apply([comps(S, [Col('root', ['i1', 'f1', 'f2', 'go', 'out', 'c1'])]), data(S, { out: 'No other published listing from this agent matches. Try a higher price or fewer bedrooms.' })]); return; }
      const rows: any[] = []; const ids: string[] = [];
      r.forEach((x, i) => { const t = `r${i}t`; const b = `r${i}b`; const bl = `r${i}bl`; const sv = `r${i}s`; const svl = `r${i}sl`; const row = `r${i}`; const cd = `r${i}c`;
        rows.push(T(t, `${x.title}\n${[x.suburb, x.city].filter(Boolean).join(' · ')}\n${x.price} · ${[x.beds ? `${x.beds} bed` : '', x.baths ? `${x.baths} bath` : '', x.size ? `${x.size} m²` : ''].filter(Boolean).join(' · ')}`), T(bl, 'View'), Btn(b, bl, 'open', false, [{ key: 'slug', value: { literalString: x.slug } }]), T(svl, sl.has(x.slug) ? 'Saved' : 'Save'), Btn(sv, svl, 'saveOther', false, [{ key: 'slug', value: { literalString: x.slug } }]), Col(row, [t, b, sv]), CardC(cd, row)); ids.push(cd); });
      apply([comps(S, [Col('root', ['i1', 'f1', 'f2', 'go', 'out', ...ids, 'c1']), ...rows]), data(S, { out: `${r.length} match${r.length > 1 ? 'es' : ''} from this agent:` })]); return;
    }
    if (name === 'open') { if (c.slug) window.location.href = `?l=${encodeURIComponent(c.slug)}`; return; }
    if (name === 'saveOther') { const x = compsList?.find((q) => q.slug === c.slug); if (x) { const cur = readSaved(); if (!cur.some((q) => q.slug === x.slug)) { const n = toggleSaved(cur, { slug: x.slug, title: x.title, price: x.price, suburb: x.suburb, city: x.city, beds: x.beds, baths: x.baths, size: x.size }); writeSaved(n); window.dispatchEvent(new Event('pv-shortlist')); } say('out', 'Saved to your shortlist (open "Shortlist" at the top to see it).'); } return; }
    if (name === 'value') {
      if (!compsList) return say('out', 'Loading this agent\'s listings, try again in a moment.');
      const v = valuation({ suburb: l.suburb, city: l.city, size: l.size, price: l.price }, compsList);
      if (!v.ok) return say('out', v.reason!);
      const ask = v.vsAsk == null ? '' : `\nAsking price is ${Math.abs(v.vsAsk).toFixed(0)}% ${v.vsAsk >= 0 ? 'above' : 'below'} this estimate.`;
      return say('out', `Estimate ${rand(v.estimate!)} (range ${rand(v.low!)} to ${rand(v.high!)}).\nBased on ${v.n} comparable listing${v.n! > 1 ? 's' : ''}: ${v.basis}, median ${rand(v.ppsm!)} per m².${ask}`);
    }
    if (name === 'calc') {
      if (!price) return say('out', 'This listing has no readable price.');
      const f = finance(price, ctxNum(c.deposit) ?? 0, ctxNum(c.rate) ?? NaN, ctxNum(c.years) ?? NaN, ctxNum(c.income));
      if (!f.ok) return say('out', f.error!);
      const aff = f.affordable === null ? '' : f.affordable ? '\nYour income covers this repayment on the 30% rule of thumb.' : '\nYour income is below what the 30% rule of thumb asks for. A bigger deposit, a longer term or a cheaper home would help.';
      return say('out', `Bond ${rand(f.bond!)}\nMonthly repayment ${rand(f.monthly!)}\nIncome usually needed ${rand(f.incomeNeeded!)} a month (repayment at 30% of gross).\nTotal repaid ${rand(f.totalRepaid!)}, of which interest ${rand(f.interest!)}.${aff}`);
    }
    if (name === 'analyse') {
      if (nb.status === 'idle' || nb.status === 'error') nb.run();
      if (nb.status !== 'ok') return say('out', nb.status === 'error' ? 'Neighbourhood data could not be loaded. Trying again, tap the button once more in a moment.' : 'Loading nearby places…');
      const lines = nb.rows!.map((r) => `${r.label}: ${r.count ? `${r.count}, nearest ${fmtDist(r.nearestM!)}` : 'none mapped'}`);
      const miss = nb.rows!.filter((r) => !r.count).map((r) => r.label.split(',')[0].toLowerCase());
      return say('out', `${nb.covered} of ${nb.total} categories covered.\n${lines.join('\n')}${miss.length ? `\nNot mapped nearby: ${miss.join(', ')}.` : ''}`);
    }
    if (name === 'request') {
      if (!c.date) return say('out', 'Pick a date first.');
      if (!c.slot) return say('out', 'Pick a time of day.');
      if (!l.whatsapp) return say('out', 'This agent has not added a WhatsApp number. Use "Send my details" in the lead form below instead.');
      const d = new Date(String(c.date) + 'T12:00:00'); if (isNaN(d.getTime()) || d.getTime() < Date.now() - 864e5) return say('out', 'Pick a date that is today or later.');
      const slot = ({ morning: 'in the morning', afternoon: 'in the afternoon', late: 'late afternoon' } as any)[c.slot];
      const when = d.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' });
      const msg = `Hi, I would like to view "${l.title}"${l.suburb ? ` in ${l.suburb}` : ''} on ${when}, ${slot}.${c.name ? ` My name is ${c.name}.` : ''} Is that possible?`;
      say('out', `Ready: ${when}, ${slot}. WhatsApp should open now. If not, tap the button again.`);
      window.open(waUrl(l.whatsapp, msg), '_blank', 'noopener');
      return;
    }
    if (name === 'qualify' || name === 'submit') {
      const q = qualify({ budget: ctxNum(c.budget), price, timeline: String(c.timeline || ''), finance: String(c.finance || '') });
      if (!c.timeline || !c.finance) return say('out', 'Answer "When do you want to buy?" and "How will you pay?" first.');
      const text = `${q.tier} buyer (${q.score} out of 9): ${q.reasons.join(', ')}.`;
      if (name === 'qualify') return say('out', text);
      say('out', text);
      if (!c.consent) return say('out2', 'Tick the box to let the agent contact you.');
      if (!c.name && !c.phone) return say('out2', 'Add your name or phone number.');
      api('/public/lead', 'POST', { slug, sid: 'bot-' + Math.random().toString(36).slice(2, 10), name: c.name || '', phone: c.phone || '', consent: true, summary: `SalesBot: ${text} Budget ${c.budget ? rand(Number(c.budget)) : 'not given'}.\n${getEventsSummary()}`.slice(0, 1500) })
        .then(() => say('out2', 'Sent. The agent can now contact you about this property.')).catch((e) => say('out2', e.message || 'Could not send. Try the WhatsApp button instead.'));
    }
  };

  return (
    <section className="bg-[#FDFCF9] border border-[#E3DDD1] rounded-2xl p-3.5" data-testid="living-interface" aria-label="AI employees">
      <h2 className="text-sm font-semibold">Your AI property team</h2>
      <p className="text-xs text-[#4B544F] mb-2">Six helpers for this property. They run on the numbers and listings, they do not make things up.</p>
      <div className="flex gap-1.5 overflow-x-auto pb-1.5" role="tablist">
        {BOTS.map((b) => <button key={b.id} type="button" role="tab" aria-selected={bot === b.id} data-bot={b.id} onClick={() => setBot(b.id)} className={`shrink-0 min-h-[40px] px-3 rounded-full border text-[13px] font-medium ${bot === b.id ? 'bg-[#163A2E] text-white border-[#163A2E]' : 'bg-white text-[#1C221F] border-[#C9C1B2]'}`}>{b.name}</button>)}
      </div>
      <p className="text-[12px] text-[#4B544F] my-1.5"><b>{BOTS.find((b) => b.id === bot)!.name}</b>: {BOTS.find((b) => b.id === bot)!.role}</p>
      <A2Surface surface={surface} set={set} onAction={onAction} />
      <p className="mt-2.5 text-[10.5px] text-[#6B746E]">Interface format: Google A2UI (open source, Apache-2.0).</p>
    </section>
  );
}
