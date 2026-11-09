import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, RefreshCw, Search, Users as UsersIcon, ChevronRight } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, PageHeader, EmptyState, inputClass } from '../../Utils/ui';
import StageBadge from './StageBadge';
import { getCurrentUserType, getCurrentUserTeam, isManagementType, teamLabel } from '../../Utils/roles';
import { STAGES, ACTIVE_STAGES, stageById, formatMoney, formatDate } from './pipelineConfig';
import CandidateDrawer from './CandidateDrawer';
import NewCandidateModal from './NewCandidateModal';


/**
 * Candidate pipeline: every candidate moves Sales → Compliance → Resume → Marketing → Placed → Completed.
 * `initialStage` lets other screens (Placement) open a filtered view.
 */
export default function Pipeline({ initialStage, title, subtitle }) {
  const toast = useToast();
  const userType = getCurrentUserType();
  const team = getCurrentUserTeam();
  const isManagement = isManagementType(userType);
  const canCreate = isManagement || team === 'SALES';

  // Default view: management sees all active; staff see their department's step; recruiters their candidates
  const defaultTab = initialStage || (isManagement ? 'ACTIVE' : team === 'MARKETING' ? 'MINE' : STAGES.find((s) => s.team === team)?.id || 'MINE');

  const [tab, setTab] = useState(defaultTab);
  const [search, setSearch] = useState('');
  const [recruiterFilter, setRecruiterFilter] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [counts, setCounts] = useState({});
  const [recruiters, setRecruiters] = useState([]);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [showNew, setShowNew] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.getPipeline({
        stage: STAGES.some((s) => s.id === tab) ? tab : undefined,
        mine: tab === 'MINE' || undefined,
        search: search.trim() || undefined,
        recruiter_id: recruiterFilter || undefined,
      });
      if (res?.error === 'False') {
        let list = res.data.candidates || [];
        if (tab === 'ACTIVE') list = list.filter((c) => ACTIVE_STAGES.includes(c.stage));
        setCandidates(list);
        setCounts(res.data.counts || {});
      } else {
        toast.error(res?.message || 'Could not load the pipeline');
      }
    } finally {
      setLoading(false);
    }
  }, [tab, search, recruiterFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  useEffect(() => {
    if (!isManagement) return;
    (async () => {
      const backend = await new Backend().init();
      const res = await backend.getRecruiters();
      if (res?.error === 'False') setRecruiters(res.data || []);
    })();
  }, [isManagement]);

  const tabs = useMemo(() => {
    const activeTotal = ACTIVE_STAGES.reduce((n, s) => n + (counts[s] || 0), 0);
    // Management: everything. Staff: their department's step(s); recruiters / no department: "My candidates".
    if (isManagement) {
      return [
        { id: 'ACTIVE', label: 'All active', count: activeTotal },
        ...STAGES.map((s) => ({ id: s.id, label: s.label, count: counts[s.id] || 0 })),
      ];
    }
    const list = STAGES.filter((s) => s.team && s.team === team).map((s) => ({ id: s.id, label: s.label, count: counts[s.id] || 0 }));
    if (team === 'MARKETING' || !team) list.unshift({ id: 'MINE', label: 'My candidates' });
    return list;
  }, [counts, isManagement, team]);

  const headerSubtitle = subtitle || (isManagement
    ? 'Every candidate from first sales call to placement. Click a candidate to see and work their file.'
    : team
      ? `${teamLabel(team)} department — candidates waiting at your step${team === 'MARKETING' ? ' and those assigned to you' : ''}.`
      : 'Candidates assigned to you. Ask your manager to set your department to see your team queue.');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-4">
      <PageHeader
        title={title || 'Candidate pipeline'}
        subtitle={headerSubtitle}
        actions={
          <>
            <Button variant="secondary" icon={RefreshCw} onClick={load} disabled={loading}>
              {loading ? 'Loading…' : 'Refresh'}
            </Button>
            {canCreate && (
              <Button variant="primary" icon={Plus} onClick={() => setShowNew(true)}>
                New candidate
              </Button>
            )}
          </>
        }
      />

      {/* Stage flow summary (management) */}
      {isManagement && !initialStage && (
        <Card className="p-3">
          <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {ACTIVE_STAGES.map((s, i) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => setTab(s)}
                  className={`w-full text-left rounded-md border px-3 py-2 transition-colors cursor-pointer ${tab === s
                    ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/60'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                >
                  <span className="flex items-center justify-between text-xs text-slate-500">
                    <span>Step {i + 1}</span>
                    {i < ACTIVE_STAGES.length - 1 && <ChevronRight size={12} className="hidden sm:block" aria-hidden="true" />}
                  </span>
                  <span className="block text-sm font-medium text-slate-900 dark:text-white">{stageById(s).label}</span>
                  <span className="block text-lg font-semibold tabular-nums text-slate-900 dark:text-white">{counts[s] || 0}</span>
                </button>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <Card>
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 p-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`shrink-0 px-3 py-1.5 rounded-md text-sm transition-colors cursor-pointer ${tab === t.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-medium'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
              >
                {t.label}
                {t.count !== undefined && <span className="ml-1.5 tabular-nums opacity-70">{t.count}</span>}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 lg:ml-auto">
            {isManagement && recruiters.length > 0 && (
              <select
                className={`${inputClass} w-44`}
                value={recruiterFilter}
                onChange={(e) => setRecruiterFilter(e.target.value)}
                aria-label="Filter by recruiter"
              >
                <option value="">All recruiters</option>
                {recruiters.map((r) => (
                  <option key={r.id} value={r.id}>{r.name || r.username}</option>
                ))}
              </select>
            )}
            <div className="relative w-full lg:w-64">
              <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                className={`${inputClass} pl-8`}
                placeholder="Search name, email, phone, role…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search candidates"
              />
            </div>
          </div>
        </div>

        {candidates.length === 0 ? (
          <EmptyState icon={UsersIcon} title={loading ? 'Loading candidates…' : 'No candidates here'}>
            {!loading && (canCreate ? 'Add a candidate with “New candidate”, or convert a lead from the Sales screen.' : 'Candidates appear here when they reach your step.')}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="px-4 py-2.5 font-medium">Candidate</th>
                  <th className="px-4 py-2.5 font-medium">Step</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell">Contact</th>
                  <th className="px-4 py-2.5 font-medium hidden lg:table-cell">Recruiter</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell text-right">Fee paid</th>
                  <th className="px-4 py-2.5 font-medium hidden sm:table-cell">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {candidates.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setOpenId(c.id)}
                    onKeyDown={(e) => (e.key === 'Enter' ? setOpenId(c.id) : null)}
                    tabIndex={0}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 focus:outline-none focus:bg-slate-50 dark:focus:bg-slate-800/50"
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{c.name}</div>
                      <div className="text-xs text-slate-500">
                        {[c.job_role, c.visa].filter(Boolean).join(' · ') || '—'}
                        {c.placement_client && c.stage !== 'MARKETING' ? ` · ${c.placement_client}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3"><StageBadge stage={c.stage} /></td>
                    <td className="px-4 py-3 hidden md:table-cell text-slate-600 dark:text-slate-300">
                      <div>{c.phone || '—'}</div>
                      <div className="text-xs text-slate-500 truncate max-w-[220px]">{c.email || ''}</div>
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell text-slate-600 dark:text-slate-300">{c.recruiter_name || '—'}</td>
                    <td className="px-4 py-3 hidden md:table-cell text-right tabular-nums text-slate-700 dark:text-slate-200">
                      {formatMoney(c.upfront_paid, c.currency)}
                      {c.deal_amount ? <span className="text-xs text-slate-500"> / {formatMoney(c.deal_amount, c.currency)}</span> : null}
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell text-slate-500 whitespace-nowrap">{formatDate(c.date_updated)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {openId && (
        <CandidateDrawer
          id={openId}
          recruiters={recruiters}
          onClose={() => setOpenId(null)}
          onChanged={load}
        />
      )}
      {showNew && (
        <NewCandidateModal
          onClose={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false);
            load();
            setOpenId(id);
          }}
        />
      )}
    </div>
  );
}
