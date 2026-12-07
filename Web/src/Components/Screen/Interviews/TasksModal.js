import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Trash2, Loader2, ListTodo, Ban, RotateCcw, Pencil } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { KINDS, TASK_STATUS, TaskAnswer, dueLabel } from './taskUi';

/** Managers and Admin: send a candidate tasks (availability, a question, a confirmation) and read their answers. */
const field = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const label = 'block text-[12px] font-bold text-slate-600 dark:text-slate-300 mb-1';
const QUICK = [
  { kind: 'AVAILABILITY', title: 'Share your availability for a new interview time' },
  { kind: 'CONFIRM', title: 'Can you attend the interview at the time given?' },
  { kind: 'QUESTION', title: 'Send your current location and notice period' },
];

export default function TasksModal({ candidate, onClose }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const target = { candidate_user_id: candidate.id };
  const load = useCallback(async () => {
    const r = await api('getCandidateTasks', target);
    setData(r?.error === 'False' ? { ...r.data, error: r.data.linked ? '' : r.message } : { tasks: [], error: r?.message });
  }, [candidate.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape' && !busy) (form ? setForm(null) : onClose()); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [form, busy, onClose]);

  const call = async (endpoint, payload) => {
    setBusy(true);
    const r = await api(endpoint, payload);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return false; }
    toast.success(r.message); load(); return true;
  };
  const save = async (e) => { e.preventDefault(); if (await call('saveCandidateTask', { ...target, ...form })) setForm(null); };

  return createPortal(
    <div className="pop fixed inset-0 z-[900] flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={`Tasks: ${candidate.name}`} className="pop-panel w-full max-w-2xl h-full bg-[#f8f8f8] dark:bg-[#16151c] shadow-2xl flex flex-col">
        <header className="pop-head flex items-center gap-3 px-5 h-16 bg-white dark:bg-[#1e1c26] border-b border-slate-200 dark:border-slate-700 shrink-0">
          <span className="w-10 h-10 rounded-xl bg-[#3c267e] text-white flex items-center justify-center"><ListTodo size={19} /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-black text-slate-900 dark:text-white truncate">Tasks · {candidate.name}</h2>
            <p className="pop-sub text-[12.5px] text-slate-500">The candidate answers these in their portal under Pending tasks.</p>
          </div>
          {!form && data && !data.error && <button type="button" onClick={() => setForm({ kind: 'AVAILABILITY', title: QUICK[0].title, details: '', due_date: '' })} className="pop-act h-9 px-3 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Plus size={15} /> New task</button>}
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={19} /></button>
        </header>
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {!data && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
          {data?.error && <p role="alert" className="text-[14px] font-bold text-amber-800 dark:text-amber-200">{data.error}</p>}

          {form && (
            <form onSubmit={save} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-4 space-y-3">
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white">{form.id ? 'Change task' : 'New task'}</h3>
              <div>
                <span className={label}>What do you need?</span>
                <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Kind of task">
                  {Object.entries(KINDS).map(([k, K]) => (
                    <button key={k} type="button" role="radio" aria-checked={form.kind === k}
                      onClick={() => setForm({ ...form, kind: k, title: form.id ? form.title : (QUICK.find((q) => q.kind === k)?.title || form.title) })}
                      className={`rounded-lg px-3 py-2 text-left cursor-pointer border ${form.kind === k ? 'bg-sky-50 border-[#2563c9] ring-2 ring-[#2563c9]/25 dark:bg-sky-950/40' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                      <span className="flex items-center gap-1.5 text-[14px] font-black text-slate-900 dark:text-white"><K.icon size={15} /> {K.label}</span>
                      <span className="block text-[11.5px] text-slate-500">{K.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div><label htmlFor="tk-title" className={label}>Task</label><input id="tk-title" className={field} value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div><label htmlFor="tk-det" className={label}>Details for the candidate (optional)</label><textarea id="tk-det" rows={3} className={`${field} h-auto py-2`} value={form.details} maxLength={2000} onChange={(e) => setForm({ ...form, details: e.target.value })} placeholder="e.g. Acme asked to move round 2. Give 2–3 times this week." /></div>
              <div className="w-48"><label htmlFor="tk-due" className={label}>Answer by (optional)</label><input id="tk-due" type="date" className={field} value={form.due_date || ''} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setForm(null)} disabled={busy} className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="h-9 px-4 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy && <Loader2 size={14} className="animate-spin" />} {form.id ? 'Save' : 'Send to candidate'}</button>
              </div>
            </form>
          )}

          {data && !data.error && !data.tasks.length && !form && <p className="text-[14px] text-slate-500">No tasks yet. Press “New task”, for example to ask for availability for a new interview time.</p>}
          {data?.tasks?.map((t) => {
            const K = KINDS[t.kind] || KINDS.QUESTION;
            const st = TASK_STATUS[t.status] || TASK_STATUS.PENDING;
            return (
              <article key={t.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-4">
                <div className="flex items-start gap-3">
                  <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${K.tone}`}><K.icon size={17} /></span>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-black text-slate-900 dark:text-white">{t.title}</h3>
                      <span className={`h-6 px-2 rounded-full text-[11.5px] font-bold inline-flex items-center ${st.tone}`}>{st.label}</span>
                      {t.status === 'PENDING' && t.due_date && <span className="text-[12px] font-bold text-amber-800 dark:text-amber-200">{dueLabel(t.due_date, data.today)}</span>}
                      <span className="ml-auto flex items-center gap-1">
                        {t.status === 'PENDING' && <button type="button" onClick={() => setForm({ ...t })} aria-label="Change" title="Change" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><Pencil size={14} /></button>}
                        {t.status === 'PENDING' && <button type="button" disabled={busy} onClick={() => call('saveCandidateTask', { ...target, ...t, status: 'CANCELLED' })} aria-label="Cancel task" title="Cancel task" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><Ban size={14} /></button>}
                        {t.status !== 'PENDING' && <button type="button" disabled={busy} onClick={() => call('saveCandidateTask', { ...target, ...t, status: 'PENDING' })} aria-label="Ask again" title="Ask again (clears the answer)" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><RotateCcw size={14} /></button>}
                        <button type="button" disabled={busy} onClick={() => window.confirm(`Remove the task “${t.title}”?`) && call('deleteCandidateTask', { id: t.id })} aria-label="Remove" title="Remove" className="w-8 h-8 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"><Trash2 size={14} /></button>
                      </span>
                    </div>
                    <p className="text-[12px] text-slate-500">{K.label} · sent by {t.by || '—'}{t.responded_at ? ` · answered ${new Date(t.responded_at).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</p>
                    {t.details && <p className="mt-1 text-[13.5px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{t.details}</p>}
                    <TaskAnswer task={t} />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </aside>
    </div>,
    document.body
  );
}
