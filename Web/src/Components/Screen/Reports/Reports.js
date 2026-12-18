import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Send, CheckCircle2, Loader2, ChevronLeft, ChevronRight, ChevronDown, AlertTriangle, Pencil, CalendarDays, Clock3, Search } from 'lucide-react';
import { api, Btn, Modal, cx, iconBtn } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import PageHero from '../../Utils/PageHero';

/**
 * Daily work reports.
 *   Staff and managers: after the day's work, fill in the numbers for their department and what they did.
 *   Admin, HR and Managers: read everyone's reports for a day, see who has not submitted, and totals per department.
 */
const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const inputAuto = input.replace('w-full', 'w-auto');
const area = input.replace('h-10', 'py-2 min-h-[84px]');
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const card = 'rounded-xl sm:rounded-2xl border border-slate-200 sm:border-slate-200/80 dark:border-slate-700 bg-white dark:bg-[#1e1c26] sm:shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const nice = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const short = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const shift = (s, n) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const num = (f, v) => (f.money ? `$${Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : Number(v || 0).toLocaleString());
const TEAM_TONE = { HR: 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200', SALES: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200', MARKETING: 'bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200', RESUME: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200', COMPLIANCE: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100', OTHER: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' };

/** A recruiter's numbers per candidate, read-only. */
// Long = full application on the company site; Short = quick / easy apply
const CF = [['long_applications', 'Long applications'], ['short_applications', 'Short applications'], ['screenings', 'Screenings'], ['interviews', 'Interviews']];
const CF_TONE = {
  long_applications: 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40',
  short_applications: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40',
  screenings: 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40',
  interviews: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40',
};
const SHORT_LABEL = { long_applications: 'Long', short_applications: 'Short', screenings: 'Screenings', interviews: 'Interviews' };

/** A number with − and + (type a number too). Zero shows as an empty box with a grey 0. */
function Counter({ field, label: l, tone, value, onChange, who }) {
  const n = Number(value) || 0;
  const step = (d) => onChange(String(Math.max(0, n + d)));
  return (
    <div className="flex flex-col items-center">
      <span className={cx('text-[11px] font-black uppercase tracking-wide px-1.5 rounded mb-1', tone)}>{SHORT_LABEL[field] || l}</span>
      <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] overflow-hidden">
        <button type="button" onClick={() => step(-1)} disabled={n === 0} aria-label={`One less: ${l} for ${who}`}
          className="w-8 h-9 text-[18px] font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer">−</button>
        <input type="number" min="0" step="1" inputMode="numeric" aria-label={`${l} for ${who}`}
          className="w-12 h-9 text-center text-[15px] font-bold tabular-nums bg-transparent text-slate-900 dark:text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          value={n === 0 ? '' : value} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => onChange(e.target.value)} />
        <button type="button" onClick={() => step(1)} aria-label={`One more: ${l} for ${who}`}
          className="w-8 h-9 text-[18px] font-bold text-[#2563c9] hover:bg-sky-50 dark:hover:bg-white/10 cursor-pointer">+</button>
      </div>
    </div>
  );
}

/** Today's totals as small coloured chips. */
function TotalChips({ list }) {
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Totals">
      {CF.map(([k, l]) => (
        <span key={k} className={cx('inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold', CF_TONE[k])} title={l}>
          <span className="tabular-nums text-[14px] font-black">{(list || []).reduce((n, c) => n + (Number(c[k]) || 0), 0)}</span> {SHORT_LABEL[k]}
        </span>
      ))}
    </div>
  );
}

