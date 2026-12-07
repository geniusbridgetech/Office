import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Pencil, Trash2, Loader2, CalendarClock } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { InterviewCard, MODES, STATUS, TZ } from './interviewUi';

/** Managers and Admin: a candidate's job interviews (add, change, remove). The candidate sees them in their portal. */
const field = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const label = 'block text-[12px] font-bold text-slate-600 dark:text-slate-300 mb-1';
const blank = () => {
  const d = new Date(); d.setDate(d.getDate() + 1);
  const p = (n) => String(n).padStart(2, '0');
  return { company: '', job_title: '', round: '', date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: '10:00', tz: 'ET', duration_mins: '', mode: 'VIDEO', meeting_link: '', meeting_id: '', meeting_password: '', location: '', interviewer: '', notes: '', status: 'SCHEDULED' };
};

export default function InterviewsModal({ candidate, onClose }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const target = { candidate_user_id: candidate.id };
  const load = useCallback(async () => {
    const r = await api('getCandidateInterviews', target);
    setData(r?.error === 'False' ? r.data : { interviews: [], error: r?.message });
    if (r?.error === 'False' && !r.data.linked) setData({ ...r.data, error: r.message });
  }, [candidate.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape' && !busy) (form ? setForm(null) : onClose()); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [form, busy, onClose]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e?.preventDefault();
    setBusy(true);
    const r = await api('saveCandidateInterview', { ...target, ...form });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); setForm(null); load();
  };
  const remove = async (iv) => {
    if (!window.confirm(`Remove the ${iv.company} interview on ${iv.date}?`)) return;
    const r = await api('deleteCandidateInterview', { id: iv.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove'); return; }
    toast.success(r.message); load();
  };

  return createPortal(
    <div className="pop fixed inset-0 z-[900] flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={`Interviews: ${candidate.name}`} className="pop-panel w-full max-w-2xl h-full bg-[#f8f8f8] dark:bg-[#16151c] shadow-2xl flex flex-col">
        <header className="pop-head flex items-center gap-3 px-5 h-16 bg-white dark:bg-[#1e1c26] border-b border-slate-200 dark:border-slate-700 shrink-0">
          <span className="w-10 h-10 rounded-xl bg-[#3c267e] text-white flex items-center justify-center"><CalendarClock size={19} /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-black text-slate-900 dark:text-white truncate">Interviews · {candidate.name}</h2>
            <p className="pop-sub text-[12.5px] text-slate-500">The candidate sees these in their portal, with the meeting link.</p>
          </div>
          {!form && data && !data.error && <button type="button" onClick={() => setForm(blank())} className="pop-act h-9 px-3 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Plus size={15} /> Add interview</button>}
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={19} /></button>
        </header>
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {!data && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
          {data?.error && <p role="alert" className="text-[14px] font-bold text-amber-800 dark:text-amber-200">{data.error}</p>}

          {form && (
            <form onSubmit={save} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-4 space-y-3">
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white">{form.id ? 'Change interview' : 'New interview'}</h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label htmlFor="iv-co" className={label}>Company</label><input id="iv-co" autoFocus className={field} value={form.company} maxLength={150} onChange={set('company')} /></div>
                <div><label htmlFor="iv-job" className={label}>Job title</label><input id="iv-job" className={field} value={form.job_title} maxLength={150} onChange={set('job_title')} placeholder="e.g. Java Developer" /></div>
                <div><label htmlFor="iv-round" className={label}>Round</label><input id="iv-round" className={field} value={form.round} maxLength={80} onChange={set('round')} placeholder="e.g. Technical round 1" /></div>
                <div><label htmlFor="iv-who" className={label}>Interviewer</label><input id="iv-who" className={field} value={form.interviewer} maxLength={200} onChange={set('interviewer')} placeholder="Name, title" /></div>
                <div><label htmlFor="iv-date" className={label}>Date</label><input id="iv-date" type="date" className={field} value={form.date} onChange={set('date')} /></div>
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <div><label htmlFor="iv-time" className={label}>Time</label><input id="iv-time" type="time" className={field} value={form.time} onChange={set('time')} /></div>
                  <div><label htmlFor="iv-tz" className={label}>Time zone</label><select id="iv-tz" className={field} value={form.tz} onChange={set('tz')}>{Object.entries(TZ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                </div>
                <div><label htmlFor="iv-mode" className={label}>How</label><select id="iv-mode" className={field} value={form.mode} onChange={set('mode')}>{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                <div><label htmlFor="iv-dur" className={label}>Length (minutes, optional)</label><input id="iv-dur" type="number" min="0" className={field} value={form.duration_mins || ''} onChange={set('duration_mins')} /></div>
              </div>
              {form.mode === 'VIDEO' && (
                <>
                  <div><label htmlFor="iv-link" className={label}>Meeting link</label><input id="iv-link" className={field} value={form.meeting_link} maxLength={600} onChange={set('meeting_link')} placeholder="https://zoom.us/j/… or https://teams.microsoft.com/…" /></div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div><label htmlFor="iv-mid" className={label}>Meeting ID (optional)</label><input id="iv-mid" className={field} value={form.meeting_id || ''} maxLength={100} onChange={set('meeting_id')} placeholder="e.g. 812 3456 7890" /></div>
                    <div><label htmlFor="iv-pass" className={label}>Passcode (optional)</label><input id="iv-pass" className={field} value={form.meeting_password || ''} maxLength={100} onChange={set('meeting_password')} placeholder="The password sent with the link" autoComplete="off" /></div>
                  </div>
                </>
              )}
              {form.mode !== 'VIDEO' && <div><label htmlFor="iv-loc" className={label}>{form.mode === 'PHONE' ? 'Phone number / who calls' : 'Address'}</label><input id="iv-loc" className={field} value={form.location} maxLength={300} onChange={set('location')} /></div>}
              <div><label htmlFor="iv-notes" className={label}>Notes for the candidate (they see these)</label><textarea id="iv-notes" rows={3} className={`${field} h-auto py-2`} value={form.notes} maxLength={2000} onChange={set('notes')} placeholder="What to prepare, dress code, documents…" /></div>
              {form.id && <div><label htmlFor="iv-st" className={label}>Status</label><select id="iv-st" className={field} value={form.status} onChange={set('status')}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setForm(null)} disabled={busy} className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="h-9 px-4 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy && <Loader2 size={14} className="animate-spin" />} Save</button>
              </div>
            </form>
          )}

          {data && !data.error && !data.interviews.length && !form && <p className="text-[14px] text-slate-500">No interviews yet. Press “Add interview”.</p>}
          {data?.interviews?.map((iv) => (
            <InterviewCard key={iv.id} iv={iv} today={data.today}
              actions={<>
                <button type="button" onClick={() => setForm({ ...iv, duration_mins: iv.duration_mins || '' })} aria-label="Change" title="Change" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><Pencil size={15} /></button>
                <button type="button" onClick={() => remove(iv)} aria-label="Remove" title="Remove" className="w-8 h-8 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"><Trash2 size={15} /></button>
              </>} />
          ))}
        </div>
      </aside>
    </div>,
    document.body
  );
}
