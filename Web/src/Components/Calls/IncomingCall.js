import React from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import { isPhoneApp } from '../Utils/platform';

const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** Ringing card shown on any screen when someone calls. */
export default function IncomingCall({ incoming, onAccept, onDecline }) {
  const video = incoming.kind === 'video';
  if (isPhoneApp()) return <PhoneIncoming incoming={incoming} video={video} onAccept={onAccept} onDecline={onDecline} />;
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

/** The phone app: the whole screen, like a phone call. */
function PhoneIncoming({ incoming, video, onAccept, onDecline }) {
  const Btn = ({ onClick, label, color, children }) => (
    <button type="button" onClick={onClick} aria-label={label} className="flex flex-col items-center gap-2 cursor-pointer">
      <span className={`w-[72px] h-[72px] rounded-full ${color} flex items-center justify-center shadow-xl`}>{children}</span>
      <span className="text-[13px] font-bold text-white/90 whitespace-nowrap">{label}</span>
    </button>
  );
  return (
    <div className="fixed inset-0 z-[80] bg-gradient-to-b from-[#3b2a85] via-[#21175a] to-[#0f0a24] text-white flex flex-col" role="alertdialog" aria-labelledby="incoming-title"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <p className="text-[15px] font-bold text-white/75 inline-flex items-center gap-2">{video ? <Video size={17} aria-hidden="true" /> : <Phone size={17} aria-hidden="true" />}{video ? 'Incoming video call' : 'Incoming voice call'}</p>
        <div className="relative mt-10">
          <span className="absolute -inset-4 rounded-full bg-white/10 animate-ping motion-reduce:animate-none" aria-hidden="true" />
          <div className="relative w-36 h-36 rounded-full bg-gradient-to-br from-brand-400 to-brand-700 text-5xl font-black flex items-center justify-center ring-4 ring-white/15 shadow-2xl">{initials(incoming.from?.name)}</div>
        </div>
        <p id="incoming-title" className="mt-8 text-[28px] font-black leading-tight break-words max-w-full">{incoming.from?.name || 'Someone'}</p>
        {incoming.is_group && <p className="mt-1 text-[15px] font-semibold text-white/75 break-words">{incoming.title || 'Group call'}</p>}
      </div>
      <div className="flex items-start justify-around px-6 pb-12">
        <Btn onClick={onDecline} label="Decline" color="bg-red-600 active:bg-red-700"><PhoneOff size={30} aria-hidden="true" /></Btn>
        {video && <Btn onClick={() => onAccept(false)} label="Voice only" color="bg-white/15 active:bg-white/25"><Phone size={28} aria-hidden="true" /></Btn>}
        <Btn onClick={() => onAccept(video)} label="Answer" color="bg-emerald-500 active:bg-emerald-600">{video ? <Video size={30} aria-hidden="true" /> : <Phone size={30} aria-hidden="true" />}</Btn>
      </div>
    </div>
  );
}
