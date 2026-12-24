import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Mic, MicOff, Video, VideoOff, PhoneOff, Volume2, Volume1, SwitchCamera, ChevronDown, Maximize2 } from 'lucide-react';
import { useCalls } from './CallProvider';
import { usePrefs, applySpeaker } from '../Utils/Prefs/prefs';

/**
 * The phone app's own call screen for 1-to-1 and group calls (not the meeting view):
 * a voice call shows the person big in the middle, a video call shows them full screen with you in a small box.
 * Meetings (with a code) still use the meeting view.
 */
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const fmt = (s) => `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(Math.floor(s / 3600) ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
const IOS = (() => { try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'; } catch { return false; } })();
const setNativeSpeaker = (on) => (IOS ? Capacitor.nativePromise('CallAudio', 'setSpeaker', { on }).then((r) => !!r?.speaker).catch(() => null) : Promise.resolve(null));

function useTimer(start) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  return start ? Math.max(0, Math.round((Date.now() - new Date(start).getTime()) / 1000)) : 0;
}
function VideoEl({ stream, mirror, className = '' }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted className={`absolute inset-0 w-full h-full object-cover ${mirror ? '-scale-x-100' : ''} ${className}`} />;
}
function AudioEl({ stream }) {
  const ref = useRef(null);
  const { speakerId } = usePrefs();
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null; }, [stream]);
  useEffect(() => { applySpeaker(ref.current); }, [speakerId]);
  return <audio ref={ref} autoPlay />;
}
const hasVideo = (p) => !!(p && (p.camera || p.screen) && p.stream && p.stream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted));

function Avatar({ p, size = 'big', talking }) {
  const big = size === 'big';
  return (
    <div className="relative">
      {talking && <span className="absolute -inset-3 rounded-full bg-white/15 animate-ping motion-reduce:animate-none" aria-hidden="true" />}
      <div className={`relative ${big ? 'w-36 h-36 text-5xl' : 'w-16 h-16 text-xl'} rounded-full bg-gradient-to-br from-brand-400 to-brand-700 text-white font-black flex items-center justify-center shadow-2xl shadow-black/40 ring-4 ring-white/15`}>
        {initials(p?.name)}
      </div>
    </div>
  );
}

/** A round call button with its name under it. */
function RoundBtn({ onClick, label, icon: Icon, on, red, disabled }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={on}
      className="flex flex-col items-center gap-2 min-w-[68px] cursor-pointer disabled:opacity-40 disabled:cursor-default">
      <span className={`w-16 h-16 rounded-full flex items-center justify-center transition-colors ${red ? 'bg-red-600 active:bg-red-700 text-white' : on ? 'bg-white text-brand-800' : 'bg-white/15 active:bg-white/25 text-white backdrop-blur'}`}>
        <Icon size={26} aria-hidden="true" />
      </span>
      <span className="text-[12px] font-bold text-white/85 whitespace-nowrap">{label}</span>
    </button>
  );
}

export default function PhoneCallScreen() {
  const c = useCalls();
  const { call, people, local, myId, myName } = c;
  const others = Object.values(people);
  const me = { id: myId, name: myName, camera: local.camera, stream: local.stream };
  const seconds = useTimer(call.answered ? call.started_at : null);
  const title = call.is_group ? (call.title || 'Group call') : (others[0]?.name || call.title || 'Call');
  const status = !call.answered ? (others.length ? 'Ringing…' : 'Calling…') : fmt(seconds);
  const videoCall = local.camera || others.some(hasVideo);
  const [swap, setSwap] = useState(false); // tap your small box: you go big
  const [speaker, setSpeaker] = useState(call.kind === 'video');

  // a video call plays on the loudspeaker, a voice call on the earpiece (iPhone; Android picks by itself)
  useEffect(() => { setNativeSpeaker(call.kind === 'video').then((r) => r !== null && setSpeaker(r)); return () => { setNativeSpeaker(false); }; }, [call.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleSpeaker = () => setNativeSpeaker(!speaker).then((r) => setSpeaker(r === null ? !speaker : r));

  const audio = others.map((p) => <AudioEl key={p.id} stream={p.stream} />);
  const safe = { paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' };

  if (c.minimized) {
    return (
      <div className="fixed z-[75] left-3 right-3 flex items-center gap-3 pl-3 pr-2 py-2 rounded-2xl bg-emerald-600 text-white shadow-2xl" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 8px)' }}>
        {audio}
        <button type="button" onClick={() => c.setMinimized(false)} className="min-w-0 flex-1 text-left cursor-pointer" aria-label="Open call">
          <p className="text-[14px] font-black truncate">{title}</p>
          <p className="text-[12px] font-semibold text-white/85 tabular-nums">{status} · tap to open</p>
        </button>
        <button type="button" onClick={c.toggleMic} className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${local.muted ? 'bg-white text-emerald-700' : 'bg-white/20'}`} aria-label={local.muted ? 'Unmute' : 'Mute'}>{local.muted ? <MicOff size={18} /> : <Mic size={18} />}</button>
        <button type="button" onClick={() => c.setMinimized(false)} className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center cursor-pointer" aria-label="Open call"><Maximize2 size={18} /></button>
        <button type="button" onClick={c.leave} className="w-10 h-10 rounded-full bg-red-600 flex items-center justify-center cursor-pointer" aria-label="End call"><PhoneOff size={18} /></button>
      </div>
    );
  }

  const controls = (
    <div className="shrink-0 px-6 pb-6 pt-4">
      <div className="flex items-start justify-around">
        <RoundBtn onClick={c.toggleMic} label={local.muted ? 'Unmute' : 'Mute'} icon={local.muted ? MicOff : Mic} on={local.muted} />
        <RoundBtn onClick={c.toggleCamera} label={local.camera ? 'Camera off' : 'Video'} icon={local.camera ? Video : VideoOff} on={local.camera} />
        {local.camera
          ? <RoundBtn onClick={c.flipCamera} label="Flip" icon={SwitchCamera} />
          : <RoundBtn onClick={toggleSpeaker} label="Speaker" icon={speaker ? Volume2 : Volume1} on={speaker} disabled={!IOS} />}
      </div>
      <div className="flex justify-center mt-6">
        <button type="button" onClick={c.leave} aria-label="End call" className="flex flex-col items-center gap-2 cursor-pointer">
          <span className="w-[72px] h-[72px] rounded-full bg-red-600 active:bg-red-700 flex items-center justify-center shadow-xl shadow-red-900/40"><PhoneOff size={30} aria-hidden="true" /></span>
          <span className="text-[12px] font-bold text-white/85 whitespace-nowrap">End call</span>
        </button>
      </div>
    </div>
  );

  const top = (
    <div className="shrink-0 flex items-center gap-2 px-3 h-14">
      <button type="button" onClick={() => c.setMinimized(true)} className="w-11 h-11 rounded-full bg-black/25 backdrop-blur flex items-center justify-center cursor-pointer" aria-label="Make the call small"><ChevronDown size={24} /></button>
      <span className="flex-1" />
      {local.muted && <span className="px-2.5 py-1 rounded-full bg-black/35 backdrop-blur text-[12px] font-bold inline-flex items-center gap-1"><MicOff size={13} aria-hidden="true" /> You are muted</span>}
    </div>
  );

  // ---- video call ----
  if (videoCall) {
    const remote = others.find(hasVideo) || others[0];
    const bigP = swap ? me : remote;
    const smallP = swap ? remote : me;
    const mine = (p) => p?.id === myId;
    return (
      <div className="fixed inset-0 z-[75] bg-black text-white flex flex-col" role="dialog" aria-label={`Video call with ${title}`}>
        {audio}
        {/* the big picture */}
        <div className="absolute inset-0">
          {hasVideo(bigP) ? <VideoEl stream={bigP.stream} mirror={mine(bigP) && local.facing !== 'environment'} /> : (
            <div className="absolute inset-0 bg-gradient-to-b from-[#2a1f57] to-[#0f0a24] flex items-center justify-center"><Avatar p={bigP || { name: title }} talking={bigP?.speaking && !bigP?.muted} /></div>
          )}
          <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" aria-hidden="true" />
          <div className="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/75 to-transparent" aria-hidden="true" />
        </div>
        <div className="relative flex-1 flex flex-col min-h-0" style={safe}>
          {top}
          <div className="px-5 -mt-1">
            <p className="text-[22px] font-black leading-tight truncate drop-shadow">{title}</p>
            <p className="text-[14px] font-semibold text-white/85 tabular-nums">{status}{call.is_group ? ` · ${others.length + 1} people` : ''}</p>
          </div>
          {/* group: the other people in a row */}
          {call.is_group && others.length > 1 && (
            <div className="flex gap-2 px-3 mt-3 overflow-x-auto">
              {others.filter((p) => p.id !== remote?.id).map((p) => (
                <div key={p.id} className="relative w-20 h-28 shrink-0 rounded-2xl overflow-hidden bg-[#2a1f57] ring-1 ring-white/20">
                  {hasVideo(p) ? <VideoEl stream={p.stream} /> : <div className="absolute inset-0 flex items-center justify-center text-lg font-black">{initials(p.name)}</div>}
                  <span className="absolute left-1 right-1 bottom-1 text-[10px] font-bold truncate text-center">{p.name}</span>
                </div>
              ))}
            </div>
          )}
          <span className="flex-1" />
          {/* the small picture: tap to swap */}
          {smallP && (
            <button type="button" onClick={() => setSwap((v) => !v)} aria-label="Swap pictures"
              className="absolute right-4 w-28 h-40 rounded-2xl overflow-hidden bg-[#2a1f57] ring-2 ring-white/30 shadow-2xl cursor-pointer"
              style={{ top: 'calc(env(safe-area-inset-top, 0px) + 64px)' }}>
              {hasVideo(smallP) ? <VideoEl stream={smallP.stream} mirror={mine(smallP) && local.facing !== 'environment'} /> : (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1"><span className="text-xl font-black">{initials(smallP.name)}</span>{mine(smallP) && <VideoOff size={14} className="text-white/70" aria-label="Your camera is off" />}</span>
              )}
            </button>
          )}
          {controls}
        </div>
      </div>
    );
  }

  // ---- voice call ----
  const main = others[0];
  return (
    <div className="fixed inset-0 z-[75] bg-gradient-to-b from-[#3b2a85] via-[#21175a] to-[#0f0a24] text-white flex flex-col" role="dialog" aria-label={`Call with ${title}`} style={safe}>
      {audio}
      {top}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-6 text-center">
        {call.is_group && others.length > 1 ? (
          <div className="flex flex-wrap justify-center gap-4 max-w-xs">
            {others.slice(0, 6).map((p) => (
              <div key={p.id} className="flex flex-col items-center gap-1.5 w-20">
                <Avatar p={p} size="small" talking={p.speaking && !p.muted} />
                <span className="text-[12px] font-bold truncate max-w-full">{p.name}</span>
              </div>
            ))}
          </div>
        ) : <Avatar p={main || { name: title }} talking={!call.answered || (main?.speaking && !main?.muted)} />}
        <p className="mt-8 text-[28px] font-black leading-tight break-words max-w-full">{title}</p>
        <p className="mt-1.5 text-[16px] font-semibold text-white/75 tabular-nums">{status}</p>
        {call.answered && main?.muted && !call.is_group && <p className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-[13px] font-bold"><MicOff size={14} aria-hidden="true" /> {main.name} is muted</p>}
      </div>
      {controls}
    </div>
  );
}
