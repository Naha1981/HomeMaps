import React, { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { track } from '../analytics';

// Property Vision room viewer (depth-mesh 360 walk-through) embedded in the same listing page.
export const RoomsOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const cur = useRef<{ room: string; t: number } | null>(null);

  const flush = () => {
    if (!cur.current) return;
    track('room_view', { room: cur.current.room, dwellSeconds: Math.round((Date.now() - cur.current.t) / 1000) });
    cur.current = null;
  };

  useEffect(() => {
    track('rooms_open');
    const onMsg = (e: MessageEvent) => {
      if (!e.data || e.data.pv !== 'room' || typeof e.data.i !== 'number') return;
      flush();
      cur.current = { room: `room-${e.data.i + 1}`, t: Date.now() };
    };
    window.addEventListener('message', onMsg);
    return () => {
      window.removeEventListener('message', onMsg);
      flush();
      track('rooms_close');
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[80] bg-[#0b0f0d] flex flex-col" role="dialog" aria-label="Inside the property">
      <div className="h-12 shrink-0 flex items-center gap-2 px-2 bg-[#0f1a14] border-b border-[#355241]">
        <button type="button" onClick={onClose} className="min-h-[44px] px-3 inline-flex items-center gap-1.5 text-sm font-medium text-[#EFE9DB]">
          <ArrowLeft className="w-4 h-4" /> Back to map
        </button>
        <span className="ml-auto text-[11px] text-[#C8AE82] pr-2">TEST PHOTOS · not a real listing</span>
      </div>
      <iframe title="Property rooms" src="/rooms/index.html" className="flex-1 w-full border-0" allow="accelerometer; gyroscope; fullscreen" />
    </div>
  );
};

export default RoomsOverlay;
