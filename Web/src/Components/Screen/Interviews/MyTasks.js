import React, { useCallback, useEffect, useState } from 'react';
import { ListTodo, Loader2, Plus, Trash2, Send, Pencil, CheckCircle2 } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { KINDS, TASK_STATUS, TaskAnswer, dueLabel } from './taskUi';
import { TZ } from './interviewUi';
import PageHero, { softCard } from '../../Utils/PageHero';

/** Candidate: what the team needs from me — give availability, answer a question, or confirm. */
const field = 'h-12 sm:h-11 px-3 min-w-0 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#3c267e] focus:ring-2 focus:ring-[#3c267e]/20';
const todayIso = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

function AnswerForm({ task, onSent }) {
  const toast = useToast();
  const prev = task.response || {};
  const [slots, setSlots] = useState(() => (prev.slots?.length ? prev.slots : [{ date: todayIso(), from: '10:00', to: '12:00' }]));
  const [tz, setTz] = useState(prev.tz || 'ET');
  const [text, setText] = useState(prev.text || '');
  const [answer, setAnswer] = useState(prev.answer || '');
  const [note, setNote] = useState(prev.note || '');
  const [busy, setBusy] = useState(false);
  const setSlot = (i, k, v) => setSlots(slots.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await api('respondCandidateTask', { id: task.id, slots, tz, text, answer, note });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not send'); return; }
    toast.success(r.message); onSent();
  };
  return (
    <form onSubmit={send} className="mt-3 space-y-2.5">
      {task.kind === 'AVAILABILITY' && (
        <>
          <div>
            <label htmlFor={`tz-${task.id}`} className="block mb-1 text-[13px] font-bold text-slate-600 dark:text-slate-300">My time zone</label>
            <select id={`tz-${task.id}`} className={`${field} w-full sm:w-auto`} value={tz} onChange={(e) => setTz(e.target.value)}>{Object.entries(TZ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          {slots.map((s, i) => (
            <div key={i} className="rounded-xl bg-slate-50 dark:bg-white/5 p-2.5 grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2">
              <input type="date" aria-label={`Day ${i + 1}`} className={`${field} w-full sm:w-auto`} min={todayIso()} value={s.date} onChange={(e) => setSlot(i, 'date', e.target.value)} />
              <label className="flex items-center gap-2 min-w-0"><span className="w-10 text-[13px] text-slate-500 shrink-0">From</span>
                <input type="time" aria-label={`From, slot ${i + 1}`} className={`${field} flex-1`} value={s.from} onChange={(e) => setSlot(i, 'from', e.target.value)} /></label>
              <label className="flex items-center gap-2 min-w-0"><span className="w-10 sm:w-auto text-[13px] text-slate-500 shrink-0">To</span>
                <input type="time" aria-label={`To, slot ${i + 1}`} className={`${field} flex-1`} value={s.to} onChange={(e) => setSlot(i, 'to', e.target.value)} /></label>
              {slots.length > 1 && <button type="button" onClick={() => setSlots(slots.filter((_, j) => j !== i))} aria-label={`Remove slot ${i + 1}`} className="sm:w-10 h-10 rounded-xl text-rose-600 bg-rose-50 dark:bg-rose-950/40 text-[13px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"><Trash2 size={15} /> <span className="sm:hidden">Remove this time</span></button>}
            </div>
          ))}
          {slots.length < 10 && <button type="button" onClick={() => setSlots([...slots, { date: slots[slots.length - 1]?.date || todayIso(), from: '14:00', to: '16:00' }])} className="h-9 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"><Plus size={14} /> Add another time</button>}
          <textarea rows={2} aria-label="Note (optional)" placeholder="Anything else? (optional)" className={`${field} w-full h-auto py-2`} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        </>
      )}
      {task.kind === 'QUESTION' && <textarea rows={3} aria-label="Your answer" placeholder="Write your answer" className={`${field} w-full h-auto py-2`} value={text} maxLength={3000} onChange={(e) => setText(e.target.value)} />}
      {task.kind === 'CONFIRM' && (
        <>
          <div className="flex gap-2" role="radiogroup" aria-label="Your answer">
            {[['YES', 'Yes'], ['NO', 'No']].map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={answer === k} onClick={() => setAnswer(k)}
                className={`flex-1 sm:flex-none h-12 px-8 rounded-xl text-[15px] font-black border whitespace-nowrap cursor-pointer ${answer === k ? (k === 'YES' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-rose-600 border-rose-600 text-white') : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'}`}>{l}</button>
            ))}
          </div>
          <input aria-label="Note (optional)" placeholder="Note (optional)" className={`${field} w-full`} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        </>
      )}
      <button type="submit" disabled={busy} className="w-full sm:w-auto h-12 px-6 rounded-xl bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[15px] font-black whitespace-nowrap inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {task.status === 'DONE' ? 'Send changed answer' : 'Send answer'}
      </button>
    </form>
  );
}

