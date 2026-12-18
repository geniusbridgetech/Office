import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Loader2, LogIn, Check, Pencil, Mail, ShieldCheck, FileText } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * Claude applies by itself, in the candidate's own browser profile in the desktop app (their Gmail sign-in is kept there,
 * so switching candidates never asks again). Once per candidate a person signs in to their Gmail and fills the answers only
 * the candidate can give (visa, salary, notice …) and their permission. After that Run Auto Apply finds jobs and applies.
 */
export const browser = () => (typeof window !== 'undefined' ? window.electronAPI?.autoApplyBrowser : null);
// Sites that forbid automatic applying (they block or ban the account): Claude never applies there
const NO_BOTS = /(^|\.)(linkedin\.com|naukri\.com|indeed\.[a-z.]+|glassdoor\.[a-z.]+|monster\.[a-z.]+|ziprecruiter\.com)$/i;
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const PASS_APPLY = 4;

const YN = ['', 'Yes', 'No'];
// Every answer Claude may use on application forms, in groups. [key, label, text | options, placeholder]
const GROUPS = [
  ['Contact', [['first_name', 'First name'], ['last_name', 'Last name'], ['email', 'Email on applications'], ['phone', 'Phone'],
    ['linkedin_url', 'LinkedIn link'], ['portfolio_url', 'Portfolio / GitHub / website']]],
  ['Address', [['address_line', 'Street address'], ['city', 'City'], ['state', 'State'], ['zip', 'ZIP / PIN code'], ['country', 'Country']]],
  ['Work', [['job_title', 'Job title applying for'], ['current_title', 'Current title'], ['current_employer', 'Current employer'],
    ['currently_employed', 'Working now?', YN], ['years_experience', 'Years of experience', null, 'e.g. 7'], ['notice_period', 'Notice period', null, 'e.g. 30 days'],
    ['availability', 'Can start', null, 'e.g. 2 weeks after offer'], ['reason_for_change', 'Reason for change']]],
  ['Visa and pay', [['visa_status', 'Work permit / citizenship', null, 'e.g. Indian citizen, H-1B, Green Card'], ['sponsorship_override', 'Needs visa sponsorship?', YN],
    ['first_us_entry', 'First US entry (if any)'], ['previous_salary', 'Current salary', null, 'e.g. 18 LPA'],
    ['expected_salary_annual', 'Expected salary (yearly)', null, 'e.g. 24 LPA'], ['expected_salary_hourly', 'Expected rate (hourly)', null, 'e.g. $60/hr']]],
  ['Preferences', [['work_mode', 'Work mode', ['', 'Onsite', 'Hybrid', 'Remote', 'Remote, Hybrid', 'Onsite, Hybrid, Remote']], ['willing_to_relocate', 'Willing to relocate?', YN],
    ['willing_to_travel', 'Willing to travel?', YN], ['travel_percent', 'Travel up to', null, 'e.g. 25%'], ['drivers_license', "Driver's license?", YN]]],
  ['Education', [['bachelors_degree', "Bachelor's degree"], ['bachelors_field', "Bachelor's subject"], ['bachelors_university', "Bachelor's university"], ['bachelors_end', "Bachelor's year finished"],
    ['masters_degree', "Master's degree"], ['masters_field', "Master's subject"], ['masters_university', "Master's university"], ['masters_end', "Master's year finished"],
    ['other_courses', 'Certificates and courses']]],
  ['Voluntary (blank = prefer not to say)', [['gender', 'Gender', ['', 'Female', 'Male', 'Non-binary']],
    ['race', 'Race / ethnicity', ['', 'Asian', 'Black or African American', 'Hispanic or Latino', 'White', 'Two or more races', 'Native Hawaiian or Pacific Islander', 'American Indian or Alaska Native']],
    ['veteran_status', 'Veteran status', ['', 'Not a protected veteran', 'Protected veteran']], ['disability_status', 'Disability', ['', 'No', 'Yes']],
    ['date_of_birth', 'Date of birth', null, 'only if forms ask']]],
];

