import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Zap, VolumeX, Volume2, Clock, CheckCheck } from 'lucide-react';
import { api, myId } from '../../Screen/Office/officeCommon';
import { getCurrentUserType } from '../roles';
import { syncServerClock, serverNow, hhmmOf, officeTimeZone, isServerClockSynced } from '../../Screen/Attendance/serverClock';
import { playSound } from '../../Sound/SoundManager';

/**
 * Power hours: quiet, fast-work times set on a shift (Shifts page). When one starts, this fills the screen with
 * its title and message, and again with its end title and message when it ends. Each popup shows once a day;
 * someone who opens the app in the middle of a power hour (or just after it ended) still sees it once. The server sends power hours only to people who may see the popup (Admin / Manager switches).
 * The Shifts page can also show a preview: window event "gbt_power_hour_preview" with { start, end, title, message, ended }.
 */
const CHECK_MS = 15 * 1000;        // look at the clock
const RELOAD_MS = 5 * 60 * 1000;   // ask the server for my shift again (a power hour may have been added)
const SEEN_KEY = 'powerHourSeen';
const END_WINDOW = 5;              // minutes after the end in which the "it is over" popup still shows

const toMins = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const wrap = (n) => ((n % 1440) + 1440) % 1440;
const fmt12 = (t) => {
  const v = toMins(t);
  if (v == null) return t || '';
  const h = Math.floor(v / 60); const m = v % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const fmtLeft = (mins) => {
  const m = Math.max(1, Math.round(mins));
  const h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60 ? `${m % 60} min ` : ''}left` : `${m} min left`;
};
/** The company-zone date (YYYY-MM-DD) of a moment. */
const dateIn = (d) => {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: officeTimeZone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  catch { return d.toISOString().slice(0, 10); }
};

// "seen" is kept per window (the main window, each browser profile window): every open window shows the popup,
// and a window opened during a power hour shows it too. A reload of the same window does not show it again.
const readFrom = (store, key) => { try { return JSON.parse(store.getItem(key) || '{}') || {}; } catch { return {}; } };
const markIn = (store, storeKey, key) => {
  try {
    const all = readFrom(store, storeKey);
    const old = Date.now() - 3 * 86400000;
    Object.keys(all).forEach((k) => { if (all[k] < old) delete all[k]; });   // forget days gone by
    all[key] = Date.now();
    store.setItem(storeKey, JSON.stringify(all));
  } catch { /* storage blocked: shows again after a reload */ }
};
const readSeen = () => readFrom(sessionStorage, SEEN_KEY);
const markSeen = (key) => markIn(sessionStorage, SEEN_KEY, key);
// the desktop notification goes out once for all windows (the app may be minimised: the popup waits behind it)
const NOTIFIED_KEY = 'powerHourNotified';
const notifyOnce = (p, title, message) => {
  if (readFrom(localStorage, NOTIFIED_KEY)[p.key]) return;
  markIn(localStorage, NOTIFIED_KEY, p.key);
  const e = window.electronAPI;
  try {
    if (e?.showNotification) e.showNotification({ title: `⚡ ${title}`, body: message, urgent: true });
    else if (document.visibilityState !== 'visible' && window.Notification?.permission === 'granted') new window.Notification(`⚡ ${title}`, { body: message, requireInteraction: true });
  } catch { /* no notification */ }
  try { e?.requestAttention?.(true); } catch { /* not the desktop app */ }
};

/** The power hour running right now (with its key for today and the minutes left), or null. */
const runningNow = (powerHours) => {
  const now = serverNow();
  const nowM = toMins(hhmmOf(now));
  if (nowM == null) return null;
  for (const p of powerHours || []) {
    const s = toMins(p.start); const e = toMins(p.end);
    if (s == null || e == null) continue;
    const length = wrap(e - s);
    const since = wrap(nowM - s);
    if (!length || since >= length) continue;
    // the day it started on, so a power hour that crosses midnight is still one power hour
    const startedOn = dateIn(new Date(now.getTime() - since * 60000));
    return { ...p, left: length - since, key: `${myId()}|${startedOn}|${p.start}-${p.end}` };
  }
  return null;
};

/** The power hour that ended in the last few minutes (for the "it is over" popup), or null. */
const justEnded = (powerHours) => {
  const now = serverNow();
  const nowM = toMins(hhmmOf(now));
  if (nowM == null) return null;
  for (const p of powerHours || []) {
    const s = toMins(p.start); const e = toMins(p.end);
    if (s == null || e == null) continue;
    const length = wrap(e - s);
    const sinceEnd = wrap(nowM - e);
    if (!length || sinceEnd >= END_WINDOW) continue;
    const startedOn = dateIn(new Date(now.getTime() - (length + sinceEnd) * 60000));
    return { ...p, ended: true, left: 0, key: `${myId()}|${startedOn}|${p.start}-${p.end}|end` };
  }
  return null;
};

const SPARKS = Array.from({ length: 14 }, (_, i) => ({
  left: `${(i * 37 + 9) % 100}%`, size: 4 + (i % 4) * 2, delay: `${(i * 0.43) % 4}s`, time: `${5 + (i % 5)}s`,
}));

const CSS = `
@keyframes phIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes phPop { 0% { opacity: 0; transform: scale(0.6) translateY(24px); } 60% { opacity: 1; transform: scale(1.04); } 100% { opacity: 1; transform: none; } }
@keyframes phRise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
@keyframes phRing { 0% { transform: scale(0.5); opacity: 0.55; } 100% { transform: scale(2.6); opacity: 0; } }
@keyframes phBolt { 0%, 100% { transform: scale(1) rotate(0deg); } 8% { transform: scale(1.14) rotate(-7deg); } 16% { transform: scale(1.08) rotate(6deg); } 24% { transform: scale(1); } }
@keyframes phSpark { 0% { transform: translateY(0) scale(0.6); opacity: 0; } 15% { opacity: 0.9; } 100% { transform: translateY(-105vh) scale(1.1); opacity: 0; } }
@keyframes phSweep { 0% { transform: translateX(-130%) skewX(-18deg); } 55%, 100% { transform: translateX(330%) skewX(-18deg); } }
@keyframes phGlow { 0%, 100% { opacity: 0.55; transform: scale(1); } 50% { opacity: 0.9; transform: scale(1.12); } }
.ph-root { animation: phIn 0.35s ease-out both; }
.ph-pop { animation: phPop 0.7s cubic-bezier(0.2, 0.9, 0.25, 1.15) both; }
.ph-rise { animation: phRise 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.ph-ring { animation: phRing 2.6s ease-out infinite; }
.ph-bolt { animation: phBolt 2.4s ease-in-out 0.8s infinite; }
.ph-spark { animation: phSpark linear infinite; }
.ph-sweep { animation: phSweep 3.2s ease-in-out 0.6s infinite; }
.ph-glow { animation: phGlow 5s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .ph-root, .ph-pop, .ph-rise, .ph-ring, .ph-bolt, .ph-sweep, .ph-glow { animation: none !important; }
  .ph-ring, .ph-spark, .ph-sweep { display: none !important; }
}
`;

export default function PowerHourPopup() {
  const staff = [1, 2, 3, 4].includes(getCurrentUserType());
  const [show, setShow] = useState(null);   // the power hour on screen
  const powerRef = useRef([]);
  const showRef = useRef(null);
  showRef.current = show;
  const closeBtn = useRef(null);

  const check = useCallback(() => {
    if (!isServerClockSynced() || !officeTimeZone()) return;
    const cur = showRef.current;
    if (cur?.preview) return;
    const now = runningNow(powerRef.current);
    const over = justEnded(powerRef.current);
    if (cur?.ended) {
      // the "it is over" popup goes away by itself a few minutes later
      if (!over || over.key !== cur.key) setShow(null);
      return;
    }
    if (cur && now && now.key === cur.key) {
      if (now.left !== cur.left) setShow(now);   // keep the time left fresh
      return;
    }
    // nothing on screen, or the power hour on screen has just ended: a new start first, then an end
    const seen = readSeen();
    const next = (now && !seen[now.key] ? now : null) || (over && !seen[over.key] ? over : null);
    if (!next) { if (cur) setShow(null); return; }
    markSeen(next.key);
    setShow(next);
    try { playSound('notify', { force: true }); } catch { /* no sound */ }
    notifyOnce(next,
      next.ended ? (next.end_title || 'Power hour is over') : (next.title || 'Power hour has started'),
      next.ended ? (next.end_message || 'Good work. Back to normal pace.') : (next.message || 'Stay quiet and work fast.'));
  }, []);

  const load = useCallback(async () => {
    try {
      const [r] = await Promise.all([api('getMyShift', {}), syncServerClock()]);
      if (r?.error === 'False') powerRef.current = Array.isArray(r.data?.power_hours) ? r.data.power_hours : [];
    } catch { /* keep what we have */ }
    check();
  }, [check]);

  useEffect(() => {
    if (!staff) return undefined;
    load();
    const tick = setInterval(check, CHECK_MS);
    const reload = setInterval(() => { if (document.visibilityState === 'visible') load(); }, RELOAD_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('gbt_power_hours_changed', load);   // the Shifts page saved a shift or a switch
    return () => {
      clearInterval(tick); clearInterval(reload);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('gbt_power_hours_changed', load);
    };
  }, [staff, load, check]);

  // Preview from the Shifts page
  useEffect(() => {
    const onPreview = (e) => {
      const p = e.detail || {};
      const s = toMins(p.start); const en = toMins(p.end);
      setShow({ ...p, ended: !!p.ended, preview: true, left: s != null && en != null ? wrap(en - s) : 0, key: 'preview' });
    };
    window.addEventListener('gbt_power_hour_preview', onPreview);
    return () => window.removeEventListener('gbt_power_hour_preview', onPreview);
  }, []);

  const close = useCallback(() => { setShow(null); try { window.electronAPI?.requestAttention?.(false); } catch { /* not the desktop app */ } }, []);
  const open = !!show;
  useEffect(() => {
    if (!open) return undefined;
    closeBtn.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, close]);

  if (!show) return null;
  const ended = !!show.ended;
  const title = ended ? (show.end_title || 'Power hour is over') : (show.title || 'Power hour has started');
  const message = ended ? (show.end_message || 'Good work. Back to normal pace.') : (show.message || 'Stay quiet and work fast.');
  const KickerIcon = ended ? Volume2 : VolumeX;
  return (
    <div
      className="ph-root fixed inset-0 z-[96] overflow-hidden flex items-center justify-center text-white bg-gradient-to-br from-brand-800 via-[#4a1f6e] to-[#1d1447] dark:from-[#241651] dark:via-[#2c1244] dark:to-[#0f0a26]"
      style={{ padding: 'max(20px, env(safe-area-inset-top)) 20px max(20px, env(safe-area-inset-bottom))' }}
      role="alertdialog" aria-modal="true" aria-labelledby="ph-title" aria-describedby="ph-message"
    >
      <style>{CSS}</style>
      {/* background: soft glows, a light sweep and rising sparks */}
      <span aria-hidden="true" className="ph-glow pointer-events-none absolute -top-40 -left-40 w-[520px] h-[520px] rounded-full bg-[#7c5cff]/30 blur-3xl" />
      <span aria-hidden="true" className="ph-glow pointer-events-none absolute -bottom-48 -right-40 w-[560px] h-[560px] rounded-full bg-[#f4c145]/20 blur-3xl" style={{ animationDelay: '2.5s' }} />
      <span aria-hidden="true" className="ph-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      {SPARKS.map((s, i) => (
        <span key={i} aria-hidden="true" className="ph-spark pointer-events-none absolute bottom-[-12px] rounded-full bg-[#f4c145]"
          style={{ left: s.left, width: s.size, height: s.size, animationDelay: s.delay, animationDuration: s.time, opacity: 0 }} />
      ))}

      <div className="relative w-full max-w-2xl text-center">
        <div className="ph-pop relative mx-auto w-24 h-24 sm:w-32 sm:h-32 flex items-center justify-center">
          <span aria-hidden="true" className="ph-ring absolute inset-0 rounded-full border-2 border-[#f4c145]" />
          <span aria-hidden="true" className="ph-ring absolute inset-0 rounded-full border-2 border-[#f4c145]" style={{ animationDelay: '0.85s' }} />
          <span aria-hidden="true" className="ph-ring absolute inset-0 rounded-full border-2 border-[#f4c145]" style={{ animationDelay: '1.7s' }} />
          <span className="relative w-full h-full rounded-full bg-[#f4c145] text-[#3b2a00] flex items-center justify-center shadow-[0_0_60px_rgba(244,193,69,0.55)]">
            {ended
              ? <CheckCheck className="ph-bolt w-12 h-12 sm:w-16 sm:h-16" strokeWidth={2.5} />
              : <Zap className="ph-bolt w-12 h-12 sm:w-16 sm:h-16" fill="currentColor" strokeWidth={1.5} />}
          </span>
        </div>

        <div className="ph-rise mt-6 sm:mt-8 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] sm:text-xs font-bold tracking-[0.2em] uppercase text-[#f4c145]" style={{ animationDelay: '0.25s' }}>
          <KickerIcon size={13} /> {ended ? 'Power hour over' : 'Power hour'}{show.preview ? ' · preview' : ''}
        </div>
        <h1 id="ph-title" className="ph-rise mt-4 text-3xl sm:text-5xl lg:text-6xl font-black leading-tight break-words" style={{ animationDelay: '0.35s' }}>{title}</h1>
        <p id="ph-message" className="ph-rise mt-3 sm:mt-4 text-base sm:text-2xl text-white/85 font-medium break-words" style={{ animationDelay: '0.45s' }}>{message}</p>

        <div className="ph-rise mt-6 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-2 rounded-xl bg-black/25 border border-white/10 text-sm sm:text-base font-bold" style={{ animationDelay: '0.55s' }}>
          <Clock size={16} className="text-[#f4c145]" />
          <span className="font-mono">{fmt12(show.start)} – {fmt12(show.end)}</span>
          {ended
            ? <span className="text-white/70 font-semibold">· finished</span>
            : show.left > 0 && <span className="text-white/70 font-semibold">· {fmtLeft(show.left)}</span>}
        </div>

        <div className="ph-rise mt-7 sm:mt-9" style={{ animationDelay: '0.65s' }}>
          <button ref={closeBtn} type="button" onClick={close}
            className="inline-flex items-center justify-center gap-2 h-12 sm:h-14 px-8 sm:px-10 rounded-2xl bg-[#f4c145] hover:bg-[#ffd465] text-[#3b2a00] text-base sm:text-lg font-black shadow-xl cursor-pointer focus:outline-hidden focus-visible:ring-4 focus-visible:ring-white/60 active:scale-[0.98] transition">
            {ended ? <><CheckCheck size={18} /> OK, thanks</> : <><Zap size={18} fill="currentColor" /> Got it, let&apos;s work</>}
          </button>
          <p className="mt-3 text-xs text-white/55">{ended ? 'This shows once when a power hour ends.' : 'This shows once for each power hour.'}</p>
        </div>
      </div>
    </div>
  );
}
