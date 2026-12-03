import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic, MicOff, Video, VideoOff, MonitorUp, MonitorX, Hand, Smile, MessageSquare, Users, Settings, PhoneOff, Minimize2, Maximize2,
  Copy, X, Send, MoreVertical, Pin, PinOff, Link as LinkIcon,
} from 'lucide-react';
import { useCalls } from './CallProvider';
import { useLocation } from 'react-router-dom';
import { usePrefs, getPrefs, applySpeaker } from '../Utils/Prefs/prefs';

const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const COLORS = ['bg-indigo-600', 'bg-emerald-600', 'bg-rose-600', 'bg-amber-600', 'bg-sky-600', 'bg-fuchsia-600', 'bg-teal-600', 'bg-orange-600'];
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

function Tile({ p, isMe, big, pinned, onPin, connecting }) {
  const hasVideo = (p.camera || p.screen) && p.stream && p.stream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted);
  return (
    <div className={`relative h-full w-full overflow-hidden rounded-xl bg-slate-800 min-h-0 min-w-0 ${p.speaking && !p.muted ? 'ring-2 ring-emerald-400' : 'ring-1 ring-slate-700'}`}>
      {hasVideo ? <VideoEl stream={p.stream} mirror={isMe && !p.screen} contain={p.screen} /> : (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className={`${big ? 'w-28 h-28 text-4xl' : 'w-16 h-16 text-xl'} rounded-full ${colorOf(p.id)} text-white font-semibold flex items-center justify-center ${p.speaking && !p.muted ? 'ring-4 ring-emerald-400/60' : ''}`}>
            {initials(p.name)}
          </div>
        </div>
      )}
      <div className="absolute left-2 bottom-2 right-2 flex items-center gap-1.5">
        <span className="max-w-full truncate px-2 py-0.5 rounded-md bg-black/60 text-white text-xs font-medium">
          {isMe ? 'You' : p.name}{p.screen ? ' · presenting' : ''}{connecting ? ' · connecting…' : ''}
        </span>
        {p.muted && <span className="p-1 rounded-md bg-black/60 text-red-400" title="Muted"><MicOff size={12} aria-label="Muted" /></span>}
        {p.hand && <span className="p-1 rounded-md bg-amber-500 text-white" title="Hand raised"><Hand size={12} aria-label="Hand raised" /></span>}
      </div>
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
      className={`relative w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${danger ? 'bg-red-600 hover:bg-red-700 text-white px-5 w-auto' : !on ? 'bg-red-500/90 hover:bg-red-500 text-white' : active ? 'bg-brand-500 text-white hover:bg-brand-600' : 'bg-slate-700 hover:bg-slate-600 text-white'}`}>
      {!on && IconOff ? <IconOff size={20} aria-hidden="true" /> : <Icon size={20} aria-hidden="true" />}
      {badge ? <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-brand-500 text-[11px] font-bold flex items-center justify-center">{badge}</span> : null}
    </button>
  );
}

