import { POINT } from './samplePins';
// No-sign-in agent demo (?view=agent&demo=1). Sample data held in memory only:
// nothing is saved, sent or shared, and no real account is touched.
const now = Date.now();
const L = (id: string, slug: string, title: string, price: string, beds: number, baths: number, size: number, at: { lat: number; lng: number } = POINT.apartment, status = 'for_sale') => ({ id, slug, title, suburb: 'Rosebank', city: 'Johannesburg', price, beds, baths, size, lat: at.lat, lng: at.lng, status, description: 'Bright, light-filled home in the heart of Rosebank, close to the Gautrain, shops and good schools.', whatsapp: '27000000000', published: true });
const P = (id: string) => `/api/public/photo?id=${id}`;
let listings: any[] = [
  { ...L('d1', 'new-listing-a43f69', 'Rosebank apartment', 'R 1 800 000', 2, 1, 90), coverUrl: P('416c9babfd0959c24a6403b8'), visitors: 3, leads: 1 },
  { ...L('d2', 'new-listing-d932ea', 'Rosebank townhouse', 'R 2 600 000', 3, 2, 130, POINT.townhouse, 'under_offer'), coverUrl: P('48abba1e51e7b16ce16b7465'), visitors: 0, leads: 0 },
  { ...L('d3', 'test-rosebank-penthouse-aac5db', 'Rosebank penthouse', 'R 3 500 000', 3, 3, 160, POINT.penthouse, 'sold'), coverUrl: P('416c9babfd0959c24a6403b8'), visitors: 0, leads: 0 },
];
const ev = (sid: string, mins: number, event: string, props: Record<string, unknown> = {}) => ({ ts: now - mins * 60000, sid, event, ...props });
const events = [
  ev('s-hot', 42, 'listing_page_view'), ev('s-hot', 41, 'rooms_open'), ev('s-hot', 40, 'room_view', { room: 'room-1', dwellSeconds: 38 }), ev('s-hot', 39, 'room_view', { room: 'room-2', dwellSeconds: 31 }), ev('s-hot', 36, 'viewing_cta_click'), ev('s-hot', 35, 'whatsapp_cta_click', { button: 'ask' }),
  ev('s-warm', 130, 'listing_page_view'), ev('s-warm', 128, 'rooms_open'), ev('s-warm', 127, 'room_view', { room: 'room-1', dwellSeconds: 20 }),
  ev('s-cold', 300, 'listing_page_view'),
];
const leads = [{ sid: 's-hot', name: 'Sample Buyer', phone: '0000000000', consent_ts: now - 34 * 60000, summary: 'SalesBot: Warm buyer (6 out of 9): buying in 1 to 3 months, still needs a bond, budget covers the asking price.' }];
const err = (m: string, status = 400) => Promise.reject(Object.assign(new Error(m), { status }));
export const isDemo = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1';

export async function demoApi(path: string, method: string, body: any): Promise<any> {
  if (path === '/me') return { user: { name: 'Demo agent', email: 'demo@example.invalid' } };
  if (path === '/auth/logout') return { ok: true };
  if (path === '/listings' && method === 'GET') return { listings };
  if (path === '/listings' && method === 'POST') { const x = L('d' + (listings.length + 1), 'demo-new-' + (listings.length + 1), String(body?.title || 'New listing'), '', 0, 0, 0); x.published = false; x.lat = null as any; x.lng = null as any; x.description = ''; x.whatsapp = ''; listings = [x, ...listings]; return { id: x.id, slug: x.slug }; }
  let m = path.match(/^\/listings\/([^/]+)$/);
  if (m) {
    const x = listings.find((q) => q.id === m![1]); if (!x) return err('not found', 404);
    if (method === 'GET') return { listing: x, photos: [] };
    if (method === 'PUT') { Object.assign(x, body || {}); return { ok: true }; }
  }
  m = path.match(/^\/listings\/([^/]+)\/leads$/);
  if (m && method === 'GET') return m[1] === 'd1' ? { events, leads } : { events: [], leads: [] };
  if (/photos/.test(path)) return err('Photos are off in the demo. Sign up for a free account to add photos.');
  return err('Not available in the demo.');
}
