import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { UserCog, X, Save, Search, ShieldAlert } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, Badge, Field, EmptyState, inputClass } from '../../Utils/ui';
import StageBadge from '../Pipeline/StageBadge';
import { PROFILE_SECTIONS } from './applyConfig';
import { playSuccess } from '../../Sound/SoundManager';
import { urlBoxProps } from '../../Utils/fixUrl';

const Completeness = ({ value }) => (
  <div className="flex items-center gap-2 min-w-[120px]" title={`Profile ${value}% complete`}>
    <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
      <div className={`h-full ${value >= 80 ? 'bg-emerald-600' : value >= 50 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${value}%` }} />
    </div>
    <span className="text-xs tabular-nums text-slate-600 dark:text-slate-300 w-9 text-right">{value}%</span>
  </div>
);

/** Candidates the user can apply for, with how complete each application profile is. */
export default function ApplyProfiles() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.call('getApplyCandidates');
      if (res?.error === 'False') setRows(res.data || []);
      else toast.error(res?.message || 'Could not load candidates');
    } finally {
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const q = search.trim().toLowerCase();
  const list = q ? rows.filter((r) => [r.name, r.job_role, r.visa].some((v) => String(v || '').toLowerCase().includes(q))) : rows;

  return (
    <Card>
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 border-b border-slate-200 dark:border-slate-800">
        <p className="text-sm text-slate-600 dark:text-slate-400 flex-1">
          The credential form for each candidate. The extension fills job sites from it.
        </p>
        <div className="relative w-full sm:w-64">
          <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input type="search" className={`${inputClass} pl-8`} placeholder="Search candidates…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search candidates" />
        </div>
      </div>
      {list.length === 0 ? (
        <EmptyState icon={UserCog} title={loading ? 'Loading…' : 'No candidates'}>
          {!loading && 'Candidates assigned to you in the pipeline appear here.'}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm mobile-cards">
            <thead>
              <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="px-4 py-2.5 font-medium">Candidate</th>
                <th className="px-4 py-2.5 font-medium">Step</th>
                <th className="px-4 py-2.5 font-medium">Profile</th>
                <th className="px-4 py-2.5 font-medium">Resume</th>
                <th className="px-4 py-2.5 font-medium text-right">Applied today / total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.map((r) => (
                <tr key={r.id} tabIndex={0} onClick={() => setOpenId(r.id)} onKeyDown={(e) => (e.key === 'Enter' ? setOpenId(r.id) : null)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800/50">
                  <td className="px-4 py-3" data-label="Candidate">
                    <div className="font-medium text-slate-900 dark:text-white">{r.name}</div>
                    <div className="text-xs text-slate-500">{[r.job_role, r.visa].filter(Boolean).join(' · ') || '—'}</div>
                  </td>
                  <td className="px-4 py-3" data-label="Step"><StageBadge stage={r.stage} /></td>
                  <td className="px-4 py-3" data-label="Profile"><Completeness value={Number(r.completeness) || 0} /></td>
                  <td className="px-4 py-3" data-label="Resume">{r.has_resume ? <Badge tone="green">Uploaded</Badge> : <Badge tone="red">Missing</Badge>}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200" data-label="Applied">{r.applications_today} / {r.applications}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {openId && <ProfileEditor id={openId} onClose={() => setOpenId(null)} onSaved={load} />}
    </Card>
  );
}

function ProfileEditor({ id, onClose, onSaved }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [profile, setProfile] = useState({});
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    (async () => {
      const backend = await new Backend().init();
      const res = await backend.call('getApplyBundle', { candidate_id: id });
      if (res?.error === 'False') { setData(res.data); setProfile(res.data.profile || {}); }
      else { toast.error(res?.message || 'Could not open the profile'); onClose(); }
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    if (dirty && !window.confirm('Close without saving your changes?')) return;
    onClose();
  };
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const set = (k) => (e) => { setProfile((p) => ({ ...p, [k]: e.target.value })); setDirty(true); };

  const save = async () => {
    setSaving(true);
    const backend = await new Backend().init();
    const res = await backend.call('saveApplyProfile', { candidate_id: id, profile });
    setSaving(false);
    if (res?.error === 'False') {
      playSuccess();
      toast.success(`Saved — profile ${res.data?.completeness ?? ''}% complete`);
      setDirty(false);
      onSaved();
      onClose();
    } else toast.error(res?.message || 'Could not save');
  };

  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-labelledby="profile-title">
      <div className="absolute inset-0 bg-slate-900/40" onClick={close} />
      <div className="relative w-full max-w-3xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="flex items-start gap-3 p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <h2 id="profile-title" className="text-base font-semibold text-slate-900 dark:text-white truncate">
              Application profile{data ? ` — ${data.candidate.name}` : ''}
            </h2>
            <p className="text-sm text-slate-500">Empty fields are taken from the pipeline record where possible.</p>
          </div>
          <Button variant="ghost" icon={X} onClick={close} aria-label="Close" />
        </div>

        {!data ? (
          <p className="p-6 text-sm text-slate-500">Loading…</p>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40 p-3 text-sm text-amber-900 dark:text-amber-300">
              <ShieldAlert size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
              <p>Do not put job-site passwords here. Keep the candidate's LinkedIn / Indeed / email passwords in a password manager and sign in on the job site yourself.</p>
            </div>

            <section className="rounded-md border border-slate-200 dark:border-slate-800 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">How the assistant will answer</h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
                {[
                  ['Authorized to work in the US', data.derived.work_authorized, 'Set the visa status'],
                  ['Needs sponsorship', data.derived.needs_sponsorship, 'Set the visa status'],
                  ['Authorized without sponsorship', data.derived.authorized_without_sponsorship, 'Set the visa status'],
                  ['Highest degree', data.derived.highest_degree, 'Add education'],
                ].map(([k, v, empty]) => (
                  <div key={k} className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-800 py-1">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className={`font-medium ${v ? 'text-slate-900 dark:text-white' : 'text-red-600'}`}>{v || empty}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-slate-500 mt-2">Updates after you save. Sponsorship answers always follow the visa status.</p>
            </section>

            {PROFILE_SECTIONS.map((s) => (
              <section key={s.title}>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{s.title}</h3>
                {s.note && <p className="text-xs text-slate-500 mt-0.5">{s.note}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2">
                  {s.fields.map(([key, label, opt = {}]) => (
                    <Field key={key} label={label} hint={opt.hint} className={opt.wide ? 'sm:col-span-2' : ''}>
                      {opt.options ? (
                        <select className={inputClass} value={profile[key] || (opt.options[0] === '' ? '' : opt.options[0])} onChange={set(key)}>
                          {[...new Set([...(opt.options), profile[key] || opt.options[0]])].map((o) => <option key={o} value={o}>{o || '—'}</option>)}
                        </select>
                      ) : opt.textarea ? (
                        <textarea rows={2} className={inputClass} value={profile[key] || ''} onChange={set(key)} />
                      ) : (
                        <input {...(opt.type === 'url' ? urlBoxProps((v) => { setProfile((pr) => ({ ...pr, [key]: v })); setDirty(true); }) : { type: opt.type || 'text' })} className={inputClass} value={profile[key] || ''} onChange={set(key)} readOnly={!!opt.readOnly} disabled={!!opt.readOnly} />
                      )}
                    </Field>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 p-3 border-t border-slate-200 dark:border-slate-800">
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" icon={Save} onClick={save} disabled={!data || saving}>{saving ? 'Saving…' : 'Save profile'}</Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
