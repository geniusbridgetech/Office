import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BriefcaseBusiness, Plus, Search, RefreshCw, CalendarClock, Phone, Loader2, ShieldCheck, FileText } from 'lucide-react';
import { api } from '../Office/officeCommon';
import JobCardForm from './JobCardForm';
import JobCardPanel from './JobCardPanel';
import { COLUMNS, Pill, jobLabel, fmtWhen, relDay } from './hiringCommon';

/**
 * Hiring: HR's job cards on a board. New → Interview → Waiting approval → Approved (make the login) → Hired.
 * HR and Admin run every step; Managers and Admin approve. The badge on the menu counts cards waiting for me.
 */
export default function Hiring() {
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [phoneStage, setPhoneStage] = useState('new'); // phones show one stage at a time
  const [onlyMine, setOnlyMine] = useState(false);
  const load = useCallback(async () => {
    const r = await api('getHiringCards', {});
    if (r?.error === 'False') {
      setData(r.data);
      window.dispatchEvent(new Event('hiring-changed'));
    } else setData({ cards: [], error: r?.message || 'Could not load the job cards' });
  }, []);
  useEffect(() => { load(); }, [load]);

  const cards = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.cards || []).filter((c) => (!t || [c.name, c.email, c.phone, c.position].some((v) => String(v || '').toLowerCase().includes(t))) && (!onlyMine || c.can_decide));
  }, [data, q, onlyMine]);
  const waiting = data?.waiting_for_me || 0;

  return (
    <div className="h-full flex flex-col min-h-0 bg-[#f8f8f8] dark:bg-[#16151c]">
      {/* top bar */}
      <div className="px-4 sm:px-6 pt-4 pb-3 flex flex-wrap items-center gap-3 bg-white dark:bg-[#16151c] border-b border-slate-200 dark:border-slate-700">
        <span className="w-10 h-10 rounded-xl bg-[#3c267e] text-white hidden sm:flex items-center justify-center"><BriefcaseBusiness size={20} /></span>
        <div className="mr-auto hidden sm:block">
          <h1 className="text-[20px] font-black text-slate-900 dark:text-white leading-tight">Hiring</h1>
          <p className="text-[13px] text-slate-500">Job card → interview → assessment → approval → login</p>
        </div>
        {waiting > 0 && (
          <button type="button" onClick={() => setOnlyMine(!onlyMine)} aria-pressed={onlyMine}
            className={`h-9 px-3 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${onlyMine ? 'bg-amber-500 text-white' : 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200'}`}>
            <ShieldCheck size={15} /> {waiting} waiting for your approval
          </button>
        )}
        <label className="relative flex-1 sm:flex-none">
          <span className="sr-only">Search job cards</span>
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone…"
            className="h-9 w-full sm:w-60 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25" />
        </label>
        <button type="button" onClick={load} aria-label="Refresh" title="Refresh" className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><RefreshCw size={15} /></button>
        {data?.can_run && (
          <button type="button" onClick={() => setAdding(true)} className="h-9 px-3.5 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <Plus size={16} /> New job card
          </button>
        )}
      </div>

      {/* board */}
      {!data ? (
        <div className="flex-1 flex items-center justify-center text-slate-500"><Loader2 className="animate-spin" /></div>
      ) : data.error ? (
        <p role="alert" className="m-6 text-rose-700 font-bold">{data.error}</p>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* phones: one stage at a time, picked from these chips */}
          <div className="sm:hidden flex gap-2 overflow-x-auto px-3 pt-3 pb-1 [scrollbar-width:none]" role="tablist" aria-label="Stages">
            {COLUMNS.map((col) => {
              const n = cards.filter((c) => col.statuses.includes(c.status)).length;
              const on = phoneStage === col.id;
              return (
                <button key={col.id} type="button" role="tab" aria-selected={on} onClick={() => setPhoneStage(col.id)}
                  className={`shrink-0 h-9 px-3 rounded-full text-[13.5px] font-bold inline-flex items-center gap-1.5 border cursor-pointer ${on ? 'bg-[#3c267e] text-white border-[#3c267e]' : 'bg-white dark:bg-[#1e1c26] text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'}`}>
                  {col.label.split(' · ')[0]}
                  <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11.5px] inline-flex items-center justify-center ${on ? 'bg-white/20' : 'bg-slate-100 dark:bg-white/10'}`}>{n}</span>
                </button>
              );
            })}
          </div>
        <div className="flex-1 min-h-0 overflow-x-auto">
          <div className="h-full flex gap-3 p-3 sm:p-5 sm:min-w-max">
            {COLUMNS.map((col) => {
              const list = cards.filter((c) => col.statuses.includes(c.status));
              return (
                <section key={col.id} aria-label={col.label} className={`w-full sm:w-[280px] shrink-0 flex-col min-h-0 rounded-xl sm:bg-slate-100/80 sm:dark:bg-white/5 ${phoneStage === col.id ? 'flex' : 'hidden sm:flex'}`}>
                  <h2 className="hidden sm:flex px-3 pt-3 pb-2 items-center gap-2 text-[13px] font-black text-slate-700 dark:text-slate-200">
                    <span className="flex-1">{col.label}</span>
                    <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-white dark:bg-white/10 text-[12px] flex items-center justify-center">{list.length}</span>
                  </h2>
                  <ul className="flex-1 min-h-0 overflow-y-auto px-0 sm:px-2 pb-2 space-y-2">
                    {list.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => setOpenId(c.id)}
                          className={`w-full text-left rounded-lg bg-white dark:bg-[#1e1c26] border p-3 shadow-sm hover:shadow-md hover:border-slate-300 dark:hover:border-slate-500 cursor-pointer ${c.can_decide ? 'border-amber-400 ring-2 ring-amber-300/40' : 'border-slate-200 dark:border-slate-700'}`}>
                          <div className="flex items-start gap-2">
                            <span className="flex-1 min-w-0">
                              <span className="block text-[14.5px] font-black text-slate-900 dark:text-white truncate">{c.name}</span>
                              <span className="block text-[12.5px] text-slate-500 truncate">{c.position || c.email}</span>
                            </span>
                            {col.id === 'closed' && <Pill status={c.status} />}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-600 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1 font-mono"><Phone size={12} /> {c.phone}</span>
                            {c.cv && <span className="inline-flex items-center gap-1"><FileText size={12} /> CV</span>}
                          </div>
                          {c.next_interview && (
                            <p className="mt-2 rounded-md bg-sky-50 dark:bg-sky-950/40 px-2 py-1 text-[12px] text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                              <CalendarClock size={13} /> <b>{relDay(c.next_interview.scheduled_at)}</b> · {fmtWhen(c.next_interview.scheduled_at)}
                            </p>
                          )}
                          {c.status === 'WAITING' && (
                            <p className="mt-2 text-[12px] font-bold text-amber-800 dark:text-amber-200">
                              {c.can_decide ? 'Waiting for your approval' : `Waiting for ${c.needs_admin ? 'an Admin' : 'a Manager / Admin'}`} · {jobLabel(c.proposed_job)}
                              {c.assessment?.average ? ` · ${c.assessment.average}/5` : ''}
                            </p>
                          )}
                          {['APPROVED', 'HIRING'].includes(c.status) && <p className="mt-2 text-[12px] font-bold text-emerald-700 dark:text-emerald-300">Approved as {jobLabel(c.approved_job)} · create the login</p>}
                          {c.status === 'HIRED' && <p className="mt-2 text-[12px] font-bold text-[#3c267e] dark:text-purple-300">Hired as {jobLabel(c.approved_job)}</p>}
                        </button>
                      </li>
                    ))}
                    {!list.length && <li className="px-2 py-6 text-center text-[12.5px] text-slate-400">{col.id === 'new' && data.can_run ? 'Add a job card to start' : 'Nothing here'}</li>}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
        </div>
      )}

      {adding && <JobCardForm onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); load(); if (id) setOpenId(id); }} />}
      {openId && <JobCardPanel id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
