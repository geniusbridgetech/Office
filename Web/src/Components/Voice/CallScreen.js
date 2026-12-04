import React, { useEffect, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Grid3x3, X, User, Volume2, Pause, Play } from 'lucide-react';
import { usePhone } from './VoiceProvider';
import { pretty, duration } from './phone';

const KEYS = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
];
const STATE_TEXT = { incoming: 'Incoming call', dialing: 'Calling…', ringing: 'Ringing…', active: 'On call', ended: 'Call ended' };

/** A round call button with its word under it. */
function RoundButton({ onClick, label, pressed, disabled, tone = 'glass', size = 'md', children }) {
  const tones = {
    glass: pressed ? 'bg-white text-[#2a1a5e]' : 'bg-white/15 text-white hover:bg-white/25',
    red: 'bg-red-600 text-white hover:bg-red-500',
    green: 'bg-emerald-500 text-white hover:bg-emerald-400',
  };
  const box = size === 'lg' ? 'w-[76px] h-[76px]' : 'w-[68px] h-[68px]';
  return (
    <span className="flex flex-col items-center gap-2">
      <button type="button" onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={pressed}
        className={`${box} rounded-full flex items-center justify-center cursor-pointer transition-colors shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60 disabled:opacity-35 disabled:cursor-not-allowed ${tones[tone]}`}>
        {children}
      </button>
      <span className="text-[13px] font-semibold text-white/85" aria-hidden="true">{label}</span>
    </span>
  );
}

/**
 * The full-screen call for Calling users (the phone app): who, the call's state and time, and big buttons —
 * Answer / Decline for a call coming in; Mute, Keypad and End during a call. Same phone as the call box
 * (VoiceBar) the rest of GBT Office uses: VoiceProvider shows this one instead when `fullScreen` is set.
 */
