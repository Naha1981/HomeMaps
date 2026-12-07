// Free/open-source geo helpers (OpenStreetMap data, ODbL). No keys, no billing.
export interface LngLat { lng: number; lat: number }

export function haversineM(a: LngLat, b: LngLat): number {
  const R = 6371008.8;
  const toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR;
  const dLng = (b.lng - a.lng) * toR;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

type Ring = number[][];

function toXY(p: number[], o: LngLat): [number, number] {
  const k = 111320;
  return [(p[0] - o.lng) * k * Math.cos((o.lat * Math.PI) / 180), (p[1] - o.lat) * k];
}

function pointInRing(pt: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function polygonsOf(geom: any): Ring[][] {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  return [];
}

/** Metres from a point to a building polygon (0 when inside). */
export function distanceToBuilding(pin: LngLat, geom: any): number {
  let best = Infinity;
  for (const poly of polygonsOf(geom)) {
    const outer = poly[0].map((p) => toXY(p, pin));
    if (pointInRing([0, 0], outer)) return 0;
    for (let i = 0; i < outer.length - 1; i++) best = Math.min(best, segDist([0, 0], outer[i], outer[i + 1]));
  }
  return best;
}

export function centroidOf(geom: any): LngLat | null {
  const polys = polygonsOf(geom);
  if (!polys.length) return null;
  let big = polys[0][0];
  let bigA = -1;
  for (const poly of polys) {
    const r = poly[0];
    let a = 0;
    for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
    if (Math.abs(a) > bigA) { bigA = Math.abs(a); big = r; }
  }
  let cx = 0, cy = 0, a = 0;
  for (let i = 0; i < big.length - 1; i++) {
    const f = big[i][0] * big[i + 1][1] - big[i + 1][0] * big[i][1];
    a += f; cx += (big[i][0] + big[i + 1][0]) * f; cy += (big[i][1] + big[i + 1][1]) * f;
  }
  if (!a) return { lng: big[0][0], lat: big[0][1] };
  return { lng: cx / (3 * a), lat: cy / (3 * a) };
}

export interface PlaceHit { name: string; lat: number; lng: number; distanceM: number; source: string }

/** Nominatim geocode, South Africa only, hard-bounded to a box around the property. */
export async function geocodeNear(query: string, near: LngLat, halfDeg = 0.3): Promise<PlaceHit | null> {
  const vb = [near.lng - halfDeg, near.lat + halfDeg, near.lng + halfDeg, near.lat - halfDeg].join(',');
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=za&bounded=1&viewbox=' +
    vb + '&q=' + encodeURIComponent(query);
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('geocoder ' + res.status);
  const rows: any[] = await res.json();
  const hits = rows
    .map((r) => ({
      name: String(r.name || r.display_name || query).split(',')[0],
      lat: Number(r.lat),
      lng: Number(r.lon),
    }))
    .filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lng))
    .map((h) => ({ ...h, distanceM: haversineM(near, h), source: 'OpenStreetMap Nominatim' }))
    .sort((a, b) => a.distanceM - b.distanceM);
  return hits[0] || null;
}

/** Approximate footprint area in square metres (outer rings). */
export function areaM2(geom: any): number {
  let tot = 0;
  for (const poly of polygonsOf(geom)) {
    const o = { lng: poly[0][0][0], lat: poly[0][0][1] };
    const r = poly[0].map((p) => toXY(p, o));
    let a = 0;
    for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
    tot += Math.abs(a) / 2;
  }
  return tot;
}
