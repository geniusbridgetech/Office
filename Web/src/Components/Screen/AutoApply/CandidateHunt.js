import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Search, Users, MapPin, ChevronDown, Copy, Pencil, RefreshCw, Sparkles, Play, ExternalLink, Check, X, Bot, Ban, Square } from 'lucide-react';
import { softCard } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { ApplySetup, applyJobs, PASS_APPLY } from './ClaudeApply';

/**
 * Auto Apply: pick a candidate. Their CV is added in the candidate's profile (CVs → CV for Auto Apply); Claude writes the
 * job-search brief from it as soon as the candidate is picked, then Run Auto Apply finds and tracks jobs.
 * Admin, HR and Managers see every candidate; recruiters see theirs (the Pipeline's rule).
 */
const when = (d) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const LOOK = {
  good: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  fair: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  low: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
};

export default function CandidateHunt() {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(() => Number(localStorage.getItem('autoapply_candidate')) || null);
  const [setup, setSetup] = useState(null); // can Claude apply for this candidate: { ready, why, email }

  const load = useCallback(async () => {
    const r = await api('autoApplyCandidates');
    if (r?.error !== 'False') { setList([]); toast.error(r?.message || 'Could not load the candidates'); return; }
    setList(r.data.candidates);
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  const choose = (id) => { setPick(id); localStorage.setItem('autoapply_candidate', String(id)); };

  const shown = (list || []).filter((c) => !q || `${c.name} ${c.role} ${c.location}`.toLowerCase().includes(q.toLowerCase()));
  const c = (list || []).find((x) => x.id === pick) || null;
  const withCv = (list || []).filter((x) => x.cv).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-4 items-start">
      <section className={`${softCard} p-3 space-y-2 lg:sticky lg:top-4`}>
        <div className="flex items-center gap-2 px-1">
          <Users size={16} className="text-slate-400" />
          <p className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">Candidates {list ? <span className="text-slate-400 font-bold">· {list.length}</span> : null}</p>
          {list && <span className="text-[12px] font-bold text-slate-500">{withCv} with CV</span>}
        </div>
        <label className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-2">
          <Search size={15} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, role or city" aria-label="Search candidates" className="flex-1 min-w-0 bg-transparent text-[13px] outline-none" />
        </label>
        {!list && <p className="py-4 text-center text-[13px] text-slate-500 flex justify-center items-center gap-2"><Loader2 size={15} className="animate-spin" /> Loading…</p>}
        {list && !list.length && <p className="py-4 text-center text-[13px] text-slate-500">No candidates yet.</p>}
        {list && list.length > 0 && !shown.length && <p className="py-4 text-center text-[13px] text-slate-500">No candidate matches "{q}".</p>}
        <div className="space-y-1 max-h-[70vh] overflow-y-auto pr-0.5">
          {shown.map((x) => (
            <button key={x.id} type="button" onClick={() => choose(x.id)} aria-pressed={pick === x.id}
              className={`w-full text-left rounded-xl px-3 py-2 flex items-center gap-2.5 cursor-pointer border ${pick === x.id ? 'border-brand-800 bg-brand-800/[0.06] dark:border-purple-400 dark:bg-purple-400/10' : 'border-transparent hover:bg-slate-100 dark:hover:bg-white/5'}`}>
              <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[13px] font-black shrink-0 ${x.cv ? 'bg-brand-800 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500'}`}>{(x.name || '?').slice(0, 1).toUpperCase()}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[13.5px] font-black text-slate-900 dark:text-white truncate">{x.name}</span>
                <span className="block text-[12px] text-slate-500 truncate">
                  {x.cv ? (x.jobs ? `${x.jobs} jobs · ${x.applied} applied` : x.has_brief ? 'Brief ready' : 'CV added') : 'No CV for Auto Apply'}{x.role ? ` · ${x.role}` : ''}
                </span>
              </span>
              {x.cv?.score != null && <span className={`px-1.5 py-0.5 rounded-md border text-[11px] font-black shrink-0 ${LOOK[x.cv.score >= 75 ? 'good' : x.cv.score >= 50 ? 'fair' : 'low']}`} title="CV score out of 100">{x.cv.score}</span>}
            </button>
          ))}
        </div>
      </section>

      <section className={`${softCard} p-4 sm:p-5 min-w-0`}>
        {!c && <p className="py-10 text-center text-[14px] text-slate-500">Pick a candidate. Claude writes the best job-search brief from their CV, then you can run Auto Apply.</p>}
        {c && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-0">
                <h2 className="text-[18px] font-black text-slate-900 dark:text-white">{c.name}</h2>
                <p className="text-[13px] text-slate-500 flex flex-wrap items-center gap-x-2">
                  {c.role && <span>{c.role}</span>}
                  {c.location && <span className="inline-flex items-center gap-1"><MapPin size={12} /> {c.location}</span>}
                  <span>{c.stage.charAt(0) + c.stage.slice(1).toLowerCase()}</span>
                </p>
              </div>
              {c.cv && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 flex items-center gap-2 max-w-full">
                  <FileText size={16} className="text-slate-400 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-bold text-slate-800 dark:text-slate-100 truncate max-w-[260px]">{c.cv.file_name}</span>
                    <span className="block text-[11.5px] text-slate-500 truncate">{[c.cv.by, c.cv.at && when(c.cv.at)].filter(Boolean).join(' · ')}</span>
                  </span>
                  {c.cv.score != null && <span className={`px-1.5 py-0.5 rounded-md border text-[11px] font-black ${LOOK[c.cv.score >= 75 ? 'good' : c.cv.score >= 50 ? 'fair' : 'low']}`}>{c.cv.score}</span>}
                </div>
              )}
            </div>
            {c.cv && <ApplySetup key={c.id} cand={c} onState={setSetup} />}
            {!c.cv ? (
              <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 p-5 text-center">
                <p className="text-[14px] font-black text-slate-900 dark:text-white">No CV for Auto Apply yet</p>
                <p className="text-[13px] text-slate-500 mt-1">Add it in the candidate's profile: My Candidates → CVs → <b>CV for Auto Apply</b>. Then come back here; Claude writes the brief from it.</p>
                <button type="button" onClick={load} className="mt-3 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[13px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"><RefreshCw size={14} /> Check again</button>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700">
                <p className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 text-[13px] font-bold text-brand-800 dark:text-purple-200"><Sparkles size={14} /> Job search brief</p>
                <Brief key={c.cv.id} cvId={c.cv.id} cand={c} setup={setup} onChanged={load} />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** The job-search brief Claude writes from the CV: roles, portals, location and years, in the candidate's words. */
function Brief({ cvId, cand, setup, onChanged }) {
  const toast = useToast();
  const [b, setB] = useState(null);
  const [busy, setBusy] = useState('load'); // 'load' | 'fresh' | 'save' | ''
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');

  const get = useCallback(async (fresh) => {
    setBusy(fresh ? 'fresh' : 'load'); setErr('');
    const r = await api('autoApplyBrief', { cv_id: cvId, fresh: !!fresh });
    setBusy('');
    if (r?.error !== 'False') { setErr(r?.message || 'Could not write the brief'); return; }
    setB(r.data.brief); setEdit(null);
    if (fresh) toast.success('Brief written again');
    onChanged?.();
  }, [cvId, toast]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { get(false); }, [get]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(b.text); toast.success('Brief copied'); return; } catch { /* hidden text box below */ }
    const ta = document.createElement('textarea'); ta.value = b.text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); const done = document.execCommand('copy'); ta.remove();
    if (done) toast.success('Brief copied'); else toast.error('Could not copy');
  };
  const save = async () => {
    setBusy('save');
    const r = await api('autoApplyBriefSave', { cv_id: cvId, text: edit });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    setB(r.data.brief); setEdit(null); toast.success('Brief saved');
  };

  const btn = 'h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[12.5px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-wait';
  if (busy === 'load' || (busy === 'fresh' && !b)) return <p className="px-3 pb-3 text-[13px] text-slate-500 inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Claude is reading the CV and writing the brief…</p>;
  if (!b) return (
    <div className="px-3 pb-3 flex flex-wrap items-center gap-2">
      <p className="flex-1 text-[13px] text-rose-600">{err}</p>
      <button type="button" className={btn} onClick={() => get(true)}><RefreshCw size={13} /> Try again</button>
    </div>
  );
  return (
    <div className="px-3 pb-3 space-y-2.5">
      <div className="flex flex-wrap gap-1.5 text-[12px]">
        {b.roles.map((r) => <span key={r} className="px-2 py-0.5 rounded-md bg-brand-800/10 dark:bg-purple-400/15 text-brand-800 dark:text-purple-200 font-bold">{r}</span>)}
        {b.location && <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">{b.location}</span>}
        {b.years && <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">{b.years} years</span>}
        {b.portals.length > 0 && <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">{b.portals.join(', ')}</span>}
      </div>
      {edit == null
        ? <p className="rounded-xl bg-slate-900 text-slate-100 p-4 text-[14px] leading-relaxed whitespace-pre-wrap">{b.text}</p>
        : <textarea value={edit} onChange={(e) => setEdit(e.target.value)} rows={7} aria-label="Edit the job search brief"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-3 text-[14px] leading-relaxed outline-none focus:border-brand-800" />}
      <div className="flex flex-wrap items-center gap-2">
        {edit == null ? (<>
          <button type="button" className={btn} onClick={copy}><Copy size={13} /> Copy</button>
          <button type="button" className={btn} onClick={() => setEdit(b.text)}><Pencil size={13} /> Edit</button>
          <button type="button" className={btn} onClick={() => get(true)} disabled={!!busy}>{busy === 'fresh' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Write again</button>
          {b.edited && <span className="text-[12px] text-slate-400">Edited</span>}
        </>) : (<>
          <button type="button" onClick={save} disabled={busy === 'save'} className="h-8 px-3 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy === 'save' && <Loader2 size={13} className="animate-spin" />} Save</button>
          <button type="button" className={btn} onClick={() => setEdit(null)}>Cancel</button>
        </>)}
      </div>
      {edit == null && <Tracker cvId={cvId} cand={cand} setup={setup} onChanged={onChanged} />}
    </div>
  );
}

/** Run the brief: Claude searches the portals it names, rates every real open job against the CV, and keeps them here,
 *  with the history of every run (when, who, which sites, what it found) and of every application (when, who). */
function Tracker({ cvId, cand, setup, onChanged }) {
  const toast = useToast();
  const [h, setH] = useState(null); // { runs, jobs, total_cost_usd }
  const [running, setRunning] = useState(null); // while searching: { round, added, cost }
  const [target, setTarget] = useState(() => parseInt(localStorage.getItem('aaJobTarget') || '100', 10) || 100); // new jobs to find per run
  const [tab, setTab] = useState('jobs');
  const [only, setOnly] = useState('all'); // all | worth | applied
  const [runFilter, setRunFilter] = useState(null);
  const [applying, setApplying] = useState(null); // { title, text } while Claude applies
  const stopRef = useRef(false);

  const load = useCallback(async () => {
    const r = await api('autoApplyRunHistory', { cv_id: cvId });
    setH(r?.error === 'False' ? r.data : { runs: [], jobs: [], total_cost_usd: 0 });
  }, [cvId]);
  useEffect(() => { load(); }, [load]);

  // jobs Claude should still apply to: rated 4+, not applied, skipped or stopped before
  const pendingOf = (list) => (list || []).filter((j) => j.url && j.score != null && j.score >= PASS_APPLY && !['applied', 'skipped', 'blocked'].includes(j.status));
  const apply = async (list) => {
    if (!setup?.ready) { toast.error(setup?.why || 'Claude cannot apply for this candidate yet'); return; }
    const todo = pendingOf(list);
    if (!todo.length) { toast.success('No new jobs to apply to'); return; }
    stopRef.current = false;
    setTab('jobs');
    const r = await applyJobs({ cand, cvId, jobs: todo, tailor: !!setup.tailor, letter: !!setup.letter, stop: () => stopRef.current, onStep: (j, text) => { setApplying({ title: `${j.title} · ${j.company}`, text }); load(); } });
    setApplying(null); load(); onChanged?.();
    toast.success(`Claude applied to ${r.applied} job${r.applied === 1 ? '' : 's'}${r.blocked ? ` · ${r.blocked} could not be done` : ''}${r.cost ? ` · cost $${r.cost.toFixed(2)}` : ''}`);
  };
  // Run Auto Apply: Claude finds jobs, then applies to every job worth applying to, by itself
  // Search rounds (each looks at other portals first, never adds a tracked job twice) until `target` new jobs, or two rounds find nothing new
  const run = async () => {
    stopRef.current = false;
    let added = 0, cost = 0, empty = 0, round = 0, error = '';
    const maxRounds = Math.ceil(target / 20) + 3;
    setRunning({ round: 1, added: 0, cost: 0 });
    while (added < target && empty < 2 && round < maxRounds && !stopRef.current) {
      round += 1;
      setRunning({ round, added, cost });
      const r = await api('autoApplyRunBrief', { cv_id: cvId, round });
      if (r?.error !== 'False') { error = r?.message || 'The search failed'; break; }
      added += r.data.added; cost += r.data.cost_usd || 0;
      empty = r.data.added ? 0 : empty + 1;
      load();
    }
    setRunning(null);
    if (!added && error) { toast.error(error); load(); return; }
    toast.success(`${added} new job${added === 1 ? '' : 's'} found in ${round} search round${round === 1 ? '' : 's'}${added < target && !stopRef.current ? ' (no more new jobs on the sites right now)' : ''}${cost ? ` · cost $${cost.toFixed(2)}` : ''}`);
    if (stopRef.current) { load(); return; }
    setTab('jobs'); setRunFilter(null); onChanged?.();
    const fresh = await api('autoApplyRunHistory', { cv_id: cvId });
    if (fresh?.error === 'False') { setH(fresh.data); if (setup?.ready) await apply(fresh.data.jobs); else toast.error(`Claude did not apply: ${setup?.why || 'not set up'}`); }
  };
  // the CV or cover letter Claude wrote for this job, as it was sent
  const getDoc = async (j, kind) => {
    const r = await api('autoApplyDocs', { cv_id: cvId, job_key: j.job_key });
    const f = r?.error === 'False' ? r.data[kind] : null;
    if (!f) { toast.error(r?.message || 'The file is missing'); return; }
    const a = document.createElement('a'); a.href = f.data_url; a.download = f.name; a.click();
  };
  const mark = async (j, status) => {
    const r = await api('jobHuntStatus', { cv_id: cvId, job_key: j.job_key, status });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    if (status === 'applied') toast.success(r.message || 'Marked as applied');
    load(); onChanged?.();
  };

  const runNo = Object.fromEntries((h?.runs || []).slice().reverse().map((r, i) => [r.id, i + 1]));
  const jobs = (h?.jobs || []).filter((j) => (only === 'worth' ? j.worth : only === 'applied' ? j.status === 'applied' : true)
    && (!runFilter || j.run_id === runFilter || j.last_run_id === runFilter));
  const counts = { all: h?.jobs.length || 0, worth: (h?.jobs || []).filter((j) => j.worth).length, applied: (h?.jobs || []).filter((j) => j.status === 'applied').length };
  const tone = (sc) => (sc >= 4 ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
    : sc >= 3 ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
      : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30');
  const chip = (on) => `h-8 px-3 rounded-lg text-[12.5px] font-bold cursor-pointer ${on ? 'bg-brand-800 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'}`;
  const site = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

  const pending = pendingOf(h?.jobs);
  return (
    <div className="pt-2 space-y-2.5">
      {applying ? (
        <div className="rounded-xl bg-brand-800 text-white px-4 py-2.5 flex items-center gap-3">
          <Loader2 size={17} className="animate-spin shrink-0" />
          <span className="flex-1 min-w-0"><span className="block text-[13.5px] font-black truncate">Claude is applying: {applying.title}</span><span className="block text-[12.5px] opacity-80">{applying.text}</span></span>
          <button type="button" onClick={() => { stopRef.current = true; }} className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Square size={12} /> Stop</button>
        </div>
      ) : running ? (
        <div className="rounded-xl bg-brand-800 text-white px-4 py-2.5 flex items-center gap-3">
          <Loader2 size={17} className="animate-spin shrink-0" />
          <span className="flex-1 min-w-0"><span className="block text-[13.5px] font-black">Claude is searching the job sites · round {running.round}</span>
            <span className="block text-[12.5px] opacity-80">{running.added} of {target} new jobs found so far{running.cost ? ` · $${running.cost.toFixed(2)}` : ''} · 1 to 3 minutes a round</span></span>
          <button type="button" onClick={() => { stopRef.current = true; }} className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Square size={12} /> Stop</button>
        </div>
      ) : (
        <div className="flex gap-2">
          <select value={target} onChange={(e) => { setTarget(Number(e.target.value)); localStorage.setItem('aaJobTarget', e.target.value); }} aria-label="New jobs to find per run"
            className="h-11 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
            {[25, 50, 100].map((n) => <option key={n} value={n}>{n} jobs</option>)}
          </select>
          <button type="button" onClick={run} disabled={!!running}
            className="flex-1 h-11 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[14px] font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 disabled:cursor-wait">
            <Play size={16} /> Run Auto Apply
          </button>
          {!running && pending.length > 0 && (
            <button type="button" onClick={() => apply(h.jobs)} title={setup?.ready ? '' : setup?.why}
              className="h-11 px-4 rounded-xl border-2 border-brand-800 text-brand-800 dark:border-purple-300 dark:text-purple-200 text-[13.5px] font-black inline-flex items-center gap-2 cursor-pointer">
              <Bot size={16} /> Apply to {pending.length} now
            </button>
          )}
        </div>
      )}

      {h && (h.runs.length > 0 || h.jobs.length > 0) && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="px-2 py-1.5 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center gap-1">
            <button type="button" className={chip(tab === 'jobs')} onClick={() => setTab('jobs')}>Job tracker · {counts.all}</button>
            <button type="button" className={chip(tab === 'runs')} onClick={() => setTab('runs')}>Run history · {h.runs.length}</button>
            <span className="ml-auto pr-2 text-[12px] font-bold text-slate-500">{counts.worth} worth applying · {counts.applied} applied · spent ${h.total_cost_usd.toFixed(2)}</span>
          </div>

          {tab === 'jobs' && (<>
            <div className="px-3 pt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]">
              {[['all', `All ${counts.all}`], ['worth', `Worth applying ${counts.worth}`], ['applied', `Applied ${counts.applied}`]].map(([k, label]) => (
                <button key={k} type="button" onClick={() => setOnly(k)} className={`h-7 px-2.5 rounded-md border font-bold cursor-pointer ${only === k ? 'border-brand-800 text-brand-800 dark:border-purple-300 dark:text-purple-200' : 'border-slate-200 dark:border-slate-700 text-slate-500'}`}>{label}</button>
              ))}
              {runFilter && <button type="button" onClick={() => setRunFilter(null)} className="h-7 px-2.5 rounded-md bg-brand-800/10 text-brand-800 dark:text-purple-200 font-bold inline-flex items-center gap-1 cursor-pointer">Run #{runNo[runFilter]} only <X size={12} /></button>}
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {jobs.map((j) => (
                <div key={j.job_key} className={`px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-start gap-3 ${j.status === 'skipped' ? 'opacity-50' : ''}`}>
                  {j.score != null && <span className={`mt-0.5 px-1.5 py-0.5 rounded-md border text-[12px] font-black shrink-0 ${tone(j.score)}`} title="Fit out of 5">{j.score}</span>}
                  <div className="flex-1 min-w-0">
                    <p className="text-[13.5px] font-black text-slate-900 dark:text-white">{j.title}</p>
                    <p className="text-[12.5px] text-slate-500">{[j.company, j.location].filter(Boolean).join(' · ')}</p>
                    <p className="text-[12px] text-slate-500 mt-0.5">
                      Found on <b className="text-slate-700 dark:text-slate-300">{j.portal || site(j.url) || 'the web'}</b>
                      {j.run_id && runNo[j.run_id] ? ` · run #${runNo[j.run_id]}` : ''}{j.found_at ? ` · ${when(j.found_at)}` : ''}
                      {j.status === 'applied' && <span className="text-emerald-700 dark:text-emerald-300 font-bold"> · Applied{j.applied_at ? ` ${when(j.applied_at)}` : ''}{j.applied_by ? ` by ${j.applied_by}` : ''}{setup?.email && j.rating?.applied_how === 'claude' ? ` as ${setup.email}` : ''}</span>}
                      {j.status === 'skipped' && <span> · Skipped</span>}
                      {j.status === 'blocked' && <span className="text-amber-700 dark:text-amber-300 font-bold"> · Not applied: {j.rating?.blocked_reason || 'Claude could not apply'}</span>}
                    </p>
                    {j.rating?.why && <p className="text-[12.5px] text-slate-600 dark:text-slate-400 mt-0.5">{j.rating.why}</p>}
                    {j.rating?.docs?.cv_file && (
                      <p className="text-[12px] mt-1 flex flex-wrap items-center gap-1.5">
                        <button type="button" onClick={() => getDoc(j, 'cv')} title={j.rating.docs.cv_name} className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 font-bold text-brand-800 dark:text-purple-200 inline-flex items-center gap-1 cursor-pointer"><FileText size={12} /> CV used</button>
                        {j.rating.docs.letter_file && <button type="button" onClick={() => getDoc(j, 'letter')} title={j.rating.docs.letter_name} className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 font-bold text-brand-800 dark:text-purple-200 inline-flex items-center gap-1 cursor-pointer"><FileText size={12} /> Letter used</button>}
                        {j.rating.docs.grades && <span className="text-slate-500" title={(j.rating.docs.rounds || []).map((r, i) => `Check ${i + 1}: ${r.fact_check || `ATS ${r.ats} · Manager ${r.manager} · Letter ${r.letter}${r.skipped?.length ? `\n  ${r.skipped.join('\n  ')}` : ''}`}`).join('\n')}>
                          ATS {j.rating.docs.grades.ats}/10 · Manager {j.rating.docs.grades.manager}/10{j.rating.docs.grades.letter ? ` · Letter ${j.rating.docs.grades.letter}/10` : ''}{j.rating.docs.grades.round > 1 ? ` · improved ${j.rating.docs.grades.round - 1}×` : ''}
                        </span>}
                      </p>
                    )}
                    {j.rating?.docs?.error && !j.rating.docs.cv_file && <p className="text-[12px] text-amber-700 dark:text-amber-300 mt-1">{j.rating.docs.error}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {j.url && <a href={j.url} target="_blank" rel="noopener noreferrer" className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[12.5px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"><ExternalLink size={13} /> Open</a>}
                    {j.status === 'applied' && <span className="h-8 px-2.5 rounded-lg bg-emerald-600 text-white text-[12.5px] font-bold inline-flex items-center gap-1"><Check size={13} /> Applied</span>}
                    {j.status === 'blocked' && <button type="button" onClick={() => mark(j, 'rated')} title="Let Claude try this job again" className="h-8 px-2.5 rounded-lg border border-amber-300 text-amber-700 dark:text-amber-300 text-[12.5px] font-bold inline-flex items-center gap-1 cursor-pointer"><Ban size={13} /> Try again</button>}
                    {j.status !== 'applied' && <button type="button" onClick={() => mark(j, j.status === 'skipped' ? 'rated' : 'skipped')} aria-label={j.status === 'skipped' ? 'Bring back' : 'Skip this job'}
                      className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 inline-flex items-center justify-center cursor-pointer">{j.status === 'skipped' ? <RefreshCw size={13} /> : <X size={14} />}</button>}
                  </div>
                </div>
              ))}
              {!jobs.length && <p className="px-3 py-3 text-[13px] text-slate-500">No jobs here.</p>}
            </div>
          </>)}

          {tab === 'runs' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {h.runs.map((r) => (
                <div key={r.id} className="px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-start gap-3">
                  <span className="mt-0.5 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[12px] font-black text-slate-700 dark:text-slate-200 shrink-0">#{runNo[r.id]}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13.5px] font-black text-slate-900 dark:text-white">
                      {when(r.at)}{r.by ? ` · by ${r.by}` : ''}
                      {r.status === 'failed'
                        ? <span className="ml-2 text-[12px] font-bold text-rose-600">Failed</span>
                        : <span className="ml-2 text-[12px] font-bold text-slate-500">{r.found} found · {r.added} new</span>}
                    </p>
                    {r.searched.length > 0 && <p className="text-[12.5px] text-slate-500 line-clamp-1" title={r.searched.join(" · ")}>Searched: {r.searched.join(' · ')}</p>}
                    {r.note && <p className="text-[12.5px] text-slate-500 line-clamp-2" title={r.note}>{r.note}</p>}
                  </div>
                  <span className="text-[12px] font-bold text-slate-500 shrink-0">${r.cost_usd.toFixed(2)}</span>
                  {r.status !== 'failed' && r.found > 0 && (
                    <button type="button" onClick={() => { setRunFilter(r.id); setOnly('all'); setTab('jobs'); }}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[12.5px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">See jobs</button>
                  )}
                </div>
              ))}
              {!h.runs.length && <p className="px-3 py-3 text-[13px] text-slate-500">No runs yet.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
