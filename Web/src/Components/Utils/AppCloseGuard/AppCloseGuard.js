import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Minus, X, Loader2 } from 'lucide-react';
import { api } from '../../Screen/Office/officeCommon';

/**
 * Desktop app only. When an Admin has set a close password, a recruiter or HR person who closes the app (✕, Cmd+Q, Quit)
 * is asked for it. Right password → the app closes. Otherwise they can only minimise.
 */
const desktop = () => typeof window !== 'undefined' && !!window.electronAPI?.setCloseGuard;

export default function AppCloseGuard() {
  const [ask, setAsk] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);

  // Is the password needed for me? Checked now, every few minutes, and when the app comes back to the front
  useEffect(() => {
    if (!desktop()) return undefined;
    let alive = true;
    const check = () => api('getAppLock', {}).then((r) => { if (alive && r?.error === 'False') window.electronAPI.setCloseGuard(!!r.data.required); });
    check();
    const t = setInterval(check, 5 * 60000);
    window.addEventListener('focus', check);
    const off = window.electronAPI.onCloseRequested(() => { setAsk(true); setPw(''); setError(''); });
    return () => { alive = false; clearInterval(t); window.removeEventListener('focus', check); off?.(); window.electronAPI.setCloseGuard(false); };
  }, []);
  useEffect(() => { if (ask) setTimeout(() => input.current?.focus(), 50); }, [ask]);

  if (!ask) return null;
  const close = async (e) => {
    e.preventDefault();
    if (!pw) { setError('Type the close password'); return; }
    setBusy(true);
    const r = await api('verifyAppClosePassword', { password: pw });
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Wrong close password'); setPw(''); input.current?.focus(); return; }
    window.electronAPI.confirmClose();
  };
  const minimise = () => { setAsk(false); window.electronAPI.minimize(); };

  return createPortal(
    <div className="fixed inset-0 z-[200000] flex items-center justify-center bg-black/60 p-3">
      <form onSubmit={close} role="dialog" aria-modal="true" aria-label="Close GBT Office"
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl p-5">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#3c267e] text-white flex items-center justify-center shrink-0"><Lock size={19} aria-hidden="true" /></span>
          <div className="flex-1">
            <h2 className="text-[17px] font-black text-slate-900 dark:text-white">Close GBT Office?</h2>
            <p className="text-[13px] text-slate-600 dark:text-slate-300">Closing the app needs the close password from an Admin. You can minimise it instead.</p>
          </div>
          <button type="button" onClick={() => setAsk(false)} aria-label="Cancel" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={17} /></button>
        </div>
        <label htmlFor="close-pw" className="block mt-4 text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1">Close password</label>
        <input id="close-pw" ref={input} type="password" autoComplete="off" value={pw} onChange={(e) => { setPw(e.target.value); setError(''); }}
          className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25" />
        {error && <p role="alert" className="mt-1.5 text-[13px] font-bold text-rose-600">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={minimise} className="flex-1 h-11 rounded-xl border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
            <Minus size={16} /> Minimise
          </button>
          <button type="submit" disabled={busy} className="flex-1 h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[14px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <X size={16} />} Close app
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
