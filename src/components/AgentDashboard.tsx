import React, { useEffect, useState } from 'react';
import { Clapperboard } from 'lucide-react';
import { TourStudio } from './TourStudio';
import { readStoredSessions, TrackedEvent } from '../analytics';
import { buildAgentSummary, computeIntent } from '../intentScore';
import { DEMO_LISTING } from '../listingData';

interface TourRec { id: number; ts: number; title: string; rooms: string[]; bytes: number; type: string }
const TIER: Record<string, string> = { hot: 'bg-[#FBF0D1] text-[#6B4E0C] border-[#C4A052]', warm: 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]', cold: 'bg-[#E6EAE7] text-[#3E4641] border-[#C5CCC7]' };

export function AgentDashboard() {
  const [studio, setStudio] = useState(false);
  const [sessions, setSessions] = useState<Record<string, TrackedEvent[]>>({});
  const [tours, setTours] = useState<TourRec[]>([]);
  const refresh = () => {
    setSessions(readStoredSessions());
    try { setTours(JSON.parse(localStorage.getItem('homeai_tours_v1') || '[]')); } catch { setTours([]); }
  };
  useEffect(() => { refresh(); const t = setInterval(refresh, 5000); return () => clearInterval(t); }, []);
  const rows = Object.entries(sessions)
    .map(([sid, evs]) => ({ sid, evs, last: evs[evs.length - 1]?.ts || 0, intent: computeIntent(evs, evs[evs.length - 1]?.ts || Date.now()) }))
    .sort((a, b) => b.last - a.last);
  const fmt = (t: number) => new Date(t).toLocaleString('en-ZA', { hour12: false });
  const buyerUrl = 'https://www.nahalabs.co.za/s/property-vision-map';

  return (
    <div className="min-h-screen bg-[#0b0f0d] text-[#EFE9DB]">
      <header className="px-4 py-3 bg-[#0f1a14] border-b border-[#355241]">
        <p className="text-[11px] tracking-widest text-[#C8AE82] font-semibold">NAHALABS · PROPERTY VISION</p>
        <h1 className="text-lg font-semibold">Agent view (demo)</h1>
        <p className="text-[12px] text-[#f0c9b0] mt-1 leading-snug" data-testid="agent-warning">
          Demo only. There is no login, so this page is not a security gate: anyone with this link can open it. Data below is local to this browser until server storage and a real agent login are built. Buyers on other phones do not appear here yet.
        </p>
      </header>
      <main className="p-3 max-w-xl mx-auto space-y-4">
        <section aria-label="Listing" className="rounded-xl border border-[#355241] p-3 text-sm">
          <div className="font-semibold">{DEMO_LISTING.title}, {DEMO_LISTING.suburb}</div>
          <div className="text-[12px] text-[#9aa89f]">Ref {DEMO_LISTING.reference} · TEST DATA</div>
          <a href={buyerUrl} className="inline-block mt-2 min-h-[44px] leading-[44px] text-[#C8AE82] underline text-[13px]">Open the buyer link</a>
        </section>

        <section aria-label="Virtual tours">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold">Virtual tours ({tours.length})</h2>
            <button type="button" onClick={() => setStudio(true)} className="min-h-[44px] px-4 rounded-xl bg-[#C8AE82] text-[#0b0f0d] font-semibold text-sm inline-flex items-center gap-2"><Clapperboard className="w-4 h-4" />Create Virtual Tour</button>
          </div>
          {tours.length === 0 ? <p className="text-[12px] text-[#9aa89f]">No tours made in this browser yet.</p> : (
            <ul className="space-y-2">{tours.map((t) => (
              <li key={t.id} className="rounded-xl border border-[#355241] p-3 text-[13px]">
                <div className="font-medium">Cinematic tour · {t.rooms.length} rooms</div>
                <div className="text-[12px] text-[#9aa89f]">{fmt(t.ts)} · {(t.bytes / 1e6).toFixed(1)} MB · {t.type.includes('mp4') ? 'MP4' : 'WebM'} · animated, not 3D</div>
                <div className="text-[12px] mt-1">{t.rooms.join(', ')}</div>
                <div className="text-[11px] text-[#9aa89f] mt-1">Video file is not stored. Regenerate or keep the downloaded file.</div>
              </li>))}</ul>
          )}
        </section>

        <section aria-label="Buyer sessions">
          <h2 className="text-sm font-semibold mb-2">Buyer sessions in this browser ({rows.length})</h2>
          {rows.length === 0 ? <p className="text-[12px] text-[#9aa89f]">No buyer sessions recorded here yet. Open the buyer link in this same browser, use the map and rooms, then come back.</p> : (
            <ul className="space-y-2" data-testid="session-list">{rows.map((r) => (
              <li key={r.sid} className="rounded-xl border border-[#355241] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase ${TIER[r.intent.tier]}`}>{r.intent.tier} · {r.intent.score}/100</span>
                  <span className="text-[11px] text-[#9aa89f]">{fmt(r.last)}</span>
                </div>
                <p className="text-[12px] mt-2 leading-snug">{buildAgentSummary(r.intent, DEMO_LISTING.reference)}</p>
                <ul className="mt-1 text-[11px] text-[#9aa89f] list-disc pl-4">{r.intent.signals.map((s) => <li key={s.label}>{s.label}</li>)}</ul>
                <p className="text-[10px] text-[#6f7d74] mt-1">Anonymous session. The buyer's contact details come only if they tick consent and message you on WhatsApp.</p>
              </li>))}</ul>
          )}
        </section>
      </main>
      {studio && <TourStudio title={`${DEMO_LISTING.title}, ${DEMO_LISTING.suburb}`} onClose={() => { setStudio(false); refresh(); }} />}
    </div>
  );
}
export default AgentDashboard;
