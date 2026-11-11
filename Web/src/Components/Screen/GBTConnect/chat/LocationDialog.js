import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, MapPin, Radio, Loader2, RefreshCw } from 'lucide-react';
import LocationMap from './LocationMap';

const DURATIONS = [[15, '15 minutes'], [60, '1 hour'], [480, '8 hours']];

/** Find the user's position, show it, then send it once or share it live. mode: 'once' | 'live' */
export default function LocationDialog({ mode, onClose, onSend, onError }) {
  const [pos, setPos] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(true);
  const [minutes, setMinutes] = useState(60);
  const live = mode === 'live';

  const locate = () => {
    setBusy(true);
    setErr('');
    if (!navigator.geolocation) { setErr('This device cannot share its location.'); setBusy(false); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }); setBusy(false); },
      (e) => {
        setErr(e.code === 1 ? 'Location permission is off. Allow location for GBT Office in your browser settings, then try again.' : 'Could not find your location. Try again near a window or with Wi-Fi on.');
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  };
  useEffect(() => { locate(); }, []);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const send = () => {
    if (!pos) return;
    onSend({ ...pos, live, minutes });
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="loc-title">
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 h-12 border-b border-slate-200 dark:border-slate-800">
          <h2 id="loc-title" className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
            {live ? <Radio size={18} className="text-emerald-600" aria-hidden="true" /> : <MapPin size={18} className="text-emerald-600" aria-hidden="true" />}
            {live ? 'Share live location' : 'Send location'}
          </h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="relative h-56 bg-slate-100 dark:bg-slate-800">
          {pos ? (
            <LocationMap lat={pos.lat} lng={pos.lng} height={224} zoom={16} live={live} />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-slate-500 p-6 text-center">
              {busy ? <><Loader2 size={22} className="animate-spin" aria-hidden="true" /> Finding your location…</> : <span className="text-red-600 dark:text-red-400">{err}</span>}
            </div>
          )}
        </div>
        <div className="p-4 space-y-3">
          {pos && <p className="text-xs text-slate-500">Accurate to about {pos.accuracy} m · <button type="button" onClick={locate} className="inline-flex items-center gap-1 text-brand-700 dark:text-brand-300 font-medium cursor-pointer"><RefreshCw size={12} aria-hidden="true" /> Refresh</button></p>}
          {live && (
            <div>
              <p className="text-sm text-slate-700 dark:text-slate-300 mb-2">People in this chat see where you are while you share. Keep GBT Office open on this device.</p>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Share for">
                {DURATIONS.map(([m, l]) => (
                  <button key={m} type="button" role="radio" aria-checked={minutes === m} onClick={() => setMinutes(m)}
                    className={`py-2 rounded-lg text-sm font-medium border cursor-pointer ${minutes === m ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300' : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'}`}>{l}</button>
                ))}
              </div>
            </div>
          )}
          {err && pos === null && !busy && <button type="button" onClick={locate} className="w-full py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm cursor-pointer">Try again</button>}
          <button type="button" onClick={send} disabled={!pos}
            className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium cursor-pointer">
            {live ? `Share live for ${DURATIONS.find((d) => d[0] === minutes)[1]}` : 'Send this location'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
