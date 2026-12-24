import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic, MicOff, Video, VideoOff, MonitorUp, MonitorX, Hand, Smile, MessageSquare, Users, Settings, PhoneOff, Minimize2, Maximize2,
  Copy, X, Send, MoreVertical, Pin, PinOff, Link as LinkIcon, Check, UserPlus,
} from 'lucide-react';
import { useCalls } from './CallProvider';
import { useLocation } from 'react-router-dom';
import { usePrefs, getPrefs, applySpeaker } from '../Utils/Prefs/prefs';
import { meetBase } from '../Utils/appMode';
import { isPhoneApp } from '../Utils/platform';
import PhoneCallScreen from './PhoneCallScreen';

const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const COLORS = ['bg-indigo-600', 'bg-emerald-600', 'bg-rose-600', 'bg-amber-600', 'bg-sky-600', 'bg-fuchsia-600', 'bg-teal-600', 'bg-orange-600'];
// A short "disconnected" while the picture still plays is normal on a busy computer or network: say nothing then
const linkLabel = (st) => (st === 'new' || st === 'connecting' ? 'connecting…' : st === 'failed' ? 'reconnecting…' : '');
const colorOf = (id) => COLORS[Math.abs(Number(id) || 0) % COLORS.length];
const REACTIONS = ['👍', '👏', '❤️', '😂', '🎉', '😮'];
const fmt = (s) => `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(Math.floor(s / 3600) ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;

function useTimer(start) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  return start ? Math.max(0, Math.round((Date.now() - new Date(start).getTime()) / 1000)) : 0;
}

function VideoEl({ stream, mirror, muted = true, contain }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={`absolute inset-0 w-full h-full ${contain ? 'object-contain bg-black' : 'object-cover'} ${mirror ? '-scale-x-100' : ''}`} />;
}
function AudioEl({ stream }) {
  const ref = useRef(null);
  const { speakerId } = usePrefs();
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null; }, [stream]);
  useEffect(() => { applySpeaker(ref.current); }, [speakerId]); // your chosen speaker (Preferences → Audio and video)
  return <audio ref={ref} autoPlay />;
}

function Tile({ p, isMe, big, pinned, onPin, connecting, reaction }) {
  const hasVideo = (p.camera || p.screen) && p.stream && p.stream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted);
  return (
    <div className={`relative h-full w-full overflow-hidden rounded-3xl bg-gradient-to-br from-[#2a1f57] to-[#1c1438] min-h-0 min-w-0 ${p.speaking && !p.muted ? 'ring-2 ring-emerald-400' : 'ring-1 ring-white/10'}`}>
      {hasVideo ? <VideoEl stream={p.stream} mirror={isMe && !p.screen} contain={p.screen} /> : (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className={`${big ? 'w-32 h-32 text-[44px] rounded-[32px]' : 'w-16 h-16 text-xl rounded-2xl'} ${colorOf(p.id)} text-white font-black flex items-center justify-center shadow-lg shadow-black/30 ${p.speaking && !p.muted ? 'ring-4 ring-emerald-400/60' : 'ring-4 ring-white/10'}`}>
            {initials(p.name)}
          </div>
        </div>
      )}
      <div className="absolute left-3 bottom-3 right-3 flex items-center gap-1.5">
        <span className="max-w-full truncate px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur text-white text-[13px] font-bold">
          {isMe ? 'You' : p.name}{p.screen ? ' · presenting' : ''}{connecting ? ` · ${connecting}` : ''}
        </span>
        {p.muted && <span className="shrink-0 p-1 rounded-md bg-red-500 text-white" title="Muted"><MicOff size={13} aria-label="Muted" /></span>}
        {!p.camera && !p.screen && <span className="shrink-0 p-1 rounded-md bg-black/60 text-white/80" title="Camera off"><VideoOff size={13} aria-label="Camera off" /></span>}
        {p.hand && <span className="p-1 rounded-md bg-amber-500 text-white" title="Hand raised"><Hand size={12} aria-label="Hand raised" /></span>}
      </div>
      {reaction && (
        <span key={reaction.id} className={`pointer-events-none absolute top-3 left-3 z-10 ${big ? 'text-6xl' : 'text-4xl'} leading-none drop-shadow-lg animate-react-pop motion-reduce:animate-none`} role="img" aria-label={`${isMe ? 'You' : p.name} reacted ${reaction.emoji}`}>{reaction.emoji}</span>
      )}
      {onPin && (
        <button type="button" onClick={onPin} className="absolute top-2 right-2 p-1.5 rounded-md bg-black/50 text-white opacity-0 hover:opacity-100 focus:opacity-100 group-hover:opacity-100 cursor-pointer" aria-label={pinned ? 'Unpin' : 'Pin to the main view'}>
          {pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </button>
      )}
    </div>
  );
}

