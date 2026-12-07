import React, { useRef, useState } from 'react';
import { Clapperboard, Upload, X } from 'lucide-react';
import { track } from '../analytics';

interface Room { id: number; url: string; name: string }
type Mode = 'cinematic' | 'interactive';

const SEC_PER_ROOM = 3.2;
const FADE = 0.7;

// Cinematic tour: animated pan/zoom over ordinary photos (Ken Burns). It is a simulated camera move,
// NOT a 3D reconstruction. Everything runs in the browser; photos never leave the device.
export const TourStudio: React.FC<{ title: string; onClose: () => void; initialRooms?: { url: string; name: string }[] }> = ({ title, onClose, initialRooms }) => {
  const [rooms, setRooms] = useState<Room[]>(() => (initialRooms || []).map((r, i) => ({ id: 1000 + i, url: r.url, name: r.name })));
  const [mode, setMode] = useState<Mode>('cinematic');
  const [progress, setProgress] = useState<number | null>(null);
  const [video, setVideo] = useState<{ url: string; type: string; bytes: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const idRef = useRef(0);

  const onFiles = (files: FileList | null) => {
    if (!files) return;
    const next = [...files].filter((f) => f.type.startsWith('image/')).slice(0, 12).map((f) => ({
      id: idRef.current++, url: URL.createObjectURL(f), name: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 28),
    }));
    setRooms((r) => [...r, ...next].slice(0, 12));
    setVideo(null);
  };

  const load = (u: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image failed')); i.src = u; });

  const generate = async () => {
    setErr(null); setVideo(null); setProgress(0);
    track('command_used', { outcome: 'ok', action: 'cinematic_tour' });
    try {
      const imgs = await Promise.all(rooms.map((r) => load(r.url)));
      const W = 1280, H = 720;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d')!;
      const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'];
      const type = types.find((t) => (window as any).MediaRecorder?.isTypeSupported?.(t)) || '';
      if (!(window as any).MediaRecorder) throw new Error('This browser cannot record video.');
      const stream = (cv as any).captureStream(30);
      const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 3_000_000 } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<void>((r) => { rec.onstop = () => r(); });
      const total = rooms.length * SEC_PER_ROOM;
      const draw = (i: number, t: number, alpha: number) => {
        const im = imgs[i]; const k = t / (SEC_PER_ROOM + FADE);
        const dir = i % 2 ? -1 : 1;
        const z = 1.08 + 0.12 * k; const sc = Math.max(W / im.width, H / im.height) * z;
        const w = im.width * sc, h = im.height * sc;
        const x = (W - w) / 2 + dir * 40 * (k - 0.5) * 2, y = (H - h) / 2 - 12 * k;
        g.globalAlpha = alpha; g.drawImage(im, x, y, w, h); g.globalAlpha = 1;
      };
      rec.start();
      const t0 = performance.now();
      await new Promise<void>((resolve) => {
        const step = () => {
          const el = (performance.now() - t0) / 1000;
          if (el >= total) return resolve();
          const i = Math.min(rooms.length - 1, Math.floor(el / SEC_PER_ROOM));
          const t = el - i * SEC_PER_ROOM;
          g.fillStyle = '#0b0f0d'; g.fillRect(0, 0, W, H);
          if (i > 0 && t < FADE) draw(i - 1, SEC_PER_ROOM + t, 1);
          draw(i, t, i > 0 && t < FADE ? t / FADE : 1);
          // captions and branding
          const grad = g.createLinearGradient(0, H - 190, 0, H); grad.addColorStop(0, 'rgba(11,15,13,0)'); grad.addColorStop(1, 'rgba(11,15,13,0.85)');
          g.fillStyle = grad; g.fillRect(0, H - 190, W, 190);
          g.fillStyle = '#EFE9DB'; g.font = '600 46px system-ui, sans-serif'; g.fillText(rooms[i].name || `Room ${i + 1}`, 48, H - 78);
          g.fillStyle = '#C8AE82'; g.font = '400 26px system-ui, sans-serif'; g.fillText(title, 48, H - 36);
          g.fillStyle = '#355241'; g.fillRect(W - 250, 28, 222, 46); g.fillStyle = '#C8AE82'; g.font = '700 24px system-ui, sans-serif'; g.fillText('NAHALABS', W - 238, 60);
          g.fillStyle = 'rgba(239,233,219,0.75)'; g.font = '400 20px system-ui, sans-serif'; g.fillText('Cinematic tour · animated, not a 3D model', 48, 44);
          setProgress(Math.round((el / total) * 100));
          requestAnimationFrame(step);
        };
        step();
      });
      rec.stop(); await done;
      const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' });
      try {
        const k = 'homeai_tours_v1';
        const all = JSON.parse(localStorage.getItem(k) || '[]');
        all.unshift({ id: Date.now(), ts: Date.now(), title, rooms: rooms.map((r) => r.name), bytes: blob.size, type: blob.type });
        localStorage.setItem(k, JSON.stringify(all.slice(0, 30)));
      } catch { /* ignore */ }
      setVideo({ url: URL.createObjectURL(blob), type: blob.type, bytes: blob.size });
      setProgress(null);
    } catch (e: any) {
      setErr(e?.message || 'Could not generate the tour.'); setProgress(null);
    }
  };

  const ext = video?.type.includes('mp4') ? 'mp4' : 'webm';
  return (
    <div className="fixed inset-0 z-[85] bg-[#0b0f0d] text-[#EFE9DB] overflow-y-auto" role="dialog" aria-label="Create virtual tour">
      <div className="sticky top-0 h-12 flex items-center justify-between px-3 bg-[#0f1a14] border-b border-[#355241]">
        <span className="font-semibold text-sm flex items-center gap-2"><Clapperboard className="w-4 h-4 text-[#C8AE82]" />Create Virtual Tour</span>
        <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 flex items-center justify-center"><X className="w-5 h-5" /></button>
      </div>
      <div className="p-3 space-y-3 max-w-xl mx-auto">
        <p className="text-[12px] text-[#C8AE82]">Photos stay on this device. Nothing is uploaded. Test it with your own photos.</p>
        <label className="flex items-center justify-center gap-2 min-h-[56px] rounded-xl border border-dashed border-[#C8AE82] text-sm font-medium cursor-pointer">
          <Upload className="w-4 h-4" /> Add property photos (up to 12)
          <input type="file" accept="image/*" multiple className="hidden" data-testid="tour-files" onChange={(e) => onFiles(e.target.files)} />
        </label>
        {rooms.length > 0 && (
          <ul className="space-y-2">
            {rooms.map((r, i) => (
              <li key={r.id} className="flex items-center gap-2">
                <img src={r.url} alt="" className="w-16 h-12 object-cover rounded-lg" />
                <input value={r.name} aria-label={`Room ${i + 1} name`} onChange={(e) => setRooms((rs) => rs.map((x) => x.id === r.id ? { ...x, name: e.target.value } : x))} className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-[#0f1a14] border border-[#355241] text-[16px]" />
                <button type="button" aria-label="Remove" className="w-11 h-11" onClick={() => setRooms((rs) => rs.filter((x) => x.id !== r.id))}><X className="w-4 h-4 mx-auto" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tour type">
          <button type="button" aria-pressed={mode === 'cinematic'} onClick={() => setMode('cinematic')} className={`min-h-[64px] rounded-xl border px-2 text-left text-[12px] ${mode === 'cinematic' ? 'bg-[#355241] border-[#C8AE82]' : 'border-[#355241]'}`}><b className="block text-[13px]">Cinematic tour</b>Animated pan and zoom video. Simulated camera, not 3D.</button>
          <button type="button" aria-pressed={mode === 'interactive'} onClick={() => setMode('interactive')} className={`min-h-[64px] rounded-xl border px-2 text-left text-[12px] ${mode === 'interactive' ? 'bg-[#355241] border-[#C8AE82]' : 'border-[#355241]'}`}><b className="block text-[13px]">Interactive 3D tour</b>Look around inside. Needs depth processing.</button>
        </div>
        {mode === 'interactive' && (
          <p className="text-[12px] leading-snug p-3 rounded-xl bg-[#2a1a14] border border-[#7a3e1d] text-[#f0c9b0]">
            Not available for your own photos yet. The "Go inside" viewer on the map page is a real depth-mesh view, but only for the 8 test photos baked into it. True 3D reconstruction (COLMAP) failed on sparse photos and needs 50+ overlapping shots plus a free GPU. Use the Cinematic tour, which is labelled as animation.
          </p>
        )}
        <button type="button" disabled={mode !== 'cinematic' || rooms.length === 0 || progress !== null} onClick={generate} className="w-full min-h-[52px] rounded-xl bg-[#C8AE82] text-[#0b0f0d] font-semibold disabled:opacity-40">
          {progress !== null ? `Generating… ${progress}%` : 'Generate cinematic tour'}
        </button>
        {progress !== null && <div role="progressbar" aria-valuenow={progress} className="h-2 rounded bg-[#1c2a22]"><div className="h-2 rounded bg-[#C8AE82]" style={{ width: `${progress}%` }} /></div>}
        {err && <p role="alert" className="text-[13px] text-[#f0c9b0]">{err}</p>}
        {video && (
          <div className="space-y-2" data-testid="tour-result">
            <video src={video.url} controls playsInline className="w-full rounded-xl bg-black" />
            <a href={video.url} download={`cinematic-tour.${ext}`} className="block text-center min-h-[48px] leading-[48px] rounded-xl border border-[#C8AE82] text-[#C8AE82] font-medium">Download {ext.toUpperCase()} ({(video.bytes / 1e6).toFixed(1)} MB)</a>
            <p className="text-[11px] text-[#9aa89f]">Publishing a shareable link needs storage (a free Cloudflare R2/Firebase bucket) that is not connected yet. Download and share the file for now.</p>
          </div>
        )}
      </div>
    </div>
  );
};
export default TourStudio;
