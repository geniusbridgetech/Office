import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, X, Loader2 } from 'lucide-react';
import { api } from '../../Screen/Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/** Admin: set, change or turn off the desktop app close password for recruiters (Users screen). */
export default function ClosePasswordButton() {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api('getAppLock', {}).then((r) => { if (r?.error === 'False') setInfo(r.data); });
  useEffect(() => { load(); }, []);
  if (!info?.can_manage) return null;

  const save = async (off) => {
    if (!off && pw.length < 4) { toast.warning('Use at least 4 characters'); return; }
    setBusy(true);
    const r = await api('setAppClosePassword', off ? { off: true } : { password: pw });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message);
    setPw(''); setOpen(false); load();
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Password recruiters and HR need to close the desktop app"
        className={`h-8 px-2.5 rounded-lg text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer ${info.enabled ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'}`}>
        <Lock size={13} /> Close password {info.enabled ? 'on' : 'off'}
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && setOpen(false)}>
          <form onSubmit={(e) => { e.preventDefault(); save(false); }} role="dialog" aria-modal="true" aria-label="Desktop app close password"
            className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-5 text-[13px] space-y-3">
            <div className="flex items-start gap-2.5">
              <span className="w-9 h-9 rounded-lg bg-[#3c267e] text-white flex items-center justify-center shrink-0"><Lock size={17} /></span>
              <div className="flex-1">
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Desktop app close password</h2>
                <p className="text-[12px] text-slate-500">Recruiters and HR must type it to close the desktop app; without it they can only minimise. Admin and Managers close freely.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X size={16} /></button>
            </div>
            <p className={`rounded-lg px-3 py-2 font-bold ${info.enabled ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
              {info.enabled ? `On${info.set_by ? ` · set by ${info.set_by}` : ''}` : 'Off · recruiters and HR can close the app freely'}
            </p>
            <div>
              <label htmlFor="cp-new" className="block text-[12px] font-bold text-slate-700 dark:text-slate-200 mb-1">{info.enabled ? 'New close password' : 'Close password'}</label>
              <input id="cp-new" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 4 characters"
                className="w-full h-10 px-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[14px] outline-none focus:ring-1 focus:ring-purple-500" />
            </div>
            <div className="flex gap-2">
              {info.enabled && <button type="button" onClick={() => save(true)} disabled={busy} className="h-10 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer disabled:opacity-60">Turn off</button>}
              <button type="submit" disabled={busy} className="flex-1 h-10 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60">
                {busy && <Loader2 size={14} className="animate-spin" />} {info.enabled ? 'Change password' : 'Turn on'}
              </button>
            </div>
          </form>
        </div>, document.body)}
    </>
  );
}