function CtrlBtn({ on = true, danger, onClick, label, icon: Icon, iconOff: IconOff, active, badge }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={active}
      className={`relative h-12 rounded-2xl flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${danger ? 'bg-red-600 hover:bg-red-700 text-white px-5 text-[14px] font-black' : !on ? 'w-12 bg-red-500 hover:bg-red-600 text-white' : active ? 'w-12 bg-white text-brand-800' : 'w-12 bg-white/10 hover:bg-white/20 text-white'}`}>
      {!on && IconOff ? <IconOff size={20} aria-hidden="true" /> : <Icon size={20} aria-hidden="true" />}
      {danger && <span>Leave</span>}
      {badge ? <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-amber-400 text-[#3b2a00] text-[11px] font-black flex items-center justify-center">{badge}</span> : null}
    </button>
  );
}

/** The phone app has its own call screen; meetings (with a code) and the computer use the meeting view. */
export default function CallScreen() {
  const { call } = useCalls();
  return isPhoneApp() && !call.meeting_code ? <PhoneCallScreen /> : <MeetScreen />;
}

/** Full-screen call / meeting view (can be minimized to a small window while you use the app). */
function MeetScreen() {
  const c = useCalls();
  const { call, people, local, myId, myName } = c;
  const [panel, setPanel] = useState(null); // 'chat' | 'people' | 'settings'
  const [showReactions, setShowReactions] = useState(false);
  const [pinnedId, setPinnedId] = useState(null);
  const [readChat, setReadChat] = useState(0);
  const seconds = useTimer(call.answered ? call.started_at : null);
  // Preferences → Audio and video: going to another page shrinks the call to the corner
  const { pathname } = useLocation();
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (pathname !== firstPath.current && getPrefs().dockOnLeave && !c.minimized) c.setMinimized(true);
    firstPath.current = pathname;
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  const meeting = !!call.meeting_code;
  const isHost = call.host_id === myId || call.started_by === myId;

  const me = { id: myId, name: myName, muted: local.muted, camera: local.camera, screen: local.screen, hand: local.hand, speaking: local.speaking, stream: local.stream };
  const others = Object.values(people);
  const everyone = [me, ...others];
  const presenter = everyone.find((p) => p.screen);
  const focus = pinnedId ? everyone.find((p) => p.id === pinnedId) : presenter;
  const unread = Math.max(0, c.chat.length - readChat);
  // each reaction shows on the tile of the person who sent it (the newest one per person)
  const reactionOf = useMemo(() => { const m = {}; c.reactions.forEach((r) => { m[r.from] = r; }); return m; }, [c.reactions]);
  useEffect(() => { if (panel === 'chat') setReadChat(c.chat.length); }, [panel, c.chat.length]);

  const title = meeting ? (call.meeting?.title || call.title || 'Meeting') : call.is_group ? (call.title || 'Group call') : (others[0]?.name || 'Call');
  const status = !call.answered && !meeting ? 'Ringing…' : fmt(seconds);
  // the same link the Meet page gives: it works for outside people and from the desktop and phone apps
  const link = meeting ? `${meetBase()}#/Meet/${call.meeting_code}?w=${localStorage.getItem('workspaceId') || 1}` : '';
  const [copied, setCopied] = useState(false);
  const copyLink = () => { navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {}); };

  // Grid columns by people count
  const cols = everyone.length <= 1 ? 'grid-cols-1' : everyone.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : everyone.length <= 4 ? 'grid-cols-2' : everyone.length <= 9 ? 'grid-cols-2 md:grid-cols-3' : 'grid-cols-3 md:grid-cols-4';

  if (c.minimized) {
    const main = others.find((p) => p.camera || p.screen) || others[0] || me;
    return (
      <div className="fixed z-[75] bottom-20 right-4 w-64 rounded-2xl overflow-hidden shadow-2xl bg-[#1f1745] border border-white/10" style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {others.map((p) => <AudioEl key={p.id} stream={p.stream} />)}
        <div className="relative h-36"><Tile p={main} isMe={main.id === myId} /></div>
        {meeting && c.knocks?.[0] && (
          <div className="flex items-center gap-1.5 px-2 pt-2 text-white" role="alert">
            <p className="min-w-0 flex-1 text-[12px] font-bold leading-tight"><span className="break-words">{c.knocks[0].name}</span> wants to join{c.knocks.length > 1 ? ` (+${c.knocks.length - 1})` : ''}</p>
            <button type="button" onClick={() => c.admit(c.knocks[0].id, false)} className="h-7 px-2 rounded-md bg-white/10 hover:bg-white/20 text-[12px] font-bold cursor-pointer" aria-label={`Deny ${c.knocks[0].name}`}>Deny</button>
            <button type="button" onClick={() => c.admit(c.knocks[0].id, true)} className="h-7 px-2 rounded-md bg-white text-brand-800 text-[12px] font-black cursor-pointer" aria-label={`Allow ${c.knocks[0].name}`}>Allow</button>
          </div>
        )}
        <div className="flex items-center gap-2 p-2">
          <div className="min-w-0 flex-1 text-white"><p className="text-xs font-semibold truncate">{title}</p><p className="text-[11px] text-slate-400 tabular-nums">{status}</p></div>
          <button type="button" onClick={c.toggleMic} className={`p-2 rounded-full ${local.muted ? 'bg-red-500' : 'bg-slate-700'} text-white cursor-pointer`} aria-label={local.muted ? 'Unmute' : 'Mute'}>{local.muted ? <MicOff size={16} /> : <Mic size={16} />}</button>
          <button type="button" onClick={() => c.setMinimized(false)} className="p-2 rounded-full bg-slate-700 text-white cursor-pointer" aria-label="Open call"><Maximize2 size={16} /></button>
          <button type="button" onClick={c.leave} className="p-2 rounded-full bg-red-600 text-white cursor-pointer" aria-label="Leave call"><PhoneOff size={16} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[75] bg-gradient-to-br from-[#1b1340] via-[#170f33] to-[#0f0a24] text-white flex flex-col" role="dialog" aria-label={title}
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      {others.map((p) => <AudioEl key={p.id} stream={p.stream} />)}

      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 sm:px-5 h-16 shrink-0">
        <span className="hidden sm:flex w-10 h-10 rounded-xl bg-white/10 items-center justify-center shrink-0"><Video size={18} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-black truncate">{title}</p>
          <p className="flex items-center gap-1.5 text-[13px] text-white/70 tabular-nums truncate">
            <span className={`w-2 h-2 rounded-full shrink-0 ${call.answered || meeting ? 'bg-emerald-400 animate-pulse motion-reduce:animate-none' : 'bg-amber-400'}`} aria-hidden="true" />
            {status} · {everyone.length} {everyone.length === 1 ? 'person' : 'people'}{meeting ? ` · ${call.meeting_code}` : ''}
          </p>
        </div>
        {meeting && (
          <button type="button" onClick={copyLink} className="hidden sm:inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-[14px] font-bold whitespace-nowrap cursor-pointer">
            {copied ? <Check size={16} className="text-emerald-300" aria-hidden="true" /> : <LinkIcon size={16} aria-hidden="true" />} {copied ? 'Link copied' : 'Copy link'}
          </button>
        )}
        <button type="button" onClick={() => c.setMinimized(true)} className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer" aria-label="Minimize call" title="Minimize"><Minimize2 size={18} /></button>
      </div>

      {/* Stage + side panel */}
      <div className="flex-1 min-h-0 flex gap-3 px-3 pb-3">
        <div className="relative flex-1 min-w-0 min-h-0 flex flex-col gap-3">
          {focus ? (
            <>
              <div className="flex-1 min-h-0"><Tile p={focus} isMe={focus.id === myId} reaction={reactionOf[focus.id]} big pinned={pinnedId === focus.id} onPin={() => setPinnedId(pinnedId === focus.id ? null : focus.id)} /></div>
              <div className="h-28 shrink-0 flex gap-2 overflow-x-auto">
                {everyone.filter((p) => p.id !== focus.id).map((p) => (
                  <div key={p.id} className="w-44 shrink-0 h-full group"><Tile p={p} isMe={p.id === myId} reaction={reactionOf[p.id]} onPin={() => setPinnedId(p.id)} connecting={p.id !== myId ? linkLabel(p.conn) : ''} /></div>
                ))}
              </div>
            </>
          ) : (
            <div className={`flex-1 min-h-0 grid ${cols} gap-3 auto-rows-fr`}>
              {everyone.map((p) => (
                <div key={p.id} className="relative min-h-0 group"><Tile p={p} isMe={p.id === myId} reaction={reactionOf[p.id]} big={everyone.length <= 2} onPin={everyone.length > 2 ? () => setPinnedId(p.id) : null} connecting={p.id !== myId ? linkLabel(p.conn) : ''} /></div>
              ))}
            </div>
          )}
          {meeting && everyone.length === 1 && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 max-w-[92%] flex items-center gap-3 pl-4 pr-2 py-2 rounded-2xl bg-black/45 backdrop-blur">
              <UserPlus size={18} className="shrink-0 text-white/80" aria-hidden="true" />
              <p className="text-[14px] font-bold truncate">You are the only one here. Send the link to invite people.</p>
              <button type="button" onClick={copyLink} className="h-9 px-3.5 rounded-xl bg-white text-brand-800 text-[13px] font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
          )}
          {!call.answered && !meeting && others.length > 0 && (
            <p className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/60 text-sm">Ringing {others.map((p) => p.name).join(', ')}…</p>
          )}
          {/* Host: people asking to join the meeting */}
          {meeting && c.knocks?.length > 0 && (
            <div role="alertdialog" aria-label="People asking to join" className="absolute top-3 left-1/2 -translate-x-1/2 z-20 w-[min(92%,28rem)] space-y-2">
              {c.knocks.slice(0, 4).map((k) => (
                <div key={k.id} className="flex items-center gap-3 p-3 rounded-2xl bg-[#2a1f57] border border-white/15 shadow-2xl">
                  <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0 text-[15px] font-black" aria-hidden="true">{String(k.name || '?').trim().charAt(0).toUpperCase()}</span>
                  <p className="min-w-0 flex-1 text-[14px] font-bold leading-snug"><span className="break-words">{k.name}</span>{k.guest && !/\(guest\)$/i.test(k.name || '') ? <span className="font-medium text-white/70"> (guest)</span> : null} wants to join</p>
                  <button type="button" onClick={() => c.admit(k.id, false)} aria-label={`Deny ${k.name}`} className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[13px] font-bold cursor-pointer">Deny</button>
                  <button type="button" onClick={() => c.admit(k.id, true)} aria-label={`Allow ${k.name}`} className="h-9 px-3 rounded-lg bg-white text-brand-800 text-[13px] font-black whitespace-nowrap cursor-pointer">Allow</button>
                </div>
              ))}
              {c.knocks.length > 4 && <p className="text-center text-[13px] font-bold text-white/80">and {c.knocks.length - 4} more waiting</p>}
            </div>
          )}
          {/* The host asked me to unmute / turn my camera on: I choose */}
          {c.ask && (
            <div role="alertdialog" aria-label="Request from the host" className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(92%,26rem)] flex items-center gap-3 p-3 rounded-2xl bg-[#2a1f57] border border-white/15 shadow-2xl">
              <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">{c.ask.kind === 'video' ? <Video size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}</span>
              <p className="min-w-0 flex-1 text-[14px] font-bold leading-snug">{c.ask.by || 'The host'} asks you to {c.ask.kind === 'video' ? 'turn your camera on' : 'unmute'}</p>
              <button type="button" onClick={() => c.setAsk(null)} className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[13px] font-bold cursor-pointer">Not now</button>
              <button type="button" onClick={() => { const k = c.ask.kind; c.setAsk(null); if (k === 'video') { if (!local.camera) c.toggleCamera(); } else if (local.muted) c.toggleMic(); }} className="h-9 px-3 rounded-lg bg-white text-brand-800 text-[13px] font-black whitespace-nowrap cursor-pointer">{c.ask.kind === 'video' ? 'Turn on' : 'Unmute'}</button>
            </div>
          )}
        </div>

        {panel && (
          <aside className="w-full sm:w-80 shrink-0 rounded-3xl bg-[#1f1745] border border-white/10 overflow-hidden flex flex-col min-h-0 absolute sm:static inset-x-3 bottom-24 top-16 sm:inset-auto z-10">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <p className="font-black text-[15px]">{panel === 'chat' ? 'In-call messages' : panel === 'people' ? `People (${everyone.length})` : 'Settings'}</p>
              <button type="button" onClick={() => setPanel(null)} className="p-1.5 rounded-md hover:bg-white/10 cursor-pointer" aria-label="Close panel"><X size={16} /></button>
            </div>
            {panel === 'chat' && <ChatPanel />}
            {panel === 'people' && <PeoplePanel everyone={everyone} isHost={isHost} link={link} />}
            {panel === 'settings' && <SettingsPanel />}
          </aside>
        )}
      </div>

      {/* Controls */}
      <div className="shrink-0 flex justify-center px-3 pb-4 pt-1">
      <div className="flex items-center justify-center gap-2 flex-wrap p-2 rounded-3xl bg-white/[0.06] border border-white/10">
        <CtrlBtn on={!local.muted} onClick={c.toggleMic} label={local.muted ? 'Unmute' : 'Mute'} icon={Mic} iconOff={MicOff} />
        <CtrlBtn on={local.camera} onClick={c.toggleCamera} label={local.camera ? 'Turn camera off' : 'Turn camera on'} icon={Video} iconOff={VideoOff} />
        <CtrlBtn active={local.screen} onClick={c.toggleScreen} label={local.screen ? 'Stop presenting' : 'Share screen'} icon={local.screen ? MonitorX : MonitorUp} />
        <CtrlBtn active={local.hand} onClick={c.toggleHand} label={local.hand ? 'Lower hand' : 'Raise hand'} icon={Hand} />
        <div className="relative">
          <CtrlBtn onClick={() => setShowReactions((v) => !v)} label="Send a reaction" icon={Smile} active={showReactions} />
          {showReactions && (
            <div className="absolute bottom-14 left-1/2 -translate-x-1/2 flex gap-1 p-1.5 rounded-2xl bg-[#2a1f57] border border-white/10 shadow-xl">
              {REACTIONS.map((e) => <button key={e} type="button" onClick={() => { c.sendReaction(e); setShowReactions(false); }} className="w-9 h-9 rounded-full hover:bg-white/20 text-xl cursor-pointer" aria-label={`React ${e}`}>{e}</button>)}
            </div>
          )}
        </div>
        <CtrlBtn active={panel === 'chat'} onClick={() => setPanel(panel === 'chat' ? null : 'chat')} label="Messages" icon={MessageSquare} badge={panel !== 'chat' && unread ? unread : 0} />
        <CtrlBtn active={panel === 'people'} onClick={() => setPanel(panel === 'people' ? null : 'people')} label="People" icon={Users} badge={everyone.filter((p) => p.hand).length || 0} />
        <CtrlBtn active={panel === 'settings'} onClick={() => setPanel(panel === 'settings' ? null : 'settings')} label="Settings" icon={Settings} />
        <CtrlBtn danger onClick={c.leave} label="Leave call" icon={PhoneOff} />
        {meeting && isHost && (
          <button type="button" onClick={() => window.confirm('End the meeting for everyone?') && c.hostAction('end_all')} className="h-12 px-4 rounded-2xl bg-red-500/15 hover:bg-red-500/25 border border-red-400/30 text-red-200 text-[14px] font-bold whitespace-nowrap cursor-pointer">End for all</button>
        )}
      </div>
      </div>
    </div>
  );
}

function ChatPanel() {
  const c = useCalls();
  const [text, setText] = useState('');
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [c.chat.length]);
  const send = () => { if (text.trim()) { c.sendChat(text.trim()); setText(''); } };
  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-sm">
        {!c.chat.length && <p className="text-slate-400 text-center mt-6">Messages here are only for people in this call and are not saved.</p>}
        {c.chat.map((m, i) => (
          <div key={i}>
            <p className="text-xs text-slate-400"><b className="text-slate-200">{m.from === c.myId ? 'You' : m.name}</b> · {new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
            <p className="whitespace-pre-wrap break-words">{m.text}</p>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="p-2 border-t border-white/10 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Send a message"
          className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white/10 border border-white/10 text-sm outline-none focus:border-brand-500" aria-label="Message to everyone in the call" />
        <button type="button" onClick={send} className="p-2 rounded-lg bg-white text-brand-800 hover:bg-white/90 cursor-pointer" aria-label="Send"><Send size={16} /></button>
      </div>
    </>
  );
}

function PeoplePanel({ everyone, isHost, link }) {
  const c = useCalls();
  const [menu, setMenu] = useState(null);
  const sorted = useMemo(() => [...everyone].sort((a, b) => (b.hand ? 1 : 0) - (a.hand ? 1 : 0)), [everyone]);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-2">
      {link && (
        <button type="button" onClick={() => navigator.clipboard?.writeText(link).catch(() => {})} className="w-full mb-2 flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-sm text-left cursor-pointer">
          <Copy size={14} aria-hidden="true" /><span className="truncate">Copy meeting link</span>
        </button>
      )}
      <ul className="space-y-1">
        {sorted.map((p) => (
          <li key={p.id} className="relative flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/10">
            <span className={`w-8 h-8 rounded-full ${colorOf(p.id)} flex items-center justify-center text-xs font-semibold shrink-0`}>{initials(p.name)}</span>
            <span className="min-w-0 flex-1 text-sm truncate">{p.id === c.myId ? `${p.name} (you)` : p.name}{p.id === c.call.host_id ? ' · host' : ''}</span>
            {p.hand && <Hand size={14} className="text-amber-400" aria-label="Hand raised" />}
            {!p.camera && !p.screen ? <VideoOff size={14} className="text-slate-400 shrink-0" aria-label="Camera off" /> : <Video size={14} className="text-slate-400 shrink-0" aria-label="Camera on" />}
            {p.muted ? <MicOff size={14} className="text-red-400 shrink-0" aria-label="Muted" /> : <Mic size={14} className="text-slate-400 shrink-0" aria-label="Mic on" />}
            {isHost && p.id !== c.myId && (
              <>
                <button type="button" onClick={() => setMenu(menu === p.id ? null : p.id)} className="p-1 rounded hover:bg-white/20 cursor-pointer" aria-label={`Options for ${p.name}`}><MoreVertical size={14} /></button>
                {menu === p.id && (
                  <>
                    <button type="button" className="fixed inset-0 z-20 cursor-default" aria-label="Close menu" onClick={() => setMenu(null)} />
                    <div role="menu" className="absolute right-2 top-10 z-30 w-52 py-1.5 rounded-xl bg-[#2a1f57] border border-white/15 shadow-2xl text-sm">
                      {[
                        p.muted ? ['ask_unmute', 'Ask to unmute', Mic] : ['mute', 'Mute', MicOff],
                        p.camera ? ['stop_video', 'Turn off camera', VideoOff] : ['ask_video', 'Ask to turn on camera', Video],
                        ...(p.hand ? [['lower_hand', 'Lower hand', Hand]] : []),
                        ['remove', 'Remove from call', X],
                      ].map(([a, l, Icon]) => (
                        <button key={a} type="button" role="menuitem" onClick={() => { setMenu(null); c.hostAction(a, p.id); }} className={`w-full flex items-center gap-2.5 text-left px-3 py-2 hover:bg-white/10 cursor-pointer ${a === 'remove' ? 'text-red-300 border-t border-white/10 mt-1 pt-2.5' : 'text-white'}`}>
                          <Icon size={15} aria-hidden="true" />{l}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SettingsPanel() {
  const c = useCalls();
  const [devices, setDevices] = useState([]);
  useEffect(() => { navigator.mediaDevices?.enumerateDevices?.().then(setDevices).catch(() => {}); }, []);
  const list = (kind) => devices.filter((d) => d.kind === kind);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4 text-sm">
      {[['audioinput', 'Microphone'], ['videoinput', 'Camera']].map(([kind, label]) => (
        <label key={kind} className="block">
          <span className="block text-xs text-slate-400 mb-1">{label}</span>
          <select onChange={(e) => c.switchDevice(kind, e.target.value)} className="w-full px-2 py-2 rounded-lg bg-white/10 border border-white/10">
            {list(kind).map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
          </select>
        </label>
      ))}
      <p className="text-xs text-slate-400">Turning the camera off also turns off the camera light. Your own video is shown mirrored only to you.</p>
    </div>
  );
}
