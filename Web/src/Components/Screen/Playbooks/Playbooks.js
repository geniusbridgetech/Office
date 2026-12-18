import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ListChecks, Plus, Play, Pencil, Trash2, ArrowUp, ArrowDown, ExternalLink, Sparkles, Copy, Check, CheckCircle2, Circle,
  ArrowLeft, Loader2, Lock, Users, History, Link as LinkIcon, X,
} from 'lucide-react';
import { api, Modal, Btn, cx, iconBtn, myId } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { isManagementType } from '../../Utils/roles';

/**
 * Playbooks: a routine written once as steps. The app walks a person through it one step at a time,
 * opens the page for each step and can draft the text with AI. The person signs in and clicks on the
 * outside site themselves — nothing here operates another website.
 */
const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const area = input.replace('h-10', 'py-2 min-h-[72px]');
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const newId = () => `s${Math.random().toString(36).slice(2, 9)}`;
const blankStep = () => ({ id: newId(), title: '', instructions: '', url: '', ai_prompt: '' });
const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

const STARTERS = [
  {
    title: 'LinkedIn profile refresh', description: 'Keep a candidate’s LinkedIn profile fresh. The profile owner signs in and makes each change.',
    steps: [
      { title: 'Open LinkedIn and sign in', instructions: 'Sign in with your own account in your browser. Never share the password with anyone.', url: 'https://www.linkedin.com/feed/' },
      { title: 'Update the headline', instructions: 'Open your profile, click the pencil next to your name and paste the new headline.', url: 'https://www.linkedin.com/in/me/', ai_prompt: 'A LinkedIn headline (under 200 characters) for this person, using their role and main skills from the details given.' },
      { title: 'Refresh the About section', instructions: 'Paste the new summary into About and save.', url: 'https://www.linkedin.com/in/me/', ai_prompt: 'A LinkedIn About section of 3 short paragraphs for this person, based only on the details given.' },
      { title: 'Turn on Open to work', instructions: 'On your profile choose Open to → Finding a new job. Pick the job titles and locations you want.', url: 'https://www.linkedin.com/in/me/' },
    ],
  },
  {
    title: 'Weekly LinkedIn post', description: 'One useful post a week from your own account.',
    steps: [
      { title: 'Pick this week’s topic', instructions: 'Write the topic and two or three points in the details box of the next step.' },
      { title: 'Write the post', instructions: 'Draft the post, then edit it so it sounds like you.', ai_prompt: 'A LinkedIn post of about 120 words on the topic in the details. Friendly, practical, no hashtags spam (3 at most), ends with a question.' },
      { title: 'Publish it', instructions: 'Open LinkedIn, click Start a post, paste and publish.', url: 'https://www.linkedin.com/feed/' },
      { title: 'Reply to comments', instructions: 'Come back later today and answer every comment.', url: 'https://www.linkedin.com/notifications/' },
    ],
  },
  {
    title: 'Recruiter follow-up', description: 'Follow up with a recruiter after a submission.',
    steps: [
      { title: 'Check the submission', instructions: 'Open the candidate in Pipeline and confirm the role, client and the date you submitted.' },
      { title: 'Write the follow-up', instructions: 'Put the recruiter’s name, the role and the date in the details box, then draft.', ai_prompt: 'A short, polite follow-up message (under 90 words) to a recruiter about the submission described in the details, asking for an update.' },
      { title: 'Send it yourself', instructions: 'Send the message from your own mail or LinkedIn account.' },
      { title: 'Note the reply date', instructions: 'Write when you will check again in the notes below.' },
    ],
  },
];

