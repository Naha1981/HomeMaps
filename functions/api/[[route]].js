// Multi-tenant API for Property Vision. Cloudflare Pages Function + D1. No third-party services.
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const rid = (n = 12) => hex(crypto.getRandomValues(new Uint8Array(n)));
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const bad = (m, s = 400) => json({ error: m }, s);

async function pbkdf2(pw, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256));
}
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const cookieOf = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find((c) => c[0] === name)?.[1];
const safeEq = (a, b) => a.length === b.length && [...a].reduce((x, c, i) => x | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'listing';
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v, n) => (v == null ? null : String(v).slice(0, n));

async function userOf(env, req) {
  const t = cookieOf(req, 'pv_session');
  if (!t) return null;
  const row = await env.DB.prepare('SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?').bind(await sha(t), Date.now()).first();
  return row || null;
}
async function startSession(env, userId) {
  const token = rid(32);
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires) VALUES (?,?,?)').bind(await sha(token), userId, Date.now() + 30 * 864e5).run();
  return `pv_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`;
}
async function limited(env, req, kind, extra, max, windowMs, record = true) {
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const k = kind + ':' + (await sha(ip + '|' + (extra || ''))).slice(0, 24);
  const since = Date.now() - windowMs;
  const r = await env.DB.prepare('SELECT COUNT(*) c FROM attempts WHERE k = ? AND ts > ?').bind(k, since).first();
  if (r.c >= max) return true;
  if (record) await env.DB.prepare('INSERT INTO attempts (k, ts) VALUES (?,?)').bind(k, Date.now()).run();
  if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM attempts WHERE ts < ?').bind(Date.now() - 864e5).run();
  return false;
}
const newCode = () => rid(5).toUpperCase().match(/.{1,4}/g).join('-');
const listingOut = (r) => ({ id: r.id, slug: r.slug, title: r.title, suburb: r.suburb, city: r.city, price: r.price, beds: r.beds, baths: r.baths, size: r.size, lat: r.lat, lng: r.lng, description: r.description, whatsapp: r.whatsapp, published: !!r.published, status: ['under_offer', 'sold'].includes(r.status) ? r.status : 'for_sale', updated: r.updated });

