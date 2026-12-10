import React, { useEffect, useState } from 'react';
import { CalendarClock, Loader2 } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { InterviewCard } from './interviewUi';
import PageHero, { softCard } from '../../Utils/PageHero';

/** Candidate: my job interviews — upcoming first (with the meeting link for video interviews), then the past ones. */
export default function MyInterviews() {
  const [data, setData] = useState(null);
  useEffect(() => {
    const load = () => api('getCandidateInterviews', {}).then((r) => setData(r?.error === 'False' ? { ...r.data, note: r.data.linked ? '' : r.message } : { interviews: [], note: r?.message || 'Could not load your interviews' }));
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    return () => clearInterval(t);
  }, []);
  const list = data?.interviews || [];
  const upcoming = list.filter((i) => ['SCHEDULED', 'RESCHEDULED'].includes(i.status) && i.date >= (data?.today || ''));
  const past = list.filter((i) => !upcoming.includes(i));

  const stat = 'rounded-xl bg-white/10 px-3 py-2.5 text-center min-w-0';
  const next = upcoming[upcoming.length - 1] && [...upcoming].sort((x, y) => String(x.date).localeCompare(String(y.date)))[0];
  return (
    <div className="w-full max-w-[1180px] mx-auto space-y-4">
      <PageHero icon={CalendarClock} title="My interviews" text="Your interview times, companies and meeting links.">
        <div className="grid grid-cols-2 gap-2">
          <div className={stat}><p className="text-[20px] leading-6 font-black tabular-nums">{data ? upcoming.length : '—'}</p><p className="text-[11px] font-bold text-white/60 whitespace-nowrap">Coming up</p></div>
          <div className={stat}><p className="text-[20px] leading-6 font-black tabular-nums">{data ? past.length : '—'}</p><p className="text-[11px] font-bold text-white/60 whitespace-nowrap">Earlier</p></div>
        </div>
        {next && <p className="mt-3 text-[14px] font-bold text-white/85">Next: {new Date(`${next.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
      </PageHero>
      {!data && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      {data?.note && <p className={`${softCard} p-4 text-[14px] text-slate-600 dark:text-slate-300`}>{data.note}</p>}
      {data && (
        <>
          <h2 className="px-1 text-[16px] font-black text-slate-900 dark:text-white">Coming up</h2>
          {upcoming.length ? upcoming.map((iv) => <InterviewCard key={iv.id} iv={iv} today={data.today} big />) : (
            <div className={`${softCard} px-5 py-8 text-center`}>
              <span className="mx-auto w-12 h-12 rounded-2xl bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center"><CalendarClock size={22} /></span>
              <p className="mt-3 text-[16px] font-black text-slate-900 dark:text-white">No interviews yet</p>
              <p className="mt-1 text-[14px] leading-5 text-slate-500">Your team adds them here as soon as they are booked.</p>
            </div>
          )}
          {past.length > 0 && (
            <>
              <h2 className="px-1 pt-2 text-[16px] font-black text-slate-900 dark:text-white">Earlier</h2>
              {past.map((iv) => <InterviewCard key={iv.id} iv={iv} today={data.today} />)}
            </>
          )}
          <p className="px-1 text-[12.5px] text-slate-500">Each time is shown in the time zone written next to it.</p>
        </>
      )}
    </div>
  );
}
