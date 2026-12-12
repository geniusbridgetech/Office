import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from 'lucide-react';
import { dayNum } from './format';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const numOf = (y, m, d) => y * 10000 + (m + 1) * 100 + d;   // m is 0-11
/** Today as { y, m (0-11), d }, in the person's time zone (as the chat's own dates). */
const todayParts = () => { const n = dayNum(new Date()); return { y: Math.floor(n / 10000), m: Math.floor(n / 100) % 100 - 1, d: n % 100 }; };
/** A day some days or months back from today, as a dayNum. */
export const daysBack = (days = 0, months = 0) => {
  const t = todayParts();
  const d = new Date(t.y, t.m - months, t.d - days, 12);
  return numOf(d.getFullYear(), d.getMonth(), d.getDate());
};

/**
 * The date in the middle of the line between days ("Thursday, 3 December ⌄"). Clicking it opens "Jump to…":
 * Most recent, Last week, Last month, The very beginning, or a day picked on a calendar.
 * onJump('recent') or onJump(dayNum) – 0 is the very beginning.
 */
export default function DayPill({ label, onJump }) {
  const btn = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const [calendar, setCalendar] = useState(false);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const h = 262;
    const below = r.bottom + 6 + h < window.innerHeight;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 268)), top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - h) });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!menuRef.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    const shut = () => setOpen(false);
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    window.addEventListener('resize', shut);
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', key); window.removeEventListener('resize', shut); };
  }, [open]);

  const pick = (v) => { setOpen(false); onJump(v); };
  const item = 'w-full text-left px-4 h-9 text-[15px] text-slate-800 dark:text-slate-100 hover:bg-[#1264a3] hover:text-white focus:bg-[#1264a3] focus:text-white outline-none cursor-pointer';

  return (
    <>
      <button ref={btn} type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className={`relative pl-4 pr-3 h-7 inline-flex items-center gap-1 rounded-full text-[13px] font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-[#16151c] border transition-colors cursor-pointer ${open ? 'border-slate-400 dark:border-slate-500' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-[#1e1c26]'}`}>
        {label}
        <ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && pos && createPortal(
        <div ref={menuRef} role="menu" aria-label="Jump to" style={{ left: pos.left, top: pos.top }}
          className="fixed z-[80] w-[260px] py-2 rounded-lg bg-white dark:bg-[#222529] border border-slate-200 dark:border-white/10 shadow-xl animate-[fadeIn_.12s_ease-out]">
          <div className="px-4 pt-1 pb-1.5 text-[13px] text-slate-500 dark:text-slate-400">Jump to…</div>
          <button type="button" role="menuitem" className={item} onClick={() => pick('recent')}>Most recent</button>
          <button type="button" role="menuitem" className={item} onClick={() => pick(daysBack(7))}>Last week</button>
          <button type="button" role="menuitem" className={item} onClick={() => pick(daysBack(0, 1))}>Last month</button>
          <button type="button" role="menuitem" className={item} onClick={() => pick(0)}>The very beginning</button>
          <div className="my-2 border-t border-slate-200 dark:border-white/10" />
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); setCalendar(true); }}>Jump to a specific date</button>
        </div>,
        document.body,
      )}
      {calendar && <DatePickerDialog onClose={() => setCalendar(false)} onPick={(n) => { setCalendar(false); onJump(n); }} />}
    </>
  );
}

/** "Jump to a specific date": a month calendar. Days after today cannot be picked. */
function DatePickerDialog({ onClose, onPick }) {
  const today = todayParts();
  const todayNum = numOf(today.y, today.m, today.d);
  const [view, setView] = useState({ y: today.y, m: today.m });
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  // never past this month (a year forward from last November stops at this month)
  const move = (months) => setView((v) => {
    const d = new Date(v.y, v.m + months, 1);
    const late = d.getFullYear() > today.y || (d.getFullYear() === today.y && d.getMonth() > today.m);
    return late ? { y: today.y, m: today.m } : { y: d.getFullYear(), m: d.getMonth() };
  });
  const lead = (new Date(view.y, view.m, 1).getDay() + 6) % 7;          // Monday first
  const count = new Date(view.y, view.m + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const atNow = view.y > today.y || (view.y === today.y && view.m >= today.m);
  const arrow = 'w-9 h-9 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent';

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Jump to a specific date">
      <div className="absolute inset-0 bg-black/50 animate-[fadeIn_.15s_ease-out]" onClick={onClose} />
      <div className="relative w-full max-w-[400px] rounded-xl bg-white dark:bg-[#1a1d21] border border-slate-200 dark:border-white/10 shadow-2xl p-6 animate-[fadeIn_.15s_ease-out]">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[22px] font-black text-slate-900 dark:text-slate-100">Jump to a specific date</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 w-9 h-9 rounded-md inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X size={20} /></button>
        </div>
        <div className="mt-5 flex items-center justify-between">
          <div className="flex">
            <button type="button" className={arrow} onClick={() => move(-12)} aria-label="Previous year"><ChevronsLeft size={18} /></button>
            <button type="button" className={arrow} onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button>
          </div>
          <div className="text-[15px] font-bold text-slate-900 dark:text-slate-100" aria-live="polite">{MONTHS[view.m]} {view.y}</div>
          <div className="flex">
            <button type="button" className={arrow} onClick={() => move(1)} disabled={atNow} aria-label="Next month"><ChevronRight size={18} /></button>
            <button type="button" className={arrow} onClick={() => move(12)} disabled={atNow} aria-label="Next year"><ChevronsRight size={18} /></button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-7 text-center text-[13px] font-bold text-slate-500 dark:text-slate-400">
          {WEEK.map((w) => <div key={w} className="h-8 flex items-center justify-center">{w}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={`e${i}`} />;
            const n = numOf(view.y, view.m, d);
            const isToday = n === todayNum;
            const future = n > todayNum;
            return (
              <button key={n} type="button" disabled={future} onClick={() => onPick(n)}
                aria-label={`${d} ${MONTHS[view.m]} ${view.y}${isToday ? ', today' : ''}`}
                className={`h-11 rounded-md inline-flex items-center justify-center text-[14px] cursor-pointer transition-colors disabled:cursor-default disabled:opacity-35 ${isToday
                  ? 'ring-1 ring-[#1d9bd1] bg-[#1d9bd1]/10 text-[#1264a3] dark:text-[#5fb5e6] font-bold'
                  : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:hover:bg-transparent'}`}>
                {d}
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