/** Full-screen call / meeting view (can be minimized to a small window while you use the app). */
export default function CallScreen() {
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
  useEffect(() => { if (panel === 'chat') setReadChat(c.chat.length); }, [panel, c.chat.length]);

  const title = meeting ? (call.meeting?.title || call.title || 'Meeting') : call.is_group ? (call.title || 'Group call') : (others[0]?.name || 'Call');
  const status = !call.answered && !meeting ? 'Ringing…' : fmt(seconds);
  const link = meeting ? `${window.location.origin}${window.location.pathname}#/Meet/${call.meeting_code}` : '';

  // Grid columns by people count
  const cols = everyone.length <= 1 ? 'grid-cols-1' : everyone.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : everyone.length <= 4 ? 'grid-cols-2' : everyone.length <= 9 ? 'grid-cols-2 md:grid-cols-3' : 'grid-cols-3 md:grid-cols-4';

  if (c.minimized) {
    const main = others.find((p) => p.camera || p.screen) || others[0] || me;
    return (
      <div className="fixed z-[75] bottom-20 right-4 w-64 rounded-xl overflow-hidden shadow-2xl bg-slate-900 border border-slate-700" style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        {others.map((p) => <AudioEl key={p.id} stream={p.stream} />)}
        <div className="relative h-36"><Tile p={main} isMe={main.id === myId} big /></div>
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
    <div className="fixed inset-0 z-[75] bg-slate-950 text-white flex flex-col" role="dialog" aria-label={title}
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      {others.map((p) => <AudioEl key={p.id} stream={p.stream} />)}

      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 h-14 shrink-0">
        <div className="min-w-0 flex-1">
          <p className="font-semibold truncate">{title}</p>
          <p className="text-xs text-slate-400 tabular-nums">{status} · {everyone.length} {everyone.length === 1 ? 'person' : 'people'}{meeting ? ` · ${call.meeting_code}` : ''}</p>
        </div>
        {meeting && (
          <button type="button" onClick={() => { navigator.clipboard?.writeText(link).catch(() => {}); }} className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm cursor-pointer">
            <LinkIcon size={14} aria-hidden="true" /> Copy link
          </button>
        )}
        <button type="button" onClick={() => c.setMinimized(true)} className="p-2 rounded-lg hover:bg-slate-800 cursor-pointer" aria-label="Minimize call"><Minimize2 size={18} /></button>
      </div>

      {/* Stage + side panel */}
      <div className="flex-1 min-h-0 flex gap-3 px-3 pb-3">
        <div className="relative flex-1 min-w-0 min-h-0 flex flex-col gap-3">
          {focus ? (
            <>
              <div className="flex-1 min-h-0"><Tile p={focus} isMe={focus.id === myId} big pinned={pinnedId === focus.id} onPin={() => setPinnedId(pinnedId === focus.id ? null : focus.id)} /></div>
              <div className="h-28 shrink-0 flex gap-2 overflow-x-auto">
                {everyone.filter((p) => p.id !== focus.id).map((p) => (
                  <div key={p.id} className="w-44 shrink-0 h-full group"><Tile p={p} isMe={p.id === myId} onPin={() => setPinnedId(p.id)} connecting={p.conn && p.conn !== 'connected' && p.id !== myId} /></div>
                ))}
              </div>
            </>
          ) : (
            <div className={`flex-1 min-h-0 grid ${cols} gap-3 auto-rows-fr`}>
              {everyone.map((p) => (
                <div key={p.id} className="relative min-h-0 group"><Tile p={p} isMe={p.id === myId} big={everyone.length <= 2} onPin={everyone.length > 2 ? () => setPinnedId(p.id) : null} connecting={p.conn && p.conn !== 'connected' && p.id !== myId} /></div>
              ))}
            </div>
          )}
          {!call.answered && !meeting && others.length > 0 && (
            <p className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/60 text-sm">Ringing {others.map((p) => p.name).join(', ')}…</p>
          )}
          {/* Floating reactions */}
          <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col-reverse gap-1">
            {c.reactions.map((r) => <span key={r.id} className="px-2 py-1 rounded-full bg-black/60 text-sm animate-bounce motion-reduce:animate-none">{r.emoji} <span className="text-xs text-slate-300">{r.from === myId ? 'You' : r.name}</span></span>)}
          </div>
        </div>

        {panel && (
          <aside className="w-full sm:w-80 shrink-0 rounded-xl bg-slate-900 border border-slate-800 flex flex-col min-h-0 absolute sm:static inset-x-3 bottom-24 top-16 sm:inset-auto z-10">
            <div className="flex items-center justify-between px-3 h-12 border-b border-slate-800">
              <p className="font-semibold text-sm">{panel === 'chat' ? 'In-call messages' : panel === 'people' ? `People (${everyone.length})` : 'Settings'}</p>
              <button type="button" onClick={() => setPanel(null)} className="p-1.5 rounded-md hover:bg-slate-800 cursor-pointer" aria-label="Close panel"><X size={16} /></button>
            </div>
            {panel === 'chat' && <ChatPanel />}
            {panel === 'people' && <PeoplePanel everyone={everyone} isHost={isHost} link={link} />}
            {panel === 'settings' && <SettingsPanel />}
          </aside>
        )}
      </div>

      {/* Controls */}
      <div className="shrink-0 flex items-center justify-center gap-2 sm:gap-3 px-3 pb-4 pt-1 flex-wrap">
        <CtrlBtn on={!local.muted} onClick={c.toggleMic} label={local.muted ? 'Unmute' : 'Mute'} icon={Mic} iconOff={MicOff} />
        <CtrlBtn on={local.camera} onClick={c.toggleCamera} label={local.camera ? 'Turn camera off' : 'Turn camera on'} icon={Video} iconOff={VideoOff} />
        <CtrlBtn active={local.screen} onClick={c.toggleScreen} label={local.screen ? 'Stop presenting' : 'Share screen'} icon={local.screen ? MonitorX : MonitorUp} />
        <CtrlBtn active={local.hand} onClick={c.toggleHand} label={local.hand ? 'Lower hand' : 'Raise hand'} icon={Hand} />
        <div className="relative">
          <CtrlBtn onClick={() => setShowReactions((v) => !v)} label="Send a reaction" icon={Smile} active={showReactions} />
          {showReactions && (
            <div className="absolute bottom-14 left-1/2 -translate-x-1/2 flex gap-1 p-1.5 rounded-full bg-slate-800 border border-slate-700 shadow-xl">
              {REACTIONS.map((e) => <button key={e} type="button" onClick={() => { c.sendReaction(e); setShowReactions(false); }} className="w-9 h-9 rounded-full hover:bg-slate-700 text-xl cursor-pointer" aria-label={`React ${e}`}>{e}</button>)}
            </div>
          )}
        </div>
        <CtrlBtn active={panel === 'chat'} onClick={() => setPanel(panel === 'chat' ? null : 'chat')} label="Messages" icon={MessageSquare} badge={panel !== 'chat' && unread ? unread : 0} />
        <CtrlBtn active={panel === 'people'} onClick={() => setPanel(panel === 'people' ? null : 'people')} label="People" icon={Users} badge={everyone.filter((p) => p.hand).length || 0} />
        <CtrlBtn active={panel === 'settings'} onClick={() => setPanel(panel === 'settings' ? null : 'settings')} label="Settings" icon={Settings} />
        <CtrlBtn danger onClick={c.leave} label="Leave call" icon={PhoneOff} />
        {meeting && isHost && (
          <button type="button" onClick={() => window.confirm('End the meeting for everyone?') && c.hostAction('end_all')} className="h-12 px-4 rounded-full bg-red-900/80 hover:bg-red-800 text-sm font-medium cursor-pointer">End for all</button>
        )}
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
      <div className="p-2 border-t border-slate-800 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Send a message"
          className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-sm outline-none focus:border-brand-500" aria-label="Message to everyone in the call" />
        <button type="button" onClick={send} className="p-2 rounded-lg bg-brand-600 hover:bg-brand-700 cursor-pointer" aria-label="Send"><Send size={16} /></button>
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
        <button type="button" onClick={() => navigator.clipboard?.writeText(link).catch(() => {})} className="w-full mb-2 flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm text-left cursor-pointer">
          <Copy size={14} aria-hidden="true" /><span className="truncate">Copy meeting link</span>
        </button>
      )}
      <ul className="space-y-1">
        {sorted.map((p) => (
          <li key={p.id} className="relative flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-800">
            <span className={`w-8 h-8 rounded-full ${colorOf(p.id)} flex items-center justify-center text-xs font-semibold shrink-0`}>{initials(p.name)}</span>
            <span className="min-w-0 flex-1 text-sm truncate">{p.id === c.myId ? `${p.name} (you)` : p.name}{p.id === c.call.host_id ? ' · host' : ''}</span>
            {p.hand && <Hand size={14} className="text-amber-400" aria-label="Hand raised" />}
            {p.muted ? <MicOff size={14} className="text-red-400" aria-label="Muted" /> : <Mic size={14} className="text-slate-400" aria-label="Mic on" />}
            {isHost && p.id !== c.myId && (
              <>
                <button type="button" onClick={() => setMenu(menu === p.id ? null : p.id)} className="p-1 rounded hover:bg-slate-700 cursor-pointer" aria-label={`Options for ${p.name}`}><MoreVertical size={14} /></button>
                {menu === p.id && (
                  <div className="absolute right-2 top-9 z-10 w-44 py-1 rounded-lg bg-slate-800 border border-slate-700 shadow-xl text-sm">
                    {[['mute', 'Mute'], ['stop_video', 'Turn off camera'], ...(p.hand ? [['lower_hand', 'Lower hand']] : []), ['remove', 'Remove from call']].map(([a, l]) => (
                      <button key={a} type="button" onClick={() => { setMenu(null); c.hostAction(a, p.id); }} className={`w-full text-left px-3 py-1.5 hover:bg-slate-700 cursor-pointer ${a === 'remove' ? 'text-red-400' : ''}`}>{l}</button>
                    ))}
                  </div>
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
          <select onChange={(e) => c.switchDevice(kind, e.target.value)} className="w-full px-2 py-2 rounded-lg bg-slate-800 border border-slate-700">
            {list(kind).map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
          </select>
        </label>
      ))}
      <p className="text-xs text-slate-400">Turning the camera off also turns off the camera light. Your own video is shown mirrored only to you.</p>
    </div>
  );
}
