import React, { useMemo, useState } from 'react';
import {
  Loader2, Play, CheckCircle2, AlertTriangle, Copy, RotateCcw, Upload, FileText, ClipboardPaste, ArrowRight, Check, X,
} from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Resume Check: 3 steps with Claude, for one resume and one job.
 *   1 Recruiter review  score in 4 parts, missing keywords, red flags, what to keep, questions for the candidate
 *   2 Rewrite           summary, bullets (Google XYZ) and skills, true facts only; unknown numbers stay as [placeholders]
 *   3 Final check       a fresh read as an ATS and a busy hiring manager, the score again, last fixes
 * The answers to the step 1 questions (optional) go into the rewrite, so the numbers are real.
 */
const STEPS = [
  { n: 1, title: 'Recruiter review', text: 'Score, missing keywords and red flags' },
  { n: 2, title: 'Rewrite', text: 'Stronger summary, bullets and skills' },
  { n: 3, title: 'Final check', text: 'ATS read and 6-second scan' },
];
const PARTS = [['keywords', 'Keywords'], ['impact', 'Impact'], ['relevance', 'Relevance'], ['clarity', 'Clarity']];

const input = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-[14px] text-slate-800 dark:text-slate-100 outline-none focus:border-brand-500';
const btn = 'h-10 px-4 rounded-xl text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const mainBtn = `${btn} bg-brand-600 text-white hover:bg-brand-700`;
const softBtn = `${btn} border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5`;
const box = 'rounded-2xl border border-slate-200 dark:border-slate-700 p-4';
const h3 = 'text-[14px] font-black text-slate-900 dark:text-white';

const tone = (total) => (total >= 75 ? 'text-emerald-600' : total >= 55 ? 'text-amber-600' : 'text-rose-600');
const readFile = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

/** Text with each [placeholder] marked, so the recruiter sees what still needs a real number. */
const Marked = ({ text }) => String(text || '').split(/(\[[^\]]+\])/g).map((p, i) => (/^\[[^\]]+\]$/.test(p)
  ? <mark key={i} className="rounded px-0.5 bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">{p}</mark>
  : <React.Fragment key={i}>{p}</React.Fragment>));

const List = ({ title, items, icon: Icon, color }) => (items?.length ? (
  <div className={box}>
    <p className={h3}>{title}</p>
    <ul className="mt-2 space-y-1.5">
      {items.map((x, i) => (
        <li key={i} className="flex gap-2 text-[14px] text-slate-700 dark:text-slate-300">
          {Icon && <Icon size={16} className={`mt-0.5 shrink-0 ${color}`} aria-hidden="true" />}<span><Marked text={x} /></span>
        </li>
      ))}
    </ul>
  </div>
) : null);

