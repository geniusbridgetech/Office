import React, { useEffect, useState } from 'react';
import { ClipboardList, Loader2, Send, PhoneCall, CalendarCheck } from 'lucide-react';
import { api } from '../Office/officeCommon';

/** Candidate: day by day, what the team did for me — applications sent (long / short), screenings and interviews. */
const nice = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });

export default function MyDailyReport() {
  const [data, setData] = useState(null);
  useEffect(() => { api('getMyDailyReports', {}).then((r) => setData(r?.error === 'False' ? r.data : { days: [], error: r?.message || 'Could not load your report' })); }, []);
  const t = data?.totals;

  return (
    <div className="w-full max-w-4xl space-y-4">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-brand-800 text-white flex items-center justify-center"><ClipboardList size={22} /></span>
        <div>
          <h1 className="text-[24px] leading-tight font-black text-slate-900 dark:text-white">Daily report</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">What your team did for you each day: job applications sent, screenings and interviews.</p>
        </div>
      </div>
      {!data && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      {data?.error && <p role="alert" className="text-[14px] font-bold text-rose-700">{data.error}</p>}
      {data && !data.linked && !data.error && <p className="text-[14px] text-slate-600 dark:text-slate-300">Your application is not set up yet. Your report appears here once the team starts.</p>}
      {t && (
        <div className="grid grid-cols-3 gap-3">
          {[[Send, 'Applications sent', t.applications, 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300'], [PhoneCall, 'Screenings', t.screenings, 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'], [CalendarCheck, 'Interviews', t.interviews, 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300']].map(([I, l, v, tone]) => (
            <div key={l} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-3 flex items-center gap-3">
              <span className={`w-10 h-10 rounded-lg flex items-center justify-center ${tone}`}><I size={19} /></span>
              <span><span className="block text-[12.5px] font-bold text-slate-500">{l} · last 60 days</span><span className="block text-[24px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{v}</span></span>
            </div>
          ))}
        </div>
      )}
      {data?.linked && (
        data.days.length ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead className="bg-slate-50 dark:bg-white/5">
                <tr className="text-left text-[11.5px] uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2 font-bold">Day</th>
                  <th className="px-3 py-2 font-bold text-right">Long applications</th>
                  <th className="px-3 py-2 font-bold text-right">Short applications</th>
                  <th className="px-3 py-2 font-bold text-right">Screenings</th>
                  <th className="px-4 py-2 font-bold text-right">Interviews</th>
                </tr>
              </thead>
              <tbody>
                {data.days.map((d) => (
                  <tr key={d.date} className={`border-t border-slate-100 dark:border-slate-800 ${d.date === data.today ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : ''}`}>
                    <td className="px-4 py-2 font-bold text-slate-900 dark:text-white">{nice(d.date)}{d.date === data.today && <span className="ml-2 text-[11px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">Today</span>}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.long_applications}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.short_applications}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{d.screenings}</td>
                    <td className="px-4 py-2 text-right tabular-nums font-bold">{d.interviews}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-6 text-center text-[14px] text-slate-500">No report yet. Each day your team works for you, the numbers appear here.</p>
      )}
    </div>
  );
}
