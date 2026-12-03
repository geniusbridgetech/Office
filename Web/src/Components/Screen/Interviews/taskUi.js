import React from 'react';
import { CalendarClock, MessageSquareText, CheckSquare } from 'lucide-react';
import { niceTime, TZ } from './interviewUi';

/** Shared bits for candidate tasks: kinds, and an answer shown read-only. */
export const KINDS = {
  AVAILABILITY: { label: 'Availability', hint: 'Days and times you are free', icon: CalendarClock, tone: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200' },
  QUESTION: { label: 'Question', hint: 'Write an answer', icon: MessageSquareText, tone: 'bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-200' },
  CONFIRM: { label: 'Confirm', hint: 'Answer Yes or No', icon: CheckSquare, tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
};
export const TASK_STATUS = {
  PENDING: { label: 'Waiting for answer', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200' },
  DONE: { label: 'Answered', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
  CANCELLED: { label: 'Cancelled', tone: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
};
export const niceDay = (s) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
export const dueLabel = (due, today) => {
  if (!due || !today) return '';
  const n = Math.round((new Date(`${due}T00:00:00`) - new Date(`${today}T00:00:00`)) / 86400000);
  return n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due ${niceDay(due)}`;
};

export function TaskAnswer({ task }) {
  const r = task.response;
  if (!r) return null;
  return (
    <div className="mt-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 px-3 py-2 text-[13.5px] text-emerald-950 dark:text-emerald-100">
      {task.kind === 'AVAILABILITY' && (
        <>
          <p className="font-bold mb-1">Free at ({TZ[r.tz] || r.tz}):</p>
          <ul className="flex flex-wrap gap-1.5">
            {(r.slots || []).map((s, i) => <li key={i} className="h-7 px-2.5 rounded-full bg-white dark:bg-white/10 border border-emerald-200 dark:border-emerald-900/50 inline-flex items-center font-bold">{niceDay(s.date)} · {niceTime(s.from)} – {niceTime(s.to)}</li>)}
          </ul>
          {r.note && <p className="mt-1.5 whitespace-pre-wrap">{r.note}</p>}
        </>
      )}
      {task.kind === 'QUESTION' && <p className="whitespace-pre-wrap">{r.text}</p>}
      {task.kind === 'CONFIRM' && <p><b>{r.answer === 'YES' ? 'Yes' : 'No'}</b>{r.note ? ` · ${r.note}` : ''}</p>}
    </div>
  );
}
