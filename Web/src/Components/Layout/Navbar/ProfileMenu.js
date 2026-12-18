import React, { useContext, useEffect, useRef, useState } from 'react';
import { ChevronRight, Smile, X, BellOff, ShieldAlert, RefreshCw, Loader2 } from 'lucide-react';
import { useAppUpdate } from '../../Utils/appUpdate';
import { api } from '../../Screen/Office/officeCommon';
import { SUSPICIOUS_TEXT } from '../../Utils/securityGuard';
import {
  usePrefs, setPrefs, getPrefs, pauseFor, resumeNotifications, isPaused, outsideWorkingHours, untilText, applyFrameTheme, resendQuiet, applyFont, shownStatus,
} from '../../Utils/Prefs/prefs';
import { ModalShell } from './Preferences';
import Devices from './Devices';
import { useTheme } from '../../context/ThemeContext';
import SocketContext from '../../context/SocketContext';
import { useCalls } from '../../Calls/CallProvider';
import { companyTimeZone, onCompanyZoneChange } from '../../Utils/companyTime';

/**
 * Puts your preferences into effect on every screen: page classes (underline links, animations, compact messages),
 * the frame colour theme, "System" colour mode, your away status for others, and status / pause expiry.
 */
export function PrefsEffects() {
  const p = usePrefs();
  const { themeName, setThemeName } = useTheme();
  const socket = useContext(SocketContext);

  useEffect(() => {
    const c = document.documentElement.classList;
    c.toggle('pref-underline-links', !!p.underlineLinks);
    c.toggle('pref-no-motion', !p.animations);
    c.toggle('pref-compact', !!p.compact);
    applyFont(p.font);
  }, [p.underlineLinks, p.animations, p.compact, p.font]);
  const customKey = JSON.stringify(p.customTheme || {});
  useEffect(() => { applyFrameTheme(p.frameTheme, p.customTheme); }, [p.frameTheme, customKey, p.festivalLook]); // eslint-disable-line react-hooks/exhaustive-deps

  // "System": follow the computer's light / dark setting, now and whenever it changes
  // (setThemeName is a new function after each change, so both live in refs: the listener must not re-run then)
  const themeRef = useRef(themeName);
  themeRef.current = themeName;
  const setThemeRef = useRef(setThemeName);
  setThemeRef.current = setThemeName;
  useEffect(() => {
    if (p.colorMode !== 'system' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => { const want = mq.matches ? 'dark' : 'light'; if (want !== themeRef.current) setThemeRef.current(want); };
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, [p.colorMode]);

  // The moon / sun button in the top bar picks light or dark by hand: that ends "System", so the two always agree
  const lastTheme = useRef(themeName);
  useEffect(() => {
    if (lastTheme.current === themeName) return;
    lastTheme.current = themeName;
    if (getPrefs().colorMode !== 'system' || !window.matchMedia) return;
    const sys = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    if (themeName !== sys) setPrefs({ colorMode: '' });
  }, [themeName]);

  // Away / active: tell the server (it also comes with every reconnect, see App.jsx)
  const firstAway = useRef(true);
  useEffect(() => {
    if (firstAway.current) { firstAway.current = false; return; }
    socket?.emit?.('presence_away', { away: !!p.away });
  }, [p.away, socket]);

  // After sign-in on this device: the server gets the quiet times again (phone pushes)
  useEffect(() => { const q = getPrefs(); if (q.hours?.on || isPaused(q)) resendQuiet(); }, []);

  // A status or a pause that ran out
  useEffect(() => {
    const check = () => {
      const q = getPrefs();
      if (q.status?.until && q.status.until <= Date.now() && (q.status.text || q.status.emoji)) setPrefs({ status: { emoji: '', text: '', until: 0 } });
      if (q.pauseUntil && q.pauseUntil <= Date.now()) setPrefs({ pauseUntil: 0 });
    };
    check();
    const t = setInterval(check, 30000);
    return () => clearInterval(t);
  }, []);
  return null;
}

const STATUS_PRESETS = [
  { emoji: '📅', text: 'In a meeting', clear: '1h' },
  { emoji: '🚌', text: 'Commuting', clear: '30m' },
  { emoji: '🤒', text: 'Off sick', clear: 'today' },
  { emoji: '🌴', text: 'On leave', clear: 'never' },
  { emoji: '🏡', text: 'Working remotely', clear: 'today' },
  { emoji: '🍽️', text: 'At lunch', clear: '1h' },
];
const EMOJIS = ['💬', '📅', '🚌', '🤒', '🌴', '🏡', '🍽️', '🎯', '☕', '🎧', '✈️', '📞', '💻', '🔕', '🚀', '✅', '⏳', '🙏'];
const CLEAR = [
  { id: 'never', label: 'Keep it' }, { id: '30m', label: '30 minutes' }, { id: '1h', label: '1 hour' },
  { id: '4h', label: '4 hours' }, { id: 'today', label: 'Today' }, { id: 'week', label: 'This week' },
];
const clearAt = (id) => {
  const now = new Date();
  if (id === '30m') return Date.now() + 30 * 60000;
  if (id === '1h') return Date.now() + 3600000;
  if (id === '4h') return Date.now() + 4 * 3600000;
  if (id === 'today') { const d = new Date(now); d.setHours(23, 59, 59, 0); return d.getTime(); }
  if (id === 'week') { const d = new Date(now); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); d.setHours(23, 59, 59, 0); return d.getTime(); }
  return 0;
};

function StatusDialog({ onClose }) {
  const cur = getPrefs().status;
  const [emoji, setEmoji] = useState(cur.emoji || '');
  const [text, setText] = useState(cur.text || '');
  const [clear, setClear] = useState('today');
  const [picker, setPicker] = useState(false);
  const textRef = useRef(null);
  const save = () => {
    const t = text.trim();
    setPrefs({ status: t || emoji ? { emoji: emoji || '💬', text: t, until: clearAt(clear) } : { emoji: '', text: '', until: 0 } });
    onClose();
  };
  return (
    <ModalShell label="Set a status" onClose={onClose} className="max-w-md" initialFocus={textRef}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="flex items-center h-14 px-5 border-b border-slate-200 dark:border-slate-700">
          <h2 className="flex-1 text-lg font-black">Set a status</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X size={18} aria-hidden="true" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="relative flex items-center rounded-lg border border-slate-300 dark:border-slate-600 focus-within:ring-2 focus-within:ring-brand-500">
            <button type="button" onClick={() => setPicker((v) => !v)} aria-label="Choose an emoji" aria-expanded={picker}
              className="w-11 h-11 flex items-center justify-center text-xl rounded-l-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              {emoji || <Smile size={20} className="text-slate-500" aria-hidden="true" />}
            </button>
            <input ref={textRef} value={text} onChange={(e) => setText(e.target.value)} maxLength={100} placeholder="What are you up to?" aria-label="Status"
              className="flex-1 h-11 bg-transparent outline-none text-[15px] pr-2" />
            {(text || emoji) && <button type="button" onClick={() => { setText(''); setEmoji(''); }} aria-label="Clear status text" className="w-9 h-9 mr-1 rounded-md flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X size={16} aria-hidden="true" /></button>}
            {picker && (
              <div className="absolute left-0 top-12 z-10 p-2 grid grid-cols-6 gap-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl" role="group" aria-label="Emoji">
                {EMOJIS.map((e) => (
                  <button key={e} type="button" onClick={() => { setEmoji(e); setPicker(false); textRef.current?.focus(); }} aria-label={`Use ${e}`}
                    className="w-9 h-9 text-xl rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">{e}</button>
                ))}
              </div>
            )}
          </div>
          {!text && (
            <div>
              <p className="text-[13px] font-bold text-slate-500 mb-1">Quick picks</p>
              <ul>
                {STATUS_PRESETS.map((s) => (
                  <li key={s.text}>
                    <button type="button" onClick={() => { setEmoji(s.emoji); setText(s.text); setClear(s.clear); }}
                      className="w-full flex items-center gap-3 px-2 h-9 rounded-md text-left text-[15px] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                      <span className="text-lg w-6 text-center">{s.emoji}</span>{s.text}
                      <span className="text-[13px] text-slate-500">– {CLEAR.find((c) => c.id === s.clear)?.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <label className="block">
            <span className="text-[15px] font-bold">Remove it after</span>
            <select value={clear} onChange={(e) => setClear(e.target.value)}
              className="mt-1 w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[15px] focus:outline-none focus:ring-2 focus:ring-brand-500">
              {CLEAR.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <p className="text-[13px] text-slate-500">Your status shows in your profile menu on this device.</p>
        </div>
        <div className="flex justify-end gap-2 px-5 pb-5">
          {(cur.text || cur.emoji) && <button type="button" onClick={() => { setPrefs({ status: { emoji: '', text: '', until: 0 } }); onClose(); }}
            className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer mr-auto">Clear status</button>}
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">Cancel</button>
          <button type="submit" className="h-10 px-4 rounded-lg bg-ok-600 hover:bg-ok-700 text-white font-bold cursor-pointer">Save</button>
        </div>
      </form>
    </ModalShell>
  );
}

const localInput = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

function CustomPauseDialog({ onClose }) {
  const [v, setV] = useState(() => localInput(Date.now() + 3 * 3600000));
  const [err, setErr] = useState('');
  const save = () => {
    const t = new Date(v).getTime();
    if (!t || t <= Date.now()) { setErr('Choose a time in the future.'); return; }
    pauseFor(t);
    onClose();
  };
  return (
    <ModalShell label="Snooze alerts" onClose={onClose} className="max-w-sm">
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="p-5 space-y-4">
        <h2 className="text-lg font-black">Snooze alerts until…</h2>
        <input type="datetime-local" value={v} min={localInput(Date.now())} onChange={(e) => { setV(e.target.value); setErr(''); }} aria-label="Snooze until"
          aria-invalid={!!err} aria-describedby={err ? 'pause-err' : undefined}
          className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[15px] focus:outline-none focus:ring-2 focus:ring-brand-500" />
        {err && <p id="pause-err" className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">Cancel</button>
          <button type="submit" className="h-10 px-4 rounded-lg bg-ok-600 hover:bg-ok-700 text-white font-bold cursor-pointer">Snooze</button>
        </div>
      </form>
    </ModalShell>
  );
}

/** The time now in the time zone set in Preferences, ticking every second: "1:15:42 AM · Sat 5 Dec · Asia/Kolkata (GMT+5:30)". */
function LiveClock() {
  const [tz, setTz] = useState(companyTimeZone());
  const [now, setNow] = useState(() => new Date());
  useEffect(() => onCompanyZoneChange(setTz), []);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  let time = '', day = '', off = '';
  try {
    time = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(now);
    day = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(now);
    off = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(now).find((x) => x.type === 'timeZoneName')?.value || '';
  } catch { time = now.toLocaleTimeString(); }
  return (
    <div className="px-6 pt-2.5 pb-1 text-slate-500 dark:text-slate-400" title="Time in your time zone (Preferences)">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[16px] font-bold tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">{time}</span>
        <span className="text-[13px] whitespace-nowrap">{day}</span>
      </div>
      <div className="text-[12px] truncate">{tz.replace(/_/g, ' ')}{off ? ` · ${off}` : ''}</div>
    </div>
  );
}

const itemCls = 'w-full flex items-center gap-2 text-left px-6 h-9 text-[15px] cursor-pointer outline-none hover:bg-brand-700 hover:text-white focus:bg-brand-700 focus:text-white';

/** Menu items in a list, in order, for arrow-key moves. */
const menuItems = (root) => [...(root?.querySelectorAll(':scope > [data-menu-list] [role="menuitem"]') || [])];

/**
 * Profile menu, opened from your picture at the bottom of the rail.
 * The parent owns opening and closing; Preferences, Profile and Sign out come back through callbacks.
 */
export default function ProfileMenu({ open, onClose, name, workspace, renderAvatar, onProfile, onPreferences, onSignOut, onDownload, onIdCards }) {
  const p = usePrefs();
  const calls = useCalls();
  const ref = useRef(null);
  const notifRef = useRef(null);
  const subRef = useRef(null);
  const [sub, setSub] = useState(false);
  const [dialog, setDialog] = useState(null); // 'status' | 'pause' | 'devices'
  const upd = useAppUpdate(); // desktop app: a new version downloaded in the background

  const [suspicious, setSuspicious] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    api('getMySecurityStatus', {}).then((r) => { if (alive && r?.error === 'False') setSuspicious(!!r.data?.suspicious); }).catch(() => { });
    return () => { alive = false; };
  }, [open]);

  useEffect(() => {
    if (!open) { setSub(false); return; }
    setTimeout(() => menuItems(ref.current)[0]?.focus(), 0);
  }, [open]);

  const close = (refocus = true) => {
    onClose();
    if (refocus) setTimeout(() => document.getElementById('rail-profile')?.focus(), 0);
  };
  const paused = isPaused(p);
  const afterHours = outsideWorkingHours(p);
  const notifLabel = paused ? 'Snoozed' : afterHours ? 'After hours' : 'On';

  const openSub = (focus) => {
    setSub(true);
    if (focus) setTimeout(() => subRef.current?.querySelector('[role="menuitem"]')?.focus(), 0);
  };
  const onKey = (e) => {
    const inSub = subRef.current?.contains(document.activeElement);
    const list = inSub ? [...subRef.current.querySelectorAll('[role="menuitem"]')] : menuItems(ref.current);
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (inSub) { setSub(false); notifRef.current?.focus(); } else close();
    } else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); list[list.length - 1]?.focus(); }
    else if (e.key === 'ArrowRight' && document.activeElement === notifRef.current) { e.preventDefault(); openSub(true); }
    else if (e.key === 'ArrowLeft' && inSub) { e.preventDefault(); setSub(false); notifRef.current?.focus(); }
    else if (e.key === 'Tab') close(false);
  };
  // keyboard users land back on their picture, except when a window opens (it takes the focus)
  const run = (fn, refocus = true) => () => { fn(); close(refocus); };
  const pause = (kind) => run(() => pauseFor(kind));

  const status = shownStatus(p, !!calls?.call);
  return (
    <>
      {open && (
        <div id="profile-dropdown-container" ref={ref} onKeyDown={onKey}
          className="hidden lg:block fixed left-[78px] bottom-3 w-[300px] bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-2 z-[60] text-slate-900 dark:text-slate-100">
          <div className="px-5 pt-3 pb-3 flex items-center gap-3">
            {renderAvatar('w-11 h-11 text-sm', 'rounded-lg')}
            <div className="min-w-0">
              <div className="font-black text-[15px] truncate">{name}</div>
              <div className="flex items-center gap-1.5 mt-0.5 text-[13px] text-slate-600 dark:text-slate-400">
                <span className={`w-2.5 h-2.5 rounded-full ${p.away ? 'border-2 border-slate-500' : 'bg-ok-500'}`} aria-hidden="true" />
                {p.away ? 'Away' : 'Active'}
                {paused && <BellOff size={13} className="ml-1" aria-label="Alerts snoozed" />}
              </div>
            </div>
          </div>
          {suspicious && (
            <div role="alert" className="mx-4 mb-2 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 flex gap-2 text-[13px] font-bold text-rose-700 dark:text-rose-300">
              <ShieldAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{SUSPICIOUS_TEXT}</span>
            </div>
          )}
          <div data-menu-list role="menu" aria-label="You">
            <div className="px-4 pb-2">
              <button type="button" role="menuitem" onClick={run(() => setDialog('status'), false)}
                className="w-full flex items-center gap-2.5 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[15px] text-left cursor-pointer outline-none hover:border-slate-400 focus:ring-2 focus:ring-brand-500">
                {status ? <span className="text-lg leading-none">{status.emoji}</span> : <Smile size={18} className="text-slate-500" aria-hidden="true" />}
                <span className={`flex-1 truncate ${status && !status.auto ? '' : 'text-slate-500'}`}>{status ? status.text || 'Status set' : 'Set a status'}</span>
                {status?.auto && <span className="text-[12px] text-slate-500 shrink-0">Automatic</span>}
              </button>
            </div>
            {upd.enabled && upd.status === 'ready' && (
              <div className="px-4 pb-2">
                <button type="button" role="menuitem" onClick={upd.restart}
                  className="w-full flex items-center gap-2.5 min-h-12 px-3 py-2 rounded-lg bg-ok-600 hover:bg-ok-700 focus:ring-2 focus:ring-brand-500 text-white text-left cursor-pointer outline-none">
                  <RefreshCw size={18} aria-hidden="true" className="shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-black">Restart and update</span>
                    <span className="block text-[12px] text-white/85">Version {upd.version} is ready. Takes a few seconds.</span>
                  </span>
                </button>
              </div>
            )}
            <button type="button" role="menuitem" onClick={run(() => setPrefs({ away: !p.away }))} className={itemCls}>
              {p.away ? 'Show me as active' : 'Show me as away'}
            </button>
            <div onMouseEnter={() => openSub(false)} onMouseLeave={() => setSub(false)}>
              <button ref={notifRef} type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub} onClick={() => openSub(true)} className={`${itemCls} ${sub ? 'bg-brand-700 text-white' : ''}`}>
                <span className="flex-1">Alerts</span>
                <span className={`text-[13px] ${sub ? 'text-white/85' : 'text-slate-500'}`}>{notifLabel}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              {sub && (
                <div className="absolute left-full bottom-0 pl-1">
                <div ref={subRef} role="menu" aria-label="Alerts"
                  className="w-[260px] bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-2">
                  {paused ? (
                    <>
                      <p className="px-6 py-1.5 text-[13px] text-slate-500">Snoozed {untilText(p.pauseUntil)}</p>
                      <button type="button" role="menuitem" onClick={run(resumeNotifications)} className={itemCls}>Turn alerts back on</button>
                      <div className="border-t border-slate-200 dark:border-slate-700 my-1" />
                      <p className="px-6 py-1 text-[13px] text-slate-500">Snooze instead for…</p>
                    </>
                  ) : <p className="px-6 py-1.5 text-[15px] text-slate-500">Snooze alerts for…</p>}
                  <button type="button" role="menuitem" onClick={pause('30m')} className={itemCls}>30 minutes</button>
                  <button type="button" role="menuitem" onClick={pause('1h')} className={itemCls}>1 hour</button>
                  <button type="button" role="menuitem" onClick={pause('2h')} className={itemCls}>2 hours</button>
                  <button type="button" role="menuitem" onClick={pause('tomorrow')} className={itemCls}>Until tomorrow morning</button>
                  <button type="button" role="menuitem" onClick={pause('week')} className={itemCls}>Until Monday morning</button>
                  <button type="button" role="menuitem" onClick={run(() => setDialog('pause'), false)} className={itemCls}>Pick a time…</button>
                  <div className="border-t border-slate-200 dark:border-slate-700 my-1" />
                  <button type="button" role="menuitem" onClick={run(() => onPreferences('availability'), false)} className={itemCls}>Set working hours</button>
                </div>
                </div>
              )}
            </div>
            <div className="border-t border-slate-200 dark:border-slate-700 my-1.5" role="separator" />
            <button type="button" role="menuitem" onClick={run(onProfile, false)} className={itemCls}>Profile</button>
            <button type="button" role="menuitem" onClick={run(() => onPreferences(), false)} className={itemCls}>Preferences</button>
            <button type="button" role="menuitem" onClick={run(() => setDialog('devices'), false)} className={itemCls}>Devices</button>
            {onIdCards && <button type="button" role="menuitem" onClick={run(onIdCards, false)} className={itemCls}>ID Card</button>}
            {onDownload && <button type="button" role="menuitem" onClick={run(onDownload)} className={itemCls}>Download the apps</button>}
            {upd.enabled && upd.status !== 'ready' && (
              <button type="button" role="menuitem" onClick={upd.status === 'downloading' || upd.status === 'checking' ? undefined : upd.check}
                aria-disabled={upd.status === 'downloading' || upd.status === 'checking'} className={itemCls}>
                <span className="flex-1">{upd.status === 'downloading' ? 'Downloading update…' : upd.status === 'checking' ? 'Checking for updates…' : 'Check for updates'}</span>
                {(upd.status === 'downloading' || upd.status === 'checking') && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                <span className="text-[13px] opacity-70">{upd.status === 'downloading' && upd.percent != null ? `${upd.percent}%` : upd.status === 'up-to-date' ? `Up to date · ${upd.current}` : upd.status === 'error' ? 'Try again later' : upd.current}</span>
              </button>
            )}
            <div className="border-t border-slate-200 dark:border-slate-700 my-1.5" role="separator" />
            <button type="button" role="menuitem" onClick={run(onSignOut, false)} className={itemCls}>Sign out of {workspace}</button>
          </div>
          <div className="border-t border-slate-200 dark:border-slate-700 mt-1.5" role="separator" />
          <LiveClock />
        </div>
      )}
      {dialog === 'status' && <StatusDialog onClose={() => setDialog(null)} />}
      {dialog === 'devices' && <Devices onClose={() => setDialog(null)} onSignOutHere={onSignOut} />}
      {dialog === 'pause' && <CustomPauseDialog onClose={() => setDialog(null)} />}
    </>
  );
}
