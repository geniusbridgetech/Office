import React, { useEffect, useMemo, useState } from 'react';
import {
  FileUser, FilePlus2, Sparkles, Target, LayoutTemplate, Mail, FileDown, Gauge, Search, FileText, Loader2, ArrowRight, ClipboardCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import PageHero, { heroMainBtn, softCard } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import ResumeBuilder from './ResumeBuilder';
import ResumeCheck from './ResumeCheck';

/**
 * Resume: one place for everything about a candidate's resume (make one, improve it, fit it to a job…).
 * The list on the right is the same CVs uploaded in Auto Apply. The options are the first step;
 * each one is built out one by one.
 */
const OPTIONS = [
  { id: 'new', icon: FilePlus2, title: 'Make a new resume', text: 'Fill in a short form and get a clean, ATS-friendly resume.', tone: 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300' },
  { id: 'check', icon: ClipboardCheck, title: 'Resume check', text: '3 steps with AI: recruiter review, rewrite for the job, then a final ATS check.', tone: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300' },
  { id: 'improve', icon: Sparkles, title: 'Improve a resume', text: 'Rewrite weak lines, fix grammar and make each point show results.', tone: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-950/40 dark:text-fuchsia-300' },
  { id: 'tailor', icon: Target, title: 'Fit it to a job', text: 'Paste a job description and get a version that matches its skills.', tone: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300' },
  { id: 'score', icon: Gauge, title: 'Check the ATS score', text: 'See the score out of 100 and exactly what to fix.', tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' },
  { id: 'templates', icon: LayoutTemplate, title: 'Templates', text: 'Pick a design: classic, modern, compact or two columns.', tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' },
  { id: 'cover', icon: Mail, title: 'Cover letter', text: 'Write a cover letter from the resume and the job.', tone: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' },
  { id: 'export', icon: FileDown, title: 'Download as PDF or Word', text: 'Save the finished resume to send or upload.', tone: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' },
];

export default function ResumeMaker() {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState('new');

  useEffect(() => {
    let alive = true;
    api('autoApplyListCvs').then((r) => { if (alive) setList(r?.error === 'False' ? r.data.rows : []); });
    return () => { alive = false; };
  }, []);

  const shown = useMemo(() => (list || []).filter((c) => !q || `${c.name} ${c.headline} ${c.file_name}`.toLowerCase().includes(q.toLowerCase())), [list, q]);
  const option = OPTIONS.find((o) => o.id === picked);

  return (
    <div className="w-full space-y-4">
      <PageHero icon={FileUser} eyebrow="Candidates" title="Resume" text="Make, improve and fit a candidate's resume to a job, all in one place."
        actions={(
          <button type="button" className={heroMainBtn} onClick={() => setPicked('new')}>
            <FilePlus2 size={18} /> New resume
          </button>
        )} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* what you can do */}
        <section className={`${softCard} p-4 sm:p-5`} aria-labelledby="resume-options">
          <h2 id="resume-options" className="text-[16px] font-black text-slate-900 dark:text-white">What do you want to do?</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Resume options">
            {OPTIONS.map((o) => {
              const on = o.id === picked;
              return (
                <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => setPicked(o.id)}
                  className={`group text-left rounded-2xl border p-4 transition cursor-pointer ${on
                    ? 'border-brand-600 ring-2 ring-brand-600/20 bg-brand-50/40 dark:bg-brand-900/20'
                    : 'border-slate-200 dark:border-slate-700 hover:border-brand-400 hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${o.tone}`}><o.icon size={20} aria-hidden="true" /></span>
                  <p className="mt-3 text-[15px] font-black text-slate-900 dark:text-white">{o.title}</p>
                  <p className="mt-1 text-[13px] leading-snug text-slate-600 dark:text-slate-400">{o.text}</p>
                </button>
              );
            })}
          </div>

          {option && !['new', 'check'].includes(picked) && (
            <div className="mt-5 rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 px-5 py-8 text-center">
              <span className={`mx-auto w-12 h-12 rounded-xl flex items-center justify-center ${option.tone}`}><option.icon size={24} aria-hidden="true" /></span>
              <p className="mt-3 text-[16px] font-black text-slate-900 dark:text-white">{option.title}</p>
              <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-400">{option.text}</p>
              <p className="mt-3 inline-flex rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-[12px] font-bold text-slate-600 dark:text-slate-300">Being built next</p>
            </div>
          )}
        </section>

        {/* the CVs already uploaded in Auto Apply */}
        <aside className={`${softCard} p-4 sm:p-5 self-start`} aria-labelledby="resume-list">
          <div className="flex items-center justify-between gap-2">
            <h2 id="resume-list" className="text-[16px] font-black text-slate-900 dark:text-white">Resumes</h2>
            {list && <span className="text-[13px] font-bold text-slate-500">{list.length}</span>}
          </div>
          <label className="mt-3 flex items-center gap-2 h-10 rounded-xl border border-slate-200 dark:border-slate-700 px-3 focus-within:border-brand-500">
            <Search size={16} className="text-slate-400" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or role" aria-label="Search resumes"
              className="flex-1 min-w-0 bg-transparent text-[14px] outline-none text-slate-800 dark:text-slate-100" />
          </label>
          <div className="mt-3 max-h-[460px] overflow-y-auto -mx-1 px-1 space-y-1.5">
            {!list ? <div className="py-10 flex justify-center text-slate-400"><Loader2 className="animate-spin" aria-label="Loading" /></div>
              : !shown.length ? (
                <p className="py-8 text-center text-[13px] text-slate-500">{list.length ? 'No resume matches.' : 'No resumes yet. Upload one in Auto Apply.'}</p>
              ) : shown.map((c) => (
                <div key={c.id} className="flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-white/5">
                  <span className="w-9 h-9 rounded-lg bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 flex items-center justify-center shrink-0"><FileText size={17} aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold text-slate-800 dark:text-slate-100 truncate">{c.name || c.file_name}</p>
                    <p className="text-[12px] text-slate-500 truncate">{c.headline || c.file_name}</p>
                  </div>
                  {c.rating?.score != null && <span className={`text-[12px] font-black ${c.rating.score >= 70 ? "text-emerald-600" : c.rating.score >= 50 ? "text-amber-600" : "text-rose-600"}`} title="ATS score">{c.rating.score}</span>}
                </div>
              ))}
          </div>
          <button type="button" onClick={() => navigate('/AutoApply')}
            className="mt-3 w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center justify-center gap-1.5 cursor-pointer">
            Upload in Auto Apply <ArrowRight size={15} aria-hidden="true" />
          </button>
        </aside>
      </div>

      {/* Resume check: the 3 AI steps, full width */}
      {picked === 'check' && (
        <section className={`${softCard} p-4 sm:p-5`} aria-label="Resume check">
          <h2 className="text-[16px] font-black text-slate-900 dark:text-white">Resume check</h2>
          <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-400">Checks one resume against one job: a recruiter's review, a rewrite with true facts only, then a final ATS and 6-second check.</p>
          <ResumeCheck cvs={list} />
        </section>
      )}

      {/* Make a new resume: the form and the finished resume, full width */}
      {picked === 'new' && (
        <section className={`${softCard} p-4 sm:p-5`} aria-label="Make a new resume">
          <h2 className="text-[16px] font-black text-slate-900 dark:text-white">Make a new resume</h2>
          <ResumeBuilder cvs={list} />
        </section>
      )}
    </div>
  );
}
