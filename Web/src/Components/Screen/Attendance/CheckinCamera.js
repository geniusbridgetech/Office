import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Camera, RotateCcw, MapPin, Loader2, X, Play, AlertTriangle } from 'lucide-react';

/**
 * Start-of-day check-in in the phone app: a live front-camera photo (no gallery) and the phone's location.
 * Shown when a recruiter, Sales person, HR or Manager presses "Start my day" in the iPhone / Android app.
 * The server refuses a phone start without both (Api/Route/Api/Attendance/Checkin.js).
 */
export const isPhoneApp = () => {
  try { return Capacitor.isNativePlatform() && ['ios', 'android'].includes(Capacitor.getPlatform()); } catch { return false; }
};
export const phonePlatform = () => { try { return Capacitor.getPlatform(); } catch { return ''; } };
export const needsPhoneCheckin = (userType) => isPhoneApp() && [2, 3, 4].includes(Number(userType));

const MAX_W = 720;

export default function CheckinCamera({ open, onClose, onConfirm, busy }) {
  const video = useRef(null);
  const stream = useRef(null);
  const [camErr, setCamErr] = useState('');
  const [photo, setPhoto] = useState('');
  const [loc, setLoc] = useState(null);        // { latitude, longitude, accuracy }
  const [locErr, setLocErr] = useState('');
  const [locBusy, setLocBusy] = useState(false);

  const stopCam = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);
  const startCam = useCallback(async () => {
    setCamErr('');
    stopCam();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false });
      stream.current = s;
      try { localStorage.setItem('gbtCameraAllowed', '1'); } catch { /* ignore */ }
      if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}); }
    } catch (e) {
      setCamErr(e?.name === 'NotAllowedError'
        ? 'Camera is blocked. Allow the camera for GBT Office in your phone Settings, then try again.'
        : 'The camera could not start. Close other apps using it and try again.');
    }
  }, [stopCam]);
  const findLocation = useCallback(async () => {
    setLocBusy(true); setLocErr('');
    try {
      const perm = await Geolocation.checkPermissions().catch(() => null);
      if (perm && perm.location !== 'granted') {
        const asked = await Geolocation.requestPermissions().catch(() => null);
        if (asked && asked.location === 'denied') throw Object.assign(new Error('denied'), { denied: true });
      }
      const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
      setLoc({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: Math.round(p.coords.accuracy || 0) });
    } catch (e) {
      setLoc(null);
      setLocErr(e?.denied || /denied|permission/i.test(String(e?.message))
        ? 'Location is off for GBT Office. Turn it on in your phone Settings, then tap Try again.'
        : 'Could not find your location. Move near a window or turn on Wi-Fi, then tap Try again.');
    } finally { setLocBusy(false); }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setPhoto(''); setLoc(null);
    startCam();
    findLocation();
    return () => stopCam();
  }, [open, startCam, findLocation, stopCam]);

  const take = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, MAX_W / v.videoWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    const g = c.getContext('2d');
    // saved the right way round (the live view is mirrored like a selfie camera, the photo is not)
    g.drawImage(v, 0, 0, c.width, c.height);
    setPhoto(c.toDataURL('image/jpeg', 0.72));
    stopCam();
  };
  const retake = () => { setPhoto(''); startCam(); };

  if (!open) return null;
  const ready = !!photo && !!loc && !busy;
  return createPortal(
    <div className="fixed inset-0 z-[5000] bg-black text-white flex flex-col" role="dialog" aria-modal="true" aria-label="Check in to start your day">
      <div className="flex items-center gap-2 px-4 h-14 shrink-0">
        <h2 className="flex-1 text-[17px] font-black">Check in</h2>
        <button type="button" onClick={() => { stopCam(); onClose(); }} aria-label="Cancel" className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"><X size={20} /></button>
      </div>

      <div className="relative flex-1 min-h-0 mx-4 rounded-3xl overflow-hidden bg-slate-900">
        {photo
          ? <img src={photo} alt="Your check-in photo" className="w-full h-full object-cover" />
          : <video ref={video} playsInline muted autoPlay className="w-full h-full object-cover -scale-x-100" />}
        {!photo && !camErr && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="w-56 h-72 rounded-[50%] border-2 border-white/60" /></div>}
        {camErr && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 gap-3">
            <AlertTriangle size={30} className="text-amber-300" />
            <p className="text-[15px]">{camErr}</p>
            <button type="button" onClick={startCam} className="h-10 px-4 rounded-full bg-white text-slate-900 text-[14px] font-bold">Try again</button>
          </div>
        )}
      </div>

      <div className="px-4 pt-3 space-y-3 shrink-0" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}>
        <div className="flex items-center gap-2 text-[13.5px] min-h-[24px]">
          <MapPin size={16} className={loc ? 'text-emerald-400' : 'text-white/60'} />
          {locBusy && <span className="inline-flex items-center gap-1.5 text-white/80"><Loader2 size={14} className="animate-spin" /> Finding your location…</span>}
          {!locBusy && loc && <span className="text-white/90">Location found{loc.accuracy ? ` · within ${loc.accuracy} m` : ''}</span>}
          {!locBusy && !loc && <span className="flex-1 text-amber-200">{locErr || 'Location needed'}</span>}
          {!locBusy && !loc && <button type="button" onClick={findLocation} className="shrink-0 h-8 px-3 rounded-full bg-white/15 text-[13px] font-bold">Try again</button>}
        </div>
        <p className="text-[12.5px] text-white/60">A photo and your location are saved with your start time. Your manager can see them.</p>

        {!photo ? (
          <button type="button" onClick={take} disabled={!!camErr}
            className="w-full h-14 rounded-2xl bg-white text-slate-900 text-[16px] font-black inline-flex items-center justify-center gap-2 disabled:opacity-40">
            <Camera size={20} /> Take photo
          </button>
        ) : (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" onClick={retake} disabled={busy} className="h-14 px-4 rounded-2xl bg-white/15 text-[15px] font-bold inline-flex items-center gap-2"><RotateCcw size={18} /> Retake</button>
            <button type="button" onClick={() => ready && onConfirm({ photo, ...loc })} disabled={!ready}
              className="h-14 rounded-2xl bg-emerald-500 text-white text-[16px] font-black inline-flex items-center justify-center gap-2 disabled:opacity-40">
              {busy ? <Loader2 size={20} className="animate-spin" /> : <Play size={20} />} Start my day
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/** Admin / Manager: the start-of-day photo and location of one person on one day. */
export function CheckinViewer({ person, onClose }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    import('../Office/officeCommon').then(({ api }) => api('getAttendanceCheckin', { user_id: person.user_id, date: person.date }))
      .then((r) => { if (!live) return; if (r?.error === 'False') setItems(r.data || []); else setErr(r?.message || 'Could not load the check-in'); })
      .catch(() => live && setErr('Could not load the check-in'));
    return () => { live = false; };
  }, [person.user_id, person.date]);
  return createPortal(
    <div className="fixed inset-0 z-[5000] bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Start-of-day check-in" className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-slate-100 shadow-2xl">
        <div className="flex items-center gap-2 px-4 h-14 border-b border-slate-100 dark:border-slate-800">
          <Camera size={18} className="text-purple-600" />
          <h2 className="flex-1 font-black text-[16px] truncate">{person.name} · {person.date}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center"><X size={18} /></button>
        </div>
        <div className="p-4 space-y-4">
          {!items && !err && <p className="text-sm text-slate-500 inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
          {err && <p className="text-sm text-rose-600">{err}</p>}
          {items && !items.length && <p className="text-sm text-slate-500">No phone check-in for this day.</p>}
          {(items || []).map((c) => {
            const map = c.latitude != null ? `https://www.google.com/maps?q=${c.latitude},${c.longitude}` : '';
            return (
              <div key={c.id} className="space-y-2">
                {c.photo ? <img src={c.photo} alt={`${person.name} at start of day`} className="w-full rounded-2xl object-cover max-h-[55vh]" /> : <p className="text-sm text-slate-500">Photo not found.</p>}
                <p className="text-[14px]"><b>Started</b> {c.time || '—'} · from the {c.platform === 'android' ? 'Android' : 'iPhone'} app</p>
                {map && (
                  <a href={map} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-[14px] hover:bg-slate-50 dark:hover:bg-white/5">
                    <MapPin size={16} className="text-emerald-600 shrink-0" />
                    <span className="flex-1 min-w-0 truncate">{Number(c.latitude).toFixed(5)}, {Number(c.longitude).toFixed(5)}{c.accuracy ? ` · within ${c.accuracy} m` : ''}</span>
                    <span className="text-[13px] font-bold text-[#2563c9]">Open map</span>
                  </a>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Phone app: Attendance is only usable once the camera and location are allowed (both are needed to start the day).
 * Shows an "Allow" step first; if either was refused, explains how to turn it on in Settings, and checks again
 * whenever the person comes back to the app.
 */
const CAM_OK = 'gbtCameraAllowed';
const cameraState = async () => {
  // iPhone: ask iOS itself, so turning the camera off in Settings is noticed (a remembered "yes" is not enough)
  if (Capacitor.getPlatform() === 'ios') {
    try {
      // called straight on the bridge: an app-local plugin is not in the plugin list the web side reads at start
      const { camera } = await Capacitor.nativePromise('AppPermissions', 'camera', {});
      try { if (camera === 'granted') localStorage.setItem(CAM_OK, '1'); else localStorage.removeItem(CAM_OK); } catch { /* ignore */ }
      return camera === 'granted' || camera === 'denied' ? camera : 'prompt';
    } catch { /* older app build without the check: fall through */ }
  }
  // Android: a remembered "yes" is re-checked by opening the camera for a moment
  if (Capacitor.getPlatform() === 'android' && localStorage.getItem(CAM_OK) === '1') {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      st.getTracks().forEach((t) => t.stop());
      return 'granted';
    } catch (e) {
      try { localStorage.setItem(CAM_OK, e?.name === 'NotAllowedError' ? '0' : ''); } catch { /* ignore */ }
      return e?.name === 'NotAllowedError' ? 'denied' : 'prompt';
    }
  }
  try {
    const p = await navigator.permissions?.query?.({ name: 'camera' });
    if (p?.state === 'granted' || p?.state === 'denied') return p.state;
  } catch { /* not supported here */ }
  try { return localStorage.getItem(CAM_OK) === '1' ? 'granted' : localStorage.getItem(CAM_OK) === '0' ? 'denied' : 'prompt'; } catch { return 'prompt'; }
};
const LOC_OK = 'gbtLocationAllowed';
/** Actually getting a position is the real proof: iOS can report "not decided" (e.g. after "Allow Once") while it still gives one. */
const tryPosition = async (timeout) => {
  try {
    const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout, maximumAge: 300000 });
    if (p?.coords) { try { localStorage.setItem(LOC_OK, '1'); } catch { /* ignore */ } return true; }
  } catch { /* no position */ }
  return false;
};
const locationState = async () => {
  let s = 'prompt';
  try { const p = await Geolocation.checkPermissions(); s = p.location === 'granted' ? 'granted' : p.location === 'denied' ? 'denied' : 'prompt'; } catch { /* unknown */ }
  if (s === 'granted') { try { localStorage.setItem(LOC_OK, '1'); } catch { /* ignore */ } return s; }
  if (s === 'denied') { try { localStorage.removeItem(LOC_OK); } catch { /* ignore */ } return s; }
  let before = false;
  try { before = localStorage.getItem(LOC_OK) === '1'; } catch { /* ignore */ }
  return before && await tryPosition(6000) ? 'granted' : 'prompt';
};

/** Opens this app's own page in the phone's Settings (iOS: native AppPermissions.openSettings). */
const openSettings = async () => {
  try { await Capacitor.nativePromise('AppPermissions', 'openSettings', {}); return; } catch { /* older build / Android */ }
  try { window.location.href = 'app-settings:'; } catch { /* ignore */ }
};

export function PhonePermissionGate({ children }) {
  const [state, setState] = useState({ camera: 'checking', location: 'checking' });
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => setState({ camera: await cameraState(), location: await locationState() }), []);
  useEffect(() => {
    check();
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [check]);

  const allow = async () => {
    setBusy(true);
    try {
      if (state.location !== 'granted') {
        await Geolocation.requestPermissions().catch(() => null);
        await tryPosition(15000); // also asks iOS if it hasn't asked yet, and records that a position came through
      }
      if (state.camera !== 'granted') {
        try {
          const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          s.getTracks().forEach((t) => t.stop());
          localStorage.setItem(CAM_OK, '1');
        } catch (e) {
          if (e?.name === 'NotAllowedError') { try { localStorage.setItem(CAM_OK, '0'); } catch { /* ignore */ } }
        }
      }
    } finally { setBusy(false); check(); }
  };

  if (state.camera === 'granted' && state.location === 'granted') return children;
  if (state.camera === 'checking') return <p className="p-6 text-sm text-slate-500 inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Checking camera and location…</p>;
  const blocked = state.camera === 'denied' || state.location === 'denied';
  const row = (ok, label, Icon) => (
    <li className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] px-4 py-3">
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${ok ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40' : 'bg-amber-50 text-amber-600 dark:bg-amber-950/40'}`}><Icon size={19} /></span>
      <span className="flex-1 text-[15px] font-bold text-slate-900 dark:text-white">{label}</span>
      <span className={`text-[13px] font-bold ${ok ? 'text-emerald-600' : 'text-amber-600'}`}>{ok ? 'Allowed' : 'Not allowed'}</span>
    </li>
  );
  return (
    <div className="max-w-md mx-auto py-4 space-y-4">
      <div className="text-center">
        <span className="mx-auto w-14 h-14 rounded-2xl bg-brand-800 text-white flex items-center justify-center"><Camera size={26} /></span>
        <h1 className="mt-3 text-[20px] font-black text-slate-900 dark:text-white">Allow camera and location</h1>
        <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-300">Attendance needs both: a photo and your location are saved when you start your day.</p>
      </div>
      <ul className="space-y-2">
        {row(state.camera === 'granted', 'Camera', Camera)}
        {row(state.location === 'granted', 'Location', MapPin)}
      </ul>
      {blocked ? (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 p-4 text-[14px] text-amber-900 dark:text-amber-100 space-y-1">
          <p className="font-bold">Turn them on in Settings</p>
          <p>Once turned off, the phone does not let the app ask again. Tap <b>Open Settings</b>, allow <b>Camera</b> and set <b>Location</b> to “While Using the App”, then come back here.</p>
        </div>
      ) : null}
      {blocked ? (
        <>
          <button type="button" onClick={openSettings}
            className="w-full h-12 rounded-2xl bg-brand-800 text-white text-[16px] font-black inline-flex items-center justify-center gap-2">
            Open Settings
          </button>
          <button type="button" onClick={check} disabled={busy}
            className="w-full h-11 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[15px] font-bold">
            Check again
          </button>
        </>
      ) : (
        <button type="button" onClick={allow} disabled={busy}
          className="w-full h-12 rounded-2xl bg-brand-800 text-white text-[16px] font-black inline-flex items-center justify-center gap-2 disabled:opacity-60">
          {busy ? <Loader2 size={18} className="animate-spin" /> : null} Allow
        </button>
      )}
    </div>
  );
}
