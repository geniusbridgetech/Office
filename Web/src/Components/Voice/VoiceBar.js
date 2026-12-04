import React, { useEffect, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, PhoneIncoming, Grid3x3, Loader2 } from 'lucide-react';
import { usePhone } from './VoiceProvider';
import { pretty, duration } from './phone';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const STATE_TEXT = { incoming: 'Incoming call', dialing: 'Calling…', ringing: 'Ringing…', active: 'On call', ended: 'Call ended' };

/** The call in progress: stays in the corner on every screen, so the caller can keep working while they talk. */
export default function VoiceBar() {
  const { call, answer, hangup, toggleMute, sendDigit } = usePhone();
  const [, tick] = useState(0);
  const [keypad, setKeypad] = useState(false);

  // The talk time counts up once a second while the call is answered
  const active = call?.state === 'active';
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [active]);

  if (!call) return null;
  const ended = call.state === 'ended';
  const ringingIn = call.state === 'incoming';
  const who = pretty(call.to) || 'Unknown caller';
  const seconds = active && call.since ? Math.floor((Date.now() - call.since) / 1000) : 0;
  const round = 'w-10 h-10 rounded-full flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <section aria-label={ringingIn ? 'Incoming call' : 'Call in progress'}
      className="fixed z-[900] right-3 left-3 sm:left-auto sm:w-80 bottom-[72px] lg:bottom-4 rounded-xl bg-aub-top dark:bg-aub-darkTop text-white shadow-2xl ring-1 ring-black/20 dark:ring-white/15 p-3.5">
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-black truncate tabular-nums">{call.toName || who}</p>
          {call.toName && <p className="text-[12px] text-white/70 tabular-nums">{who}</p>}
          <p className="mt-0.5 text-[12px] text-white/80 flex items-center gap-1.5" role="status" aria-live="polite">
            {ringingIn && <PhoneIncoming size={12} className="text-emerald-300" aria-hidden="true" />}
            {(call.state === 'dialing' || call.state === 'ringing') && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
            {active && <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />}
            <span>{ended ? (call.endedWhy || STATE_TEXT.ended) : call.incoming && call.state === 'dialing' ? 'Connecting…' : STATE_TEXT[call.state]}</span>
            {active && <span className="tabular-nums">· {duration(seconds)}</span>}
          </p>
          {call.from && <p className="text-[11px] text-white/55">{call.incoming ? 'to' : 'from'} {pretty(call.from)}</p>}
        </div>
        {ringingIn && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={answer} aria-label="Answer" className={`${round} bg-emerald-600 hover:bg-emerald-500`}>
              <Phone size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={hangup} aria-label="Decline" className={`${round} bg-red-600 hover:bg-red-500`}>
              <PhoneOff size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        {!ended && !ringingIn && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={toggleMute} disabled={!active} aria-pressed={call.muted} aria-label={call.muted ? 'Unmute microphone' : 'Mute microphone'}
              className={`${round} ${call.muted ? 'bg-amber-400 text-black' : 'bg-white/15 hover:bg-white/25'}`}>
              {call.muted ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
            </button>
            <button type="button" onClick={() => setKeypad((k) => !k)} disabled={!active} aria-pressed={keypad} aria-label="Keypad"
              className={`${round} ${keypad ? 'bg-white text-aub-top' : 'bg-white/15 hover:bg-white/25'}`}>
              <Grid3x3 size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={hangup} aria-label="Hang up" className={`${round} bg-red-600 hover:bg-red-500`}>
              <PhoneOff size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {call.muted && !ended && <p className="mt-2 text-[12px] font-bold text-amber-300">Your microphone is muted</p>}
      {keypad && active && (
        <div className="mt-3 grid grid-cols-3 gap-1.5" role="group" aria-label="Keypad">
          {KEYS.map((k) => (
            <button key={k} type="button" onClick={() => sendDigit(k)} className="h-10 rounded-md bg-white/10 hover:bg-white/20 text-[16px] font-black cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80">{k}</button>
          ))}
        </div>
      )}
    </section>
  );
}