const ROOMS = ['living_room', 'kitchen', 'bedroom', 'bathroom', 'dining_room', 'outdoor', 'other'];
export async function onRequest({ request, env, params }) {
  const url = new URL(request.url);
  const path = '/' + (Array.isArray(params.route) ? params.route.join('/') : params.route || '');
  const m = request.method;
  if (!env.DB) return bad('storage not configured', 503);
  // Mutations must come from our own page (blocks cross-site form posts).
  if (m !== 'GET' && m !== 'HEAD' && request.headers.get('x-pv') !== '1') return bad('forbidden', 403);
  try {
    // ---------- public (buyer) ----------
    if (path === '/public/listing' && m === 'GET') {
      const l = await env.DB.prepare('SELECT * FROM listings WHERE slug = ? AND published = 1').bind(url.searchParams.get('slug') || '').first();
      if (!l) return bad('not found', 404);
      const ph = await env.DB.prepare('SELECT id, name, position, room, room_conf, room_src, (depth IS NOT NULL) AS has3d FROM photos WHERE listing_id = ? ORDER BY position').bind(l.id).all();
      const o = listingOut(l); delete o.id;
      return json({ listing: o, photos: ph.results });
    }
    if (path === '/public/comps' && m === 'GET') {
      const l = await env.DB.prepare('SELECT id, user_id FROM listings WHERE slug = ? AND published = 1').bind(url.searchParams.get('slug') || '').first();
      if (!l) return bad('not found', 404);
      const r = await env.DB.prepare('SELECT slug, title, suburb, city, price, beds, baths, size FROM listings WHERE user_id = ? AND published = 1 AND id != ? ORDER BY updated DESC LIMIT 60').bind(l.user_id, l.id).all();
      return json({ listings: r.results });
    }
    if (path === '/public/pins' && m === 'GET') {
      const l = await env.DB.prepare('SELECT id, user_id FROM listings WHERE slug = ? AND published = 1').bind(url.searchParams.get('slug') || '').first();
      if (!l) return bad('not found', 404);
      const r = await env.DB.prepare('SELECT l.id, l.slug, l.title, l.suburb, l.city, l.price, l.beds, l.baths, l.size, l.lat, l.lng, l.whatsapp, l.status, (SELECT id FROM photos WHERE listing_id = l.id ORDER BY position LIMIT 1) AS cover FROM listings l WHERE l.user_id = ? AND l.published = 1 AND l.lat IS NOT NULL AND l.lng IS NOT NULL ORDER BY l.updated DESC LIMIT 80').bind(l.user_id).all();
      return json({ pins: r.results.map((x) => ({ slug: x.slug, title: x.title, suburb: x.suburb, city: x.city, price: x.price, beds: x.beds, baths: x.baths, size: x.size, lat: x.lat, lng: x.lng, whatsapp: x.whatsapp, status: ['under_offer', 'sold'].includes(x.status) ? x.status : 'for_sale', coverUrl: x.cover ? '/api/public/photo?id=' + x.cover : null, current: x.id === l.id })) });
    }
    if (path === '/public/places' && m === 'GET') {
      const CATS = { schools: 'nwr[amenity~"^(school|kindergarten)$"]', shops: 'nwr[shop~"^(supermarket|mall|convenience)$"]', hospitals: 'nwr[amenity~"^(hospital|clinic|doctors)$"]', pharmacies: 'nwr[amenity=pharmacy]', restaurants: 'nwr[amenity~"^(restaurant|cafe|fast_food)$"]', parks: 'nwr[leisure~"^(park|playground)$"]', transport: 'nwr[highway=bus_stop];nwr[railway~"^(station|tram_stop)$"]', police: 'nwr[amenity=police]' };
      const cat = url.searchParams.get('cat') || '';
      const la = Number(url.searchParams.get('lat')), lo = Number(url.searchParams.get('lng'));
      const r = Math.min(8000, Math.max(300, Number(url.searchParams.get('r')) || 2000));
      if (!CATS[cat] || !Number.isFinite(la) || !Number.isFinite(lo)) return bad('bad params', 400);
      const around = `(around:${r},${la.toFixed(5)},${lo.toFixed(5)})`;
      const q = `[out:json][timeout:25];(${CATS[cat].split(';').map((x) => x + around + ';').join('')});out center 60;`;
      for (const ep of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
        try {
          const rr = await fetch(ep, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'NahaLabsPropertyVision/1.0 (ai-solutions@nahalabs.co.za)', accept: 'application/json' }, body: 'data=' + encodeURIComponent(q) });
          const t = await rr.text();
          if (!rr.ok || t[0] !== '{') continue;
          const j = JSON.parse(t);
          const items = (j.elements || []).map((e) => ({ lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, name: (e.tags && e.tags.name) || '' })).filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lng));
          return json({ cat, r, items });
        } catch (e) { /* next */ }
      }
      try {
        const TERMS = { schools: ['school'], shops: ['supermarket', 'shopping centre'], hospitals: ['hospital', 'clinic'], pharmacies: ['pharmacy'], restaurants: ['restaurant', 'cafe'], parks: ['park'], transport: ['bus stop', 'train station'], police: ['police station'] };
        const dl = r / 111320, dg = dl / Math.cos((la * Math.PI) / 180), vb = [lo - dg, la + dl, lo + dg, la - dl].join(',');
        const items = []; let ok = 0;
        for (const term of TERMS[cat]) {
          const rr = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&bounded=1&limit=40&q=${encodeURIComponent(term)}&viewbox=${vb}`, { headers: { 'user-agent': 'NahaLabsPropertyVision/1.0 (ai-solutions@nahalabs.co.za)' } });
          if (rr.ok) { ok++; for (const x of await rr.json()) items.push({ lat: Number(x.lat), lng: Number(x.lon), name: x.name || '' }); }
          await new Promise((k) => setTimeout(k, 1100));
        }
        if (ok) return json({ cat, r, items, source: 'nominatim' });
      } catch (e) { /* fall through */ }
      return bad('places source unavailable', 502);
    }
    if (path === '/public/mapcmd' && m === 'POST') {
      const body = await request.json().catch(() => ({}));
      const text = String(body.text || '').slice(0, 200).trim();
      if (!text) return bad('empty command', 400);
      const ACTIONS = ['scheduleViewing', 'calculateAffordability', 'showRoomPhotos', 'compareRooms', 'flyTo', 'showNearbyPlaces', 'drawRoute', 'compareProperties', 'filterProperties', 'reset'];
      const CATN = ['schools', 'shops', 'hospitals', 'pharmacies', 'restaurants', 'parks', 'transport', 'police'];
      const parseMoney = (t) => { const x = /r?\s*([\d][\d\s.,]*)\s*(m|million|k|thousand)?/i.exec(t); if (!x) return null; let n = parseFloat(x[1].replace(/[\s,]/g, '')); if (!Number.isFinite(n)) return null; const u = (x[2] || '').toLowerCase(); if (u === 'm' || u === 'million') n *= 1e6; else if (u === 'k' || u === 'thousand') n *= 1e3; return Math.round(n); };
      const catOf = (t) => { t = t.toLowerCase(); if (/school|kinder|creche/.test(t)) return 'schools'; if (/shop|supermarket|mall|grocer|store/.test(t)) return 'shops'; if (/hospital|clinic|doctor/.test(t)) return 'hospitals'; if (/pharmac|chemist/.test(t)) return 'pharmacies'; if (/restaurant|cafe|coffee|food/.test(t)) return 'restaurants'; if (/park|playground/.test(t)) return 'parks'; if (/bus|taxi|train|station|transport|gautrain/.test(t)) return 'transport'; if (/police/.test(t)) return 'police'; return null; };
      const roomOf = (t) => { t = t.toLowerCase(); if (/kitchen/.test(t)) return 'kitchen'; if (/bathroom|shower|toilet|bath\b/.test(t)) return 'bathroom'; if (/bedroom|\bbed\b/.test(t)) return 'bedroom'; if (/dining|dinning/.test(t)) return 'dining_room'; if (/living|lounge|sitting/.test(t)) return 'living_room'; if (/garden|patio|balcony|pool|outdoor/.test(t)) return 'outdoor'; return null; };
      const rules = (t) => {
        const l = t.toLowerCase();
        let x;
        if (/^(reset|clear|start over|show all)/.test(l)) return { action: 'reset' };
        if ((x = /(?:fly|take|go|show|zoom|jump|move)(?:\s+me)?\s+to\s+(.+)$/i.exec(t))) return { action: 'flyTo', place: x[1].replace(/[.?!]+$/, '').trim() };
        { const rm = roomOf(l); if (rm && /compare/.test(l)) return { action: 'compareRooms', room: rm }; if (rm) return { action: 'showRoomPhotos', room: rm }; }
        if (/afford|bond|repay|mortgage|monthly|per month|a month|instal?ment|can i buy|what would i pay/.test(l)) return { action: 'calculateAffordability' };
        if (/view(ing)?\b|book a (tour|visit)|schedule|see (it|the (house|home|place))|visit/.test(l) && !/(fly|show).*(to)/.test(l)) return { action: 'scheduleViewing' };
        if (/compare/.test(l)) return { action: 'compareProperties' };
        if (/(route|directions?|how do i get|walk|drive|navigate).*(nearest|closest|to)/.test(l) || /nearest|closest/.test(l)) { const c = catOf(l) || 'shops'; return { action: 'drawRoute', category: c, mode: /walk|foot/.test(l) ? 'foot' : 'driving' }; }
        if (/(propert|home|house|listing|flat|apartment).*(below|under|less than|cheaper than|up to|max)/.test(l) || /(below|under|less than|cheaper than)\s*r?\s*\d/.test(l)) { const n = parseMoney(l.split(/below|under|less than|cheaper than|up to|max/).pop()); if (n) return { action: 'filterProperties', maxPrice: n }; }
        const c = catOf(l); if (c) { const km = /(\d+(?:\.\d+)?)\s*km/.exec(l); return { action: 'showNearbyPlaces', category: c, radiusKm: km ? Math.min(8, Number(km[1])) : 2 }; }
        return null;
      };
      let out = null, via = 'ai', aiErr = '', aiModel = '', aiRaw = '';
      if (env.AI) {
        try {
          const sys = `You convert a property buyer's map command into ONE JSON object. Allowed actions only: flyTo{place}, showNearbyPlaces{category in [${CATN.join(',')}], radiusKm number 0.5-8}, drawRoute{category in [${CATN.join(',')}], mode "driving"|"foot"} (route from the current home to the nearest place of that category), compareProperties{} (compare listed homes nearby), calculateAffordability{} (bond repayment on this home), scheduleViewing{} (book a viewing with the agent), showRoomPhotos{room in [living_room,kitchen,bedroom,bathroom,dining_room,outdoor]} (show the listing's real photos of that room), compareRooms{room} (compare the photos of two rooms of the same type), filterProperties{maxPrice number in rand, e.g. R2m = 2000000}, reset{}. Output only JSON like {"action":"flyTo","place":"Sandton"}. If the command fits none, output {"action":"none"}.`;
          let r = null;
          for (const mdl of ['@cf/meta/llama-3.2-3b-instruct', '@cf/meta/llama-3.1-8b-instruct-fp8', '@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/mistralai/mistral-small-3.1-24b-instruct']) {
            try { r = await env.AI.run(mdl, { messages: [{ role: 'system', content: sys }, { role: 'user', content: text }], max_tokens: 120, temperature: 0 }); aiModel = mdl; break; } catch (e2) { aiErr = String(e2 && e2.message || e2).slice(0, 120); }
          }
          if (!r) throw new Error(aiErr);
          if (r.response && typeof r.response === 'object') out = r.response;
          const raw = typeof r.response === 'object' ? '' : String(r.response || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) || '');
          const mm = /\{[\s\S]*\}/.exec(raw);
          aiRaw = raw.slice(0, 160); if (mm && !out) out = JSON.parse(mm[0]);
        } catch (e) { out = null; aiErr = String(e && e.message || e).slice(0, 160); }
      }
      // Validate: whitelist only, typed args only. Anything else is dropped.
      const clean = (o) => {
        if (!o || !ACTIONS.includes(o.action)) return null;
        const a = { action: o.action };
        if (o.action === 'showRoomPhotos' || o.action === 'compareRooms') { if (!ROOMS.includes(o.room)) return null; a.room = o.room; }
        if (o.action === 'flyTo') { a.place = String(o.place || '').slice(0, 80).replace(/[<>]/g, ''); if (!a.place) return null; }
        if (o.action === 'showNearbyPlaces') { if (!CATN.includes(o.category)) return null; a.category = o.category; a.radiusKm = Math.min(8, Math.max(0.5, Number(o.radiusKm) || 2)); }
        if (o.action === 'drawRoute') { if (!CATN.includes(o.category)) return null; a.category = o.category; a.mode = o.mode === 'foot' ? 'foot' : 'driving'; }
        if (o.action === 'filterProperties') { const n = Number(o.maxPrice); if (!Number.isFinite(n) || n < 10000 || n > 1e9) return null; a.maxPrice = Math.round(n); }
        return a;
      };
      let act = clean(out);
      if (!act) { via = 'rules'; if (aiRaw && body.debug) aiErr = 'raw:' + aiRaw; act = clean(rules(text)); }
      if (!act) return json({ ok: false, via, message: 'I can fly to a place, show schools/shops/clinics nearby, route to the nearest one, filter homes by price, or compare homes.' });
      return json({ ok: true, via, ...act, ...(body.debug && aiRaw ? { aiRaw } : {}), ...(via === 'ai' ? { model: aiModel } : {}), ...(aiErr ? { aiErr } : {}) });
    }
    if (path === '/public/nearby' && m === 'GET') {
      const l = await env.DB.prepare('SELECT lat, lng FROM listings WHERE slug = ? AND published = 1').bind(url.searchParams.get('slug') || '').first();
      if (!l || l.lat == null || l.lng == null) return bad('not found', 404);
      const la = Number(l.lat).toFixed(4), lo = Number(l.lng).toFixed(4);
      const ck = new Request(`https://nearby.cache.invalid/${la}/${lo}`);
      const cache = caches.default;
      const hit = await cache.match(ck);
      if (hit) return new Response(hit.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'hit' } });
      const q = `[out:json][timeout:25];(nwr(around:1500,${la},${lo})[amenity~"^(school|kindergarten|hospital|clinic|doctors|pharmacy|restaurant|cafe|fast_food|police|taxi)$"];nwr(around:1500,${la},${lo})[shop~"^(supermarket|mall|convenience)$"];nwr(around:1500,${la},${lo})[highway=bus_stop];nwr(around:1500,${la},${lo})[railway~"^(station|halt)$"];nwr(around:1500,${la},${lo})[leisure~"^(park|playground)$"];);out tags center 400;`;
      for (const ep of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
        try {
          const r = await fetch(ep, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'NahaLabsPropertyVision/1.0 (ai-solutions@nahalabs.co.za)', accept: 'application/json' }, body: 'data=' + encodeURIComponent(q) });
          const t = await r.text();
          if (!r.ok || t[0] !== '{') continue;
          const j = JSON.parse(t);
          const body = JSON.stringify({ lat: Number(l.lat), lng: Number(l.lng), elements: (j.elements || []).map((e) => ({ lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, tags: Object.fromEntries(['amenity', 'shop', 'highway', 'railway', 'leisure', 'name'].filter((k) => e.tags && e.tags[k]).map((k) => [k, e.tags[k]])) })).filter((e) => e.lat != null) });
          await cache.put(ck, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' } }));
          return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'miss' } });
        } catch (e) { /* try next */ }
      }
      // Fallback: Nominatim bounded searches (OpenStreetMap data, 1 request per second per their policy).
      try {
        const els = [];
        const la0 = Number(l.lat), lo0 = Number(l.lng), dl = 1500 / 111320, dg = dl / Math.cos((la0 * Math.PI) / 180);
        const vb = [lo0 - dg, la0 + dl, lo0 + dg, la0 - dl].join(',');
        let okCount = 0;
        for (const term of ['school', 'clinic', 'pharmacy', 'hospital', 'supermarket', 'restaurant', 'cafe', 'bus stop', 'park', 'police station']) {
          const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&bounded=1&limit=40&q=${encodeURIComponent(term)}&viewbox=${vb}`, { headers: { 'user-agent': 'NahaLabsPropertyVision/1.0 (ai-solutions@nahalabs.co.za)' } });
          if (r.ok) { okCount++; for (const x of await r.json()) els.push({ lat: Number(x.lat), lng: Number(x.lon), tags: { [x.category]: x.type, name: x.name || '' } }); }
          await new Promise((ok) => setTimeout(ok, 1100));
        }
        if (okCount >= 8) {
          const seen = new Set(); const uniq = els.filter((e) => { const k = e.lat + ',' + e.lng + JSON.stringify(e.tags); if (seen.has(k)) return false; seen.add(k); return true; });
          const body = JSON.stringify({ lat: la0, lng: lo0, elements: uniq, source: 'nominatim' });
          await cache.put(ck, new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' } }));
          return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'miss' } });
        }
      } catch (e) { /* fall through */ }
      return bad('neighbourhood data source unavailable', 502);
    }
    if (path === '/public/photo' && m === 'GET') {
      const wantDepth = url.searchParams.get('depth') === '1';
      const r = await env.DB.prepare(`SELECT p.mime, ${wantDepth ? 'p.depth' : 'p.data'} AS data FROM photos p JOIN listings l ON l.id = p.listing_id WHERE p.id = ? AND l.published = 1`).bind(url.searchParams.get('id') || '').first();
      if (!r || !r.data) return bad('not found', 404);
      return new Response(new Uint8Array(r.data), { headers: { 'content-type': wantDepth ? 'image/jpeg' : r.mime, 'cache-control': 'public, max-age=300' } });
    }
    if (path === '/public/event' && m === 'POST') {
      const b = await request.json();
      const l = await env.DB.prepare('SELECT id FROM listings WHERE slug = ? AND published = 1').bind(String(b.slug || '')).first();
      if (!l || !/^[\w-]{8,64}$/.test(String(b.sid || ''))) return bad('bad request');
      const evs = (Array.isArray(b.events) ? b.events : []).slice(0, 40);
      const cnt = await env.DB.prepare('SELECT COUNT(*) c FROM events WHERE listing_id = ? AND sid = ?').bind(l.id, b.sid).first();
      if (cnt.c > 600) return json({ ok: true, dropped: true });
      const allowed = new Set(['listing_page_view', 'map_ready', 'zoom_in', 'zoom_out', 'rotate_left', 'rotate_right', 'tilt_up', 'tilt_down', 'top_down_view', 'reset_view', 'full_screen_enter', 'fly_to_viewpoint', 'command_used', 'whatsapp_cta_click', 'viewing_cta_click', 'rooms_open', 'room_view', 'rooms_close', 'poi_search', 'place_search', 'tour_view']);
      const stmts = evs.filter((e) => allowed.has(e.event)).map((e) => env.DB.prepare('INSERT INTO events (listing_id, sid, ts, event, props) VALUES (?,?,?,?,?)').bind(l.id, b.sid, Number(e.ts) || Date.now(), e.event, JSON.stringify({ viewpointId: str(e.viewpointId, 40), cameraMode: str(e.cameraMode, 10), outcome: str(e.outcome, 10), action: str(e.action, 30), room: str(e.room, 40), dwellSeconds: num(e.dwellSeconds), category: str(e.category, 30) })));
      if (stmts.length) await env.DB.batch(stmts);
      return json({ ok: true });
    }
    if (path === '/public/lead' && m === 'POST') {
      const b = await request.json();
      if (b.consent !== true) return bad('consent required');
      const l = await env.DB.prepare('SELECT id FROM listings WHERE slug = ? AND published = 1').bind(String(b.slug || '')).first();
      if (!l || !/^[\w-]{8,64}$/.test(String(b.sid || ''))) return bad('bad request');
      const name = str(b.name, 80), phone = str(b.phone, 30);
      if (!name && !phone) return bad('name or phone needed');
      await env.DB.prepare('INSERT INTO leads (id, listing_id, sid, name, phone, consent_ts, summary) VALUES (?,?,?,?,?,?,?)').bind(rid(), l.id, b.sid, name, phone, Date.now(), str(b.summary, 500)).run();
      return json({ ok: true });
    }

    // ---------- auth ----------
    if (path === '/auth/signup' && m === 'POST') {
      const b = await request.json();
      const email = String(b.email || '').trim().toLowerCase(), name = String(b.name || '').trim().slice(0, 80), pw = String(b.password || '');
      if (!/^[^@\s]{1,64}@[^@\s]{1,200}\.[^@\s]{2,}$/.test(email) || !name || pw.length < 8) return bad('Enter a name, a valid email and a password of 8+ characters.');
      if (await limited(env, request, 'signup', '', 5, 36e5)) return bad('Too many sign-ups from this network. Try again in an hour.', 429);
      const salt = rid(16), id = rid(), rec = newCode();
      try {
        await env.DB.prepare('INSERT INTO users (id, email, name, pw_hash, salt, created, rec_hash) VALUES (?,?,?,?,?,?,?)').bind(id, email, name, await pbkdf2(pw, salt), salt, Date.now(), await pbkdf2(rec.replace(/-/g, ''), salt)).run();
      } catch { return bad('That email already has an account. Log in instead.', 409); }
      return json({ user: { email, name }, recoveryCode: rec }, 200, { 'set-cookie': await startSession(env, id) });
    }
    if (path === '/auth/login' && m === 'POST') {
      const b = await request.json();
      const em = String(b.email || '').trim().toLowerCase();
      if (await limited(env, request, 'login', em, 8, 9e5, false)) return bad('Too many attempts. Wait 15 minutes and try again.', 429);
      const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(em).first();
      const fake = '00'.repeat(16);
      const h = await pbkdf2(String(b.password || ''), u ? u.salt : fake);
      if (!u || !safeEq(h, u.pw_hash)) { await env.DB.prepare('INSERT INTO attempts (k, ts) VALUES (?,?)').bind('login:' + (await sha((request.headers.get('cf-connecting-ip') || 'x') + '|' + em)).slice(0, 24), Date.now()).run(); return bad('Wrong email or password.', 401); }
      return json({ user: { email: u.email, name: u.name } }, 200, { 'set-cookie': await startSession(env, u.id) });
    }
    if (path === '/auth/reset' && m === 'POST') {
      const b = await request.json();
      const em = String(b.email || '').trim().toLowerCase(), code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), pw = String(b.password || '');
      if (await limited(env, request, 'reset', em, 5, 9e5)) return bad('Too many attempts. Wait 15 minutes and try again.', 429);
      if (pw.length < 8) return bad('New password needs 8+ characters.');
      const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(em).first();
      const h = await pbkdf2(code, u ? u.salt : '00'.repeat(16));
      if (!u || !u.rec_hash || !safeEq(h, u.rec_hash)) return bad('Email or recovery code is wrong.', 401);
      const salt = rid(16), rec = newCode();
      await env.DB.prepare('UPDATE users SET pw_hash = ?, salt = ?, rec_hash = ? WHERE id = ?').bind(await pbkdf2(pw, salt), salt, await pbkdf2(rec.replace(/-/g, ''), salt), u.id).run();
      await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id).run();
      return json({ user: { email: u.email, name: u.name }, recoveryCode: rec }, 200, { 'set-cookie': await startSession(env, u.id) });
    }
    if (path === '/auth/logout' && m === 'POST') {
      const t = cookieOf(request, 'pv_session');
      if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha(t)).run();
      return json({ ok: true }, 200, { 'set-cookie': 'pv_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0' });
    }

    // ---------- agent (logged in, every query is scoped to user.id) ----------
    const user = await userOf(env, request);
    if (path === '/me' && m === 'GET') return user ? json({ user: { email: user.email, name: user.name } }) : bad('not logged in', 401);
    if (!user) return bad('not logged in', 401);

    if (path === '/listings' && m === 'GET') {
      const r = await env.DB.prepare('SELECT l.*, (SELECT id FROM photos WHERE listing_id = l.id ORDER BY position LIMIT 1) AS cover, (SELECT COUNT(*) FROM leads WHERE listing_id = l.id) AS lead_count, (SELECT COUNT(DISTINCT sid) FROM events WHERE listing_id = l.id) AS visitors FROM listings l WHERE l.user_id = ? ORDER BY l.updated DESC').bind(user.id).all();
      return json({ listings: r.results.map((x) => ({ ...listingOut(x), cover: x.cover || null, leads: x.lead_count || 0, visitors: x.visitors || 0 })) });
    }
    if (path === '/listings' && m === 'POST') {
      const c = await env.DB.prepare('SELECT COUNT(*) c FROM listings WHERE user_id = ?').bind(user.id).first();
      if (c.c >= 10) return bad('Free plan limit: 10 listings.');
      const b = await request.json();
      const title = str(b.title, 120);
      if (!title) return bad('Title needed.');
      const id = rid(), slug = slugify(title) + '-' + rid(3), now = Date.now();
      await env.DB.prepare('INSERT INTO listings (id,user_id,slug,title,suburb,city,price,beds,baths,size,lat,lng,description,whatsapp,published,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?)').bind(id, user.id, slug, title, str(b.suburb, 80), str(b.city, 80), str(b.price, 40), num(b.beds), num(b.baths), num(b.size), num(b.lat), num(b.lng), str(b.description, 1500), str(b.whatsapp, 20), now, now).run();
      return json({ id, slug });
    }
    let mm = path.match(/^\/listings\/([0-9a-f]+)$/);
    if (mm) {
      const l = await env.DB.prepare('SELECT * FROM listings WHERE id = ? AND user_id = ?').bind(mm[1], user.id).first();
      if (!l) return bad('not found', 404);
      if (m === 'GET') {
        const ph = await env.DB.prepare('SELECT id, name, position, (depth IS NOT NULL) AS has3d FROM photos WHERE listing_id = ? ORDER BY position').bind(l.id).all();
        return json({ listing: listingOut(l), photos: ph.results });
      }
      if (m === 'PUT') {
        const b = await request.json();
        await env.DB.prepare('UPDATE listings SET title=?, suburb=?, city=?, price=?, beds=?, baths=?, size=?, lat=?, lng=?, description=?, whatsapp=?, published=?, status=?, updated=? WHERE id=? AND user_id=?').bind(str(b.title, 120) || l.title, str(b.suburb, 80), str(b.city, 80), str(b.price, 40), num(b.beds), num(b.baths), num(b.size), num(b.lat), num(b.lng), str(b.description, 1500), str(b.whatsapp, 20), b.published ? 1 : 0, ['for_sale', 'under_offer', 'sold'].includes(b.status) ? b.status : (l.status || 'for_sale'), Date.now(), l.id, user.id).run();
        return json({ ok: true });
      }
      if (m === 'DELETE') {
        await env.DB.batch([env.DB.prepare('DELETE FROM photos WHERE listing_id = ? AND user_id = ?').bind(l.id, user.id), env.DB.prepare('DELETE FROM events WHERE listing_id = ?').bind(l.id), env.DB.prepare('DELETE FROM leads WHERE listing_id = ?').bind(l.id), env.DB.prepare('DELETE FROM listings WHERE id = ? AND user_id = ?').bind(l.id, user.id)]);
        return json({ ok: true });
      }
    }
    mm = path.match(/^\/listings\/([0-9a-f]+)\/photos$/);
    if (mm && m === 'POST') {
      const l = await env.DB.prepare('SELECT id FROM listings WHERE id = ? AND user_id = ?').bind(mm[1], user.id).first();
      if (!l) return bad('not found', 404);
      const c = await env.DB.prepare('SELECT COUNT(*) c, COALESCE(MAX(position),-1) p FROM photos WHERE listing_id = ?').bind(l.id).first();
      if (c.c >= 12) return bad('Limit: 12 photos per listing.');
      const b = await request.json();
      if (!/^image\/(jpeg|png|webp)$/.test(b.mime || '')) return bad('JPEG, PNG or WebP only.');
      const bin = Uint8Array.from(atob(String(b.data || '')), (ch) => ch.charCodeAt(0));
      if (bin.length > 900000) return bad('Photo too large after resizing.');
      const id = rid();
      await env.DB.prepare('INSERT INTO photos (id, listing_id, user_id, name, position, mime, data) VALUES (?,?,?,?,?,?,?)').bind(id, l.id, user.id, str(b.name, 60), c.p + 1, b.mime, bin).run();
      return json({ id });
    }
    mm = path.match(/^\/listings\/([0-9a-f]+)\/rooms$/);
    if (mm && m === 'POST') {
      // Sorts the agent's own uploaded photos into rooms: name keyword first, else object detection (Workers AI detr-resnet-50, free tier).
      if (!env.AI) return bad('Workers AI not bound', 501);
      const l = await env.DB.prepare('SELECT id FROM listings WHERE id = ? AND user_id = ?').bind(mm[1], user.id).first();
      if (!l) return bad('not found', 404);
      if (await limited(env, request, 'ai', user.id, 60, 864e5)) return bad('Daily free AI limit reached for this account.', 429);
      const ph = await env.DB.prepare('SELECT id, name, data FROM photos WHERE listing_id = ? ORDER BY position').bind(l.id).all();
      const byName = (n) => { n = String(n || '').toLowerCase(); if (/kitchen/.test(n)) return 'kitchen'; if (/bath|shower|toilet|en.?suite|ensuite/.test(n)) return 'bathroom'; if (/bed/.test(n)) return 'bedroom'; if (/din/.test(n)) return 'dining_room'; if (/lounge|living|sitting/.test(n)) return 'living_room'; if (/garden|pool|patio|balcony|garage|exterior|yard|braai/.test(n)) return 'outdoor'; return null; };
      const out = [];
      for (const p of ph.results) {
        let room = byName(p.name), conf = room ? 1 : 0, src = room ? 'agent-named' : 'ai-objects', objs = [];
        if (!room) {
          try {
            const det = await env.AI.run('@cf/facebook/detr-resnet-50', { image: [...new Uint8Array(p.data)] });
            const sc = {}; for (const o of det || []) { if (o.score > 0.5) { objs.push(o.label); sc[o.label] = Math.max(sc[o.label] || 0, o.score); } }
            const g = (...k) => Math.max(0, ...k.map((x) => sc[x] || 0));
            const bathSig = g('toilet') * 1.1 + g('toothbrush', 'hair drier') * 0.9 + (sc.sink && !g('oven', 'refrigerator', 'microwave', 'toaster', 'bowl', 'knife') ? g('sink') * 0.75 : 0);
            const cand = { bathroom: bathSig, bedroom: g('bed') * 1.05, kitchen: Math.max(g('oven', 'refrigerator', 'microwave', 'toaster'), g('sink') * 0.6), living_room: g('couch', 'tv'), dining_room: g('dining table') * 0.8, outdoor: g('car', 'truck', 'bench', 'bicycle', 'bird') * 0.8 };
            const best = Object.entries(cand).sort((a, b) => b[1] - a[1])[0];
            if (best && best[1] >= 0.5) { room = best[0]; conf = Math.min(0.99, Math.round(best[1] * 100) / 100); }
          } catch (e) { /* leave unsorted */ }
        }
        if (!room) { room = 'other'; conf = 0; src = 'unsorted'; }
        await env.DB.prepare('UPDATE photos SET room = ?, room_conf = ?, room_src = ? WHERE id = ? AND user_id = ?').bind(room, conf, src, p.id, user.id).run();
        out.push({ id: p.id, room, conf, src, objects: [...new Set(objs)].slice(0, 6) });
      }
      return json({ photos: out, model: '@cf/facebook/detr-resnet-50' });
    }
    mm = path.match(/^\/photos\/([0-9a-f]+)\/detect$/);
    if (mm && m === 'POST') {
      if (!env.AI) return bad('Workers AI not bound', 501);
      if (await limited(env, request, 'ai', user.id, 40, 864e5)) return bad('Daily free AI limit reached for this account.', 429);
      const r = await env.DB.prepare('SELECT data FROM photos WHERE id = ? AND user_id = ?').bind(mm[1], user.id).first();
      if (!r) return bad('not found', 404);
      try {
        const out = await env.AI.run('@cf/facebook/detr-resnet-50', { image: [...new Uint8Array(r.data)] });
        const items = (out || []).filter((o) => o.score > 0.6).map((o) => o.label);
        return json({ objects: [...new Set(items)].slice(0, 12), model: '@cf/facebook/detr-resnet-50' });
      } catch (e) { return bad('Workers AI error: ' + String(e.message || e).slice(0, 160), 502); }
    }
    mm = path.match(/^\/photos\/([0-9a-f]+)\/depth$/);
    if (mm && m === 'GET') {
      const r = await env.DB.prepare('SELECT depth FROM photos WHERE id = ? AND user_id = ?').bind(mm[1], user.id).first();
      return r && r.depth ? new Response(new Uint8Array(r.depth), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store' } }) : bad('not found', 404);
    }
    if (mm && m === 'PUT') {
      const b = await request.json();
      const bin = Uint8Array.from(atob(String(b.data || '')), (ch) => ch.charCodeAt(0));
      if (bin.length > 200000 || bin.length < 100) return bad('Depth map size not accepted.');
      const r = await env.DB.prepare('UPDATE photos SET depth = ? WHERE id = ? AND user_id = ?').bind(bin, mm[1], user.id).run();
      return r.meta.changes ? json({ ok: true }) : bad('not found', 404);
    }
    mm = path.match(/^\/photos\/([0-9a-f]+)$/);
    if (mm) {
      const r = await env.DB.prepare('SELECT mime, data, name FROM photos WHERE id = ? AND user_id = ?').bind(mm[1], user.id).first();
      if (!r) return bad('not found', 404);
      if (m === 'GET') return new Response(new Uint8Array(r.data), { headers: { 'content-type': r.mime, 'cache-control': 'private, max-age=60' } });
      if (m === 'PUT') { const b = await request.json(); await env.DB.prepare("UPDATE photos SET name = ?, room = COALESCE(?, room), room_src = CASE WHEN ? IS NULL THEN room_src ELSE 'agent-set' END, room_conf = CASE WHEN ? IS NULL THEN room_conf ELSE 1 END WHERE id = ? AND user_id = ?").bind(str(b.name, 60), ROOMS.includes(b.room) ? b.room : null, ROOMS.includes(b.room) ? b.room : null, ROOMS.includes(b.room) ? b.room : null, mm[1], user.id).run(); return json({ ok: true }); }
      if (m === 'DELETE') { await env.DB.prepare('DELETE FROM photos WHERE id = ? AND user_id = ?').bind(mm[1], user.id).run(); return json({ ok: true }); }
    }
    mm = path.match(/^\/listings\/([0-9a-f]+)\/leads$/);
    if (mm && m === 'GET') {
      const l = await env.DB.prepare('SELECT id FROM listings WHERE id = ? AND user_id = ?').bind(mm[1], user.id).first();
      if (!l) return bad('not found', 404);
      const ev = await env.DB.prepare('SELECT sid, ts, event, props FROM events WHERE listing_id = ? ORDER BY ts DESC LIMIT 1500').bind(l.id).all();
      const ld = await env.DB.prepare('SELECT sid, name, phone, consent_ts, summary FROM leads WHERE listing_id = ? ORDER BY consent_ts DESC LIMIT 200').bind(l.id).all();
      return json({ events: ev.results.map((e) => ({ sid: e.sid, ts: e.ts, event: e.event, ...JSON.parse(e.props || '{}') })), leads: ld.results });
    }
    return bad('not found', 404);
  } catch (e) {
    return bad('server error', 500);
  }
}