export default function CallScreen() {
  const { call, answer, hangup, toggleMute, toggleHold, speaker, canSpeaker, toggleSpeaker, sendDigit } = usePhone();
  const [, tick] = useState(0);
  const [keypad, setKeypad] = useState(false);
  const [typed, setTyped] = useState('');

  const active = call?.state === 'active';
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
  // A new call starts with the keypad closed
  const callKey = call ? `${call.id}-${call.incoming}-${call.to}` : '';
  useEffect(() => { setKeypad(false); setTyped(''); }, [callKey]);
  // The page under the call does not scroll
  useEffect(() => {
    if (!call) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [call]);

  if (!call) return null;
  const ended = call.state === 'ended';
  const ringingIn = call.state === 'incoming';
  const who = pretty(call.to) || 'Unknown caller';
  const seconds = active && call.since ? Math.floor((Date.now() - call.since) / 1000) : 0;
  const statusText = ended ? (call.endedWhy || STATE_TEXT.ended)
    : call.incoming && call.state === 'dialing' ? 'Connecting…'
      : active ? (call.held ? `On hold · ${duration(seconds)}` : duration(seconds)) : STATE_TEXT[call.state];
  const press = (k) => { sendDigit(k); setTyped((t) => (t + k).slice(-24)); };

  return (
    <section role="dialog" aria-modal="true" aria-label={ringingIn ? `Incoming call from ${who}` : `Call with ${who}`}
      className="fixed inset-0 z-[950] flex flex-col text-white bg-gradient-to-b from-[#3b2683] via-[#2a1a5e] to-[#160d33]"
      style={{ paddingTop: 'max(env(safe-area-inset-top), 16px)', paddingBottom: 'max(env(safe-area-inset-bottom), 24px)' }}>
      <div className="w-full max-w-md mx-auto flex-1 min-h-0 flex flex-col px-6">
        {/* Who and how the call is going */}
        <div className={`flex flex-col items-center text-center ${keypad ? 'pt-4' : 'pt-12 sm:pt-16'}`}>
          {!keypad && (
            <span className={`relative w-28 h-28 rounded-full bg-white/12 ring-1 ring-white/20 flex items-center justify-center mb-6 ${ringingIn ? 'animate-pulse' : ''}`}>
              {ringingIn && <span className="absolute inset-0 rounded-full ring-4 ring-emerald-400/50 animate-ping" aria-hidden="true" />}
              <User size={52} className="text-white/80" aria-hidden="true" />
            </span>
          )}
          <p className={`font-bold tabular-nums leading-tight break-all ${keypad ? 'text-[22px]' : 'text-[30px]'}`}>{call.toName || who}</p>
          {call.toName && <p className="mt-1 text-[16px] text-white/70 tabular-nums">{who}</p>}
          <p className={`mt-2 text-[17px] tabular-nums ${ended ? 'text-red-300 font-semibold' : active ? 'text-emerald-300 font-semibold' : 'text-white/80'}`} role="status" aria-live="polite">
            {statusText}
          </p>
          {call.from && !keypad && <p className="mt-1 text-[13px] text-white/50">{call.incoming ? 'Calling your number' : 'From'} {pretty(call.from)}</p>}
          {call.recording && active && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-bold text-red-300"><span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" /> Recording</p>
          )}
          {(call.muted || call.held) && !ended && (
            <p className="mt-3 flex flex-wrap justify-center gap-2">
              {call.muted && <span className="px-3 py-1 rounded-full bg-amber-400 text-black text-[13px] font-bold">Microphone muted</span>}
              {call.held && <span className="px-3 py-1 rounded-full bg-sky-300 text-black text-[13px] font-bold">On hold: they can't hear you</span>}
            </p>
          )}
        </div>

        <div className="flex-1 min-h-4" />

        {/* Keypad during a call ("press 1 for sales") */}
        {keypad && active && (
          <div className="mb-6" role="group" aria-label="Keypad">
            <p className="h-9 mb-3 text-center text-[28px] font-semibold tracking-widest tabular-nums" aria-live="polite">{typed}</p>
            <div className="grid grid-cols-3 gap-x-6 gap-y-3 justify-items-center">
              {KEYS.map(([k, letters]) => (
                <button key={k} type="button" onClick={() => press(k)} aria-label={k}
                  className="w-[68px] h-[68px] rounded-full bg-white/15 hover:bg-white/25 active:bg-white/35 flex flex-col items-center justify-center cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                  <span className="text-[26px] leading-none font-semibold">{k}</span>
                  <span className="h-3 mt-0.5 text-[9px] font-bold tracking-[0.15em] text-white/60">{letters}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* During the call: mute, keypad, speaker (iPhone app) and hold */}
        {!ringingIn && !ended && !keypad && (
          <div className={`mb-10 mx-auto grid ${canSpeaker ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-x-10 gap-y-6 justify-items-center`}>
            <RoundButton onClick={toggleMute} disabled={!active} pressed={call.muted} label={call.muted ? 'Unmute' : 'Mute'}>
              {call.muted ? <MicOff size={28} aria-hidden="true" /> : <Mic size={28} aria-hidden="true" />}
            </RoundButton>
            <RoundButton onClick={() => setKeypad(true)} disabled={!active} label="Keypad">
              <Grid3x3 size={28} aria-hidden="true" />
            </RoundButton>
            {canSpeaker && (
              <RoundButton onClick={toggleSpeaker} pressed={speaker} label="Speaker">
                <Volume2 size={28} aria-hidden="true" />
              </RoundButton>
            )}
            <RoundButton onClick={toggleHold} disabled={!active} pressed={!!call.held} label={call.held ? 'Resume' : 'Hold'}>
              {call.held ? <Play size={28} aria-hidden="true" /> : <Pause size={28} aria-hidden="true" />}
            </RoundButton>
          </div>
        )}

        {/* Answer / decline, or end */}
        {ringingIn ? (
          <div className="flex justify-between px-4">
            <RoundButton onClick={hangup} tone="red" size="lg" label="Decline"><PhoneOff size={32} aria-hidden="true" /></RoundButton>
            <RoundButton onClick={answer} tone="green" size="lg" label="Answer"><Phone size={32} aria-hidden="true" /></RoundButton>
          </div>
        ) : (
          <div className="relative flex justify-center">
            <RoundButton onClick={hangup} disabled={ended} tone="red" size="lg" label={ended ? 'Ended' : 'End'}><PhoneOff size={32} aria-hidden="true" /></RoundButton>
            {keypad && (
              <button type="button" onClick={() => setKeypad(false)} aria-label="Hide keypad"
                className="absolute right-2 top-5 h-10 px-3 rounded-full flex items-center gap-1 text-[14px] font-semibold text-white/85 hover:bg-white/10 cursor-pointer">
                <X size={16} aria-hidden="true" /> Hide
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
