import React from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';

const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** Ringing card shown on any screen when someone calls. */
export default function IncomingCall({ incoming, onAccept, onDecline }) {
  const video = incoming.kind === 'video';
  return (
    <div className="fixed z-[80] top-4 right-4 left-4 sm:left-auto sm:w-[360px]" role="alertdialog" aria-labelledby="incoming-title" style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}>
      <div className="rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-700 p-4">
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            <span className="absolute inset-0 rounded-full bg-brand-500/40 animate-ping motion-reduce:animate-none" aria-hidden="true" />
            <div className="relative w-14 h-14 rounded-full bg-brand-600 flex items-center justify-center text-lg font-semibold">{initials(incoming.from?.name)}</div>
          </div>
          <div className="min-w-0 flex-1">
            <p id="incoming-title" className="font-semibold truncate">{incoming.from?.name}</p>
            <p className="text-sm text-slate-300 truncate">
              {video ? 'Video call' : 'Voice call'}{incoming.is_group ? ` · ${incoming.title || 'Group'}` : ''}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <button type="button" onClick={onDecline} className="flex flex-col items-center gap-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 cursor-pointer" aria-label="Decline">
            <PhoneOff size={20} aria-hidden="true" /><span className="text-xs font-medium">Decline</span>
          </button>
          <button type="button" onClick={() => onAccept(false)} className="flex flex-col items-center gap-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 cursor-pointer" aria-label="Answer with voice">
            <Phone size={20} aria-hidden="true" /><span className="text-xs font-medium">Voice</span>
          </button>
          <button type="button" onClick={() => onAccept(true)} className="flex flex-col items-center gap-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 cursor-pointer" aria-label="Answer with video">
            <Video size={20} aria-hidden="true" /><span className="text-xs font-medium">Video</span>
          </button>
        </div>
      </div>
    </div>
  );
}
