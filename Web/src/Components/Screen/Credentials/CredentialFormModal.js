import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, X, Loader2, Save, Eye, EyeOff, History, Lock } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';

/**
 * The candidate's Credential Form: the recruiter asks these on the call (WhatsApp) and fills them in.
 * Every save is kept in the history. The LinkedIn password is stored encrypted and only shown on "Show".
 */
const SECTIONS = [
  ['Personal', ['name', 'preferred_name', 'address', 'dob', 'sex', 'race']],
  ['Visa and work', ['visa', 'technology', 'experience', 'us_entry', 'work_mode', 'availability']],
  ['Education', ['masters_degree', 'masters_dates', 'masters_university', 'bachelors_degree', 'bachelors_dates', 'bachelors_university', 'other_courses']],
  ['Salary', ['previous_salary', 'expected_hourly', 'expected_annual']],
  ['LinkedIn and advisor', ['linkedin_email', 'career_advisor']],
  ['Other', ['other']],
];
const HINT = {
  address: 'Street, City, County, State, ZIP', dob: 'MM/DD/YYYY', visa: 'e.g. USC, GC, H1B', technology: 'Job title, e.g. Data Engineer',
  experience: 'e.g. 5 years', us_entry: 'e.g. 08/2019', masters_dates: 'e.g. 08/2017 – 05/2019', bachelors_dates: 'e.g. 08/2013 – 05/2017',
  masters_university: 'University name and ZIP', bachelors_university: 'University name and ZIP',
  availability: 'e.g. 9 am to 6 pm EST', previous_salary: 'e.g. $85,000', expected_hourly: 'e.g. $60/hr', expected_annual: 'e.g. $120,000',
  linkedin_email: 'The email used for their LinkedIn account',
};
const WORK_MODES = ['Remote', 'Hybrid', 'On-site', 'Relocate'];
const WIDE = new Set(['address', 'other_courses', 'other', 'availability']);
const input = 'w-full h-9 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[13px] text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-purple-500';
const when = (d) => { try { return new Date(d).toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };

export default function CredentialFormModal({ pipelineId, saleId, candidateUserId, title, onClose, onSaved }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [form, setForm] = useState({});
  const [pw, setPw] = useState('');
  const [shown, setShown] = useState('');
  const [tab, setTab] = useState('form');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const target = { pipeline_id: pipelineId || null, sale_id: saleId || null, candidate_user_id: candidateUserId || null };

  const load = useCallback(async () => {
    const r = await api('getCandidateCredentials', target);
    if (r?.error === 'False') { setInfo(r.data); setForm(r.data.data || {}); setError(''); } else setError(r?.message || 'Could not open the form');
  }, [pipelineId, saleId, candidateUserId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const label = (k) => info?.fields.find((f) => f.key === k)?.label || k;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    setSaving(true);
    const r = await api('saveCandidateCredentials', { ...target, data: form, linkedin_password: pw || undefined });
    setSaving(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message);
    setPw(''); setShown('');
    await load();
    onSaved?.();
  };
  const reveal = async () => {
    if (shown) { setShown(''); return; }
    const r = await api('revealCredentialPassword', target);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not show the password'); return; }
    setShown(r.data.password);
    setTimeout(() => setShown(''), 30000); // hidden again after 30 seconds
    load();
  };

  const field = (k) => {
    const id = `cred-${k}`;
    let control;
    if (k === 'sex') {
      control = (
        <select id={id} className={input} value={form[k] || ''} onChange={(e) => set(k, e.target.value)}>
          <option value="">—</option>{['Male', 'Female', 'Other', 'Prefer not to say'].map((o) => <option key={o}>{o}</option>)}
        </select>
      );
    } else if (k === 'work_mode') {
      const on = String(form[k] || '').split(',').map((s) => s.trim()).filter(Boolean);
      control = (
        <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`${id}-l`}>
          {WORK_MODES.map((m) => {
            const active = on.includes(m);
            return (
              <button key={m} type="button" aria-pressed={active} onClick={() => set(k, (active ? on.filter((x) => x !== m) : [...on, m]).join(', '))}
                className={`h-8 px-2.5 rounded-lg border text-[12px] font-bold cursor-pointer ${active ? 'bg-purple-600 border-purple-600 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}>{m}</button>
            );
          })}
        </div>
      );
    } else if (k === 'other' || k === 'other_courses') {
      control = <textarea id={id} rows={2} className={`${input} h-auto py-1.5`} value={form[k] || ''} onChange={(e) => set(k, e.target.value)} />;
    } else {
      control = <input id={id} className={input} value={form[k] || ''} onChange={(e) => set(k, e.target.value)} placeholder={HINT[k] || ''} />;
    }
    return (
      <div key={k} className={WIDE.has(k) ? 'sm:col-span-2' : ''}>
        <label id={`${id}-l`} htmlFor={id} className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">{label(k)}</label>
        {control}
      </div>
    );
  };

  return createPortal(
    <div className="pop fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-3" onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Credential form" className="pop-panel w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl overflow-hidden">
        <div className="pop-head flex items-center gap-3 px-5 py-3.5 bg-brand-800 text-white">
          <span className="w-11 h-11 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0"><ClipboardList size={21} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-black text-white truncate">Credential form · {title}</h2>
            <p className="text-[12.5px] text-white/80 mt-0.5">
              {info ? `${info.filled} of ${info.total} filled` : 'Loading…'}{info?.updated_at ? ` · last saved ${when(info.updated_at)}${info.updated_by ? ` by ${info.updated_by}` : ''}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/10" role="tablist">
            {[['form', 'Form', ClipboardList], ['history', `History${info ? ` (${info.history.length})` : ''}`, History]].map(([v, l, Icon]) => (
              <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
                className={`h-8 px-3 rounded-lg text-[12.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${tab === v ? 'bg-white text-brand-800' : 'text-white/85 hover:bg-white/10'}`}><Icon size={14} /> {l}</button>
            ))}
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {error ? <p className="text-rose-600 text-sm">{error}</p> : !info ? (
            <p className="flex items-center gap-2 text-slate-500 text-sm"><Loader2 size={16} className="animate-spin" /> Loading…</p>
          ) : tab === 'history' ? (
            info.history.length === 0 ? <p className="text-sm text-slate-500">No changes yet.</p> : (
              <ol className="space-y-2">
                {info.history.map((h, i) => (
                  <li key={i} className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 text-[12px]">
                    <p className="font-bold text-slate-800 dark:text-slate-100">
                      {h.action === 'VIEWED_PASSWORD' ? 'Viewed the LinkedIn password' : h.action === 'CREATED' ? 'Form filled in' : 'Form updated'}
                      <span className="font-normal text-slate-500"> · {h.by || 'someone'} · {when(h.at)}</span>
                    </p>
                    {Array.isArray(h.changes) && h.changes.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-slate-600 dark:text-slate-300">
                        {h.changes.map((c, j) => <li key={j}><b>{c.field}:</b> {c.from ? <><s className="opacity-70">{c.from}</s> → </> : ''}{c.to || <i>cleared</i>}</li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )
          ) : (
            <div className="space-y-5">
              {SECTIONS.map(([name, keys]) => (
                <section key={name} aria-label={name}>
                  <h3 className="text-[12px] font-black uppercase tracking-wide text-purple-700 dark:text-purple-300 mb-2">{name}</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {keys.map(field)}
                    {name === 'LinkedIn and advisor' && (
                      <div className="sm:col-span-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 p-2.5">
                        <label htmlFor="cred-pw" className="flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1"><Lock size={12} aria-hidden="true" /> LinkedIn password (stored encrypted)</label>
                        <div className="flex gap-2">
                          <input id="cred-pw" type="password" autoComplete="new-password" className={input} value={pw} onChange={(e) => setPw(e.target.value)}
                            placeholder={info.has_password ? 'Saved and hidden. Type a new one only to change it' : 'Type it here'} />
                          {info.has_password && (
                            <button type="button" onClick={reveal} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                              {shown ? <EyeOff size={14} /> : <Eye size={14} />} {shown ? 'Hide' : 'Show'}
                            </button>
                          )}
                        </div>
                        {shown && <p className="mt-1.5 font-mono text-[13px] select-all bg-white dark:bg-slate-900 rounded px-2 py-1 border border-slate-200 dark:border-slate-700">{shown}</p>}
                        <p className="mt-1 text-[11px] text-slate-500">Each time someone presses Show, it is written in the History.</p>
                      </div>
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        {info && tab === 'form' && (
          <div className="flex items-center gap-2 px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-white/[0.02]">
            <p className="text-[11px] text-slate-500 flex-1">Every change is kept in the History.</p>
            <button type="button" onClick={onClose} disabled={saving} className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer">Close</button>
            <button type="button" onClick={save} disabled={saving} className="h-10 px-5 rounded-xl bg-brand-800 hover:bg-brand-700 text-white text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-md cursor-pointer disabled:opacity-60">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
