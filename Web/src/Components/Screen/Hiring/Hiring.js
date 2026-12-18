import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BriefcaseBusiness, Plus, Search, RefreshCw, CalendarClock, Phone, Loader2, ShieldCheck, FileText, UserPlus, MessagesSquare, KeyRound, PartyPopper, UserX } from 'lucide-react';
import PageHero, { heroMainBtn, heroIconBtn } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import JobCardForm from './JobCardForm';
import { useResumeUnsaved } from '../../Utils/keepUnsaved';
import JobCardPanel from './JobCardPanel';
import HiringNeeds, { HiringNeedButton } from './HiringNeeds';
import { COLUMNS, Pill, jobLabel, fmtWhen, relDay } from './hiringCommon';

// Each step's colour, short name (the count tiles) and what an empty column says
const SHORT = { new: 'New', interview: 'Interview', waiting: 'Waiting', approved: 'Approved', hired: 'Hired', closed: 'Not selected' };
const TONE = {
  new: { dot: 'bg-slate-400', top: 'border-t-slate-400', count: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200', avatar: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200', icon: UserPlus, empty: 'No new job cards' },
  interview: { dot: 'bg-sky-500', top: 'border-t-sky-500', count: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200', avatar: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-200', icon: MessagesSquare, empty: 'No interviews yet' },
  waiting: { dot: 'bg-amber-500', top: 'border-t-amber-500', count: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200', avatar: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200', icon: ShieldCheck, empty: 'Nobody is waiting' },
  approved: { dot: 'bg-emerald-500', top: 'border-t-emerald-500', count: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200', avatar: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200', icon: KeyRound, empty: 'No logins to make' },
  hired: { dot: 'bg-brand-500', top: 'border-t-brand-600', count: 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200', avatar: 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200', icon: PartyPopper, empty: 'Nobody hired yet' },
  closed: { dot: 'bg-rose-500', top: 'border-t-rose-400', count: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200', avatar: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-200', icon: UserX, empty: 'Nobody here' },
};

/**
 * Hiring: HR's job cards on a board. New → Interview → Waiting approval → Approved (make the login) → Hired.
 * HR and Admin run every step; Managers and Admin approve. The badge on the menu counts cards waiting for me.
 */
