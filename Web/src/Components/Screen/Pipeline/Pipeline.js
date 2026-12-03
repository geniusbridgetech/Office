import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, RefreshCw, Search, Users as UsersIcon, ChevronRight, UserCheck, X, Columns3, List as ListIcon } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { Button, Card, PageHeader, EmptyState, inputClass } from '../../Utils/ui';
import StageBadge from './StageBadge';
import { getCurrentUserType, getCurrentUserTeam, isManagementType, teamLabel } from '../../Utils/roles';
import { STAGES, ACTIVE_STAGES, stageById, formatMoney, formatDate } from './pipelineConfig';
import CandidateDrawer from './CandidateDrawer';
import PipelineBoard from './PipelineBoard';
import { useNavigate } from 'react-router-dom';


/**
 * Candidate pipeline: every candidate moves Sales → Compliance → Resume → Marketing → Placed → Completed.
 * `initialStage` lets other screens (Placement) open a filtered view.
 */
export default function Pipeline({ initialStage, title, subtitle }) {
  const toast = useToast();
  const navigate = useNavigate();
  const userType = getCurrentUserType();
  const team = getCurrentUserTeam();
  const isManagement = isManagementType(userType);
  const canCreate = isManagement || team === 'SALES';

  // Default view: management sees all active; staff start on the candidates assigned to them
  const defaultTab = initialStage || (isManagement ? 'ACTIVE' : 'ASSIGNED');

  const [tab, setTab] = useState(defaultTab);
  const [search, setSearch] = useState('');
  const [recruiterFilter, setRecruiterFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [assignedCount, setAssignedCount] = useState(0);
  const [selected, setSelected] = useState([]);
  const [bulkUser, setBulkUser] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [counts, setCounts] = useState({});
  const [recruiters, setRecruiters] = useState([]);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState(null);
  // Board (Trello-style columns) or list. Screens opened on one step (Placement) keep the list.
  const [view, setView] = useState(() => { if (initialStage) return 'list'; try { return localStorage.getItem('pipelineView') || 'board'; } catch { return 'board'; } });
  const board = view === 'board' && !initialStage;
  const changeView = (v) => { setView(v); try { localStorage.setItem('pipelineView', v); } catch { /* not saved */ } };
  const [dropAsk, setDropAsk] = useState(null); // { c, done } while asking why a candidate is dropped
  const [dropReason, setDropReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.getPipeline({
        // The board shows every step at once
        stage: !board && STAGES.some((s) => s.id === tab) ? tab : undefined,
        mine: (!board && tab === 'MINE') || undefined,
        assigned: (!board && tab === 'ASSIGNED') || undefined,
        search: search.trim() || undefined,
        recruiter_id: recruiterFilter || undefined,
        assigned_to: assigneeFilter || undefined,
      });
      if (res?.error === 'False') {
        let list = res.data.candidates || [];
        if (!board && tab === 'ACTIVE') list = list.filter((c) => ACTIVE_STAGES.includes(c.stage));
        setCandidates(list);
        setCounts(res.data.counts || {});
        setAssignedCount(res.data.assigned_count || 0);
        setSelected((sel) => sel.filter((id) => list.some((c) => c.id === id)));
      } else {
        toast.error(res?.message || 'Could not load the pipeline');
      }
    } finally {
      setLoading(false);
    }
  }, [tab, search, recruiterFilter, assigneeFilter, board]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (team === 'MARKETING') list.unshift({ id: 'MINE', label: 'My candidates' });
    list.unshift({ id: 'ASSIGNED', label: 'Assigned to me', count: assignedCount });
    return list;
  }, [counts, isManagement, team, assignedCount]);

  const toggle = (id) => setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  const allSelected = candidates.length > 0 && candidates.every((c) => selected.includes(c.id));
  const assign = async (userId) => {
    if (!selected.length) return;
    setAssigning(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.assignCandidates({ ids: selected, user_id: userId || null });
      if (res?.error === 'False') {
        toast.success(res.message || 'Assigned');
        setSelected([]);
        setBulkUser('');
        load();
      } else {
        toast.error(res?.message || 'Could not assign the candidates');
      }
    } finally {
      setAssigning(false);
    }
  };

  const headerSubtitle = subtitle || (isManagement
    ? 'Every candidate from first sales call to placement. Click a candidate to see and work their file.'
    : team
      ? `${teamLabel(team)} department — candidates assigned to you and those waiting at your step.`
      : 'Candidates assigned to you. Click one to see all their details.');

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHeader
        title={title || 'Candidate pipeline'}
        subtitle={headerSubtitle}
        actions={
          <>
            {!initialStage && (
              <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800" role="group" aria-label="View">
                {[['board', 'Board', Columns3], ['list', 'List', ListIcon]].map(([v, label, Icon]) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => changeView(v)}
                    className={`h-8 px-3 rounded-md text-sm inline-flex items-center gap-1.5 cursor-pointer ${view === v ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm font-medium' : 'text-slate-600 dark:text-slate-300'}`}>
                    <Icon size={15} aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>
            )}
            <Button variant="secondary" icon={RefreshCw} onClick={load} disabled={loading}>
              {loading ? 'Loading…' : 'Refresh'}
            </Button>
            {canCreate && (
              <Button variant="primary" icon={Plus} onClick={() => navigate('/Sales')} title="Every Sales entry appears here automatically">
                Add sales entry
              </Button>
            )}
          </>
        }
      />

      {/* Stage flow summary (management) */}
      {isManagement && !initialStage && !board && (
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

      {board && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {isManagement && recruiters.length > 0 && (
<div className="w-56 max-w-full">
              <select className={`${inputClass} `} value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} aria-label="Filter by assigned staff member">
                <option value="">Assigned to anyone</option>
                <option value="none">Not assigned</option>
                {recruiters.map((r) => <option key={r.id} value={r.id}>{r.name || r.username}</option>)}
              </select>
              </div>
            )}
            <div className="relative w-full sm:w-72">
              <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input type="search" className={`${inputClass} pl-8`} placeholder="Search name, email, phone, role…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search candidates" />
            </div>
            <span className="text-sm text-slate-500">{loading ? 'Loading…' : `${candidates.length} candidates · drag a card to move it to another step`}</span>
          </div>
          <PipelineBoard candidates={candidates} setCandidates={setCandidates} isManagement={isManagement} canCreate={canCreate}
            onOpen={setOpenId} onAdd={() => navigate('/Sales')} onChanged={load}
            onDropAsk={(c, done) => { setDropReason(''); setDropAsk({ c, done }); }} />
        </>
      )}

      {dropAsk && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && setDropAsk(null)}>
          <div role="dialog" aria-modal="true" aria-label={`Drop ${dropAsk.c.name}`} className="w-full max-w-md rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 p-5">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Drop {dropAsk.c.name}?</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">They leave the active pipeline. Write why, so the team knows.</p>
            <label htmlFor="drop-reason" className="block mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">Reason</label>
            <textarea id="drop-reason" autoFocus className={`${inputClass} mt-1 min-h-[80px] py-2`} value={dropReason} onChange={(e) => setDropReason(e.target.value)} placeholder="Not ready to pay, found a job elsewhere…" />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDropAsk(null)}>Cancel</Button>
              <Button variant="primary" disabled={!dropReason.trim()} onClick={() => { const { done } = dropAsk; setDropAsk(null); done(dropReason.trim()); }}>Drop candidate</Button>
            </div>
          </div>
        </div>
      )}

      {!board && (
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
            {isManagement && recruiters.length > 0 && (
              <select
                className={`${inputClass} w-44`}
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
                aria-label="Filter by assigned staff member"
              >
                <option value="">Assigned to anyone</option>
                <option value="none">Not assigned</option>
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

        {isManagement && selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-brand-50 dark:bg-brand-950/40 text-sm">
            <span className="font-medium text-slate-900 dark:text-white">{selected.length} selected</span>
            <div className="w-56 max-w-full">
              <select
                className={inputClass}
                value={bulkUser}
                onChange={(e) => setBulkUser(e.target.value)}
                aria-label="Staff member to assign the selected candidates to"
              >
                <option value="">Choose staff member…</option>
                {recruiters.map((r) => <option key={r.id} value={r.id}>{r.name || r.username}</option>)}
              </select>
            </div>
            <Button variant="primary" size="sm" icon={UserCheck} disabled={!bulkUser || assigning} onClick={() => assign(bulkUser)}>Assign</Button>
            <Button variant="secondary" size="sm" disabled={assigning} onClick={() => assign(null)}>Remove assignment</Button>
            <button type="button" className="ml-auto inline-flex items-center gap-1 text-slate-500 hover:text-slate-700 cursor-pointer" onClick={() => setSelected([])}>
              <X size={14} aria-hidden="true" /> Clear
            </button>
          </div>
        )}

        {candidates.length === 0 ? (
          <EmptyState icon={UsersIcon} title={loading ? 'Loading candidates…' : 'No candidates here'}>
            {!loading && (tab === 'ASSIGNED' ? 'No candidates are assigned to you yet. Your manager assigns them from the Pipeline.' : canCreate ? 'Add a Sales entry (or a candidate in Resumes) and it appears here automatically.' : 'Candidates appear here when they reach your step.')}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  {isManagement && (
                    <th className="pl-4 py-2.5 w-8">
                      <input type="checkbox" className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer" aria-label="Select all candidates"
                        checked={allSelected} onChange={() => setSelected(allSelected ? [] : candidates.map((c) => c.id))} />
                    </th>
                  )}
                  <th className="px-4 py-2.5 font-medium">Candidate</th>
                  <th className="px-4 py-2.5 font-medium">Step</th>
                  <th className="px-4 py-2.5 font-medium hidden md:table-cell">Contact</th>
                  <th className="px-4 py-2.5 font-medium hidden sm:table-cell">Assigned to</th>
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
                    {isManagement && (
                      <td className="pl-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer" aria-label={`Select ${c.name}`}
                          checked={selected.includes(c.id)} onChange={() => toggle(c.id)} />
                      </td>
                    )}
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
                    <td className="px-4 py-3 hidden sm:table-cell text-slate-600 dark:text-slate-300">
                      {c.assigned_to_me ? <span className="font-medium text-brand-700 dark:text-brand-300">You</span> : c.assigned_name || '—'}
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
      )}

      {openId && (
        <CandidateDrawer
          id={openId}
          recruiters={recruiters}
          onClose={() => setOpenId(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}