export default function MyTasks() {
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(async () => {
    const r = await api('getCandidateTasks', {});
    setData(r?.error === 'False' ? { ...r.data, note: r.data.linked ? '' : r.message } : { tasks: [], note: r?.message || 'Could not load your tasks' });
    window.dispatchEvent(new Event('candidate-tasks-changed'));
  }, []);
  useEffect(() => { load(); }, [load]);
  const pending = (data?.tasks || []).filter((t) => t.status === 'PENDING');
  const done = (data?.tasks || []).filter((t) => t.status === 'DONE');

  const renderCard = (t) => {
    const K = KINDS[t.kind] || KINDS.QUESTION;
    const st = TASK_STATUS[t.status] || TASK_STATUS.PENDING;
    const late = t.status === 'PENDING' && t.due_date && t.due_date < data.today;
    return (
      <article key={t.id} className={`rounded-2xl border bg-white dark:bg-[#1e1c26] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ${t.status === 'PENDING' ? (late ? 'border-rose-300 ring-2 ring-rose-200/50' : 'border-amber-300 ring-2 ring-amber-200/40') : 'border-slate-200/80 dark:border-slate-700'}`}>
        <div className="flex items-start gap-3">
          <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${K.tone}`}><K.icon size={19} /></span>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[16px] font-black text-slate-900 dark:text-white">{t.title}</h3>
              <span className={`h-6 px-2 rounded-full text-[11.5px] font-bold inline-flex items-center ${st.tone}`}>{st.label}</span>
              {t.status === 'PENDING' && t.due_date && <span className={`text-[12.5px] font-bold ${late ? 'text-rose-700 dark:text-rose-300' : 'text-amber-800 dark:text-amber-200'}`}>{dueLabel(t.due_date, data.today)}</span>}
            </div>
            <p className="text-[12.5px] text-slate-500">{K.label} · from {t.by || 'the team'}</p>
            {t.details && <p className="mt-1.5 text-[14px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{t.details}</p>}
            {t.status === 'DONE' && editing !== t.id && (
              <>
                <TaskAnswer task={t} />
                <button type="button" onClick={() => setEditing(t.id)} className="mt-2 h-8 px-2.5 rounded-lg text-[12.5px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"><Pencil size={13} /> Change my answer</button>
              </>
            )}
            {(t.status === 'PENDING' || editing === t.id) && <AnswerForm task={t} onSent={() => { setEditing(null); load(); }} />}
          </div>
        </div>
      </article>
    );
  };

  const stat = 'rounded-xl bg-white/10 px-3 py-2.5 text-center min-w-0';
  return (
    <div className="w-full max-w-[1180px] mx-auto space-y-4">
      <PageHero icon={ListTodo} title="Pending tasks" text="Things your team needs from you, like the times you are free for an interview.">
        <div className="grid grid-cols-2 gap-2">
          <div className={stat}><p className="text-[20px] leading-6 font-black tabular-nums">{data ? pending.length : '—'}</p><p className="text-[11px] font-bold text-white/60 whitespace-nowrap">To do</p></div>
          <div className={stat}><p className="text-[20px] leading-6 font-black tabular-nums">{data ? done.length : '—'}</p><p className="text-[11px] font-bold text-white/60 whitespace-nowrap">Answered</p></div>
        </div>
      </PageHero>
      {!data && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      {data?.note && <p className={`${softCard} p-4 text-[14px] text-slate-600 dark:text-slate-300`}>{data.note}</p>}
      {data && (
        <>
          <h2 className="px-1 text-[16px] font-black text-slate-900 dark:text-white">To do</h2>
          {pending.length ? pending.map(renderCard) : (
            <div className={`${softCard} px-5 py-8 text-center`}>
              <span className="mx-auto w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 flex items-center justify-center"><CheckCircle2 size={24} /></span>
              <p className="mt-3 text-[16px] font-black text-slate-900 dark:text-white">You’re all caught up</p>
              <p className="mt-1 text-[14px] leading-5 text-slate-500">New tasks from your team appear here.</p>
            </div>
          )}
          {done.length > 0 && (
            <>
              <h2 className="px-1 pt-2 text-[16px] font-black text-slate-900 dark:text-white">Answered</h2>
              {done.map(renderCard)}
            </>
          )}
        </>
      )}
    </div>
  );
}
