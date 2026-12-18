import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * A month picker that matches the app (the browser's own month box cannot be styled).
 * value / max / min are "YYYY-MM". The button suits the coloured page heroes (tone="hero")
 * or a normal form (tone="field"). The panel opens in a portal so a hero's rounded,
 * clipped card never cuts it off.
 */
const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');
const split = (v) => { const [y, m] = String(v || '').split('-').map(Number); return y && m ? { y, m } : null; };

export default function MonthPicker({ value, onChange, max, min, tone = 'hero', label = 'Month', className = '' }) {
  const now = new Date();
  const cur = split(value) || { y: now.getFullYear(), m: now.getMonth() + 1 };
  const hi = split(max);
  const lo = split(min);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(cur.y);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const panel = useRef(null);

  const key = (y, m) => y * 12 + m;
  const off = (y, m) => (hi && key(y, m) > key(hi.y, hi.m)) || (lo && key(y, m) < key(lo.y, lo.m));
  const pick = (y, m) => { if (off(y, m)) return; onChange(`${y}-${pad(m)}`); setOpen(false); btn.current?.focus(); };

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const w = 300;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const below = window.innerHeight - r.bottom > 330;
    setPos({ left, top: below ? r.bottom + 8 : Math.max(8, r.top - 8 - 318), width: w });
  };
  useLayoutEffect(() => { if (open) place(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!panel.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const keys = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    const move = () => place();
    document.addEventListener('mousedown', away);
    document.addEventListener('touchstart', away);
    document.addEventListener('keydown', keys);
    window.addEventListener('resize', move);
    window.addEventListener('scroll', move, true);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('touchstart', away);
      document.removeEventListener('keydown', keys);
      window.removeEventListener('resize', move);
      window.removeEventListener('scroll', move, true);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => { if (!open) setYear(cur.y); setOpen((o) => !o); };
  const hero = tone === 'hero';
  const arrow = hero
    ? 'h-11 w-9 grid place-items-center rounded-xl text-white/80 hover:text-white hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default'
    : 'h-10 w-9 grid place-items-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-white/10 dark:hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-default';
  const shifted = (n) => { const d = new Date(cur.y, cur.m - 1 + n, 1); return [d.getFullYear(), d.getMonth() + 1]; };
  const prevOff = off(...shifted(-1));
  const nextOff = off(...shifted(1));
  const thisOff = off(now.getFullYear(), now.getMonth() + 1);

  return (
    <div className={`flex items-center gap-0.5 ${className}`}>
      <button type="button" className={arrow} onClick={() => { const [y, m] = shifted(-1); if (!off(y, m)) onChange(`${y}-${pad(m)}`); }} disabled={!!prevOff} aria-label="Previous month"><ChevronLeft size={18} /></button>
      <button ref={btn} type="button" onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${LONG[cur.m - 1]} ${cur.y}. Change`}
        className={hero
          ? 'h-11 w-[188px] px-3.5 inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/20 ring-1 ring-white/20 text-white text-[15px] font-bold cursor-pointer'
          : 'h-10 w-[188px] px-3 inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-white text-[14px] font-bold cursor-pointer'}>
        <CalendarDays size={17} className={hero ? 'text-white/80' : 'text-slate-400'} aria-hidden="true" />
        <span className="flex-1 text-left">{LONG[cur.m - 1]} {cur.y}</span>
        <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''} ${hero ? 'text-white/70' : 'text-slate-400'}`} aria-hidden="true" />
      </button>
      <button type="button" className={arrow} onClick={() => { const [y, m] = shifted(1); if (!off(y, m)) onChange(`${y}-${pad(m)}`); }} disabled={!!nextOff} aria-label="Next month"><ChevronRight size={18} /></button>

      {open && pos && createPortal(
        <div ref={panel} role="dialog" aria-label={`Pick a ${label.toLowerCase()}`} style={{ position: 'fixed', left: pos.left, top: pos.top, width: pos.width, zIndex: 9999 }}
          className="rounded-2xl bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-white shadow-[0_18px_50px_-12px_rgba(15,23,42,0.35)] ring-1 ring-slate-200 dark:ring-white/10 p-3 font-sans">
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => setYear((y) => y - 1)} disabled={!!lo && year <= lo.y}
              className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-default" aria-label="Previous year"><ChevronLeft size={18} /></button>
            <span className="text-[16px] font-black tabular-nums" aria-live="polite">{year}</span>
            <button type="button" onClick={() => setYear((y) => y + 1)} disabled={!!hi && year >= hi.y}
              className="h-9 w-9 grid place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-default" aria-label="Next year"><ChevronRight size={18} /></button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {NAMES.map((n, i) => {
              const m = i + 1;
              const on = year === cur.y && m === cur.m;
              const today = year === now.getFullYear() && m === now.getMonth() + 1;
              const dis = off(year, m);
              return (
                <button key={n} type="button" disabled={!!dis} onClick={() => pick(year, m)} aria-pressed={on} aria-label={`${LONG[i]} ${year}`}
                  className={`h-11 rounded-xl text-[14px] font-bold transition ${on
                    ? 'bg-[rgb(var(--brand-600,124_58_237))] text-white shadow-sm'
                    : dis ? 'text-slate-300 dark:text-slate-600 cursor-default'
                      : `text-slate-700 dark:text-slate-200 hover:bg-[rgb(var(--brand-600,124_58_237)/0.08)] dark:hover:bg-white/10 cursor-pointer ${today ? 'ring-1 ring-inset ring-[rgb(var(--brand-600,124_58_237)/0.5)] text-[rgb(var(--brand-600,124_58_237))] dark:text-white' : ''}`}`}>
                  {n}
                </button>
              );
            })}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/10 flex justify-between">
            <button type="button" onClick={() => setOpen(false)} className="h-9 px-3 rounded-lg text-[13px] font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">Close</button>
            <button type="button" disabled={!!thisOff} onClick={() => pick(now.getFullYear(), now.getMonth() + 1)}
              className="h-9 px-3 rounded-lg text-[13px] font-bold text-[rgb(var(--brand-600,124_58_237))] dark:text-white hover:bg-[rgb(var(--brand-600,124_58_237)/0.08)] dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer">This month</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
