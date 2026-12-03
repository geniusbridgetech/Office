import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, Phone, X, CircleDollarSign, CalendarClock } from 'lucide-react';
import Backend from '../../Backend/Backend';

/**
 * Sales follow-ups. Each Sales entry can have a "next follow-up" date. From 3 days before that date
 * (and after it, until it is changed) the entry shows here, on the Home dashboard and on top of Sales.
 */
const pad = (n) => String(n).padStart(2, '0');
export const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const ALERT_DAYS = 3;

/** Whole days from today to "YYYY-MM-DD" (negative = overdue), or null. */
export const daysUntil = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return null;
  const [y, m, d] = date.split('-').map(Number);
  const [ty, tm, td] = localToday().split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
};

export const prettyDate = (date) => {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
};

/** "Today", "Tomorrow", "In 3 days", "2 days late". */
export const whenText = (days) => (days === null ? '' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days > 1 ? `In ${days} days` : `${-days} day${days === -1 ? '' : 's'} late`);

/** Colour of a follow-up by how close it is. */
export const followUpTone = (days) => {
  if (days === null) return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  if (days < 0) return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
  if (days <= ALERT_DAYS) return 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700';
  return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
};

export function useFollowUps(reloadKey = 0) {
  const [items, setItems] = useState([]);
  const load = useCallback(async () => {
    try {
      const backend = await new Backend().init();
      const res = await backend.getSalesFollowUps({ today: localToday(), days: ALERT_DAYS });
      if (res?.error === 'False') setItems(Array.isArray(res.data) ? res.data : []);
    } catch { /* keep the last list */ }
  }, []);
  useEffect(() => { load(); }, [load, reloadKey]);
  return { items, reload: load };
}

/** The alert box: sales follow-ups due within 3 days, or overdue. Hidden when there are none. */
export default function FollowUpAlert({ reloadKey = 0, onOpen }) {
  const { items } = useFollowUps(reloadKey);
  const navigate = useNavigate();
  const hideKey = `gbtFollowUpsHidden:${localToday()}`;
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem(hideKey) === '1'; } catch { return false; } });
  if (!items.length || hidden) return null;
  const late = items.filter((i) => i.daysLeft < 0).length;
  const payments = items.filter((i) => i.kind === 'PAYMENT').length;
  const calls = items.length - payments;
  const title = [calls ? `${calls} follow-up${calls === 1 ? '' : 's'}` : '', payments ? `${payments} payment${payments === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
  return (
    <section role="alert" aria-label="Sales follow-ups due" className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0"><BellRing size={13} aria-hidden="true" /></span>
        <div className="flex-1 min-w-0">
          <h2 className="text-[14px] font-bold text-amber-900 dark:text-amber-100">
            {title} coming up{late ? ` · ${late} late` : ''}
          </h2>
        </div>
        <button type="button" onClick={() => { try { sessionStorage.setItem(hideKey, '1'); } catch { /* ignore */ } setHidden(true); }}
          className="w-7 h-7 rounded-md hover:bg-amber-100 dark:hover:bg-amber-900/50 flex items-center justify-center text-amber-800 dark:text-amber-200 cursor-pointer" aria-label="Hide follow-ups for now">
          <X size={16} />
        </button>
      </div>
      <ul className="mt-1 divide-y divide-amber-200/70 dark:divide-amber-800/60">
        {items.slice(0, 8).map((f) => (
          <li key={f.key || f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-[13px]">
            <span className={`inline-flex px-2 py-0.5 rounded-md border text-[12px] font-bold ${followUpTone(f.daysLeft)}`}>{whenText(f.daysLeft)}</span>
            {f.kind === 'PAYMENT' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500 text-white text-[12px] font-bold">
                <CircleDollarSign size={12} aria-hidden="true" /> Payment {f.paymentAmount}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[12px] font-bold text-slate-600 dark:text-slate-300">
                <CalendarClock size={12} aria-hidden="true" /> Follow-up
              </span>
            )}
            <button type="button" onClick={() => (onOpen ? onOpen(f) : navigate('/Sales', { state: { followUpId: f.id, month: f.month } }))}
              className="font-bold text-slate-900 dark:text-white hover:underline cursor-pointer text-left">
              {f.candidateName}
            </button>
            <span className="text-slate-600 dark:text-slate-300">{prettyDate(f.date || f.followUpDate)}</span>
            {f.feedback && <span className="text-slate-500 dark:text-slate-400 truncate max-w-[220px]">{f.feedback}</span>}
            {f.contactNumber && (
              <a href={`tel:${f.contactNumber}`} className="ml-auto inline-flex items-center gap-1 font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                <Phone size={12} aria-hidden="true" /> {f.contactNumber}
              </a>
            )}
          </li>
        ))}
      </ul>
      {items.length > 8 && <p className="mt-1 text-[12px] text-amber-800 dark:text-amber-200">and {items.length - 8} more on the Sales screen.</p>}
    </section>
  );
}
