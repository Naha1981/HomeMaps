// Pure logic for the Living Interface assistants. No network, no randomness, no AI guessing:
// every number shown to a buyer comes from the maths or the data below.
export interface Comp { slug: string; title: string; suburb: string; city: string; price: string; beds: number; baths: number; size: number }
export interface NearEl { lat: number; lng: number; tags: Record<string, string> }

/** "R 1 950 000", "R1,950,000", "1.95m" -> 1950000. Returns null when it cannot be read as a price. */
export function parsePrice(s: string | null | undefined): number | null {
  if (!s) return null;
  const t = String(s).toLowerCase().replace(/,/g, '.').replace(/\s+/g, '');
  const m = t.match(/(\d+(?:\.\d+)?)m\b/);
  if (m) return Math.round(parseFloat(m[1]) * 1e6);
  const digits = String(s).replace(/[^\d]/g, '');
  const n = digits ? parseInt(digits, 10) : NaN;
  return Number.isFinite(n) && n >= 10000 ? n : null;
}

export const rand = (n: number) => 'R ' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function pmt(principal: number, annualRatePct: number, years: number): number {
  const n = Math.round(years * 12);
  if (principal <= 0 || n <= 0) return 0;
  const r = annualRatePct / 1200;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

export function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ---------- FinanceBot ----------
export interface FinanceResult { ok: boolean; error?: string; bond?: number; monthly?: number; incomeNeeded?: number; affordable?: boolean | null; totalRepaid?: number; interest?: number }
export function finance(price: number, deposit: number, ratePct: number, years: number, grossIncome: number | null): FinanceResult {
  if (!(price > 0)) return { ok: false, error: 'This listing has no readable price.' };
  if (!(ratePct >= 0 && ratePct <= 40)) return { ok: false, error: 'Enter an interest rate between 0 and 40.' };
  if (!(years >= 1 && years <= 30)) return { ok: false, error: 'Enter a term between 1 and 30 years.' };
  if (!(deposit >= 0) || deposit >= price) return { ok: false, error: 'The deposit must be less than the price.' };
  const bond = price - deposit;
  const monthly = pmt(bond, ratePct, years);
  const incomeNeeded = monthly / 0.3; // common bank rule of thumb: repayment up to 30% of gross income
  const total = monthly * years * 12;
  return { ok: true, bond, monthly, incomeNeeded, affordable: grossIncome && grossIncome > 0 ? grossIncome >= incomeNeeded : null, totalRepaid: total, interest: total - bond };
}

// ---------- ValuationBot ----------
export interface ValuationResult { ok: boolean; reason?: string; estimate?: number; low?: number; high?: number; basis?: string; n?: number; ppsm?: number; vsAsk?: number | null; comps?: { title: string; price: number; size: number }[] }
export function valuation(self: { suburb: string; city: string; size: number; price: string }, comps: Comp[]): ValuationResult {
  const usable = comps.map((c) => ({ ...c, p: parsePrice(c.price) })).filter((c) => c.p && c.size > 0) as (Comp & { p: number })[];
  if (!(self.size > 0)) return { ok: false, reason: 'This listing has no floor size, so a price per m² estimate is not possible.' };
  const sub = (x: string) => (x || '').trim().toLowerCase();
  let pool = usable.filter((c) => sub(c.suburb) && sub(c.suburb) === sub(self.suburb));
  let basis = `${self.suburb} listings by this agent`;
  if (pool.length < 2) { pool = usable.filter((c) => sub(c.city) && sub(c.city) === sub(self.city)); basis = `${self.city || 'same-city'} listings by this agent`; }
  if (pool.length < 2) return { ok: false, reason: `Not enough comparable listings to estimate a value. At least 2 other published listings with a price and size are needed; this agent has ${usable.length} in total.` };
  const ppsm = median(pool.map((c) => c.p / c.size));
  const estimate = ppsm * self.size;
  const ask = parsePrice(self.price);
  return { ok: true, estimate, low: estimate * 0.9, high: estimate * 1.1, basis, n: pool.length, ppsm, vsAsk: ask ? ((ask - estimate) / estimate) * 100 : null, comps: pool.slice(0, 3).map((c) => ({ title: c.title, price: c.p, size: c.size })) };
}

// ---------- PropertyBot ----------
export function matchProperties(self: { slug?: string; suburb: string; price: string }, comps: Comp[], maxPrice: number | null, minBeds: number | null): (Comp & { p: number | null })[] {
  const sub = (x: string) => (x || '').trim().toLowerCase();
  return comps
    .map((c) => ({ ...c, p: parsePrice(c.price) }))
    .filter((c) => (maxPrice ? c.p !== null && c.p <= maxPrice : true) && (minBeds ? c.beds >= minBeds : true))
    .sort((a, b) => Number(sub(b.suburb) === sub(self.suburb)) - Number(sub(a.suburb) === sub(self.suburb)) || (a.p ?? 1e12) - (b.p ?? 1e12))
    .slice(0, 5);
}

// ---------- LocationBot ----------
const R = 6371008.8;
export function distM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const t = Math.PI / 180;
  const dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export const NB_CATS: { key: string; label: string; test: (t: Record<string, string>) => boolean }[] = [
  { key: 'schools', label: 'Schools', test: (t) => t.amenity === 'school' || t.amenity === 'kindergarten' },
  { key: 'health', label: 'Clinics, doctors, pharmacies, hospitals', test: (t) => ['hospital', 'clinic', 'doctors', 'pharmacy'].includes(t.amenity) },
  { key: 'shops', label: 'Supermarkets and shops', test: (t) => ['supermarket', 'mall', 'convenience'].includes(t.shop) },
  { key: 'food', label: 'Restaurants and cafes', test: (t) => ['restaurant', 'cafe', 'fast_food'].includes(t.amenity) },
  { key: 'transport', label: 'Transport (bus, rail, taxi)', test: (t) => t.highway === 'bus_stop' || t.railway === 'station' || t.railway === 'halt' || t.amenity === 'taxi' },
  { key: 'parks', label: 'Parks and playgrounds', test: (t) => t.leisure === 'park' || t.leisure === 'playground' },
  { key: 'police', label: 'Police stations', test: (t) => t.amenity === 'police' },
];
export interface NbRow { key: string; label: string; count: number; nearestM: number | null; nearestName: string | null }
export function summariseNearby(origin: { lat: number; lng: number }, els: NearEl[]): { rows: NbRow[]; covered: number; total: number } {
  const rows: NbRow[] = NB_CATS.map((c) => {
    const hits = els.filter((e) => c.test(e.tags || {})).map((e) => ({ d: distM(origin, e), name: e.tags?.name || null })).sort((a, b) => a.d - b.d);
    return { key: c.key, label: c.label, count: hits.length, nearestM: hits[0] ? Math.round(hits[0].d) : null, nearestName: hits[0]?.name ?? null };
  });
  return { rows, covered: rows.filter((r) => r.count > 0).length, total: rows.length };
}
export const fmtDist = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

// ---------- SalesBot ----------
export function qualify(a: { budget: number | null; price: number | null; timeline: string; finance: string }): { score: number; tier: 'Hot' | 'Warm' | 'Cool'; reasons: string[] } {
  let score = 0; const reasons: string[] = [];
  const tl: Record<string, number> = { now: 3, '1-3': 2, '3-6': 1, looking: 0 };
  const fin: Record<string, number> = { approved: 3, cash: 3, need: 1, unsure: 0 };
  const tlabel: Record<string, string> = { now: 'ready to buy now', '1-3': 'buying in 1 to 3 months', '3-6': 'buying in 3 to 6 months', looking: 'just looking' };
  const flabel: Record<string, string> = { approved: 'bond pre-approved', cash: 'cash buyer', need: 'still needs a bond', unsure: 'finance not sorted' };
  score += tl[a.timeline] ?? 0; if (tlabel[a.timeline]) reasons.push(tlabel[a.timeline]);
  score += fin[a.finance] ?? 0; if (flabel[a.finance]) reasons.push(flabel[a.finance]);
  if (a.budget && a.price) {
    if (a.budget >= a.price * 0.9) { score += 3; reasons.push('budget covers the asking price'); }
    else if (a.budget >= a.price * 0.75) { score += 1; reasons.push('budget is 75% to 90% of the asking price'); }
    else reasons.push('budget is well below the asking price');
  } else reasons.push('budget not given');
  return { score, tier: score >= 7 ? 'Hot' : score >= 4 ? 'Warm' : 'Cool', reasons };
}

// ---------- Shortlist (browser storage only, never leaves the device) ----------
export interface Saved { slug: string; title: string; price: string; suburb: string; city: string; beds: number; baths: number; size: number; saved: number }
const KEY = 'pv_shortlist_v1';
export function readSaved(store: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): Saved[] {
  try { const v = JSON.parse(store?.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => x && typeof x.slug === 'string') : []; } catch { return []; }
}
export function writeSaved(list: Saved[], store: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null) {
  try { store?.setItem(KEY, JSON.stringify(list.slice(0, 50))); } catch { /* storage full or blocked */ }
}
export function toggleSaved(list: Saved[], item: Omit<Saved, 'saved'>): Saved[] {
  return list.some((x) => x.slug === item.slug) ? list.filter((x) => x.slug !== item.slug) : [{ ...item, saved: Date.now() }, ...list];
}
