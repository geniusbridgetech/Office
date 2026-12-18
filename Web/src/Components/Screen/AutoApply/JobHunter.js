import React, { useEffect, useState } from 'react';
import { Bot, Loader2, Star, X, Copy, Check, FileText, MessageSquare, Send, AlertTriangle, ThumbsUp, Ban, Sparkles } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { getCurrentUserType } from '../../Utils/roles';
import AiSettings from '../Applications/AiSettings';
import { useToast } from '../../context/ToastContext';

/**
 * AI Job Hunter, inside "Find jobs in the US":
 *   1 Rate     Claude rates the jobs shown out of 5 for this CV (experience, salary, preferences). Below 4: skip it.
 *   2 Prepare  for a job worth applying to: tailored resume, application answers, recruiter LinkedIn note and email.
 *   3 Review   nothing is sent or submitted. A person reads it, applies and sends it, then marks it applied.
 */
const PREFS = 'jobHunterPrefs';
const readPrefs = (cvId) => { try { return JSON.parse(localStorage.getItem(PREFS) || '{}')[cvId] || { salary: '', notes: '' }; } catch { return { salary: '', notes: '' }; } };
const savePrefs = (cvId, p) => { try { const all = JSON.parse(localStorage.getItem(PREFS) || '{}'); all[cvId] = p; localStorage.setItem(PREFS, JSON.stringify(all)); } catch { /* storage off */ } };
const jobOut = (j) => ({ id: j.id, title: j.title, company: j.company, location: j.location, url: j.url, salary: j.salary, about: j.about });
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** The Job Hunter state for one CV: the saved ratings, keyed by job id and by url. */
export function useJobHunt(cv) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ pass: 4, batch: 10, ai: true });
  const [prefs, setPrefs] = useState(() => readPrefs(cv.id));
  const load = () => api('jobHuntList', { cv_id: cv.id }).then((r) => { if (r?.error === 'False') { setRows(r.data.rows); setMeta({ pass: r.data.pass, batch: r.data.batch, ai: r.data.ai }); } });
  useEffect(() => { setRows([]); setPrefs(readPrefs(cv.id)); load(); }, [cv.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const find = (job) => rows.find((r) => r.job_id === job.id) || rows.find((r) => r.url && r.url === job.url) || null;
  const merge = (list) => setRows((old) => {
    const out = [...old];
    for (const n of list) {
      const i = out.findIndex((r) => r.job_key === n.job_key);
      if (i >= 0) out[i] = { ...out[i], ...n }; else out.push(n);
    }
    return out;
  });
  const setP = (p) => { setPrefs(p); savePrefs(cv.id, p); };
  return { rows, meta, prefs, setPrefs: setP, find, merge, reload: load };
}

/** The bar above the job list: preferences, "Rate with AI" and the 4+ filter. */
export function HunterBar({ cv, hunt, jobs, onlyWorth, setOnlyWorth }) {
  const toast = useToast();
  const isAdmin = getCurrentUserType() === 1;
  const [aiOpen, setAiOpen] = useState(false);
  const [busy, setBusy] = useState(null); // { done, total }
  const [count, setCount] = useState(20);
  const [edit, setEdit] = useState(false);
  const todo = jobs.filter((j) => !hunt.find(j)?.rating).slice(0, count);
  const rated = jobs.filter((j) => hunt.find(j)?.rating);
  const worth = rated.filter((j) => hunt.find(j)?.worth);

  const rate = async () => {
    if (!todo.length) { toast.success('Every job shown is already rated'); return; }
    const total = todo.length;
    let done = 0, cost = 0, good = 0;
    setBusy({ done, total });
    for (let i = 0; i < todo.length; i += hunt.meta.batch) {
      const part = todo.slice(i, i + hunt.meta.batch);
      const r = await api('jobHuntRate', { cv_id: cv.id, prefs: hunt.prefs, jobs: part.map(jobOut) });
      if (r?.error !== 'False') { toast.error(r?.message || 'Could not rate the jobs'); break; }
      hunt.merge(r.data.rows.map((x) => ({ ...x, url: part.find((j) => j.id === x.job_id)?.url, status: x.worth ? 'rated' : 'skipped' })));
      done += part.length; cost += r.data.cost_usd || 0; good += r.data.rows.filter((x) => x.worth).length;
      setBusy({ done, total });
    }
    setBusy(null);
    if (done) toast.success(`${done} rated · ${good} worth applying to · about $${cost.toFixed(2)} of AI`);
  };

  return (
    <div className="rounded-2xl border border-violet-200 dark:border-violet-500/30 bg-violet-50/60 dark:bg-violet-500/[0.07] p-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-9 h-9 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0"><Bot size={18} /></span>
        <div className="flex-1 min-w-[220px]">
          <p className="text-[14px] font-black text-slate-900 dark:text-white">AI Job Hunter</p>
          <p className="text-[12.5px] text-slate-600 dark:text-slate-300">
            {rated.length ? `${rated.length} rated · ${worth.length} worth applying to (${hunt.meta.pass}+ out of 5)` : `Claude rates each job out of 5 for this CV. Below ${hunt.meta.pass}, skip it.`}
            {' · '}<button type="button" onClick={() => setEdit((e) => !e)} className="font-bold text-violet-700 dark:text-violet-300 underline cursor-pointer">
              {hunt.prefs.salary || hunt.prefs.notes ? 'Preferences set' : 'Add salary goal and preferences'}
            </button>
          </p>
        </div>
        {rated.length > 0 && (
          <label className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer">
            <input type="checkbox" checked={onlyWorth} onChange={(e) => setOnlyWorth(e.target.checked)} className="w-4 h-4 accent-[#7c3aed]" /> Only {hunt.meta.pass}+ jobs
          </label>
        )}
        <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={!!busy} aria-label="How many jobs to rate"
          className="h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
          {[10, 20, 30, 50].map((n) => <option key={n} value={n}>Next {n}</option>)}
        </select>
        <button type="button" onClick={rate} disabled={!!busy || !hunt.meta.ai} title={hunt.meta.ai ? '' : 'The Admin turns AI on in Applications → AI (Paid)'}
          className="h-9 px-4 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-2 cursor-pointer disabled:opacity-60">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Star size={15} />} {busy ? `Rating ${busy.done} of ${busy.total}…` : `Rate ${todo.length || ''} with AI`}
        </button>
      </div>
      {!hunt.meta.ai && (
        <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-300">
          AI is not set up yet.{' '}
          {isAdmin
            ? <button type="button" onClick={() => setAiOpen(true)} className="font-bold underline cursor-pointer">Open AI settings to add the API key</button>
            : 'The Admin can add the API key in Applications → AI (Paid).'}
        </p>
      )}
      {aiOpen && (
        <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) { setAiOpen(false); hunt.reload(); } }}>
          <div role="dialog" aria-modal="true" aria-label="AI settings" className="w-full max-w-[720px] max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 shadow-2xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <h2 className="flex-1 text-[17px] font-black text-slate-900 dark:text-white">AI settings</h2>
              <button type="button" onClick={() => { setAiOpen(false); hunt.reload(); }} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
            </div>
            <AiSettings />
          </div>
        </div>
      )}
      {edit && (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-2">
          <input value={hunt.prefs.salary} onChange={(e) => hunt.setPrefs({ ...hunt.prefs, salary: e.target.value.slice(0, 120) })} placeholder="Salary goal, e.g. $120K/yr"
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px]" />
          <input value={hunt.prefs.notes} onChange={(e) => hunt.setPrefs({ ...hunt.prefs, notes: e.target.value.slice(0, 1500) })} placeholder="Other preferences, e.g. fintech, remote first, no start-ups under 50 people"
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px]" />
        </div>
      )}
    </div>
  );
}

