import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Search, ClipboardList, ExternalLink, X, RefreshCw } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, Badge, EmptyState, inputClass } from '../../Utils/ui';
import { APPLICATION_STATUSES, PORTALS, formatDateTime } from './applyConfig';

function Stat({ label, value }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{value}</div>
    </Card>
  );
}

export default function ApplicationRecords() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState({ total: 0, today: 0, week: 0 });
  const [candidates, setCandidates] = useState([]);
  const [filters, setFilters] = useState({ search: '', status: '', portal: '', candidate_id: '' });
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState(null);
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.call('getJobApplications', {
        search: filters.search.trim() || undefined, status: filters.status || undefined,
        portal: filters.portal || undefined, candidate_id: filters.candidate_id || undefined,
      });
      if (res?.error === 'False') {
        setRows(res.data.applications || []);
        setStats(res.data.stats || {});
      } else toast.error(res?.message || 'Could not load applications');
    } finally {
      setLoading(false);
    }
  }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setTimeout(load, filters.search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, filters.search]);

  useEffect(() => {
    (async () => {
      const backend = await new Backend().init();
      const res = await backend.call('getApplyCandidates');
      if (res?.error === 'False') setCandidates(res.data || []);
    })();
  }, []);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Submitted today" value={stats.today || 0} />
        <Stat label="Last 7 days" value={stats.week || 0} />
        <Stat label="All time" value={stats.total || 0} />
      </div>

      <Card>
        <div className="flex flex-col lg:flex-row lg:items-center gap-2 p-3 border-b border-slate-200 dark:border-slate-800">
          <div className="relative w-full lg:w-72">
            <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" className={`${inputClass} pl-8`} placeholder="Search candidate, company, job…" value={filters.search} onChange={set('search')} aria-label="Search applications" />
          </div>
          <div className="grid grid-cols-3 lg:flex gap-2 lg:ml-auto">
            <select className={`${inputClass} lg:w-44`} value={filters.candidate_id} onChange={set('candidate_id')} aria-label="Candidate">
              <option value="">All candidates</option>
              {candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className={`${inputClass} lg:w-36`} value={filters.portal} onChange={set('portal')} aria-label="Job site">
              <option value="">All sites</option>
              {PORTALS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select className={`${inputClass} lg:w-40`} value={filters.status} onChange={set('status')} aria-label="Status">
              <option value="">All statuses</option>
              {Object.entries(APPLICATION_STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <Button variant="ghost" icon={RefreshCw} onClick={load} aria-label="Refresh" disabled={loading} />
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={ClipboardList} title={loading ? 'Loading…' : 'No applications yet'}>
            {!loading && 'Install the Chrome extension, open a job application, choose the candidate and click “Fill this application”.'}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm mobile-cards">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="px-4 py-2.5 font-medium">Job</th>
                  <th className="px-4 py-2.5 font-medium">Candidate</th>
                  <th className="px-4 py-2.5 font-medium">Site</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium hidden lg:table-cell">Fields</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell">By</th>
                  <th className="px-4 py-2.5 font-medium">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => {
                  const st = APPLICATION_STATUSES[r.status] || { label: r.status, tone: 'neutral' };
                  return (
                    <tr key={r.id} tabIndex={0} onClick={() => setOpenId(r.id)} onKeyDown={(e) => (e.key === 'Enter' ? setOpenId(r.id) : null)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800/50">
                      <td className="px-4 py-3 min-w-0" data-label="Job">
                        <div className="font-medium text-slate-900 dark:text-white truncate max-w-[320px]">{r.job_title || 'Untitled job'}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[320px]">{r.company || new URL(r.job_url, 'https://x').hostname}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-200" data-label="Candidate">{r.candidate_name}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300" data-label="Site">{r.portal}</td>
                      <td className="px-4 py-3" data-label="Status"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="px-4 py-3 hidden lg:table-cell tabular-nums text-slate-600 dark:text-slate-300" data-label="Fields">
                        {r.fields_filled} filled{r.fields_flagged ? <span className="text-amber-700 dark:text-amber-400"> · {r.fields_flagged} flagged</span> : null}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell text-slate-600 dark:text-slate-300" data-label="By">{r.applied_by_name || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-500" data-label="When">{formatDateTime(r.date_created)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {openId && <ApplicationDetail id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function ApplicationDetail({ id, onClose }) {
  const toast = useToast();
  const [app, setApp] = useState(null);

  useEffect(() => {
    (async () => {
      const backend = await new Backend().init();
      const res = await backend.call('getJobApplication', { id });
      if (res?.error === 'False') setApp(res.data);
      else { toast.error(res?.message || 'Could not open the application'); onClose(); }
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const st = app ? APPLICATION_STATUSES[app.status] || { label: app.status, tone: 'neutral' } : null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-labelledby="app-detail-title">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative w-full max-w-2xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col">
        <div className="flex items-start gap-3 p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <h2 id="app-detail-title" className="text-base font-semibold text-slate-900 dark:text-white truncate">{app?.job_title || 'Application'}</h2>
            <p className="text-sm text-slate-500 truncate">{app ? `${app.candidate_name} · ${app.portal}${app.company ? ` · ${app.company}` : ''}` : 'Loading…'}</p>
          </div>
          <Button variant="ghost" icon={X} onClick={onClose} aria-label="Close" />
        </div>
        {app && (
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone={st.tone}>{st.label}</Badge>
              <span className="text-slate-500">{formatDateTime(app.date_created)} by {app.applied_by_name || '—'}</span>
              <a href={app.job_url} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-brand-700 dark:text-brand-300 font-medium hover:underline">
                Open job <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>
            {app.notes && <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{app.notes}</p>}
            {app.screenshot && (
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Screenshot when logged</h3>
                <a href={app.screenshot} target="_blank" rel="noopener noreferrer">
                  <img src={app.screenshot} alt="The application page when it was logged" className="w-full rounded-md border border-slate-200 dark:border-slate-800" />
                </a>
              </section>
            )}
            {app.missing?.length > 0 && (
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Filled by hand ({app.missing.length})</h3>
                <ul className="text-sm list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-300">
                  {app.missing.map((m, i) => <li key={i}>{m}</li>)}
                </ul>
              </section>
            )}
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Answers the assistant filled ({app.answers?.length || 0})</h3>
              {app.answers?.length ? (
                <dl className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                  {app.answers.map((a, i) => (
                    <div key={i} className="px-3 py-2 grid grid-cols-1 sm:grid-cols-5 gap-1 sm:gap-3 text-sm">
                      <dt className="sm:col-span-3 text-slate-600 dark:text-slate-400">{a.q || '—'}</dt>
                      <dd className="sm:col-span-2 font-medium text-slate-900 dark:text-white break-words">{a.a}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p className="text-sm text-slate-500">No answers were recorded.</p>}
            </section>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