/** Answers read from the candidate's CV (Claude read it on upload), for the blank boxes. Never visa, pay or voluntary answers. */
const fromCv = (d = {}) => {
  const [first, ...rest] = String(d.name || '').trim().split(/\s+/);
  const loc = String(d.location || '').split(',').map((x) => x.trim()).filter(Boolean);
  const exp = Array.isArray(d.experience) ? d.experience : [];
  const now = exp.find((x) => /present|current|now|till date|to date/i.test(x.end || ''));
  const edu = Array.isArray(d.education) ? d.education : [];
  const isMaster = (e) => /master|m\.?\s?tech|m\.?\s?sc|mba|m\.?\s?s\b|m\.?\s?e\b|m\.?\s?a\b|m\.?\s?com|mca|pgd/i.test(e.degree || '');
  const ba = edu.find((e) => !isMaster(e) && /bachelor|b\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|b\.?\s?a\b|b\.?\s?com|bca|bba|be\b/i.test(e.degree || '')) || edu.find((e) => !isMaster(e));
  const ma = edu.find(isMaster);
  const out = {
    first_name: first || '', last_name: rest.join(' '), email: d.email, phone: d.phone,
    linkedin_url: d.linkedin, portfolio_url: d.website || d.github,
    city: loc[0] || '', state: loc.length > 2 ? loc[1] : '', country: loc.length > 1 ? loc[loc.length - 1] : '',
    job_title: d.headline || d.current_title, current_title: d.current_title || now?.title, current_employer: d.current_company || now?.company,
    currently_employed: now ? 'Yes' : '', years_experience: d.total_experience_years ? String(d.total_experience_years) : '',
    notice_period: d.notice_period,
    bachelors_degree: ba?.degree, bachelors_field: ba?.field, bachelors_university: ba?.school, bachelors_end: ba?.year,
    masters_degree: ma?.degree, masters_field: ma?.field, masters_university: ma?.school, masters_end: ma?.year,
    other_courses: (d.certifications || []).join(', '),
  };
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, String(v || '').trim().slice(0, 300)]).filter(([, v]) => v));
};


