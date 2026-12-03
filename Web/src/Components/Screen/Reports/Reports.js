import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Send, CheckCircle2, Loader2, ChevronLeft, ChevronRight, AlertTriangle, Users, Pencil, CalendarDays } from 'lucide-react';
import { api, Btn, Modal, cx, iconBtn } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Daily work reports.
 *   Staff and managers: after the day's work, fill in the numbers for their department and what they did.
 *   Admin, HR and Managers: read everyone's reports for a day, see who has not submitted, and totals per department.
 */
const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const inputAuto = input.replace('w-full', 'w-auto');
const area = input.replace('h-10', 'py-2 min-h-[84px]');
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const nice = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const short = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const shift = (s, n) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const num = (f, v) => (f.money ? `$${Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : Number(v || 0).toLocaleString());
const TEAM_TONE = { SALES: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200', MARKETING: 'bg-violet-100 text-violet-800 dark:bg-violet-900/50 dark:text-violet-200', RESUME: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200', COMPLIANCE: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100', OTHER: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' };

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

  return (
    <>
      <section className={cx(card, 'mt-4 p-4 sm:p-5')} aria-labelledby="my-report-h">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="my-report-h" className="text-[18px] font-black text-slate-900 dark:text-white">My report</h2>
          <span className={cx('text-[12px] font-black px-2 py-0.5 rounded', TEAM_TONE[data.team] || TEAM_TONE.OTHER)}>{data.form?.label}</span>
          <span className="flex-1" />
          {/* Always today's report (the day cannot be changed) */}
          <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-100 dark:bg-white/5 text-[13px] font-bold text-[#3c267e] dark:text-white">
            <CalendarDays size={15} className="text-slate-500" aria-hidden="true" /> Today · {short(date)}
          </span>
        </div>

        {rep && !editing ? (
          <>
            <p className="mt-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-3 py-2 text-[15px] font-bold flex items-center gap-2"><CheckCircle2 size={18} /> Submitted for {nice(date)}.</p>
            <div className="mt-3"><ReportCard r={rep} fields={fields} showName={false} /></div>
            <Btn className="mt-3" onClick={() => setEditing(true)}><Pencil size={15} /> Correct this report</Btn>
          </>
        ) : (
          <>
            {fields.length > 0 && (
              <div className={`mt-4 grid grid-cols-2 sm:grid-cols-3 ${fields.length > 5 ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3`}>
                {fields.map((f) => (
                  <div key={f.key}>
                    <label className={label} htmlFor={`n-${f.key}`}>{f.label}{f.money ? ' ($)' : ''}</label>
                    <input id={`n-${f.key}`} type="number" min="0" step={f.money ? '0.01' : '1'} inputMode={f.money ? 'decimal' : 'numeric'} className={input}
                      value={numbers[f.key] ?? ''} placeholder="0" onChange={(e) => setNumbers((n) => ({ ...n, [f.key]: e.target.value }))} />
                  </div>
                ))}
              </div>
            )}
            {data.my_candidates?.length > 0 && (
              <section className="mt-5" aria-label="My candidates">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <h3 className="text-[15px] font-black text-slate-900 dark:text-white">My candidates</h3>
                  <span className="text-[13px] text-slate-500">{data.my_candidates.length} · numbers for {nice(date)}</span>
                  <span className="flex-1" />
                  <TotalChips list={Object.values(cands)} />
                </div>
                <div className="grid gap-2.5">
                  {data.my_candidates.map((c) => {
                    const v = cands[c.pipeline_id] || {};
                    const set = (k, val) => setCands((all) => ({ ...all, [c.pipeline_id]: { ...(all[c.pipeline_id] || {}), [k]: val } }));
                    const busyRow = CF.some(([k]) => Number(v[k]) > 0);
                    return (
                      <div key={c.pipeline_id} className={cx('rounded-xl border p-3 transition-colors', busyRow ? 'border-[#2563c9]/40 bg-sky-50/40 dark:bg-sky-950/20' : 'border-slate-200 dark:border-slate-700')}>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                          <div className="flex items-center gap-2.5 min-w-[180px] flex-1">
                            <span className="w-9 h-9 rounded-full bg-[#3c267e] text-white flex items-center justify-center text-[14px] font-black shrink-0">{(c.name || '?').charAt(0)}</span>
                            <div className="min-w-0">
                              <p className="text-[15px] font-bold text-slate-900 dark:text-white truncate">{c.name}</p>
                              {c.job_role && <p className="text-[12px] text-slate-500 truncate">{c.job_role}</p>}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {CF.map(([k, l]) => <Counter key={k} field={k} label={l} tone={CF_TONE[k]} value={v[k]} onChange={(val) => set(k, val)} who={c.name} />)}
                          </div>
                        </div>
                        <input aria-label={`Note for ${c.name}`} className="mt-2.5 w-full h-9 px-3 rounded-lg border border-transparent bg-slate-50 dark:bg-white/5 text-[14px] text-slate-900 dark:text-white outline-none placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#16151c] focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/20"
                          value={v.note || ''} maxLength={300} onChange={(e) => set('note', e.target.value)} placeholder="Add a note (optional), e.g. Interview with Acme on Friday" />
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            <label className={cx(label, 'mt-4')} htmlFor="rep-summary">What did you do today?</label>
            <textarea id="rep-summary" className={cx(area, 'min-h-[120px]')} value={summary} maxLength={5000} onChange={(e) => setSummary(e.target.value)} placeholder="The main things you worked on, candidates or clients you spoke to, results…" />
            <div className="mt-3 grid sm:grid-cols-2 gap-3">
              <div>
                <label className={label} htmlFor="rep-issues">Any problems? <span className="font-normal text-slate-500">(optional)</span></label>
                <textarea id="rep-issues" className={area} value={issues} maxLength={3000} onChange={(e) => setIssues(e.target.value)} placeholder="Anything that slowed you down or needs help" />
              </div>
              <div>
                <label className={label} htmlFor="rep-tomorrow">Plan for the next day <span className="font-normal text-slate-500">(optional)</span></label>
                <textarea id="rep-tomorrow" className={area} value={tomorrow} maxLength={3000} onChange={(e) => setTomorrow(e.target.value)} placeholder="What you will start with" />
              </div>
            </div>
            <div className="mt-4 flex gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
              <Btn primary onClick={submit} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} {rep ? 'Save correction' : 'Submit report'}</Btn>
              {rep && <Btn onClick={() => load(date)}>Cancel</Btn>}
            </div>
          </>
        )}
      </section>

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

      {!data ? <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p> : (
        <>
          <div className="mt-3 grid sm:grid-cols-3 gap-3">
            <div className={cx(card, 'p-3')}>
              <p className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Submitted</p>
              <p className="text-[26px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{data.submitted} <span className="text-[15px] font-bold text-slate-500">of {data.expected} staff</span></p>
            </div>
            <div className={cx(card, 'p-3 sm:col-span-2')}>
              <p className="text-[13px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5"><Users size={14} /> Not submitted yet ({data.missing.length})</p>
              {data.missing.length
                ? <p className="mt-1 flex flex-wrap gap-1.5">{data.missing.map((u) => <span key={u.id} className="text-[13px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200">{u.name} · {u.team_label}</span>)}</p>
                : <p className="mt-1 text-[15px] font-bold text-emerald-700 dark:text-emerald-400">Everyone has submitted.</p>}
            </div>
          </div>

          {data.candidate_totals && Object.values(data.candidate_totals).some((n) => n > 0) && (
            <section className={cx(card, 'mt-3 p-3')} aria-label="Candidate work totals">
              <h3 className="text-[13px] font-black uppercase tracking-wide text-slate-500">Recruiters' candidate work · all reports this day</h3>
              <dl className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-2xl">
                {CF.map(([k, l]) => (
                  <div key={k} className="rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                    <dt className="text-[12px] text-slate-600 dark:text-slate-400">{l}</dt>
                    <dd className="text-[20px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{data.candidate_totals[k] || 0}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {data.totals.map((t) => (
            <section key={t.team} className={cx(card, 'mt-3 p-3')} aria-label={`${t.label} totals`}>
              <h2 className="text-[14px] font-black text-slate-900 dark:text-white">{t.label} total <span className="font-bold text-slate-500">· {t.reports} {t.reports === 1 ? 'report' : 'reports'}</span></h2>
              <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
                {t.fields.map((f) => <div key={f.key} className="flex items-baseline gap-1.5"><dt className="text-[13px] text-slate-600 dark:text-slate-400">{f.label}</dt><dd className="text-[17px] font-black text-slate-900 dark:text-white tabular-nums">{num(f, f.total)}</dd></div>)}
              </dl>
            </section>
          ))}

          <h2 className="mt-5 mb-2 text-[15px] font-black text-slate-900 dark:text-white">Reports for {nice(date)}</h2>
          {!data.reports.length && <p className={cx(card, 'p-4 text-[15px] text-slate-600 dark:text-slate-300')}>No reports for this day yet.</p>}
          <div className="space-y-3">
            {data.reports.map((r) => (
              <div key={r.id}>
                <ReportCard r={r} fields={fieldsOf(r.team)} />
                <button type="button" onClick={() => openPerson(r.user_id, r.user_name)} className="mt-1 text-[13px] font-bold text-[#2563c9] dark:text-[#0891b2] hover:underline cursor-pointer">See {r.user_name}’s earlier reports</button>
              </div>
            ))}
          </div>
        </>
      )}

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
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3">
        <span className="hidden sm:flex w-11 h-11 rounded-xl bg-[#3c267e] text-white items-center justify-center shrink-0"><ClipboardList size={22} /></span>
        <div className="flex-1 min-w-[200px]">
          <h1 className="hidden sm:block text-[26px] leading-tight font-black text-slate-900 dark:text-white">Work reports</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">{info?.can_see_all ? (info.all_teams ? 'What each person did today, by department, and who has not submitted.' : 'What each person in your department did today, and who has not submitted.') : 'After your work is done, submit today’s report.'}</p>
        </div>
      </div>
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
