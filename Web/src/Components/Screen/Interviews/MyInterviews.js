import React, { useEffect, useState } from 'react';
import { CalendarClock, Loader2 } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { InterviewCard } from './interviewUi';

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

  return (
    <div className="w-full max-w-4xl space-y-4">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-[#3c267e] text-white flex items-center justify-center"><CalendarClock size={22} /></span>
        <div>
          <h1 className="text-[24px] leading-tight font-black text-slate-900 dark:text-white">My interviews</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">Your interview times, companies and meeting links. Times are shown in the time zone given.</p>
        </div>
      </div>
      {!data && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      {data?.note && <p className="text-[14px] text-slate-600 dark:text-slate-300">{data.note}</p>}
      {data && (
        <>
          <h2 className="text-[16px] font-black text-slate-900 dark:text-white">Coming up ({upcoming.length})</h2>
          {upcoming.length ? upcoming.map((iv) => <InterviewCard key={iv.id} iv={iv} today={data.today} big />) : <p className="rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-6 text-center text-[14px] text-slate-500">No interviews scheduled yet. Your team adds them here as soon as they are booked.</p>}
          {past.length > 0 && (
            <>
              <h2 className="pt-2 text-[16px] font-black text-slate-900 dark:text-white">Earlier ({past.length})</h2>
              {past.map((iv) => <InterviewCard key={iv.id} iv={iv} today={data.today} />)}
            </>
          )}
        </>
      )}
    </div>
  );
}