/** The panel on a candidate: Gmail sign-in in their own profile, their fixed answers, permission. Tells the page if Claude can apply. */
export function ApplySetup({ cand, onState }) {
  const toast = useToast();
  const b = browser();
  const [p, setP] = useState(null);       // the candidate's application profile
  const [signed, setSigned] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState('');
  const [fromCvKeys, setFromCvKeys] = useState([]); // boxes filled from the CV, shown until saved

  const load = useCallback(async () => {
    const r = await api('getApplyBundle', { candidate_id: cand.id });
    setP(r?.error === 'False' ? r.data.profile : {});
    if (b) { const s = await b.status(cand.id); setSigned(!!s?.signedIn); }
  }, [cand.id, b]);
  useEffect(() => { setP(null); setSigned(null); setEdit(null); load(); }, [load]);
  // back from signing in: check again when the app window gets focus
  useEffect(() => {
    if (!b) return undefined;
    const f = () => b.status(cand.id).then((s) => setSigned(!!s?.signedIn));
    window.addEventListener('focus', f);
    return () => window.removeEventListener('focus', f);
  }, [b, cand.id]);

  const consent = p?.auto_submit_consent === 'Yes';
  const why = !b ? 'Claude applies only in the GBT Office desktop app.' : signed === false ? `Sign in to ${cand.name}'s Gmail once.` : !consent ? 'Fill the candidate\'s answers and tick their permission.' : '';
  const tailor = p?.tailor_cv !== 'No'; const letter = p?.cover_letter !== 'No'; // on unless turned off
  useEffect(() => { onState?.({ ready: !!p && signed === true && consent && !!b, why, email: p?.email || '', tailor, letter }); }, [p, signed, consent, b, why, tailor, letter]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = async (k, on) => {
    setP({ ...p, [k]: on ? 'Yes' : 'No' });
    const r = await api('saveApplyProfile', { candidate_id: cand.id, profile: { ...p, [k]: on ? 'Yes' : 'No' } });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); load(); }
  };

  const save = async () => {
    setBusy('save');
    const r = await api('saveApplyProfile', { candidate_id: cand.id, profile: { ...p, ...edit } });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success('Answers saved'); setEdit(null); setFromCvKeys([]); load();
  };
  // Answers: the blank boxes are filled from the CV (Claude read it on upload); the person checks them and saves
  const openAnswers = async () => {
    setEdit({}); setFromCvKeys([]);
    if (!cand.cv?.id) return;
    const r = await api('autoApplyGetCv', { id: cand.cv.id });
    const got = r?.error === 'False' ? fromCv(r.data.details) : {};
    const fill = Object.fromEntries(Object.entries(got).filter(([k]) => !String(p?.[k] || '').trim()));
    setEdit((e) => (e ? { ...fill, ...e } : e)); setFromCvKeys(Object.keys(fill));
  };
  const signIn = async () => { const r = await b.signIn(cand.id, cand.name); if (!r?.ok) toast.error(r?.error || 'Could not open the sign-in'); };

  const input = 'h-9 w-full px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] outline-none focus:border-brand-800';
  const btn = 'h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[12.5px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50';
  if (!p) return <p className="text-[13px] text-slate-500 inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700">
      <div className="px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-[13px] font-bold text-brand-800 dark:text-purple-200 inline-flex items-center gap-2"><Bot size={15} /> Claude applies</span>
        <span className="text-[12.5px] text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"><Mail size={13} /> as <b>{p.email || 'no email'}</b></span>
        {b && (signed
          ? <span className="text-[12.5px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"><Check size={13} /> Gmail signed in</span>
          : <button type="button" className={btn} onClick={signIn}><LogIn size={13} /> Sign in to Gmail once</button>)}
        <span className={`text-[12.5px] font-bold inline-flex items-center gap-1 ${consent ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}><ShieldCheck size={13} /> {consent ? 'Allowed to apply' : 'Not allowed yet'}</span>
        <span className="text-[12.5px] text-slate-600 dark:text-slate-300 inline-flex items-center gap-3"><FileText size={13} className="-mr-2" />
          <label className="inline-flex items-center gap-1 cursor-pointer" title="Claude writes a CV for each job from the real CV, then applies with it"><input type="checkbox" checked={tailor} onChange={(e) => toggle('tailor_cv', e.target.checked)} /> New CV per job</label>
          <label className="inline-flex items-center gap-1 cursor-pointer" title="Claude writes a cover letter for each job and attaches or pastes it where the form asks"><input type="checkbox" checked={letter} disabled={!tailor} onChange={(e) => toggle('cover_letter', e.target.checked)} /> Cover letter</label>
        </span>
        <button type="button" className={`${btn} ml-auto`} onClick={() => (edit ? setEdit(null) : openAnswers())}><Pencil size={13} /> {edit ? 'Close' : 'Answers'}</button>
      </div>
      {why && !edit && <p className="px-3 pb-2 text-[12.5px] text-amber-700 dark:text-amber-300">{why}</p>}
      {edit && (
        <div className="px-3 pb-3 pt-1 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <p className="text-[12.5px] text-slate-500">Claude uses only these for visa, salary and personal questions; it never makes them up. A required one that is blank stops that job.</p>
          {fromCvKeys.length > 0 && <p className="text-[12.5px] font-bold text-emerald-700 dark:text-emerald-300">{fromCvKeys.length} blank answer{fromCvKeys.length === 1 ? ' was' : 's were'} filled from the CV (green). Check them, then Save.</p>}
          {GROUPS.map(([title, fields]) => (
            <div key={title}>
              <p className="text-[12px] font-black text-slate-700 dark:text-slate-200 mb-1">{title}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {fields.map(([k, label, type, ph]) => {
                  const raw = edit[k] ?? p[k] ?? '';
                  const v = Array.isArray(type) ? (type.find((o) => o.toLowerCase() === String(raw).toLowerCase()) ?? raw) : raw; // an old "NO" is the "No" option
                  const set = (e) => { setEdit({ ...edit, [k]: e.target.value }); setFromCvKeys((x) => x.filter((y) => y !== k)); };
                  const cvTone = fromCvKeys.includes(k) ? ' !border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10' : '';
                  return (
                    <label key={k} className="block">
                      <span className="block text-[11.5px] font-bold text-slate-500 mb-0.5">{label}{fromCvKeys.includes(k) && <span className="ml-1 text-emerald-700 dark:text-emerald-300">· from CV</span>}</span>
                      {Array.isArray(type)
                        ? <select value={v} onChange={set} className={input + cvTone}>{[...new Set([...type, v])].map((o) => <option key={o} value={o}>{o || '—'}</option>)}</select>
                        : <input value={v} onChange={set} placeholder={ph || ''} className={input + cvTone} />}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
          <label className="flex items-start gap-2 text-[13px] text-slate-700 dark:text-slate-200 cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={(edit.auto_submit_consent ?? p.auto_submit_consent) === 'Yes'}
              onChange={(e) => setEdit({ ...edit, auto_submit_consent: e.target.checked ? 'Yes' : 'No' })} />
            <span><b>{cand.name} allows Claude to apply and submit for them</b>, with these answers and their Gmail.</span>
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={busy === 'save'} className="h-8 px-3 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy === 'save' && <Loader2 size={13} className="animate-spin" />} Save</button>
            <button type="button" className={btn} onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Claude applies to each job, one at a time, in the candidate's window. onStep(job, text) reports progress. Returns counts. */
/** A CV and cover letter written for this job (from the job page Claude just opened), as PDFs. null = send the original CV. */
async function docsFor({ b, cvId, j, letterOn, onStep }) {
  const rd = await b.read(j._cand);
  onStep(j, 'Claude is writing a CV and cover letter for this job…');
  const t = await api('autoApplyTailor', { cv_id: cvId, job_key: j.job_key, page_text: rd?.ok ? rd.page.text : '' });
  if (t?.error !== 'False') return { note: t?.message || 'The new CV could not be written' };
  if (!t.data.ready) {
    if (!t.data.cv_html) return { note: t.data.docs?.error || 'The new CV did not pass the check', cost: t.data.cost_usd };
    onStep(j, 'Making the PDFs…');
    const cvPdf = await b.makePdf(t.data.cv_html);
    const lePdf = letterOn && t.data.letter_html ? await b.makePdf(t.data.letter_html) : null;
    if (!cvPdf?.ok) return { note: 'The CV PDF could not be made', cost: t.data.cost_usd };
    const sv = await api('autoApplyDocsSave', { cv_id: cvId, job_key: j.job_key, cv_pdf: cvPdf.data_url, letter_pdf: lePdf?.ok ? lePdf.data_url : '' });
    if (sv?.error !== 'False') return { note: sv?.message || 'The new CV could not be saved', cost: t.data.cost_usd };
  }
  const f = await api('autoApplyDocs', { cv_id: cvId, job_key: j.job_key });
  if (f?.error !== 'False' || !f.data.cv) return { note: 'The new CV file is missing' };
  return { files: { cv: f.data.cv, letter: letterOn ? f.data.letter : null }, cost: t.data.cost_usd || 0 };
}

export async function applyJobs({ cand, cvId, jobs, onStep, stop, tailor = false, letter = false }) {
  const b = browser();
  const out = { applied: 0, blocked: 0, cost: 0 };
  const cvRes = await api('autoApplyApplyCv', { cv_id: cvId });
  const file = cvRes?.error === 'False' ? cvRes.data : null;
  const result = (j, status, reason) => api('autoApplyResult', { cv_id: cvId, job_key: j.job_key, status, reason });
  for (const j of jobs) {
    if (stop?.()) break;
    if (NO_BOTS.test(hostOf(j.url))) { await result(j, 'blocked', `${hostOf(j.url)} does not allow automatic applying`); out.blocked++; continue; }
    onStep(j, 'Opening the job…');
    const g = await b.goto(cand.id, cand.name, j.url);
    if (!g?.ok) { await result(j, 'blocked', g?.error || 'The job page did not open'); out.blocked++; continue; }
    let files = { cv: file };
    if (tailor) {
      const dx = await docsFor({ b, cvId, j: { ...j, _cand: cand.id }, letterOn: letter, onStep });
      out.cost += dx.cost || 0;
      if (dx.files) files = dx.files; else onStep(j, `${dx.note}; applying with the original CV…`);
    }
    let end = null;
    for (let step = 1; step <= 10 && !end; step++) {
      if (stop?.()) { end = { status: 'stopped' }; break; }
      const rd = await b.read(cand.id);
      if (!rd?.ok) { end = { status: 'blocked', reason: rd?.error || 'The page could not be read' }; break; }
      onStep(j, `Claude is reading page ${step}…`);
      const r = await api('autoApplyStep', { cv_id: cvId, job_key: j.job_key, step, page: rd.page });
      if (r?.error !== 'False') { end = { status: 'blocked', reason: r?.message || 'Claude could not read this page' }; break; }
      out.cost += r.data.cost_usd || 0;
      if (r.data.state === 'submitted') { end = { status: 'applied', reason: 'The site confirmed the application' }; break; }
      if (r.data.state === 'blocked') { end = { status: 'blocked', reason: r.data.reason || 'Claude could not go on' }; break; }
      if (!r.data.fills.length && !r.data.click) { end = { status: 'blocked', reason: 'Nothing to fill or press on this page' }; break; }
      onStep(j, `Filling ${r.data.fills.length} field${r.data.fills.length === 1 ? '' : 's'}${r.data.click ? ' and going on' : ''}…`);
      const a = await b.act(cand.id, { fills: r.data.fills, click: r.data.click, files });
      if (!a?.ok) { end = { status: 'blocked', reason: a?.error || 'The page could not be filled' }; break; }
    }
    if (!end) end = { status: 'blocked', reason: 'Too many pages; the form did not finish' };
    if (end.status === 'stopped') break;
    await result(j, end.status, end.reason);
    if (end.status === 'applied') out.applied++; else out.blocked++;
  }
  return out;
}