/** The AI rating shown inside a job card. */
export function HuntStrip({ row, pass, onPrepare, onOpen, busy }) {
  if (!row?.rating) return null;
  const r = row.rating;
  const good = row.score >= pass;
  return (
    <div className={`mt-3 rounded-xl border p-3 ${good ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10' : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-white/5'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`px-2 py-0.5 rounded-md text-[12px] font-black inline-flex items-center gap-1 ${good ? 'bg-emerald-600 text-white' : 'bg-slate-300 text-slate-800 dark:bg-slate-600 dark:text-white'}`}>
          <Star size={12} className="fill-current" /> {fmt(row.score)} / 5
        </span>
        <span className={`text-[12.5px] font-bold ${good ? 'text-emerald-800 dark:text-emerald-300' : 'text-slate-600 dark:text-slate-300'}`}>
          {row.status === 'applied' ? 'Applied' : good ? 'Worth applying' : 'AI says skip this one'}
        </span>
        <span className="text-[11.5px] text-slate-500">Experience {fmt(r.experience)} · Salary {fmt(r.salary)} · Preferences {fmt(r.preferences)}</span>
        <span className="flex-1" />
        {row.pack
          ? <button type="button" onClick={onOpen} className="h-8 px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[12.5px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"><FileText size={14} /> View application</button>
          : (good || row.status === 'rated') && (
            <button type="button" onClick={onPrepare} disabled={busy} className="h-8 px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[12.5px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? 'Preparing…' : 'Prepare application'}
            </button>
          )}
      </div>
      <p className="mt-1.5 text-[12.5px] text-slate-700 dark:text-slate-200">{r.why}</p>
      {(r.gaps?.length > 0 || r.strengths?.length > 0) && (
        <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5">
          {r.strengths?.map((s, i) => <span key={`s${i}`} className="text-[12px] text-emerald-800 dark:text-emerald-300 inline-flex gap-1.5"><ThumbsUp size={12} className="mt-0.5 shrink-0" />{s}</span>)}
          {r.gaps?.map((s, i) => <span key={`g${i}`} className="text-[12px] text-amber-800 dark:text-amber-300 inline-flex gap-1.5"><AlertTriangle size={12} className="mt-0.5 shrink-0" />{s}</span>)}
        </div>
      )}
    </div>
  );
}

function CopyBtn({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}
      className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[12px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 whitespace-nowrap hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
      {done ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />} {done ? 'Copied' : label}
    </button>
  );
}

const resumeText = (r) => [
  'SUMMARY', r.summary, '',
  'EXPERIENCE',
  ...(r.roles || []).flatMap((x) => [`${x.title} | ${x.company} | ${x.dates}`, ...(x.bullets || []).map((b) => `• ${b}`), '']),
  'SKILLS', r.skills,
].join('\n');

/** The prepared application, for a person to review. Nothing here sends or submits anything. */
export function PackModal({ cv, job, row, onClose, onStatus, onApply }) {
  const toast = useToast();
  const [tab, setTab] = useState('resume');
  const p = row.pack;
  useEffect(() => { const esc = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);
  const tabs =[['resume', 'Tailored resume', FileText], ['answers', 'Application answers', MessageSquare], ['recruiter', 'Recruiter messages', Send]];
  const mark = async (status) => {
    const r = await api('jobHuntStatus', { cv_id: cv.id, job_key: row.job_key, status });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    onStatus(status); toast.success(r.message);
  };
  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Prepared application" className="w-full max-w-[760px] max-h-[90vh] rounded-2xl bg-white dark:bg-slate-900 shadow-2xl flex flex-col">
        <div className="p-5 pb-3 flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0"><Bot size={20} /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-black text-slate-900 dark:text-white truncate">{job.title}</h2>
            <p className="text-[13px] text-slate-500 truncate">{job.company} · rated {fmt(row.score ?? 0)} / 5 · nothing is sent until you send it</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
        </div>
        <div className="px-5 flex gap-1 border-b border-slate-100 dark:border-slate-800 overflow-x-auto">
          {tabs.map(([id, label, Icon]) => (
            <button key={id} type="button" onClick={() => setTab(id)}
              className={`h-10 px-3 -mb-px border-b-2 text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${tab === id ? 'border-violet-600 text-violet-700 dark:text-violet-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {p.notes?.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 p-3">
              <p className="text-[12.5px] font-black text-amber-800 dark:text-amber-300 mb-1">Check before sending</p>
              {p.notes.map((n, i) => <p key={i} className="text-[12.5px] text-amber-900 dark:text-amber-200">• {n}</p>)}
            </div>
          )}
          {tab === 'resume' && (
            <>
              <div className="flex justify-end"><CopyBtn text={resumeText(p.resume)} label="Copy resume" /></div>
              <section>
                <p className="text-[12px] font-black uppercase tracking-wide text-slate-400">Summary</p>
                <p className="mt-1 text-[13.5px] text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{p.resume.summary}</p>
              </section>
              {(p.resume.roles || []).map((x, i) => (
                <section key={i}>
                  <p className="text-[14px] font-black text-slate-900 dark:text-white">{x.title}</p>
                  <p className="text-[12.5px] text-slate-500">{x.company} · {x.dates}</p>
                  <ul className="mt-1 space-y-1">{(x.bullets || []).map((b, k) => <li key={k} className="text-[13px] text-slate-700 dark:text-slate-200 pl-3 -indent-3">• {b}</li>)}</ul>
                </section>
              ))}
              <section>
                <p className="text-[12px] font-black uppercase tracking-wide text-slate-400">Skills</p>
                <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-200">{p.resume.skills}</p>
              </section>
            </>
          )}
          {tab === 'answers' && (p.answers || []).map((a, i) => (
            <section key={i} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
              <div className="flex items-start gap-2">
                <p className="flex-1 text-[13.5px] font-black text-slate-900 dark:text-white">{a.question}</p>
                <CopyBtn text={a.answer} />
              </div>
              <p className="mt-1.5 text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{a.answer}</p>
            </section>
          ))}
          {tab === 'answers' && <p className="text-[12px] text-slate-500">Work authorization, visa, salary and self-identification questions are never answered by AI: the candidate answers those.</p>}
          {tab === 'recruiter' && (
            <>
              <section className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex items-center gap-2"><p className="flex-1 text-[13.5px] font-black text-slate-900 dark:text-white">LinkedIn note <span className="font-normal text-slate-400">({p.recruiter.linkedin_note.length} / 300)</span></p><CopyBtn text={p.recruiter.linkedin_note} /></div>
                <p className="mt-1.5 text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{p.recruiter.linkedin_note}</p>
              </section>
              <section className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex items-center gap-2"><p className="flex-1 text-[13.5px] font-black text-slate-900 dark:text-white">Email</p><CopyBtn text={`Subject: ${p.recruiter.email_subject}\n\n${p.recruiter.email_body}`} /></div>
                <p className="mt-1.5 text-[13px] font-bold text-slate-800 dark:text-slate-100">Subject: {p.recruiter.email_subject}</p>
                <p className="mt-1 text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{p.recruiter.email_body}</p>
              </section>
            </>
          )}
        </div>
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          {row.status === 'applied'
            ? <span className="text-[13px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"><Check size={15} /> Marked as applied</span>
            : <button type="button" onClick={() => mark('skipped')} className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[13px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"><Ban size={14} /> Skip this job</button>}
          <span className="flex-1" />
          {row.status !== 'applied' && <button type="button" onClick={() => mark('applied')} className="h-9 px-3 rounded-lg border border-emerald-300 text-emerald-700 dark:text-emerald-300 text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"><Check size={14} /> Mark as applied</button>}
          <button type="button" onClick={onApply} className="h-9 px-4 rounded-full bg-emerald-400 hover:bg-emerald-500 text-slate-900 text-[13px] font-black whitespace-nowrap cursor-pointer">OPEN JOB TO APPLY</button>
        </div>
      </div>
    </div>
  );
}

/** Prepare one job's application (the server keeps it, so it opens again later without another AI call). */
export async function prepareJob(cv, hunt, job) {
  const r = await api('jobHuntPrepare', { cv_id: cv.id, prefs: hunt.prefs, job: jobOut(job) });
  if (r?.error !== 'False') return { error: r?.message || 'Could not prepare the application' };
  const row = hunt.find(job);
  hunt.merge([{ ...(row || { job_id: job.id, url: job.url }), job_key: r.data.job_key, pack: r.data.pack, status: row?.status === 'applied' ? 'applied' : 'prepared' }]);
  return { pack: r.data.pack, message: r.message };
}
