import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Mail, Phone, FileText, Pencil, CalendarPlus, Check, UserX, Ban, Clock, Loader2, ClipboardCheck, ShieldCheck, UserPlus,
  CheckCircle2, XCircle, History, RotateCcw, Download, Video, MapPin, Eye, EyeOff,
} from 'lucide-react';
import { api, Btn, downloadBlob } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import askText from '../../Utils/askText';
import JobCardForm from './JobCardForm';
import {
  Pill, IV_STATUS, MODES, RESULTS, SCORES, JOB_LIST, jobLabel, fmtWhen, fmtDate, relDay, localInput, field, area, label, fetchCardCv,
} from './hiringCommon';

const STEPS = [
  { id: 'card', label: 'Job card' },
  { id: 'interview', label: 'Interview' },
  { id: 'assess', label: 'Assessment' },
  { id: 'approve', label: 'Approval' },
  { id: 'login', label: 'Login' },
];
const stepOf = (c) => ({ NEW: 1, INTERVIEW: c.interviews?.some((i) => i.status === 'DONE') ? 2 : 1, WAITING: 3, REJECTED: 3, APPROVED: 4, HIRING: 4, HIRED: 5, CLOSED: 0 }[c.status] ?? 0);
const Section = ({ icon: Icon, title, right, children }) => (
  <section className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
    <div className="flex items-center gap-2 mb-3">
      <Icon size={17} className="text-brand-800 dark:text-purple-300" aria-hidden="true" />
      <h3 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">{title}</h3>
      {right}
    </div>
    {children}
  </section>
);
const suggestUsername = (name) => String(name || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().split(/\s+/).slice(0, 2).join('').slice(0, 20);

export default function JobCardPanel({ id, onClose, onChanged }) {
  const toast = useToast();
  const [c, setC] = useState(null);
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState(false);
  const [cvView, setCvView] = useState(null); // { url, name, pdf }
  const load = useCallback(async () => {
    const r = await api('getHiringCard', { id });
    if (r?.error === 'False') setC(r.data); else { toast.error(r?.message || 'Could not open the job card'); onClose(); }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { if (cvView?.url) URL.revokeObjectURL(cvView.url); }, [cvView]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape' && !edit && !cvView) onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [edit, cvView, onClose]);

  /** Call the API, show the answer, reload this card and the board. */
  const run = async (key, endpoint, data) => {
    setBusy(key);
    const r = await api(endpoint, data);
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return false; }
    toast.success(r.message);
    await load(); onChanged();
    return true;
  };
  const openCv = async () => {
    setBusy('cv');
    const blob = await fetchCardCv(c.id);
    setBusy('');
    if (!blob) { toast.error('Could not open the CV'); return; }
    const pdf = c.cv?.type === 'pdf';
    if (!pdf) { downloadBlob(blob, c.cv?.name || 'cv'); return; }
    setCvView({ url: URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })), name: c.cv?.name, blob });
  };

  const body = !c ? (
    <div className="flex-1 flex items-center justify-center text-slate-500"><Loader2 className="animate-spin" /></div>
  ) : (
    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
      {/* steps */}
      {c.status !== 'CLOSED' && (
        <ol className="flex items-center gap-1" aria-label="Hiring steps">
          {STEPS.map((s, i) => {
            const at = stepOf(c);
            const done = i < at || c.status === 'HIRED';
            const now = i === at && c.status !== 'HIRED';
            return (
              <li key={s.id} className="flex-1 min-w-0">
                <div className={`h-1.5 rounded-full ${done ? 'bg-emerald-500' : now ? (c.status === 'REJECTED' ? 'bg-rose-500' : 'bg-amber-400') : 'bg-slate-200 dark:bg-slate-700'}`} />
                <p className={`mt-1 text-[11.5px] truncate ${now ? 'font-black text-slate-900 dark:text-white' : done ? 'font-bold text-emerald-700 dark:text-emerald-300' : 'text-slate-500'}`}>{s.label}</p>
              </li>
            );
          })}
        </ol>
      )}

      {/* the person */}
      <Section icon={FileText} title="Job card"
        right={c.can_run && c.status !== 'HIRED' && <button type="button" onClick={() => setEdit(true)} className="h-8 px-2.5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><Pencil size={14} /> Edit</button>}>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
          <div className="flex items-center gap-2 min-w-0"><Mail size={15} className="text-slate-400 shrink-0" /><a href={`mailto:${c.email}`} className="truncate text-[#2563c9] hover:underline">{c.email}</a></div>
          <div className="flex items-center gap-2 min-w-0"><Phone size={15} className="text-slate-400 shrink-0" /><a href={`tel:${c.phone}`} className="truncate font-mono text-slate-800 dark:text-slate-100">{c.phone}</a></div>
          {c.position && <div className="sm:col-span-2 text-slate-700 dark:text-slate-200"><span className="text-slate-500">Applying for:</span> <b>{c.position}</b></div>}
        </dl>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {c.cv ? (
            <button type="button" onClick={openCv} disabled={busy === 'cv'} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
              {busy === 'cv' ? <Loader2 size={14} className="animate-spin" /> : c.cv.type === 'pdf' ? <Eye size={14} /> : <Download size={14} />} {c.cv.type === 'pdf' ? 'View CV' : 'Download CV'}
              <span className="font-normal text-slate-500 max-w-[180px] truncate">· {c.cv.name}</span>
            </button>
          ) : <span className="text-[13px] text-slate-500">No CV</span>}
          <span className="text-[12px] text-slate-500">Added by {c.created_by || '—'} · {fmtDate(c.created_at)}</span>
        </div>
      </Section>

      <Interviews c={c} run={run} busy={busy} />
      <Assessment c={c} run={run} busy={busy} />
      <Approval c={c} run={run} busy={busy} />
      <Login c={c} run={run} busy={busy} />

      {/* close / reopen */}
      {c.can_run && !['HIRED', 'HIRING'].includes(c.status) && (
        <div className="flex justify-end">
          {c.status === 'CLOSED' ? (
            <Btn onClick={() => run('close', 'closeHiringCard', { id: c.id, reopen: true })} disabled={!!busy}><RotateCcw size={15} /> Open again</Btn>
          ) : (
            <Btn onClick={async () => { const note = await askText({ title: 'Not selected', label: 'Why is this person not selected?', multiline: true, okLabel: 'Close job card' }); if (note && note.trim().length >= 3) run('close', 'closeHiringCard', { id: c.id, note }); else if (note !== null) toast.warning('Write a short reason'); }} disabled={!!busy}>
              <Ban size={15} /> Not selected
            </Btn>
          )}
        </div>
      )}

      {/* history */}
      <Section icon={History} title="History">
        <ol className="space-y-2">
          {(c.events || []).map((e) => (
            <li key={e.id} className="text-[13px] flex gap-2">
              <span className="w-1.5 h-1.5 mt-2 rounded-full bg-slate-400 shrink-0" />
              <span className="flex-1 min-w-0">
                <b className="text-slate-800 dark:text-slate-100">{e.event.replace(/_/g, ' ').toLowerCase().replace(/^./, (x) => x.toUpperCase())}</b>
                {e.note && <span className="text-slate-600 dark:text-slate-300"> · {e.note}</span>}
                <span className="block text-[12px] text-slate-500">{e.by} · {new Date(e.at).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
              </span>
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[900] flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={c ? `Job card: ${c.name}` : 'Job card'} className="w-full max-w-2xl h-full bg-white dark:bg-[#16151c] shadow-2xl flex flex-col">
        <header className="flex items-center gap-3 px-4 sm:px-5 h-16 border-b border-slate-200 dark:border-slate-700 shrink-0">
          <span className="w-10 h-10 rounded-full bg-brand-800 text-white font-black flex items-center justify-center shrink-0">{(c?.name || '?').charAt(0).toUpperCase()}</span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[18px] font-black text-slate-900 dark:text-white truncate">{c?.name || 'Job card'}</h2>
            {c && <Pill status={c.status} />}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={19} /></button>
        </header>
        {body}
      </aside>
      {edit && c && <JobCardForm card={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); load(); onChanged(); }} />}
      {cvView && (
        <div className="fixed inset-0 z-[1100] flex flex-col bg-black/70 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && setCvView(null)}>
          <div className="flex items-center gap-2 mb-2 text-white">
            <span className="flex-1 font-bold truncate">{cvView.name}</span>
            <button type="button" onClick={() => downloadBlob(cvView.blob, cvView.name || 'cv.pdf')} className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 font-bold text-[13px] inline-flex items-center gap-1.5 cursor-pointer"><Download size={15} /> Download</button>
            <button type="button" onClick={() => setCvView(null)} aria-label="Close CV" className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"><X size={18} /></button>
          </div>
          <iframe title="CV" src={cvView.url} className="flex-1 w-full rounded-lg bg-white" />
        </div>
      )}
    </div>,
    document.body
  );
}

/* ------------------------------------------------------------------ interviews */
function Interviews({ c, run, busy }) {
  const toast = useToast();
  const [people, setPeople] = useState([]);
  const [form, setForm] = useState(null);
  const canSchedule = c.can_run && ['NEW', 'INTERVIEW', 'REJECTED'].includes(c.status);
  useEffect(() => { if (form && !people.length) api('getInterviewers', {}).then((r) => r?.error === 'False' && setPeople(r.data || [])); }, [form]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = () => {
    const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(11, 0, 0, 0);
    setForm({ title: c.interviews?.length ? `Round ${c.interviews.length + 1}` : 'First interview', when: localInput(d), mode: 'IN_PERSON', place: '', interviewer_id: '' });
  };
  const save = async () => {
    if (!form.when) { toast.warning('Pick the date and time'); return; }
    const okd = await run('schedule', 'scheduleInterview', { card_id: c.id, title: form.title, scheduled_at: form.when, mode: form.mode, place: form.place, interviewer_id: form.interviewer_id || null });
    if (okd) setForm(null);
  };
  const move = async (iv) => {
    const v = await askText({ title: 'Move the interview', label: 'New date and time (YYYY-MM-DD HH:MM)', initial: String(iv.scheduled_at).replace('T', ' ').slice(0, 16), okLabel: 'Move' });
    if (v) run(`iv${iv.id}`, 'updateInterview', { id: iv.id, scheduled_at: v.trim(), status: 'SCHEDULED' });
  };
  const Icon = (m) => (m === 'VIDEO' ? Video : m === 'PHONE' ? Phone : MapPin);

  return (
    <Section icon={CalendarPlus} title="Interviews"
      right={canSchedule && !form && <Btn primary onClick={start}><CalendarPlus size={15} /> Schedule interview</Btn>}>
      {!c.interviews?.length && !form && <p className="text-[13px] text-slate-500">{canSchedule ? 'No interview yet. Schedule the first one.' : 'No interviews.'}</p>}
      <ul className="space-y-2">
        {(c.interviews || []).map((iv) => {
          const M = Icon(iv.mode);
          return (
            <li key={iv.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
              <div className="flex items-start gap-3">
                <div className="w-14 shrink-0 text-center rounded-lg bg-slate-100 dark:bg-white/10 py-1">
                  <p className="text-[11px] font-bold text-slate-500 uppercase">{fmtWhen(iv.scheduled_at).split(',')[0]}</p>
                  <p className="text-[13px] font-black text-slate-900 dark:text-white">{fmtWhen(iv.scheduled_at).split(', ').pop()}</p>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <b className="text-[14px] text-slate-900 dark:text-white">{iv.title}</b>
                    <Pill status={iv.status} map={IV_STATUS} />
                    {iv.status === 'SCHEDULED' && <span className="text-[12px] font-bold text-amber-700 dark:text-amber-300">{relDay(iv.scheduled_at)}</span>}
                  </div>
                  <p className="text-[13px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <span>{fmtWhen(iv.scheduled_at)}</span>
                    <span className="inline-flex items-center gap-1"><M size={13} /> {MODES[iv.mode] || iv.mode}</span>
                    {iv.interviewer && <span>· with <b>{iv.interviewer}</b></span>}
                  </p>
                  {iv.place && <p className="text-[12.5px] text-slate-500 break-all">{/^https?:\/\//i.test(iv.place) ? <a href={iv.place} target="_blank" rel="noopener noreferrer" className="text-[#2563c9] hover:underline">{iv.place}</a> : iv.place}</p>}
                </div>
              </div>
              {c.can_run && iv.status === 'SCHEDULED' && !['HIRED', 'CLOSED'].includes(c.status) && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <Btn primary disabled={!!busy} onClick={() => run(`iv${iv.id}`, 'updateInterview', { id: iv.id, status: 'DONE' })}><Check size={15} /> Interview done</Btn>
                  <Btn disabled={!!busy} onClick={() => move(iv)}><Clock size={15} /> Move</Btn>
                  <Btn disabled={!!busy} onClick={() => run(`iv${iv.id}`, 'updateInterview', { id: iv.id, status: 'NO_SHOW' })}><UserX size={15} /> Did not come</Btn>
                  <Btn disabled={!!busy} onClick={() => run(`iv${iv.id}`, 'updateInterview', { id: iv.id, status: 'CANCELLED' })}><Ban size={15} /> Cancel</Btn>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {form && (
        <div className="mt-3 rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-slate-700 p-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label htmlFor="iv-title" className={label}>Interview</label><input id="iv-title" className={field} value={form.title} maxLength={150} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div><label htmlFor="iv-when" className={label}>Date and time</label><input id="iv-when" type="datetime-local" className={field} value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} /></div>
            <div><label htmlFor="iv-mode" className={label}>How</label>
              <select id="iv-mode" className={field} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
                {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div><label htmlFor="iv-who" className={label}>Interviewer</label>
              <select id="iv-who" className={field} value={form.interviewer_id} onChange={(e) => setForm({ ...form, interviewer_id: e.target.value })}>
                <option value="">— Pick a person —</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}{({ 1: ' · Admin', 2: ' · HR', 3: ' · Manager' })[p.type] || ''}</option>)}
              </select>
            </div>
          </div>
          <div><label htmlFor="iv-place" className={label}>{form.mode === 'VIDEO' ? 'Meeting link' : form.mode === 'PHONE' ? 'Notes (who calls whom)' : 'Place'} <span className="font-normal text-slate-500">(optional)</span></label>
            <input id="iv-place" className={field} value={form.place} maxLength={500} onChange={(e) => setForm({ ...form, place: e.target.value })} placeholder={form.mode === 'VIDEO' ? 'https://meet…' : form.mode === 'IN_PERSON' ? 'Office, floor, room' : ''} />
          </div>
          <div className="flex justify-end gap-2">
            <Btn onClick={() => setForm(null)} disabled={busy === 'schedule'}>Cancel</Btn>
            <Btn primary onClick={save} disabled={busy === 'schedule'}>{busy === 'schedule' && <Loader2 size={15} className="animate-spin" />} Schedule</Btn>
          </div>
        </div>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ assessment */
function Assessment({ c, run, busy }) {
  const doneOne = c.interviews?.some((i) => i.status === 'DONE');
  const canSubmit = c.can_run && ['INTERVIEW', 'REJECTED'].includes(c.status) && doneOne;
  const [open, setOpen] = useState(false);
  const prev = c.assessment;
  const [f, setF] = useState(() => ({
    scores: prev?.scores || {}, result: prev?.result || '', job: prev?.job || '', salary: prev?.salary || '', joining_date: prev?.joining_date || '',
    strengths: prev?.strengths || '', concerns: prev?.concerns || '', notes: prev?.notes || '',
  }));
  const [err, setErr] = useState('');
  const avg = useMemo(() => { const v = SCORES.map(([k]) => f.scores[k]).filter(Boolean); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '—'; }, [f.scores]);
  if (!prev && !canSubmit) {
    return c.status === 'INTERVIEW' && !doneOne
      ? <Section icon={ClipboardCheck} title="Assessment"><p className="text-[13px] text-slate-500">After the interview, press “Interview done” and the assessment opens here.</p></Section>
      : null;
  }
  const submit = async () => {
    if (SCORES.some(([k]) => !f.scores[k])) return setErr('Give every score from 1 to 5');
    if (!f.result) return setErr('Pick the result');
    if (!f.job) return setErr('Pick the job');
    setErr('');
    if (await run('assess', 'submitHiringAssessment', { card_id: c.id, ...f })) setOpen(false);
  };
  const showForm = canSubmit && (open || !prev);

  return (
    <Section icon={ClipboardCheck} title="Assessment"
      right={canSubmit && prev && !open && <Btn onClick={() => setOpen(true)}><Pencil size={14} /> Change and send again</Btn>}>
      {prev && !showForm && (
        <div className="space-y-2 text-[14px]">
          <div className="flex flex-wrap gap-2">
            <span className="h-7 px-2.5 rounded-full bg-brand-800 text-white text-[13px] font-bold inline-flex items-center">Average {prev.average}/5</span>
            <span className="h-7 px-2.5 rounded-full bg-slate-100 dark:bg-white/10 text-[13px] font-bold inline-flex items-center">{RESULTS[prev.result]}</span>
            <span className="h-7 px-2.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200 text-[13px] font-bold inline-flex items-center">For {jobLabel(prev.job)}</span>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {SCORES.map(([k, l]) => (
              <div key={k} className="rounded-lg bg-slate-50 dark:bg-white/5 px-2.5 py-1.5"><dt className="text-[11px] text-slate-500 truncate">{l}</dt><dd className="text-[16px] font-black text-slate-900 dark:text-white">{prev.scores?.[k]}/5</dd></div>
            ))}
          </dl>
          {(prev.salary || prev.joining_date) && <p className="text-slate-700 dark:text-slate-200">{prev.salary && <>Salary: <b>{prev.salary}</b>{prev.joining_date ? ' · ' : ''}</>}{prev.joining_date && <>Joining: <b>{fmtDate(prev.joining_date)}</b></>}</p>}
          {prev.strengths && <p><span className="text-slate-500">Strengths:</span> {prev.strengths}</p>}
          {prev.concerns && <p><span className="text-slate-500">Concerns:</span> {prev.concerns}</p>}
          {prev.notes && <p className="whitespace-pre-wrap"><span className="text-slate-500">Notes:</span> {prev.notes}</p>}
          <p className="text-[12px] text-slate-500">By {prev.by}</p>
        </div>
      )}
      {showForm && (
        <div className="space-y-3">
          <div className="space-y-2">
            {SCORES.map(([k, l]) => (
              <div key={k} className="flex items-center gap-3 flex-wrap">
                <span className="w-40 text-[13px] font-bold text-slate-700 dark:text-slate-200">{l}</span>
                <div className="flex gap-1" role="radiogroup" aria-label={l}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={f.scores[k] === n} onClick={() => setF({ ...f, scores: { ...f.scores, [k]: n } })}
                      className={`w-9 h-9 rounded-lg text-[14px] font-black cursor-pointer border ${f.scores[k] === n ? 'bg-brand-800 border-brand-800 text-white' : f.scores[k] > n ? 'bg-purple-100 border-purple-200 text-purple-900 dark:bg-purple-950/50 dark:border-purple-900 dark:text-purple-200' : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'}`}>{n}</button>
                  ))}
                </div>
              </div>
            ))}
            <p className="text-[13px] text-slate-600 dark:text-slate-300">Average: <b>{avg}</b> / 5</p>
          </div>
          <div>
            <span className={label}>Result</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Result">
              {Object.entries(RESULTS).map(([k, v]) => (
                <button key={k} type="button" role="radio" aria-checked={f.result === k} onClick={() => setF({ ...f, result: k })}
                  className={`h-9 px-3 rounded-lg text-[13px] font-bold cursor-pointer border ${f.result === k ? (k === 'NO' ? 'bg-rose-600 border-rose-600 text-white' : 'bg-emerald-600 border-emerald-600 text-white') : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'}`}>{v}</button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>Hire as</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="radiogroup" aria-label="Hire as">
              {JOB_LIST.map((j) => (
                <button key={j.id} type="button" role="radio" aria-checked={f.job === j.id} onClick={() => setF({ ...f, job: j.id })}
                  className={`rounded-lg px-3 py-2 text-left cursor-pointer border ${f.job === j.id ? 'bg-sky-50 border-[#2563c9] ring-2 ring-[#2563c9]/25 dark:bg-sky-950/40' : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                  <span className="block text-[14px] font-black text-slate-900 dark:text-white">{j.label}</span>
                  <span className="block text-[11.5px] text-slate-500">{j.hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label htmlFor="as-salary" className={label}>Salary offered <span className="font-normal text-slate-500">(optional)</span></label><input id="as-salary" className={field} value={f.salary} maxLength={60} onChange={(e) => setF({ ...f, salary: e.target.value })} placeholder="e.g. ₹25,000 / month" /></div>
            <div><label htmlFor="as-join" className={label}>Joining date <span className="font-normal text-slate-500">(optional)</span></label><input id="as-join" type="date" className={field} value={f.joining_date} onChange={(e) => setF({ ...f, joining_date: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label htmlFor="as-str" className={label}>Strengths</label><textarea id="as-str" rows={2} className={area} value={f.strengths} maxLength={1000} onChange={(e) => setF({ ...f, strengths: e.target.value })} /></div>
            <div><label htmlFor="as-con" className={label}>Concerns</label><textarea id="as-con" rows={2} className={area} value={f.concerns} maxLength={1000} onChange={(e) => setF({ ...f, concerns: e.target.value })} /></div>
          </div>
          <div><label htmlFor="as-notes" className={label}>Notes for the approver</label><textarea id="as-notes" rows={3} className={area} value={f.notes} maxLength={2000} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
          {err && <p role="alert" className="text-[13px] font-bold text-rose-600">{err}</p>}
          <div className="flex justify-end gap-2">
            {prev && <Btn onClick={() => setOpen(false)} disabled={busy === 'assess'}>Cancel</Btn>}
            <Btn primary onClick={submit} disabled={busy === 'assess'}>{busy === 'assess' && <Loader2 size={15} className="animate-spin" />} Send for approval</Btn>
          </div>
          <p className="text-[12px] text-slate-500">A Manager or an Admin approves it. Hiring a Manager or HR needs an Admin.</p>
        </div>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ approval */
function Approval({ c, run, busy }) {
  const [job, setJob] = useState(c.proposed_job || '');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { setJob(c.proposed_job || ''); }, [c.proposed_job]);
  if (!['WAITING', 'APPROVED', 'HIRING', 'HIRED', 'REJECTED'].includes(c.status) || (!c.decision && c.status !== 'WAITING')) return null;

  if (c.status !== 'WAITING') {
    const yes = c.status !== 'REJECTED';
    return (
      <Section icon={ShieldCheck} title="Approval">
        <p className={`flex items-center gap-2 text-[14px] font-bold ${yes ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
          {yes ? <CheckCircle2 size={17} /> : <XCircle size={17} />} {yes ? `Approved as ${jobLabel(c.approved_job)}` : 'Rejected'} by {c.decision.by}
        </p>
        {c.decision.note && <p className="mt-1 text-[14px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{c.decision.note}</p>}
        {!yes && c.can_run && <p className="mt-2 text-[12.5px] text-slate-500">You can schedule another interview and send a new assessment, or close the card as not selected.</p>}
      </Section>
    );
  }
  if (!c.can_decide) {
    return (
      <Section icon={ShieldCheck} title="Approval">
        <p className="text-[14px] text-amber-800 dark:text-amber-200 font-bold flex items-center gap-2"><Clock size={16} /> Waiting for {c.needs_admin ? 'an Admin' : 'a Manager or an Admin'} to approve.</p>
      </Section>
    );
  }
  const decide = (decision) => {
    if (decision === 'REJECT' && note.trim().length < 3) { setErr('Write why it is rejected'); return; }
    setErr('');
    run('decide', 'decideHiring', { id: c.id, decision, job, note });
  };
  return (
    <Section icon={ShieldCheck} title="Your approval">
      <p className="text-[13px] text-slate-600 dark:text-slate-300 mb-2">Read the assessment above, then approve or reject. You can change the job before approving.</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-3" role="radiogroup" aria-label="Approve as">
        {JOB_LIST.map((j) => (
          <button key={j.id} type="button" role="radio" aria-checked={job === j.id} onClick={() => setJob(j.id)}
            className={`h-10 rounded-lg text-[14px] font-bold cursor-pointer border ${job === j.id ? 'bg-sky-50 border-[#2563c9] ring-2 ring-[#2563c9]/25 text-slate-900 dark:bg-sky-950/40 dark:text-white' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'}`}>{j.label}</button>
        ))}
      </div>
      <label htmlFor="ap-note" className={label}>Note <span className="font-normal text-slate-500">(needed when rejecting)</span></label>
      <textarea id="ap-note" rows={2} className={area} value={note} maxLength={1000} onChange={(e) => { setNote(e.target.value); setErr(''); }} />
      {err && <p role="alert" className="mt-1 text-[13px] font-bold text-rose-600">{err}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <Btn danger onClick={() => decide('REJECT')} disabled={!!busy}><XCircle size={15} /> Reject</Btn>
        <Btn primary onClick={() => decide('APPROVE')} disabled={!!busy || !job}>{busy === 'decide' ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Approve as {jobLabel(job)}</Btn>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ the new login */
function Login({ c, run, busy }) {
  const [username, setUsername] = useState(() => suggestUsername(c.name));
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  if (c.status === 'HIRED') {
    return (
      <Section icon={UserPlus} title="Login">
        <p className="text-[14px] text-slate-800 dark:text-slate-100 flex items-center gap-2"><CheckCircle2 size={17} className="text-emerald-600" />
          Hired as <b>{jobLabel(c.approved_job)}</b>{c.hired ? <> · login <b className="font-mono">@{c.hired.username}</b></> : null}
        </p>
        <p className="mt-1 text-[12.5px] text-slate-500">The person signs in with this username and the password you set. Their details are in Users.</p>
      </Section>
    );
  }
  if (!['APPROVED', 'HIRING'].includes(c.status)) return null;
  if (!c.can_run) return <Section icon={UserPlus} title="Login"><p className="text-[14px] text-slate-600 dark:text-slate-300">Approved. HR now creates the login.</p></Section>;
  const create = () => {
    const u = username.trim().toUpperCase();
    if (!/^[A-Z0-9_.]{3,30}$/.test(u)) { setErr('Username: 3–30 letters or numbers, no spaces'); return; }
    if (password.length < 6) { setErr('Password: at least 6 characters'); return; }
    setErr('');
    run('hire', 'hireFromCard', { id: c.id, username: u, password });
  };
  return (
    <Section icon={UserPlus} title={`Create the login · ${jobLabel(c.approved_job)}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label htmlFor="hl-user" className={label}>Username</label>
          <input id="hl-user" className={`${field} uppercase font-mono`} value={username} maxLength={30} autoComplete="off" onChange={(e) => { setUsername(e.target.value.replace(/\s/g, '')); setErr(''); }} />
        </div>
        <div><label htmlFor="hl-pass" className={label}>Password</label>
          <div className="relative">
            <input id="hl-pass" type={show ? 'text' : 'password'} className={`${field} pr-10`} value={password} autoComplete="new-password" onChange={(e) => { setPassword(e.target.value); setErr(''); }} placeholder="At least 6 characters" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-1 top-1 w-8 h-8 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer">{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          </div>
        </div>
      </div>
      <p className="mt-2 text-[12.5px] text-slate-500">Email {c.email} and phone {c.phone} go on the account. Give the person the username and password.</p>
      {err && <p role="alert" className="mt-1 text-[13px] font-bold text-rose-600">{err}</p>}
      <div className="mt-3 flex justify-end">
        <Btn primary onClick={create} disabled={!!busy}>{busy === 'hire' ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Create login and hire</Btn>
      </div>
    </Section>
  );
}
