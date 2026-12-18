import React from 'react';
import { Loader2, Check, Lock } from 'lucide-react';
import { cx } from '../Office/officeCommon';
import { softCard } from '../../Utils/PageHero';

/** Shared by the two AI Sales Crew screens: Businesses (SalesCrew.js) and Candidates (CandidateCrew.js). */
export const input = 'h-10 w-full px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14.5px] text-slate-900 dark:text-white outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';
export const area = input.replace('h-10', 'min-h-[180px] py-2 leading-relaxed');
export const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
export const scoreTone = (s) => (s == null ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' : s >= 80 ? 'bg-rose-600 text-white' : s >= 60 ? 'bg-amber-500 text-white' : s >= 40 ? 'bg-sky-600 text-white' : 'bg-slate-400 text-white');
export const when = (s) => (s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

/* ------------------------------------------------------------------ CSV */
export const parseCsv = (text) => {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',' || ch === '\t' || ch === ';') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim()));
};
export const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

/* ------------------------------------------------------------------ the six agents */
export function AgentCard({ n, icon: Icon, name, what, value, unit, state, soon }) {
  return (
    <div className={cx(softCard, 'p-4 relative overflow-hidden', soon && 'opacity-70')}>
      <div className="flex items-center gap-2">
        <span className={cx('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', soon ? 'bg-slate-100 text-slate-500 dark:bg-white/5' : 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200')}><Icon size={18} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-black tracking-widest text-slate-400">AGENT {n}</p>
          <p className="text-[14.5px] font-black text-slate-900 dark:text-white truncate">{name}</p>
        </div>
        {state === 'working' && <Loader2 size={16} className="animate-spin text-brand-600" aria-label="Working" />}
        {state === 'done' && <Check size={16} className="text-emerald-600" aria-label="Done" />}
        {soon && <Lock size={14} className="text-slate-400" aria-label="Coming next" />}
      </div>
      {soon
        ? <p className="mt-3 text-[13px] text-slate-500">{what}<span className="block mt-1 text-[12px] font-bold text-slate-400">Coming in the next phase</span></p>
        : <><p className="mt-3 text-[28px] leading-none font-black text-slate-900 dark:text-white">{value ?? 0}<span className="ml-1.5 text-[13px] font-bold text-slate-500">{unit}</span></p>
          <p className="mt-1 text-[12.5px] text-slate-500">{what}</p></>}
    </div>
  );
}