/* ------------------------------------------------------------------ editor */
function Editor({ playbook, onClose, onSaved }) {
  const toast = useToast();
  const [title, setTitle] = useState(playbook?.title || '');
  const [description, setDescription] = useState(playbook?.description || '');
  const [shared, setShared] = useState(playbook ? playbook.is_shared !== false : true);
  const [steps, setSteps] = useState(() => (playbook?.steps?.length ? playbook.steps.map((s) => ({ ...blankStep(), ...s, id: s.id || newId() })) : [blankStep()]));
  const [busy, setBusy] = useState(false);
  const set = (i, patch) => setSteps((a) => a.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i, d) => setSteps((a) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return a;[b[i], b[j]] = [b[j], b[i]]; return b; });

  const save = async () => {
    if (!title.trim()) { toast.error('Give the playbook a name'); return; }
    const filled = steps.filter((s) => s.title.trim());
    if (!filled.length) { toast.error('Add at least one step with a title'); return; }
    setBusy(true);
    const r = await api('savePlaybook', { id: playbook?.id, title, description, is_shared: shared, steps: filled });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message || 'Saved');
    onSaved();
  };

  return (
    <Modal wide title={playbook?.id ? 'Edit playbook' : 'New playbook'} onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={save} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Save playbook</Btn></>}>
      <label className={label} htmlFor="pb-title">Name</label>
      <input id="pb-title" className={input} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Weekly LinkedIn post" autoFocus />
      <label className={cx(label, 'mt-3')} htmlFor="pb-desc">What is it for? <span className="font-normal text-slate-500">(optional)</span></label>
      <input id="pb-desc" className={input} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="One line the team will see" />
      <label className="mt-3 flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-200 cursor-pointer">
        <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="w-4 h-4" />
        Everyone on the team can use this playbook
      </label>

      <h3 className="mt-5 mb-2 text-[15px] font-black text-slate-900 dark:text-white">Steps</h3>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.id} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-full bg-slate-100 dark:bg-white/10 text-[13px] font-black flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-200">{i + 1}</span>
              <input className={input} value={s.title} maxLength={200} onChange={(e) => set(i, { title: e.target.value })} placeholder="What to do in this step" aria-label={`Step ${i + 1} title`} />
              <button type="button" className={iconBtn} onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move step up" title="Move up"><ArrowUp size={16} /></button>
              <button type="button" className={iconBtn} onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label="Move step down" title="Move down"><ArrowDown size={16} /></button>
              <button type="button" className={iconBtn} onClick={() => setSteps((a) => (a.length > 1 ? a.filter((_, j) => j !== i) : [blankStep()]))} aria-label="Remove step" title="Remove step"><X size={16} /></button>
            </div>
            <textarea className={cx(area, 'mt-2')} value={s.instructions} maxLength={3000} onChange={(e) => set(i, { instructions: e.target.value })} placeholder="How to do it (shown to the person at this step)" aria-label={`Step ${i + 1} instructions`} />
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className={label}><LinkIcon size={12} className="inline mr-1" />Page to open <span className="font-normal text-slate-500">(optional)</span></label>
                <input className={input} value={s.url} maxLength={1000} onChange={(e) => set(i, { url: e.target.value })} placeholder="https://…" inputMode="url" />
              </div>
              <div>
                <label className={label}><Sparkles size={12} className="inline mr-1" />AI should write <span className="font-normal text-slate-500">(optional)</span></label>
                <input className={input} value={s.ai_prompt} maxLength={1500} onChange={(e) => set(i, { ai_prompt: e.target.value })} placeholder="e.g. a short post about…" />
              </div>
            </div>
          </li>
        ))}
      </ol>
      {steps.length < 40 && <Btn className="mt-3" onClick={() => setSteps((a) => [...a, blankStep()])}><Plus size={15} /> Add a step</Btn>}
    </Modal>
  );
}

