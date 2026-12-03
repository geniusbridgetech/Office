import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, X, Loader2 } from 'lucide-react';
import { api } from '../Office/officeCommon';

/** One candidate's work-report numbers, day by day (from the recruiters' daily reports), with totals. */
const TONE = {
  long_applications: 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40',
  short_applications: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40',
  screenings: 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40',
  interviews: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40',
};
const day = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export default function CandidateReportModal({ pipelineId, title, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('getCandidateReportHistory', { pipeline_id: pipelineId }).then((r) => {
      if (r?.error === 'False') setData(r.data); else setError(r?.message || 'Could not load the reports');
    });
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pipelineId, onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Reports for ${title}`} className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
          <span className="w-9 h-9 rounded-lg bg-purple-600 text-white flex items-center justify-center shrink-0"><BarChart3 size={18} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-white truncate">Reports · {title}</h2>
            <p className="text-[12px] text-slate-500">Day by day, from the daily work reports.</p>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer" aria-label="Close"><X size={17} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {error ? <p className="text-sm text-rose-600">{error}</p> : !data ? (
            <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" /> Loading…</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {data.fields.map((f) => (
                  <div key={f.key} className={`rounded-lg px-3 py-2 ${TONE[f.key]}`}>
                    <dt className="text-[12px] font-bold">{f.label}</dt>
                    <dd className="text-[22px] font-black tabular-nums leading-tight">{data.totals[f.key] || 0}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-1 text-[12px] text-slate-500">Totals over {data.days.length} report{data.days.length === 1 ? '' : 's'}.</p>
              {data.days.length === 0 ? (
                <p className="mt-6 text-center text-sm text-slate-500">No reports for this candidate yet. Add numbers for them in <b>Reports → My report</b>.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                  {data.days.map((d, i) => (
                    <li key={`${d.date}-${d.by}-${i}`} className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="w-[130px] text-[14px] font-bold text-slate-900 dark:text-white">{day(d.date)}</span>
                        <span className="flex flex-wrap gap-1.5">
                          {data.fields.map((f) => (
                            <span key={f.key} className={`px-1.5 py-0.5 rounded text-[12px] font-bold tabular-nums ${d[f.key] ? TONE[f.key] : 'text-slate-400 bg-slate-50 dark:bg-white/5'}`}>{d[f.key]} {f.label.replace(' applications', '')}</span>
                          ))}
                        </span>
                        <span className="ml-auto text-[12px] text-slate-500">by {d.by}</span>
                      </div>
                      {d.note && <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-300 sm:pl-[142px]">{d.note}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