export default function Hiring() {
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  useResumeUnsaved('jobcard-new', () => setAdding(true));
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

  const countOf = (col) => cards.filter((c) => col.statuses.includes(c.status)).length;

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* the purple card: title, search, new job card, and how many people are at each step */}
      <div className="px-3 sm:px-6 pt-3 sm:pt-2 shrink-0">
        <PageHero icon={BriefcaseBusiness} eyebrow="Job card → interview → approval → login" title="Hiring"
          text={data && !data.error ? `${cards.length} ${cards.length === 1 ? 'person' : 'people'} on the board${waiting ? ` · ${waiting} waiting for your approval` : ''}` : 'New staff, from the first call to their login.'}
          actions={(
            <>
              <button type="button" onClick={load} aria-label="Refresh" title="Refresh" className={heroIconBtn}><RefreshCw size={17} /></button>
              {data?.can_run && <button type="button" onClick={() => setAdding(true)} className={`${heroMainBtn} hidden sm:inline-flex`}><Plus size={17} /> New job card</button>}
              <HiringNeedButton className={`${heroMainBtn} hidden sm:inline-flex`} />
            </>
          )}>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="relative flex-1 min-w-[200px] sm:max-w-[340px]">
              <span className="sr-only">Search job cards</span>
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone…"
                className="keep-size h-11 w-full pl-10 pr-3 rounded-xl bg-white/10 border border-white/15 text-[15px] text-white placeholder:text-white/60 outline-none focus:bg-white/15 focus:border-white/40" />
            </label>
            {waiting > 0 && (
              <button type="button" onClick={() => setOnlyMine(!onlyMine)} aria-pressed={onlyMine}
                className={`h-11 px-4 rounded-xl text-[14px] font-black inline-flex items-center gap-2 whitespace-nowrap cursor-pointer ${onlyMine ? 'bg-amber-400 text-amber-950' : 'bg-white/10 hover:bg-white/20 text-white'}`}>
                <ShieldCheck size={16} /> {waiting} for your approval
              </button>
            )}
            {data?.can_run && <button type="button" onClick={() => setAdding(true)} className={`${heroMainBtn} sm:hidden`}><Plus size={17} /> New job card</button>}
            <HiringNeedButton className={`${heroMainBtn} sm:hidden`} />
          </div>
          {/* steps with their counts (phones: tap a step to see its people) */}
          {data && !data.error && (
            <div className="mt-4 flex sm:grid sm:grid-cols-6 gap-2 overflow-x-auto no-scrollbar" role="tablist" aria-label="Stages">
              {COLUMNS.map((col) => {
                const on = phoneStage === col.id;
                return (
                  <button key={col.id} type="button" role="tab" aria-selected={on} onClick={() => setPhoneStage(col.id)}
                    className={`shrink-0 min-w-[112px] sm:min-w-0 rounded-2xl px-3.5 py-2.5 text-left cursor-pointer sm:cursor-default ${on ? 'max-sm:bg-white max-sm:text-brand-800 sm:bg-white/10 sm:text-white' : 'bg-white/10 text-white'}`}>
                    <span className="flex items-center gap-1.5 text-[12.5px] font-bold opacity-90 whitespace-nowrap"><span className={`w-2 h-2 rounded-full ${TONE[col.id].dot}`} aria-hidden="true" />{SHORT[col.id]}</span>
                    <span className="block text-[24px] leading-tight font-black tabular-nums">{countOf(col)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </PageHero>
        {/* the positions Admin and Managers asked HR to fill: only while some are open ("New hiring need" is in the header) */}
        <HiringNeeds className="mt-3" listOnly />
      </div>

      {/* board */}
      {!data ? (
        <div className="flex-1 flex items-center justify-center text-slate-500"><Loader2 className="animate-spin" /></div>
      ) : data.error ? (
        <p role="alert" className="m-6 text-rose-700 font-bold">{data.error}</p>
      ) : (
        <div className="flex-1 min-h-0 overflow-x-auto">
          <div className="h-full flex sm:grid sm:grid-cols-[repeat(6,minmax(172px,1fr))] gap-3 px-3 sm:px-6 py-3 sm:py-4">
            {COLUMNS.map((col) => {
              const list = cards.filter((c) => col.statuses.includes(c.status));
              const tone = TONE[col.id];
              const Empty = tone.icon;
              return (
                <section key={col.id} aria-label={col.label} className={`w-full min-w-0 flex-col min-h-0 rounded-2xl sm:border sm:border-slate-200/80 sm:dark:border-slate-700/70 sm:bg-white sm:dark:bg-[#1e1c26] sm:shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden ${phoneStage === col.id ? 'flex' : 'hidden sm:flex'}`}>
                  <h2 className={`hidden sm:flex px-3.5 py-3 items-center gap-2 text-[14px] font-black text-slate-800 dark:text-slate-100 border-b border-slate-100 dark:border-slate-700/70 border-t-[3px] ${tone.top}`}>
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${tone.dot}`} aria-hidden="true" />
                    <span className="flex-1 truncate">{col.label}</span>
                    <span className={`min-w-[26px] h-[24px] px-2 rounded-full text-[12.5px] font-black flex items-center justify-center tabular-nums ${tone.count}`}>{list.length}</span>
                  </h2>
                  <ul className="flex-1 min-h-0 overflow-y-auto px-0 sm:px-2.5 py-0 sm:py-2.5 space-y-2">
                    {list.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => setOpenId(c.id)}
                          className={`w-full text-left rounded-xl bg-white dark:bg-[#16151c] border p-3 hover:shadow-md hover:-translate-y-px transition cursor-pointer ${c.can_decide ? 'border-amber-400 ring-2 ring-amber-300/40' : 'border-slate-200 dark:border-slate-700 hover:border-brand-300 dark:hover:border-slate-500'}`}>
                          <div className="flex items-center gap-2.5">
                            <span className={`w-9 h-9 rounded-xl flex items-center justify-center text-[14px] font-black shrink-0 ${tone.avatar}`} aria-hidden="true">{String(c.name || '?').trim().charAt(0).toUpperCase()}</span>
                            <span className="flex-1 min-w-0">
                              <span className="block text-[15px] font-black text-slate-900 dark:text-white truncate">{c.name}</span>
                              <span className="block text-[12.5px] text-slate-500 truncate">{c.position || c.email}</span>
                            </span>
                            {col.id === 'closed' && <Pill status={c.status} />}
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-slate-600 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1 font-mono"><Phone size={12} /> {c.phone}</span>
                            {c.cv && <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 font-bold"><FileText size={12} /> CV</span>}
                          </div>
                          {c.next_interview && (
                            <p className="mt-2 rounded-lg bg-sky-50 dark:bg-sky-950/40 px-2 py-1.5 text-[12.5px] text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                              <CalendarClock size={13} className="shrink-0" /> <span className="truncate"><b>{relDay(c.next_interview.scheduled_at)}</b> · {fmtWhen(c.next_interview.scheduled_at)}</span>
                            </p>
                          )}
                          {c.status === 'WAITING' && (
                            <p className="mt-2 text-[12.5px] font-bold text-amber-800 dark:text-amber-200">
                              {c.can_decide ? 'Waiting for your approval' : `Waiting for ${c.needs_admin ? 'an Admin' : 'a Manager / Admin'}`} · {jobLabel(c.proposed_job)}
                              {c.assessment?.average ? ` · ${c.assessment.average}/5` : ''}
                            </p>
                          )}
                          {['APPROVED', 'HIRING'].includes(c.status) && <p className="mt-2 text-[12.5px] font-bold text-emerald-700 dark:text-emerald-300">Approved as {jobLabel(c.approved_job)} · create the login</p>}
                          {c.status === 'HIRED' && <p className="mt-2 text-[12.5px] font-bold text-brand-800 dark:text-purple-300">Hired as {jobLabel(c.approved_job)}</p>}
                        </button>
                      </li>
                    ))}
                    {!list.length && (
                      <li className="px-3 py-10 flex flex-col items-center text-center">
                        <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${tone.avatar}`} aria-hidden="true"><Empty size={20} /></span>
                        <span className="mt-2.5 text-[13.5px] font-bold text-slate-600 dark:text-slate-300">{tone.empty}</span>
                        {col.id === 'new' && data.can_run && (
                          <button type="button" onClick={() => setAdding(true)} className="mt-3 h-9 px-3.5 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"><Plus size={15} /> New job card</button>
                        )}
                      </li>
                    )}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {adding && <JobCardForm onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); load(); if (id) setOpenId(id); }} />}
      {openId && <JobCardPanel id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
