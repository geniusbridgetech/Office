import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert, MonitorPlay, Settings, RefreshCw, Loader2 } from 'lucide-react';
import { api } from '../../Screen/Office/officeCommon';
import { getCurrentUserType, isSubAdmin } from '../roles';

/**
 * Live capture (desktop app, staff): while GBT Office is open, this computer's screen can be watched live by Admin
 * and Managers on the Capture page. Pictures are sent only while someone is watching (the server says so) and are
 * kept in memory only; nothing is sent once the app is closed. 
 */
const canShare = () => {
  if (typeof window === 'undefined' || !window.electronAPI?.captureScreen) return false;
  // captured: HR, Managers, staff, Calling and Sub Admins. The main Admin is watched by nobody.
  const type = Number(getCurrentUserType()) || 0;
  return [2, 3, 4, 6].includes(type) || isSubAdmin();
};
// how often and how large: one person open large, the wall, or nobody watching (a light check-in only)
const PLAN = { focus: { every: 500, width: 1280, quality: 62 }, wall: { every: 1500, width: 640, quality: 55 }, off: { every: 5000 } };

/**
 * Before staff use the desktop app, they allow Screen Recording (Mac). Until then this covers the whole app.
 * The Mac applies the permission only after the app opens again, so the screen offers a restart.
 */
function PermissionGate({ status, onAsk }) {
  const [asked, setAsked] = useState(false);
  const btn = 'h-12 px-5 rounded-xl text-[15px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer';
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="perm-title" className="fixed inset-0 z-[3000] bg-slate-950/95 flex items-center justify-center p-6">
      <div className="w-full max-w-[520px] rounded-2xl bg-white dark:bg-[#1e1c26] p-7 shadow-2xl text-center">
        <span className="mx-auto w-16 h-16 rounded-2xl bg-brand-800 text-white flex items-center justify-center"><MonitorPlay size={30} /></span>
        <h2 id="perm-title" className="mt-4 text-[24px] font-black text-slate-900 dark:text-white">Allow Screen Recording</h2>
        <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">GBT Office needs Screen Recording permission before you can use it. Your manager can see your screen live while the app is open.</p>
        <ol className="mt-5 text-left text-[14px] text-slate-700 dark:text-slate-200 space-y-2 list-decimal pl-5">
          <li>Click <b>Open Settings</b>.</li>
          <li>Under <b>Screen &amp; System Audio Recording</b>, turn on <b>GBT Office</b>.</li>
          <li>Come back and click <b>Restart app</b>.</li>
        </ol>
        <p className="mt-4 text-[13px] text-slate-500 dark:text-slate-400"><b>Already turned on?</b> Select GBT Office in that list, click <b>−</b> to remove it, then click Open Settings here again and turn it on.</p>
        {status === 'denied' && asked && <p className="mt-2 text-[13px] font-bold text-amber-600">Not allowed yet. Turn on GBT Office in Settings, then restart the app.</p>}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button type="button" onClick={async () => { setAsked(true); await onAsk(); window.electronAPI?.openScreenRecordingSettings?.(); }} className={`${btn} bg-brand-800 hover:bg-brand-900 text-white`}><Settings size={17} /> Open Settings</button>
          <button type="button" onClick={() => window.electronAPI?.restartApp?.()} className={`${btn} border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5`}><RefreshCw size={17} /> Restart app</button>
        </div>
      </div>
    </div>
  );
}

export default function ScreenShare() {
  const [perm, setPerm] = useState(() => (canShare() && window.electronAPI?.screenCaptureStatus ? 'checking' : 'granted'));
  // check the permission now, and again every few seconds until it is given
  useEffect(() => {
    if (perm === 'granted') return undefined;
    let live = true;
    const check = async () => { const s = await window.electronAPI.screenCaptureStatus().catch(() => 'granted'); if (live) setPerm(s === 'granted' ? 'granted' : s); };
    check();
    const t = setInterval(check, 3000);
    return () => { live = false; clearInterval(t); };
  }, [perm === 'granted']); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setMode] = useState('off');
  const [noPermission, setNoPermission] = useState(false);
  const modeRef = useRef('off');

  // Capture → Watch websites and apps: when Admin watches some, look at the website or program in front at each check-in.
  // Each newly opened one is reported; the server says when it wants a picture.
  const lastSite = useRef({ key: '', at: 0 });
  const checkSite = async () => {
    if (!window.electronAPI?.activeSite) return;
    const site = await window.electronAPI.activeSite().catch(() => null);
    if (!site || (!site.url && !site.title && !site.app)) return;
    // a picture each time a website or app is opened: while it stays in front nothing more is sent
    let place = String(site.title || '').replace(/^\(\d+\)\s*/, ''); // "(3) WhatsApp" → "WhatsApp": new messages are not a new opening
    try { if (site.url) place = new URL(site.url).host; } catch { /* keep the title */ }
    const key = `${site.app}|${place}`;
    if (key === lastSite.current.key) return;
    lastSite.current = { key, at: Date.now() };
    const r = await api('pushWatchHit', { site });
    if (r?.error !== 'False' || !r.data?.send) return;
    const shot = await window.electronAPI.captureScreen(1440, 68);
    if (shot?.image) await api('pushWatchHit', { site, image: shot.image });
  };

  useEffect(() => {
    if (!canShare()) return undefined;
    let stopped = false;
    let timer = null;
    const tick = async () => {
      try {
        const m = modeRef.current;
        const payload = { url: '', title: 'Screen' };
        if (m !== 'off') {
          const shot = await window.electronAPI.captureScreen(PLAN[m].width, PLAN[m].quality);
          if (shot?.error === 'permission') setNoPermission(true);
          else if (shot?.image) { setNoPermission(false); payload.image = shot.image; }
        }
        const r = await api('pushLiveFrame', payload);
        if (r?.error === 'False') {
          const next = r.data?.mode || (r.data?.watch ? 'wall' : 'off');
          modeRef.current = next;
          setMode(next);
          if (Number(r.data?.sites) > 0) await checkSite();
        }
      } catch { /* the next check-in follows */ } finally {
        if (!stopped) timer = setTimeout(tick, PLAN[modeRef.current]?.every || 5000);
      }
    };
    timer = setTimeout(tick, 2000);
    return () => { stopped = true; clearTimeout(timer); };
  }, []);

  if (perm === 'checking') return <div className="fixed inset-0 z-[3000] bg-slate-950/95 flex items-center justify-center text-white/70"><Loader2 className="animate-spin" /></div>;
  if (perm !== 'granted') return <PermissionGate status={perm} onAsk={() => window.electronAPI?.askScreenCapture?.()} />;
  if (noPermission && mode !== 'off') {
    return (
      <button type="button" onClick={() => window.electronAPI?.openScreenRecordingSettings?.()}
        className="fixed bottom-4 right-4 z-[900] h-10 px-4 rounded-full bg-amber-500 text-white text-[13px] font-bold shadow-lg inline-flex items-center gap-2 cursor-pointer">
        <ShieldAlert size={16} /> Allow Screen Recording for GBT Office
      </button>
    );
  }
  return null; // no "being watched" alert: capture runs quietly
}
