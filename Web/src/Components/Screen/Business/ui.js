import React, { useEffect } from 'react';
import { X, Loader2 } from 'lucide-react';
import { softCard } from '../../Utils/PageHero';

/** Small shared pieces for the Hotel, Restaurant and ERP screens (same look as the rest of the app). */
export const field = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-800/40';
export const label = 'block text-[13px] font-bold text-slate-800 dark:text-slate-200 mb-1';
export const mainBtn = 'h-10 px-4 rounded-lg bg-brand-800 hover:bg-brand-900 disabled:opacity-60 text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer';
export const quietBtn = 'h-9 px-3 rounded-lg border border-slate-200 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/10 text-[13px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60';
export const iconBtn = 'w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer';

/** ₹ with Indian grouping: 125000 → ₹1,25,000 */
export const rupees = (n) => `₹${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const qty = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return isoDay(d); };
export const niceDay = (s) => { const d = new Date(`${String(s).slice(0, 10)}T00:00:00`); return isNaN(d) ? s : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
export const niceTime = (s) => { const d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? '' : d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); };

export function Tabs({ tabs, value, onChange }) {
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-white/10">
      {tabs.map(([id, text, count]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
          className={`h-9 px-4 rounded-lg text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer ${value === id ? 'bg-white text-brand-800' : 'text-white/85 hover:bg-white/10'}`}>
          {text}{count !== undefined && <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] leading-5 ${value === id ? 'bg-brand-800/10' : 'bg-white/15'}`}>{count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Stat({ icon: Icon, label: text, value, tone = 'text-brand-800 bg-brand-800/10' }) {
  return (
    <div className={`${softCard} p-4 flex items-center gap-3`}>
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tone}`}><Icon size={19} aria-hidden="true" /></span>
      <div className="min-w-0">
        <p className="text-[12px] font-bold uppercase tracking-wide text-slate-500 truncate">{text}</p>
        <p className="text-[20px] font-black text-slate-900 dark:text-white leading-tight">{value}</p>
      </div>
    </div>
  );
}

export function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className={`${softCard} p-10 text-center`}>
      <span className="mx-auto w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-500 flex items-center justify-center"><Icon size={22} aria-hidden="true" /></span>
      <p className="mt-3 text-[16px] font-black text-slate-900 dark:text-white">{title}</p>
      {text && <p className="mt-1 text-[14px] text-slate-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Loading() {
  return <div className="py-16 flex justify-center text-slate-400"><Loader2 size={26} className="animate-spin" aria-label="Loading" /></div>;
}

/** A pop-up form: title, the fields, and Save. */
export function Modal({ title, onClose, onSubmit, busy, submitText = 'Save', wide, children }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, onClose]);
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form role="dialog" aria-modal="true" aria-label={title} onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl p-5 text-slate-900 dark:text-white`}>
        <div className="flex items-center gap-2">
          <h2 className="text-[18px] font-black">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className={`ml-auto ${iconBtn}`}><X size={17} /></button>
        </div>
        <div className="mt-4 space-y-3">{children}</div>
        <button type="submit" disabled={busy} className={`mt-5 w-full ${mainBtn}`}>
          {busy ? <><Loader2 size={16} className="animate-spin" /> Saving…</> : submitText}
        </button>
      </form>
    </div>
  );
}

/** Runs an API call with a toast; returns true when it worked. */
export const makeRun = (api, toast, reload) => async (endpoint, data, { quiet } = {}) => {
  const r = await api(endpoint, data).catch(() => null);
  if (r?.error !== 'False') { toast.error(r?.message || 'Could not save. Try again.'); return false; }
  if (!quiet && r.message && r.message !== 'OK') toast.success(r.message);
  await reload?.();
  return true;
};