function CandidateTable({ list }) {
  if (!list?.length) return null;
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <p className="text-[12px] font-black uppercase tracking-wide text-slate-500">Candidates</p>
        <span className="flex-1" />
        <TotalChips list={list} />
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-700 rounded-lg border border-slate-200 dark:border-slate-700">
        {list.map((c) => (
          <li key={c.pipeline_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <span className="font-bold text-slate-900 dark:text-white min-w-[140px]">{c.name}</span>
            <span className="flex flex-wrap gap-1.5">
              {CF.filter(([k]) => Number(c[k]) > 0).map(([k]) => (
                <span key={k} className={cx('px-1.5 py-0.5 rounded text-[12px] font-bold', CF_TONE[k])}>{c[k]} {SHORT_LABEL[k]}</span>
              ))}
            </span>
            {c.note && <span className="text-[13px] text-slate-600 dark:text-slate-300 basis-full sm:basis-auto">{c.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One report, read-only. `fields` are the department's number fields. */
function ReportCard({ r, fields, showName = true }) {
  return (
    <article className={cx(card, 'p-4')}>
      <header className="flex flex-wrap items-center gap-2">
        {showName && <h3 className="text-[16px] font-black text-slate-900 dark:text-white">{r.user_name}</h3>}
        {!showName && <h3 className="text-[16px] font-black text-slate-900 dark:text-white">{nice(r.report_date)}</h3>}
        <span className={cx('text-[12px] font-black px-2 py-0.5 rounded', TEAM_TONE[r.team] || TEAM_TONE.OTHER)}>{r.team_label}</span>
        <span className="ml-auto text-[13px] text-slate-500">Submitted {new Date(r.submitted_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{r.edited ? ' · corrected' : ''}</span>
      </header>
      {fields?.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {fields.map((f) => (
            <div key={f.key} className="rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
              <dt className="text-[12px] text-slate-600 dark:text-slate-400">{f.label}</dt>
              <dd className="text-[20px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{num(f, r.numbers?.[f.key])}</dd>
            </div>
          ))}
        </dl>
      )}
      <CandidateTable list={r.candidates} />
      <div className="mt-3 space-y-2 text-[15px] text-slate-800 dark:text-slate-200">
        {r.summary && <div><p className="text-[12px] font-black uppercase tracking-wide text-slate-500">What I did</p><p className="whitespace-pre-wrap">{r.summary}</p></div>}
        {r.issues && <div><p className="text-[12px] font-black uppercase tracking-wide text-slate-500 flex items-center gap-1"><AlertTriangle size={12} /> Problems</p><p className="whitespace-pre-wrap">{r.issues}</p></div>}
        {r.tomorrow && <div><p className="text-[12px] font-black uppercase tracking-wide text-slate-500">Plan for next day</p><p className="whitespace-pre-wrap">{r.tomorrow}</p></div>}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ my report */
function MyReport() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [date, setDate] = useState('');
  const [numbers, setNumbers] = useState({});
  const [summary, setSummary] = useState('');
  const [issues, setIssues] = useState('');
  const [tomorrow, setTomorrow] = useState('');
  const [cands, setCands] = useState({}); // pipeline_id → { applications, screenings, interviews, note }
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (d) => {
    const r = await api('getMyWorkReport', d ? { date: d } : {});
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load your report'); return; }
    setData(r.data); setDate(r.data.date);
    const rep = r.data.report;
    setNumbers(rep?.numbers || {}); setSummary(rep?.summary || ''); setIssues(rep?.issues || ''); setTomorrow(rep?.tomorrow || '');
    setCands(Object.fromEntries((rep?.candidates || []).map((c) => [c.pipeline_id, c])));
    setEditing(!rep);
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    const candidates = Object.entries(cands).map(([id, c]) => ({ ...c, pipeline_id: Number(id) }));
    const anyCandidate = candidates.some((c) => CF.some(([k]) => Number(c[k]) > 0) || String(c.note || '').trim());
    if (summary.trim().length < 10 && !anyCandidate) { toast.error('Write a few words about what you did today, or fill in your candidates'); return; }
    setBusy(true);
    const r = await api('saveWorkReport', { date, numbers, summary, issues, tomorrow, candidates });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not submit'); return; }
    toast.success('Report submitted.');
    load(date);
  };

  if (!data) return <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>;
  if (!data.can_submit) return null;
  const fields = data.form?.fields || [];
  const rep = data.report;

  const field = 'w-full px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[16px] text-slate-900 dark:text-white outline-none placeholder:text-slate-400 focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20';
  const soft = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
  const head = 'text-[16px] font-black text-slate-900 dark:text-white';
  const stepNum = (k, d) => setNumbers((n) => ({ ...n, [k]: String(Math.max(0, (Number(n[k]) || 0) + d)) }));

  return (
    <>
      {/* today's status: which department, which day, sent or not */}
      <section className={cx(soft, 'mt-4 p-4 flex items-center gap-3')} aria-labelledby="my-report-h">
        <span className={cx('w-11 h-11 rounded-xl flex items-center justify-center shrink-0', rep && !editing ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-brand-800/10 text-brand-800 dark:bg-white/10 dark:text-white')}>
          {rep && !editing ? <CheckCircle2 size={22} /> : <ClipboardList size={22} />}
        </span>
        <div className="flex-1 min-w-0">
          <h2 id="my-report-h" className="text-[17px] font-black text-slate-900 dark:text-white truncate">{rep ? (editing ? 'Correct my report' : 'Report sent') : 'My report'}</h2>
          <p className="text-[13px] text-slate-500 truncate flex items-center gap-1.5"><CalendarDays size={14} aria-hidden="true" className="shrink-0" /> Today · {short(date)}</p>
        </div>
        <span className={cx('text-[12px] font-black px-2.5 py-1 rounded-full whitespace-nowrap', TEAM_TONE[data.team] || TEAM_TONE.OTHER)}>{data.form?.label}</span>
      </section>

      {rep && !editing ? (
        <>
          <div className="mt-3"><ReportCard r={rep} fields={fields} showName={false} /></div>
          <button type="button" onClick={() => setEditing(true)}
            className="mt-3 w-full sm:w-auto h-12 px-5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[15px] font-black text-slate-800 dark:text-white inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer">
            <Pencil size={16} /> Correct this report
          </button>
        </>
      ) : (
        <>
          {fields.length > 0 && (
            <section className={cx(soft, 'mt-3')} aria-label="Today's numbers">
              <h3 className={cx(head, 'px-4 pt-4')}>Today's numbers</h3>
              <p className="px-4 text-[13px] text-slate-500">Tap + for each one, or type the number.</p>
              <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 sm:gap-x-6 px-4 pb-2 divide-y sm:divide-y-0 divide-slate-100 dark:divide-slate-700/70">
                {fields.map((f) => (
                  <li key={f.key} className="flex items-center gap-3 py-2.5">
                    <label className="flex-1 min-w-0 text-[15px] font-bold text-slate-800 dark:text-slate-200 leading-snug" htmlFor={`n-${f.key}`}>{f.label}</label>
                    {f.money ? (
                      <div className="relative w-[132px] shrink-0">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[16px] font-bold text-slate-400" aria-hidden="true">$</span>
                        <input id={`n-${f.key}`} type="number" min="0" step="0.01" inputMode="decimal" className={cx(field, 'keep-size h-11 pl-7 text-right font-black tabular-nums')}
                          value={numbers[f.key] ?? ''} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => setNumbers((n) => ({ ...n, [f.key]: e.target.value }))} />
                      </div>
                    ) : (
                      <div className="flex items-center shrink-0 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] overflow-hidden">
                        <button type="button" onClick={() => stepNum(f.key, -1)} disabled={!(Number(numbers[f.key]) > 0)} aria-label={`One less: ${f.label}`}
                          className="w-11 h-11 text-[22px] font-bold text-slate-500 active:bg-slate-100 dark:active:bg-white/10 disabled:opacity-30 cursor-pointer">−</button>
                        <input id={`n-${f.key}`} type="number" min="0" step="1" inputMode="numeric"
                          className="keep-size w-12 h-11 text-center text-[18px] font-black tabular-nums bg-transparent text-slate-900 dark:text-white outline-none placeholder:text-slate-400 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={numbers[f.key] ?? ''} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => setNumbers((n) => ({ ...n, [f.key]: e.target.value }))} />
                        <button type="button" onClick={() => stepNum(f.key, 1)} aria-label={`One more: ${f.label}`}
                          className="w-11 h-11 text-[22px] font-bold bg-brand-800 text-white active:bg-[#4a2f9c] cursor-pointer">+</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.my_candidates?.length > 0 && (
            <section className={cx(soft, 'mt-3 p-4')} aria-label="My candidates">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <h3 className={head}>My candidates</h3>
                <span className="text-[13px] text-slate-500">{data.my_candidates.length}</span>
                <span className="flex-1" />
                <TotalChips list={Object.values(cands)} />
              </div>
              <div className="grid gap-2.5">
                {data.my_candidates.map((c) => {
                  const v = cands[c.pipeline_id] || {};
                  const set = (k, val) => setCands((all) => ({ ...all, [c.pipeline_id]: { ...(all[c.pipeline_id] || {}), [k]: val } }));
                  const busyRow = CF.some(([k]) => Number(v[k]) > 0);
                  return (
                    <div key={c.pipeline_id} className={cx('rounded-xl border p-3 transition-colors', busyRow ? 'border-brand-800/40 bg-brand-800/[0.04] dark:bg-white/5' : 'border-slate-200 dark:border-slate-700')}>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                        <div className="flex items-center gap-2.5 min-w-[180px] flex-1">
                          <span className="w-9 h-9 rounded-full bg-brand-800 text-white flex items-center justify-center text-[14px] font-black shrink-0">{(c.name || '?').charAt(0)}</span>
                          <div className="min-w-0">
                            <p className="text-[15px] font-bold text-slate-900 dark:text-white truncate">{c.name}</p>
                            {c.job_role && <p className="text-[12px] text-slate-500 truncate">{c.job_role}</p>}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
                          {CF.map(([k, l]) => <Counter key={k} field={k} label={l} tone={CF_TONE[k]} value={v[k]} onChange={(val) => set(k, val)} who={c.name} />)}
                        </div>
                      </div>
                      <input aria-label={`Note for ${c.name}`} className="mt-2.5 w-full h-10 px-3 rounded-lg border border-transparent bg-slate-50 dark:bg-white/5 text-[15px] text-slate-900 dark:text-white outline-none placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#16151c] focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20"
                        value={v.note || ''} maxLength={300} onChange={(e) => set('note', e.target.value)} placeholder="Add a note (optional)" />
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className={cx(soft, 'mt-3 p-4')} aria-label="About your day">
            <label className={cx(head, 'block')} htmlFor="rep-summary">What did you do today?</label>
            <p className="text-[13px] text-slate-500 mb-2">A few lines are enough.</p>
            <textarea id="rep-summary" className={cx(field, 'keep-size py-3 min-h-[120px]')} value={summary} maxLength={5000} onChange={(e) => setSummary(e.target.value)} placeholder="The main things you worked on, who you spoke to, results…" />
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[14px] font-black text-slate-900 dark:text-white mb-1.5" htmlFor="rep-issues">Any problems? <span className="font-normal text-slate-500">(optional)</span></label>
                <textarea id="rep-issues" className={cx(field, 'keep-size py-3 min-h-[84px]')} value={issues} maxLength={3000} onChange={(e) => setIssues(e.target.value)} placeholder="Anything that slowed you down or needs help" />
              </div>
              <div>
                <label className="block text-[14px] font-black text-slate-900 dark:text-white mb-1.5" htmlFor="rep-tomorrow">Plan for the next day <span className="font-normal text-slate-500">(optional)</span></label>
                <textarea id="rep-tomorrow" className={cx(field, 'keep-size py-3 min-h-[84px]')} value={tomorrow} maxLength={3000} onChange={(e) => setTomorrow(e.target.value)} placeholder="What you will start with" />
              </div>
            </div>
          </section>

          <div className="mt-4 flex gap-2">
            {rep && <button type="button" onClick={() => load(date)} className="h-12 px-5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1e1c26] text-[15px] font-black text-slate-800 dark:text-white whitespace-nowrap cursor-pointer">Cancel</button>}
            <button type="button" onClick={submit} disabled={busy}
              className="flex-1 sm:flex-none sm:min-w-[220px] h-12 px-6 rounded-xl bg-brand-800 hover:bg-[#4a2f9c] text-white text-[16px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60">
              {busy ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />} {rep ? 'Save correction' : 'Submit report'}
            </button>
          </div>
        </>
      )}

      {data.recent.length > 0 && (
        <section className="mt-5">
          <h2 className="text-[15px] font-black text-slate-900 dark:text-white mb-2">My earlier reports</h2>
          <ul className={cx(card, 'divide-y divide-slate-100 dark:divide-slate-800')}>
            {data.recent.map((r) => (
              <li key={r.id} className="px-4 py-2.5">
                <p className="text-[14px] font-bold text-slate-900 dark:text-white">{nice(r.report_date)}</p>
                <p className="text-[14px] text-slate-600 dark:text-slate-300 line-clamp-2">{fields.filter((f) => Number(r.numbers?.[f.key])).map((f) => `${f.label}: ${num(f, r.numbers[f.key])}`).join(' · ')}{fields.some((f) => Number(r.numbers?.[f.key])) ? ' — ' : ''}{r.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ everyone (Admin, HR, Managers) */
function TeamReports({ today }) {
  const toast = useToast();
  const [date, setDate] = useState(today);
  const [team, setTeam] = useState('');
  const [data, setData] = useState(null);
  const [person, setPerson] = useState(null);   // { name, reports, forms } for one person's history
  const [show, setShow] = useState('all');        // all | sent | waiting
  const [find, setFind] = useState('');
  const [openId, setOpenId] = useState(null);       // the sent report opened in the list

  const load = useCallback(async () => {
    const r = await api('getWorkReports', { date, team });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load the reports'); return; }
    setData(r.data);
  }, [date, team, toast]);
  useEffect(() => { load(); }, [load]);

  const openPerson = async (id, name) => {
    const r = await api('getWorkReportHistory', { user_id: id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load'); return; }
    setPerson({ name, ...r.data });
  };
  const fieldsOf = (t) => data?.forms?.[t]?.fields || [];

  return (
    <>
      <div className={cx(card, 'mt-4 p-3 flex flex-wrap items-center gap-3')}>
        <div className="flex items-center gap-1">
          <button type="button" className={iconBtn} onClick={() => setDate(shift(date, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
          <input type="date" aria-label="Day" className={inputAuto} value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button type="button" className={iconBtn} onClick={() => setDate(shift(date, 1))} disabled={date >= today} aria-label="Next day"><ChevronRight size={18} /></button>
          {date !== today && <Btn className="ml-1" onClick={() => setDate(today)}>Today</Btn>}
        </div>
        <span className="flex-1" />
        <label htmlFor="rep-team" className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Department</label>
        <select id="rep-team" className={inputAuto} value={team} onChange={(e) => setTeam(e.target.value)}>
          {data?.all_teams && <option value="">All departments</option>}
          {(data?.teams || []).map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      </div>

      {!data ? <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p> : (() => {
        // one list of everyone: who sent the day's report (open it to read) and who has not yet
        const sent = data.reports.map((r) => ({ id: `r${r.id}`, uid: r.user_id, name: r.user_name, team: r.team, dept: r.team_label, r }));
        const waiting = data.missing.map((u) => ({ id: `m${u.id}`, uid: u.id, name: u.name, team: u.team, dept: u.team_label, r: null }));
        const total = sent.length + waiting.length;
        const pct = total ? Math.round((sent.length / total) * 100) : 0;
        const rows = (show === 'sent' ? sent : show === 'waiting' ? waiting : [...sent, ...waiting].sort((a, b) => a.name.localeCompare(b.name)))
          .filter((x) => !find.trim() || x.name.toLowerCase().includes(find.trim().toLowerCase()));
        const isToday = date === today;
        const tabs = [['all', 'Everyone', total], ['sent', 'Sent', sent.length], ['waiting', 'Not sent yet', waiting.length]];
        return (
          <>
            {/* how many have sent their report: one sentence and a bar */}
            <section className={cx(card, 'mt-3 p-4 sm:p-5')} aria-label="Who has sent a report">
              <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                <div className="flex-1 min-w-[220px]">
                  <p className="text-[13px] font-bold text-slate-500">{isToday ? 'Today' : nice(date)}</p>
                  <p className="text-[22px] sm:text-[26px] font-black text-slate-900 dark:text-white leading-tight">
                    {sent.length} of {total} {total === 1 ? 'person' : 'people'} sent their report
                  </p>
                </div>
                <div className="flex gap-2">
                  <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 text-[14px] font-black"><CheckCircle2 size={16} /> {sent.length} sent</span>
                  <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200 text-[14px] font-black"><Clock3 size={16} /> {waiting.length} waiting</span>
                </div>
              </div>
              <div className="mt-3 h-3 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% sent`}>
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
              </div>
              {waiting.length > 0 && isToday && <p className="mt-2 text-[13px] text-slate-500">Reports are sent after the day's work, so most come in at the end of the day.</p>}
            </section>

            {/* the list: everyone, or only those who sent, or only those who have not */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800" role="tablist" aria-label="Show">
                {tabs.map(([k, t, n]) => (
                  <button key={k} type="button" role="tab" aria-selected={show === k} onClick={() => setShow(k)}
                    className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold cursor-pointer whitespace-nowrap', show === k ? 'bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300')}>
                    {t} <span className="tabular-nums text-slate-400">{n}</span>
                  </button>
                ))}
              </div>
              <span className="flex-1" />
              <label className="relative w-full sm:w-64">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input className={cx(input, 'pl-9')} placeholder="Find a person" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a person" />
              </label>
            </div>

            <ul className={cx(card, 'mt-2 divide-y divide-slate-100 dark:divide-slate-700/70 overflow-hidden')}>
              {rows.map((x) => {
                const fields = fieldsOf(x.team);
                const open = openId === x.id;
                const chips = x.r ? fields.filter((f) => Number(x.r.numbers?.[f.key]) > 0).slice(0, 4) : [];
                const ini = String(x.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
                return (
                  <li key={x.id}>
                    <button type="button" disabled={!x.r} onClick={() => setOpenId(open ? null : x.id)} aria-expanded={x.r ? open : undefined}
                      className={cx('w-full flex items-center gap-3 px-4 py-3 text-left', x.r ? 'hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer' : 'cursor-default')}>
                      <span className={cx('w-10 h-10 rounded-full flex items-center justify-center text-[14px] font-black shrink-0', x.r ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300')}>{ini}</span>
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-[15.5px] font-bold text-slate-900 dark:text-white truncate">{x.name}</span>
                          <span className={cx('text-[11.5px] font-black px-2 py-0.5 rounded', TEAM_TONE[x.team] || TEAM_TONE.OTHER)}>{x.dept}</span>
                        </span>
                        <span className="block text-[13.5px] text-slate-600 dark:text-slate-300 truncate">
                          {x.r
                            ? (chips.length ? chips.map((f) => `${f.label}: ${num(f, x.r.numbers[f.key])}`).join(' · ') + (x.r.summary ? ' — ' : '') : '') + (x.r.summary || 'Report sent')
                            : 'No report yet'}
                        </span>
                      </span>
                      {x.r
                        ? <span className="shrink-0 inline-flex items-center gap-1 text-[13px] font-black text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={16} /> <span className="hidden sm:inline">Sent {new Date(x.r.submitted_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span><ChevronDown size={16} className={cx('ml-1 text-slate-400 transition-transform', open && 'rotate-180')} /></span>
                        : <span className="shrink-0 text-[13px] font-black px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">Not sent yet</span>}
                    </button>
                    {open && x.r && (
                      <div className="px-4 pb-4 bg-slate-50/60 dark:bg-white/[0.02]">
                        <ReportCard r={x.r} fields={fields} showName={false} />
                        <button type="button" onClick={() => openPerson(x.uid, x.name)} className="mt-2 text-[13.5px] font-bold text-[#2563c9] dark:text-[#38bdf8] hover:underline cursor-pointer">See {x.name}’s earlier reports</button>
                      </div>
                    )}
                  </li>
                );
              })}
              {rows.length === 0 && (
                <li className="px-4 py-8 text-center text-[15px] text-slate-600 dark:text-slate-300">
                  {find.trim() ? 'Nobody with that name.' : show === 'sent' ? 'Nobody has sent a report for this day yet.' : show === 'waiting' ? 'Everyone has sent their report.' : 'No staff to show.'}
                </li>
              )}
            </ul>

            {/* the day's totals, once reports are in */}
            {(data.totals.length > 0 || (data.candidate_totals && Object.values(data.candidate_totals).some((n) => n > 0))) && (
              <section className="mt-5" aria-label="Totals for the day">
                <h2 className="mb-2 text-[15px] font-black text-slate-900 dark:text-white">Totals for the day</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {data.candidate_totals && Object.values(data.candidate_totals).some((n) => n > 0) && (
                    <div className={cx(card, 'p-4')}>
                      <p className="text-[14px] font-black text-slate-900 dark:text-white">Recruiters' candidate work</p>
                      <dl className="mt-2 grid grid-cols-2 gap-2">
                        {CF.map(([k, l]) => (
                          <div key={k} className={cx('rounded-lg px-3 py-2', CF_TONE[k])}>
                            <dt className="text-[12px] font-bold">{l}</dt>
                            <dd className="text-[22px] font-black tabular-nums leading-tight">{data.candidate_totals[k] || 0}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                  {data.totals.map((t) => (
                    <div key={t.team} className={cx(card, 'p-4')}>
                      <p className="text-[14px] font-black text-slate-900 dark:text-white">{t.label} <span className="font-bold text-slate-500">· {t.reports} {t.reports === 1 ? 'report' : 'reports'}</span></p>
                      <dl className="mt-2 grid grid-cols-2 gap-2">
                        {t.fields.map((f) => (
                          <div key={f.key} className="rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                            <dt className="text-[12px] text-slate-600 dark:text-slate-400">{f.label}</dt>
                            <dd className="text-[20px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{num(f, f.total)}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        );
      })()}

      {person && (
        <Modal wide title={`${person.name}: reports`} onClose={() => setPerson(null)} footer={<Btn onClick={() => setPerson(null)}>Close</Btn>}>
          {!person.reports.length ? <p className="text-[15px] text-slate-600 dark:text-slate-300">No reports yet.</p>
            : <div className="space-y-3">{person.reports.map((r) => <ReportCard key={r.id} r={r} fields={person.forms?.[r.team]?.fields || []} showName={false} />)}</div>}
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ page */
export default function Reports() {
  const [info, setInfo] = useState(null);
  const [tab, setTab] = useState('');
  useEffect(() => {
    api('getMyWorkReport').then((r) => {
      if (r?.error !== 'False') { setInfo({ can_submit: false, can_see_all: false }); return; }
      setInfo(r.data);
      setTab(r.data.can_see_all ? 'team' : 'mine');
    });
  }, []);

  return (
    <div className="w-full max-w-[1180px] mx-auto">
      <PageHero icon={ClipboardList} eyebrow={new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })} title="Work reports" text={info?.can_see_all ? (info.all_teams ? 'What each person did today, by department, and who has not submitted.' : 'What each person in your department did today, and who has not submitted.') : 'After your work is done, submit today’s report.'} />
      {!info && <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      {info && info.can_see_all && info.can_submit && (
        <div className="mt-4 inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800" role="tablist">
          {[['team', 'Everyone’s reports'], ['mine', 'My report']].map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cx('h-9 px-3.5 rounded-lg text-[14px] font-bold cursor-pointer', tab === k ? 'bg-white dark:bg-[#1e1c26] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300')}>{t}</button>
          ))}
        </div>
      )}
      {info && tab === 'team' && info.can_see_all && <TeamReports today={info.today} />}
      {info && tab === 'mine' && <MyReport />}
      {info && !info.can_see_all && !info.can_submit && <p className={cx(card, 'mt-4 p-4 text-[15px] text-slate-600 dark:text-slate-300')}>Work reports are not part of your account.</p>}
    </div>
  );
}
