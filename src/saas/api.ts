import { demoApi, isDemo } from './demo';
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (isDemo() && !path.startsWith('/public/')) return demoApi(path, method, body) as Promise<T>;
  const res = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-pv': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error || 'Request failed'), { status: res.status });
  return data as T;
}

/** Resize a photo in the browser to max 1600px JPEG so it fits free storage. Returns base64 (no prefix). */
export async function resizePhoto(file: File): Promise<{ data: string; mime: string }> {
  const url = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Not an image')); i.src = url; });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  for (const q of [0.82, 0.7, 0.55]) {
    const d = c.toDataURL('image/jpeg', q).split(',')[1];
    if (d.length * 0.75 < 850000) return { data: d, mime: 'image/jpeg' };
  }
  throw new Error('Photo too large');
}
