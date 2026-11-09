import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, ShieldCheck, Search } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, PageHeader, Badge, EmptyState, inputClass } from '../../Utils/ui';
import StageBadge from '../Pipeline/StageBadge';
import CandidateDrawer from '../Pipeline/CandidateDrawer';
import { formatDate } from '../Pipeline/pipelineConfig';

const TONE = { CLEARED: 'green', FAILED: 'red', IN_PROGRESS: 'blue', PENDING: 'amber', NOT_REQUIRED: 'neutral' };
const label = (s) => String(s || 'PENDING').replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/** Background checks of placed candidates (saved on each candidate's pipeline file). */
export default function BGC() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const [recruiters, setRecruiters] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    const backend = await new Backend().init();
    const [res, rec] = await Promise.all([backend.getPipelineBgc(), backend.getRecruiters()]);
    setLoading(false);
    if (res?.error === 'False') setRows(res.data || []);
    else toast.error(res?.message || 'Could not load background checks');
    if (rec?.error === 'False') setRecruiters(rec.data || []);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const counts = rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {});
  const shown = rows.filter((r) => (filter === 'ALL' || r.status === filter) &&
    (!search.trim() || `${r.name} ${r.placement_client || ''} ${r.job_role || ''}`.toLowerCase().includes(search.trim().toLowerCase())));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-4">
      <PageHeader
        title="Background checks"
        subtitle="Verification status for placed candidates. Open a candidate to update their checks."
        actions={<Button icon={RefreshCw} onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</Button>}
      />
      <Card>
        <div className="flex flex-col md:flex-row md:items-center gap-3 p-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {['ALL', 'PENDING', 'IN_PROGRESS', 'CLEARED', 'FAILED'].map((s) => (
              <button key={s} type="button" onClick={() => setFilter(s)}
                className={`shrink-0 px-3 py-1.5 rounded-md text-sm cursor-pointer ${filter === s
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-medium'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                {s === 'ALL' ? 'All' : label(s)}
                <span className="ml-1.5 tabular-nums opacity-70">{s === 'ALL' ? rows.length : counts[s] || 0}</span>
              </button>
            ))}
          </div>
          <div className="relative md:ml-auto md:w-64">
            <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" className={`${inputClass} pl-8`} placeholder="Search candidate or client…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
          </div>
        </div>
        {shown.length === 0 ? (
          <EmptyState icon={ShieldCheck} title={loading ? 'Loading…' : 'No background checks'}>
            {!loading && 'Candidates appear here once they are placed.'}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="px-4 py-2.5 font-medium">Candidate</th>
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 font-medium">Overall</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell">Employment</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell">Education</th>
                  <th className="px-4 py-2.5 font-medium hidden lg:table-cell">Identity</th>
                  <th className="px-4 py-2.5 font-medium hidden lg:table-cell">Criminal</th>
                  <th className="px-4 py-2.5 font-medium hidden sm:table-cell">Start date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {shown.map((r) => (
                  <tr key={r.candidate_id} tabIndex={0} onClick={() => setOpenId(r.candidate_id)} onKeyDown={(e) => e.key === 'Enter' && setOpenId(r.candidate_id)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{r.name}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5">{r.job_role || '—'} <StageBadge stage={r.stage} /></div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.placement_client || '—'}</td>
                    <td className="px-4 py-3"><Badge tone={TONE[r.status]}>{label(r.status)}</Badge></td>
                    {['employment_check', 'education_check', 'identity_check', 'criminal_check'].map((k, i) => (
                      <td key={k} className={`px-4 py-3 ${i < 2 ? 'hidden md:table-cell' : 'hidden lg:table-cell'}`}>
                        <Badge tone={TONE[r[k] || 'PENDING']}>{label(r[k])}</Badge>
                      </td>
                    ))}
                    <td className="px-4 py-3 hidden sm:table-cell text-slate-500">{formatDate(r.placement_start_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {openId && <CandidateDrawer id={openId} recruiters={recruiters} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