/* ------------------------------------------------------------------ guided run */
function Run({ id }) {
  const toast = useToast();
  const nav = useNavigate();
  const [run, setRun] = useState(null);
  const [missing, setMissing] = useState(false);
  const [done, setDone] = useState([]);
  const [notes, setNotes] = useState({});
  const [open, setOpen] = useState(null);
  const [context, setContext] = useState({});
  const [drafting, setDrafting] = useState(null);
  const [copied, setCopied] = useState(null);
  const timer = useRef(null);

  useEffect(() => {
    let live = true;
    api('getPlaybookRun', { id }).then((r) => {
      if (!live) return;
      if (r?.error !== 'False') { setMissing(true); return; }
      setRun(r.data); setDone(r.data.done || []); setNotes(r.data.notes || {});
      const first = r.data.playbook.steps.find((s) => !(r.data.done || []).includes(s.id));
      setOpen(first ? first.id : null);
    });
    return () => { live = false; clearTimeout(timer.current); };
  }, [id]);

  const save = useCallback((d, n) => api('updatePlaybookRun', { id, done: d, notes: n }).then((r) => { if (r?.error !== 'False') toast.error(r?.message || 'Could not save your progress'); }), [id, toast]);
  const steps = run?.playbook.steps || [];
  const readOnly = run && !run.mine;

  const toggle = (s) => {
    if (readOnly) return;
    const was = done.includes(s.id);
    const d = was ? done.filter((x) => x !== s.id) : [...done, s.id];
    setDone(d);
    clearTimeout(timer.current);
    save(d, notes);
    if (!was) {
      const next = steps.find((x) => !d.includes(x.id));
      setOpen(next ? next.id : null);
      if (!next) toast.success('All steps done');
    }
  };
  const setNote = (sid, v) => {
    const n = { ...notes, [sid]: v };
    setNotes(n);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(done, n), 800);
  };
  const draft = async (s) => {
    setDrafting(s.id);
    const r = await api('draftPlaybookText', { run_id: id, step_id: s.id, context: context[s.id] || '' });
    setDrafting(null);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not write a draft'); return; }
    const n = { ...notes, [s.id]: r.data.text };
    setNotes(n);
    clearTimeout(timer.current);
    save(done, n);
  };
  const copy = async (s) => {
    try { await navigator.clipboard.writeText(notes[s.id] || ''); setCopied(s.id); setTimeout(() => setCopied(null), 1500); }
    catch { toast.error('Could not copy. Select the text and copy it yourself.'); }
  };

  if (missing) return <Shell><p className="text-slate-600 dark:text-slate-300">This run was not found. <button type="button" className="text-[#2563c9] dark:text-[#0891b2] font-bold underline cursor-pointer" onClick={() => nav('/Playbooks')}>Back to playbooks</button></p></Shell>;
  if (!run) return <Shell><p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p></Shell>;
  const pct = steps.length ? Math.round((done.length / steps.length) * 100) : 0;

  return (
    <Shell>
      <button type="button" onClick={() => nav('/Playbooks')} className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#2563c9] dark:text-[#0891b2] hover:underline cursor-pointer"><ArrowLeft size={16} /> All playbooks</button>
      <h1 className="mt-2 text-[26px] leading-tight font-black text-slate-900 dark:text-white">{run.playbook.title}</h1>
      <p className="text-[14px] text-slate-600 dark:text-slate-400">
        {run.subject ? <>For <b>{run.subject}</b> · </> : null}{readOnly ? <>Run by <b>{run.user_name}</b> (you can look, not change)</> : 'Do each step yourself, then tick it.'}
      </p>
      <div className="mt-3 flex items-center gap-3" aria-label={`${done.length} of ${steps.length} steps done`}>
        <div className="flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden"><div className="h-full bg-ok-600 transition-all" style={{ width: `${pct}%` }} /></div>
        <span className="text-[13px] font-bold text-slate-700 dark:text-slate-300 tabular-nums">{done.length} of {steps.length}</span>
      </div>

      <ol className="mt-4 space-y-2">
        {steps.map((s, i) => {
          const isDone = done.includes(s.id);
          const isOpen = open === s.id;
          return (
            <li key={s.id} className={cx(card, isOpen && 'ring-2 ring-[#2563c9]/40')}>
              <div className="flex items-center gap-3 p-3">
                <button type="button" onClick={() => toggle(s)} disabled={readOnly} aria-pressed={isDone} aria-label={isDone ? `Mark step ${i + 1} not done` : `Mark step ${i + 1} done`}
                  className={cx('shrink-0 cursor-pointer disabled:cursor-default', isDone ? 'text-ok-600' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200')}>
                  {isDone ? <CheckCircle2 size={26} /> : <Circle size={26} />}
                </button>
                <button type="button" onClick={() => setOpen(isOpen ? null : s.id)} aria-expanded={isOpen} className="flex-1 min-w-0 text-left cursor-pointer">
                  <span className="block text-[12px] font-bold text-slate-500">Step {i + 1}</span>
                  <span className={cx('block text-[16px] font-bold truncate', isDone ? 'text-slate-500 line-through' : 'text-slate-900 dark:text-white')}>{s.title}</span>
                </button>
              </div>
              {isOpen && (
                <div className="px-3 pb-3 sm:pl-[52px]">
                  {s.instructions && <p className="text-[15px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{s.instructions}</p>}
                  {s.url && (
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5">
                      <ExternalLink size={15} /> Open the page
                    </a>
                  )}
                  {s.ai_prompt && !readOnly && (
                    <div className="mt-3 rounded-lg bg-slate-50 dark:bg-white/5 p-3">
                      <label className={label} htmlFor={`ctx-${s.id}`}>Details for the AI <span className="font-normal text-slate-500">(names, role, topic — only true facts)</span></label>
                      <textarea id={`ctx-${s.id}`} className={area} value={context[s.id] || ''} maxLength={4000} onChange={(e) => setContext((c) => ({ ...c, [s.id]: e.target.value }))} placeholder="e.g. Java developer, 6 years, Spring Boot and AWS, based in Dallas" />
                      <Btn className="mt-2" onClick={() => draft(s)} disabled={drafting === s.id}>
                        {drafting === s.id ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {notes[s.id] ? 'Draft again' : 'Draft with AI'}
                      </Btn>
                    </div>
                  )}
                  <label className={cx(label, 'mt-3')} htmlFor={`note-${s.id}`}>{s.ai_prompt ? 'Text to paste (edit it first)' : 'Notes'}</label>
                  <textarea id={`note-${s.id}`} className={cx(area, s.ai_prompt && 'min-h-[140px]')} value={notes[s.id] || ''} readOnly={readOnly} maxLength={8000} onChange={(e) => setNote(s.id, e.target.value)} placeholder={readOnly ? '' : 'Anything worth keeping for this step'} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {notes[s.id] && <Btn onClick={() => copy(s)}>{copied === s.id ? <Check size={15} /> : <Copy size={15} />} {copied === s.id ? 'Copied' : 'Copy text'}</Btn>}
                    {!readOnly && <Btn primary={!isDone} onClick={() => toggle(s)}>{isDone ? 'Mark not done' : <><Check size={15} /> Done, next step</>}</Btn>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {done.length === steps.length && steps.length > 0 && (
        <p className="mt-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-4 py-3 text-[15px] font-bold flex items-center gap-2"><CheckCircle2 size={18} /> All steps are done.</p>
      )}
    </Shell>
  );
}

const Shell = ({ children }) => (
  <div className="h-full overflow-y-auto bg-[#f8f8f8] dark:bg-[#16151c]">
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6">{children}</div>
  </div>
);

/* ------------------------------------------------------------------ list */
export default function Playbooks() {
  const { runId } = useParams();
  if (runId) return <Run key={runId} id={Number(runId)} />;
  return <List />;
}

function List() {
  const toast = useToast();
  const nav = useNavigate();
  const mgmt = isManagementType(localStorage.getItem('type'));
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);     // playbook being edited, or {} for a new one
  const [start, setStart] = useState(null);   // playbook about to be run
  const [subject, setSubject] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api('listPlaybooks');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load playbooks'); setData({ playbooks: [], runs: [] }); return; }
    setData(r.data);
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const remove = async (p) => {
    if (!window.confirm(`Delete “${p.title}”? People will no longer be able to run it.`)) return;
    const r = await api('deletePlaybook', { id: p.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not delete'); return; }
    load();
  };
  const begin = async () => {
    setBusy(true);
    const r = await api('startPlaybookRun', { playbook_id: start.id, subject });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not start'); return; }
    setStart(null); setSubject('');
    nav(`/Playbooks/run/${r.data.id}`);
  };
  const open = useMemo(() => (data?.runs || []).filter((r) => !r.date_finished && Number(r.user_id) === myId()), [data]);

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-brand-800 text-white flex items-center justify-center shrink-0"><ListChecks size={22} /></span>
        <div className="flex-1 min-w-0">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">Playbooks</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">Write a routine once as steps. The app walks you through it, opens each page and can draft the text. You do the clicking.</p>
        </div>
        <Btn primary onClick={() => setEdit({})}><Plus size={16} /> New playbook</Btn>
      </div>

      {!data && <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}

      {open.length > 0 && (
        <section className="mt-6">
          <h2 className="text-[15px] font-black text-slate-900 dark:text-white mb-2">Continue where you stopped</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {open.slice(0, 6).map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => nav(`/Playbooks/run/${r.id}`)} className={cx(card, 'w-full p-3 text-left hover:border-[#2563c9] cursor-pointer flex items-center gap-3')}>
                  <Play size={18} className="text-ok-600 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold truncate text-slate-900 dark:text-white">{r.playbook_title}{r.subject ? ` · ${r.subject}` : ''}</span>
                    <span className="block text-[13px] text-slate-500">{r.done.length} of {r.total_steps} steps · started {when(r.date_started)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && (
        <section className="mt-6">
          <h2 className="text-[15px] font-black text-slate-900 dark:text-white mb-2">Your team’s playbooks</h2>
          {!data.playbooks.length && <p className={cx(card, 'p-5 text-[15px] text-slate-600 dark:text-slate-300')}>No playbooks yet. Start from one of the examples below, or click <b>New playbook</b>.</p>}
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {data.playbooks.map((p) => (
              <li key={p.id} className={cx(card, 'p-4 flex flex-col')}>
                <div className="flex items-start gap-2">
                  <h3 className="flex-1 min-w-0 text-[17px] font-black text-slate-900 dark:text-white break-words">{p.title}</h3>
                  <span className="shrink-0 text-slate-400" title={p.is_shared ? 'Everyone on the team can use it' : 'Only you can see it'}>{p.is_shared ? <Users size={16} /> : <Lock size={16} />}</span>
                </div>
                {p.description && <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-400 line-clamp-2">{p.description}</p>}
                <p className="mt-1 text-[13px] text-slate-500">{p.steps.length} {p.steps.length === 1 ? 'step' : 'steps'} · by {p.created_by_name || 'someone'}</p>
                <div className="mt-3 pt-1 flex items-center gap-2 mt-auto">
                  <Btn primary onClick={() => { setStart(p); setSubject(''); }}><Play size={15} /> Start</Btn>
                  <span className="flex-1" />
                  {p.can_edit && <button type="button" className={iconBtn} onClick={() => setEdit(p)} aria-label={`Edit ${p.title}`} title="Edit"><Pencil size={16} /></button>}
                  {p.can_edit && <button type="button" className={iconBtn} onClick={() => remove(p)} aria-label={`Delete ${p.title}`} title="Delete"><Trash2 size={16} /></button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && (
        <section className="mt-6">
          <h2 className="text-[15px] font-black text-slate-900 dark:text-white mb-2">Examples to start from</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {STARTERS.map((t) => (
              <li key={t.title}>
                <button type="button" onClick={() => setEdit({ ...t, steps: t.steps.map((s) => ({ ...blankStep(), ...s })) })} className={cx(card, 'w-full h-full p-3 text-left hover:border-[#2563c9] cursor-pointer')}>
                  <span className="block text-[15px] font-bold text-slate-900 dark:text-white">{t.title}</span>
                  <span className="block mt-0.5 text-[13px] text-slate-500">{t.steps.length} steps · {t.description}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && data.runs.length > 0 && (
        <section className="mt-6">
          <h2 className="text-[15px] font-black text-slate-900 dark:text-white mb-2 flex items-center gap-1.5"><History size={16} /> {mgmt ? 'Who ran what' : 'Your runs'}</h2>
          <div className={cx(card, 'overflow-x-auto')}>
            <table className="w-full text-[14px]">
              <thead>
                <tr className="text-left text-[12px] uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-slate-700">
                  <th className="px-3 py-2 font-bold">Playbook</th>{mgmt && <th className="px-3 py-2 font-bold">Person</th>}<th className="px-3 py-2 font-bold">For</th><th className="px-3 py-2 font-bold">Steps</th><th className="px-3 py-2 font-bold">Started</th><th className="px-3 py-2 font-bold">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.runs.slice(0, 50).map((r) => (
                  <tr key={r.id} onClick={() => nav(`/Playbooks/run/${r.id}`)} className="border-b last:border-0 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer text-slate-800 dark:text-slate-200">
                    <td className="px-3 py-2 font-semibold"><button type="button" className="text-left hover:underline cursor-pointer">{r.playbook_title}</button></td>
                    {mgmt && <td className="px-3 py-2">{r.user_name}</td>}
                    <td className="px-3 py-2">{r.subject || '—'}</td>
                    <td className="px-3 py-2 tabular-nums">{r.done.length} of {r.total_steps}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{when(r.date_started)}</td>
                    <td className="px-3 py-2"><span className={cx('text-[12px] font-bold px-2 py-0.5 rounded-full', r.date_finished ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300')}>{r.date_finished ? 'Finished' : 'In progress'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {edit && <Editor playbook={edit.title !== undefined ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
      {start && (
        <Modal title={`Start “${start.title}”`} onClose={() => setStart(null)}
          footer={<><Btn onClick={() => setStart(null)}>Cancel</Btn><Btn primary onClick={begin} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Start</Btn></>}>
          <label className={label} htmlFor="pb-subject">Who or what is this for? <span className="font-normal text-slate-500">(optional)</span></label>
          <input id="pb-subject" className={input} value={subject} maxLength={200} autoFocus onChange={(e) => setSubject(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && begin()} placeholder="e.g. a candidate’s name, or “this week”" />
          <p className="mt-2 text-[13px] text-slate-500">{start.steps.length} steps. You can stop any time and continue later.</p>
        </Modal>
      )}
    </Shell>
  );
}