function Score({ score, before, label }) {
  if (!score) return null;
  return (
    <div className={box}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
          <p className={`text-[34px] leading-none font-black ${tone(score.total)}`}>
            {score.total}<span className="text-[16px] text-slate-400">/100</span>
          </p>
        </div>
        {before && (
          <p className="text-[13px] font-bold text-slate-500">
            was <span className={tone(before.total)}>{before.total}</span>
            <span className={score.total >= before.total ? 'text-emerald-600' : 'text-rose-600'}> ({score.total >= before.total ? '+' : ''}{score.total - before.total})</span>
          </p>
        )}
      </div>
      <div className="mt-3 space-y-2">
        {PARTS.map(([k, name]) => (
          <div key={k} className="grid grid-cols-[84px_1fr_42px] items-center gap-2 text-[13px]">
            <span className="font-bold text-slate-600 dark:text-slate-300">{name}</span>
            <span className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" role="img" aria-label={`${name} ${score[k]} of 25`}>
              <span className="block h-full rounded-full bg-brand-600" style={{ width: `${(score[k] / 25) * 100}%` }} />
            </span>
            <span className="text-right font-bold text-slate-700 dark:text-slate-200">{score[k]}/25</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-slate-500">An AI estimate to compare versions, not a real ATS result.</p>
    </div>
  );
}

function Step1({ r }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="space-y-3">
        <Score score={r.score} label="Match score" />
        <div className={box}><p className={h3}>Verdict</p><p className="mt-1 text-[14px] text-slate-700 dark:text-slate-300">{r.verdict}</p></div>
        <List title="Keep these" items={r.strengths} icon={CheckCircle2} color="text-emerald-600" />
      </div>
      <div className="space-y-3">
        {!!r.missing_keywords?.length && (
          <div className={box}>
            <p className={h3}>Missing keywords</p>
            <ul className="mt-2 space-y-2">
              {r.missing_keywords.map((k, i) => (
                <li key={i} className="text-[14px]">
                  <span className="font-bold text-slate-800 dark:text-slate-100">{k.keyword}</span>
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${k.importance === 'must' ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{k.importance === 'must' ? 'Must have' : 'Nice to have'}</span>
                  <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${k.evidence === 'none' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                    {k.evidence === 'has_it' ? 'Has it' : k.evidence === 'partial' ? 'Partly' : 'No evidence: a real gap'}
                  </span>
                  <p className="text-[13px] text-slate-500">{k.where}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!!r.red_flags?.length && (
          <div className={box}>
            <p className={h3}>Red flags</p>
            <ul className="mt-2 space-y-2.5">
              {r.red_flags.map((f, i) => (
                <li key={i} className="flex gap-2 text-[14px]">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>
                    <span className="font-bold text-slate-800 dark:text-slate-100">{f.issue}</span>
                    <span className="text-slate-500"> ({f.where})</span>
                    <span className="block text-slate-600 dark:text-slate-400">{f.why}</span>
                    <span className="block text-emerald-700 dark:text-emerald-400">Fix: {f.fix}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function Step2({ r }) {
  return (
    <div className="space-y-3">
      <div className={box}><p className={h3}>Summary</p><p className="mt-1 text-[14px] text-slate-700 dark:text-slate-300"><Marked text={r.summary} /></p></div>
      {(r.roles || []).map((role, i) => (
        <div key={i} className={box}>
          <p className={h3}>{role.title}{role.company ? ` – ${role.company}` : ''} <span className="font-bold text-slate-500">{role.dates}</span></p>
          <ul className="mt-2 space-y-2.5">
            {(role.bullets || []).map((b, j) => (
              <li key={j} className="text-[14px]">
                {b.before && <p className="text-slate-400 line-through decoration-slate-300">{b.before}</p>}
                <p className="text-slate-800 dark:text-slate-100"><Marked text={b.after} /></p>
                {!!b.keywords_added?.length && <p className="text-[12px] font-bold text-brand-700 dark:text-brand-300">Added: {b.keywords_added.join(', ')}</p>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className={box}><p className={h3}>Skills</p><p className="mt-1 text-[14px] text-slate-700 dark:text-slate-300">{r.skills}</p></div>
      <List title="Check before sending" items={r.notes} icon={AlertTriangle} color="text-amber-600" />
    </div>
  );
}

function Step3({ r, before }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="space-y-3">
        <Score score={r.score} before={before} label="Score after the rewrite" />
        <div className={box}>
          <p className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-black ${r.ready ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'}`}>
            {r.ready ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
            {r.ready ? 'Ready to send once the [placeholders] are filled' : 'Needs more work'}
          </p>
          <p className="mt-2 text-[14px] text-slate-700 dark:text-slate-300">{r.verdict}</p>
        </div>
        {!!r.keyword_coverage?.length && (
          <div className={box}>
            <p className={h3}>Keywords an ATS would find</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {r.keyword_coverage.map((k, i) => (
                <span key={i} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold ${k.found ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'}`}>
                  {k.found ? <Check size={12} aria-hidden="true" /> : <X size={12} aria-hidden="true" />}{k.keyword}<span className="sr-only">{k.found ? ' found' : ' missing'}</span>
                </span>
              ))}
            </div>
          </div>
        )}
        <List title="Could confuse an ATS" items={r.parse_risks} icon={AlertTriangle} color="text-amber-600" />
      </div>
      <div className="space-y-3">
        <List title="Noticed in the first 6 seconds" items={r.noticed} icon={CheckCircle2} color="text-emerald-600" />
        <List title="Skipped" items={r.skipped} icon={AlertTriangle} color="text-rose-600" />
        {!!r.fixes?.length && (
          <div className={box}>
            <p className={h3}>Last fixes</p>
            <ul className="mt-2 space-y-3">
              {r.fixes.map((f, i) => (
                <li key={i} className="text-[14px]">
                  <p className="font-bold text-slate-800 dark:text-slate-100">{f.section}</p>
                  <p className="text-slate-500">{f.problem}</p>
                  <p className="mt-1 rounded-lg bg-slate-50 dark:bg-white/5 px-2.5 py-1.5 text-slate-800 dark:text-slate-100"><Marked text={f.rewrite} /></p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** The improved parts as plain text, to paste into the resume. */
const improvedText = (s2, s3) => [
  'SUMMARY', s2.summary, '',
  'EXPERIENCE', ...(s2.roles || []).flatMap((r) => [`${r.title}${r.company ? ` – ${r.company}` : ''}${r.dates ? ` | ${r.dates}` : ''}`, ...(r.bullets || []).map((b) => `• ${b.after}`), '']),
  'SKILLS', s2.skills,
  ...(s3?.fixes?.length ? ['', 'LAST FIXES (step 3)', ...s3.fixes.flatMap((f) => [`${f.section}:`, f.rewrite, ''])] : []),
].join('\n');

export default function ResumeCheck({ cvs }) {
  const toast = useToast();
  const [source, setSource] = useState('saved');
  const [cvId, setCvId] = useState('');
  const [file, setFile] = useState(null);
  const [pasted, setPasted] = useState('');
  const [job, setJob] = useState({ title: '', company: '', description: '' });
  const [facts, setFacts] = useState('');
  const [results, setResults] = useState({});
  const [cost, setCost] = useState(0);
  const [busy, setBusy] = useState(0);
  const [open, setOpen] = useState(1);

  const resume = useMemo(() => (source === 'saved' ? (cvId ? { cv_id: cvId } : null)
    : source === 'file' ? (file ? { file } : null)
      : (pasted.trim().length >= 200 ? { resume_text: pasted } : null)), [source, cvId, file, pasted]);
  const ready = !!resume && job.description.trim().length >= 100;
  const done = (n) => !!results[n];

  const reset = () => { setResults({}); setCost(0); setFacts(''); setOpen(1); };

  const run = async (step) => {
    if (!ready || busy) return;
    setBusy(step);
    const r = await api('resumeCheck', { step, ...resume, job, step1: results[1], step2: results[2], facts });
    setBusy(0);
    if (r?.error !== 'False') { toast.error(r?.message || 'The check failed'); return; }
    // a new step 1 or 2 makes the later steps out of date
    setResults((old) => ({ ...Object.fromEntries(Object.entries(old).filter(([k]) => Number(k) < step)), [step]: r.data.result }));
    setCost((c) => c + (r.data.cost_usd || 0));
    setOpen(step);
  };

  const pickFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!/\.(pdf|docx|txt)$/i.test(f.name)) { toast.error('Upload a PDF, Word (.docx) or text file'); return; }
    if (f.size > 10 * 1024 * 1024) { toast.error('The file is larger than 10 MB'); return; }
    setFile({ name: f.name, data_url: await readFile(f) });
    reset();
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(improvedText(results[2], results[3])); toast.success('Improved text copied'); }
    catch { toast.error('Could not copy'); }
  };

  const SOURCES = [['saved', 'Saved CV', FileText], ['file', 'Upload', Upload], ['paste', 'Paste text', ClipboardPaste]];

  return (
    <div className="mt-4 space-y-4">
      {/* what to check */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <p className={h3}>1. The resume</p>
          <div className="flex gap-1.5" role="tablist" aria-label="Where the resume comes from">
            {SOURCES.map(([id, label, Icon]) => (
              <button key={id} type="button" role="tab" aria-selected={source === id} onClick={() => { setSource(id); reset(); }}
                className={`${btn} h-9 px-3 text-[13px] ${source === id ? 'bg-brand-600 text-white' : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                <Icon size={15} aria-hidden="true" />{label}
              </button>
            ))}
          </div>
          {source === 'saved' && (
            <select className={input} value={cvId} onChange={(e) => { setCvId(e.target.value); reset(); }} aria-label="Pick a saved CV">
              <option value="">{cvs?.length ? 'Pick a CV from Auto Apply…' : 'No saved CVs yet'}</option>
              {(cvs || []).map((c) => <option key={c.id} value={c.id}>{c.name || c.file_name}{c.headline ? ` – ${c.headline}` : ''}</option>)}
            </select>
          )}
          {source === 'file' && (
            <label className={`${softBtn} w-full`}>
              <Upload size={16} aria-hidden="true" />{file ? file.name : 'Choose a PDF, Word (.docx) or text file'}
              <input type="file" accept=".pdf,.docx,.txt" className="sr-only" onChange={pickFile} />
            </label>
          )}
          {source === 'paste' && (
            <textarea className={`${input} h-40`} value={pasted} onChange={(e) => { setPasted(e.target.value); if (done(1)) reset(); }}
              placeholder="Paste the whole resume text here" aria-label="Resume text" />
          )}
        </div>
        <div className="space-y-2">
          <p className={h3}>2. The job</p>
          <div className="grid grid-cols-2 gap-2">
            <input className={input} value={job.title} onChange={(e) => setJob({ ...job, title: e.target.value })} placeholder="Job title" aria-label="Job title" />
            <input className={input} value={job.company} onChange={(e) => setJob({ ...job, company: e.target.value })} placeholder="Company" aria-label="Company" />
          </div>
          <textarea className={`${input} h-32`} value={job.description} onChange={(e) => setJob({ ...job, description: e.target.value })}
            placeholder="Paste the full job description" aria-label="Job description" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={mainBtn} disabled={!ready || !!busy} onClick={() => run(1)}>
          {busy === 1 ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {done(1) ? 'Run the review again' : 'Start the check'}
        </button>
        {done(1) && <button type="button" className={softBtn} onClick={reset} disabled={!!busy}><RotateCcw size={15} aria-hidden="true" /> Start over</button>}
        {!ready && <p className="text-[13px] text-slate-500">Pick a resume and paste the job description to start.</p>}
        {cost > 0 && <p className="ml-auto text-[12px] font-bold text-slate-500">AI cost so far: ${cost.toFixed(3)}</p>}
      </div>

      {/* the 3 steps */}
      <ol className="grid gap-2 sm:grid-cols-3" aria-label="Steps">
        {STEPS.map((s) => {
          const can = s.n === 1 || done(s.n - 1);
          return (
            <li key={s.n}>
              <button type="button" disabled={!done(s.n)} onClick={() => setOpen(s.n)} aria-current={open === s.n ? 'step' : undefined}
                className={`w-full text-left rounded-2xl border p-3 transition ${open === s.n && done(s.n) ? 'border-brand-600 ring-2 ring-brand-600/20' : 'border-slate-200 dark:border-slate-700'} ${done(s.n) ? 'cursor-pointer' : 'cursor-default'} ${can ? '' : 'opacity-60'}`}>
                <span className="flex items-center gap-2">
                  <span className={`w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-black ${done(s.n) ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                    {busy === s.n ? <Loader2 size={14} className="animate-spin" aria-label="Working" /> : done(s.n) ? <Check size={14} aria-label="Done" /> : s.n}
                  </span>
                  <span className="text-[14px] font-black text-slate-900 dark:text-white">{s.title}</span>
                </span>
                <span className="mt-1 block text-[12px] text-slate-500">{s.text}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div aria-live="polite">
        {busy > 0 && (
          <p className="flex items-center gap-2 text-[14px] text-slate-600 dark:text-slate-300">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            Step {busy}: {STEPS[busy - 1].title.toLowerCase()}… this can take a minute.
          </p>
        )}
      </div>

      {open === 1 && results[1] && (
        <section className="space-y-3" aria-label="Step 1 results">
          <Step1 r={results[1]} />
          <div className={box}>
            <p className={h3}>Answers from the candidate (optional, but makes the rewrite much better)</p>
            {!!results[1].questions?.length && (
              <ol className="mt-2 list-decimal pl-5 space-y-1 text-[14px] text-slate-700 dark:text-slate-300">
                {results[1].questions.map((q, i) => <li key={i}>{q}</li>)}
              </ol>
            )}
            <textarea className={`${input} mt-2 h-28`} value={facts} onChange={(e) => setFacts(e.target.value)}
              placeholder="Real numbers and facts, e.g. 1. Cut load time from 4s to 1.2s  2. Team of 6 …" aria-label="Answers from the candidate" />
            <button type="button" className={`${mainBtn} mt-3`} disabled={!!busy} onClick={() => run(2)}>
              {busy === 2 ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
              {done(2) ? 'Rewrite again' : 'Next: rewrite'}
            </button>
          </div>
        </section>
      )}

      {open === 2 && results[2] && (
        <section className="space-y-3" aria-label="Step 2 results">
          <p className="text-[13px] text-slate-500">Highlighted <mark className="rounded px-0.5 bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">[placeholders]</mark> need a real number from the candidate before sending.</p>
          <Step2 r={results[2]} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={mainBtn} disabled={!!busy} onClick={() => run(3)}>
              {busy === 3 ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
              {done(3) ? 'Check again' : 'Next: final check'}
            </button>
            <button type="button" className={softBtn} onClick={copy}><Copy size={15} aria-hidden="true" /> Copy improved text</button>
          </div>
        </section>
      )}

      {open === 3 && results[3] && (
        <section className="space-y-3" aria-label="Step 3 results">
          <Step3 r={results[3]} before={results[1]?.score} />
          <button type="button" className={softBtn} onClick={copy}><Copy size={15} aria-hidden="true" /> Copy improved text with the last fixes</button>
        </section>
      )}
    </div>
  );
}
