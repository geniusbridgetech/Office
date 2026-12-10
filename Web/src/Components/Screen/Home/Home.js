import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, AlertCircle, Users as UsersIcon, ArrowRight } from 'lucide-react';
import Backend from '../../Backend/Backend';
import QuickPunchWidget from '../Attendance/QuickPunchWidget';
import EarlyEndRequests from '../Attendance/EarlyEndRequests';
import { Button, Card, PageHeader, EmptyState } from '../../Utils/ui';
import { getCurrentUserType, getCurrentUserTeam, isManagementType, roleLabel, teamLabel, TEAMS } from '../../Utils/roles';
import { ACTIVE_STAGES, stageById, formatMoney, formatDate } from '../Pipeline/pipelineConfig';
import StageBadge from '../Pipeline/StageBadge';
import CandidateDrawer from '../Pipeline/CandidateDrawer';
import FollowUpAlert from '../Sales/FollowUps';
import MyReminders from './MyReminders';

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

function Stat({ label, value, hint }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{value}</p>
      {hint && <p className="text-xs text-slate-500 mt-0.5">{hint}</p>}
    </Card>
  );
}

/** Dashboard built from live data: candidate pipeline, attention items and team overview. */
export default function Home() {
  const navigate = useNavigate();
  const userType = getCurrentUserType();
  const team = getCurrentUserTeam();
  const isManagement = isManagementType(userType);
  let name = localStorage.getItem('name') || localStorage.getItem('username') || '';
  try {
    name = JSON.parse(localStorage.getItem('userdata') || '{}').name || name;
  } catch (e) { /* ignore */ }

  const [candidates, setCandidates] = useState([]);
  const [counts, setCounts] = useState({});
  const [users, setUsers] = useState([]);
  const [recruiters, setRecruiters] = useState([]);
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const backend = await new Backend().init();
    const calls = [backend.getPipeline()];
    if (isManagement) calls.push(backend.getUsers(), backend.getRecruiters());
    const [p, u, r] = await Promise.all(calls);
    setLoading(false);
    if (p?.error === 'False') {
      setCandidates(p.data.candidates || []);
      setCounts(p.data.counts || {});
    }
    if (u?.error === 'False') setUsers(u.data || []);
    if (r?.error === 'False') setRecruiters(r.data || []);
  }, [isManagement]);

  useEffect(() => { load(); }, [load]);

  const active = candidates.filter((c) => ACTIVE_STAGES.includes(c.stage));
  const assignedToMe = candidates.filter((c) => c.assigned_to_me);
  const feesCollected = candidates.reduce((n, c) => n + Number(c.upfront_paid || 0) + Number(c.placement_paid || 0), 0);
  const currency = candidates.find((c) => c.currency)?.currency || 'USD';
  const activeTotal = ACTIVE_STAGES.reduce((n, s) => n + (counts[s] || 0), 0);
  const maxCount = Math.max(1, ...ACTIVE_STAGES.map((s) => counts[s] || 0));

  // Things a manager should look at
  const attention = useMemo(() => {
    const items = [];
    candidates.forEach((c) => {
      if (c.stage === 'MARKETING' && !c.recruiter_id) items.push({ c, text: 'In Marketing without a recruiter' });
      else if (c.stage === 'COMPLIANCE' && Number(c.agreement_signed) !== 1) items.push({ c, text: 'Agreement not signed yet' });
      else if (c.stage === 'COMPLIANCE' && Number(c.deal_amount) > 0 && Number(c.upfront_paid) < Number(c.deal_amount)) {
        items.push({ c, text: `Fee due: ${formatMoney(Number(c.deal_amount) - Number(c.upfront_paid), c.currency)}` });
      } else if (c.stage === 'PLACED' && Number(c.placement_agreement_signed) !== 1) items.push({ c, text: 'Placement agreement not signed' });
    });
    return items.slice(0, 8);
  }, [candidates]);

  const staffByTeam = useMemo(() => {
    const m = {};
    users.filter((u) => Number(u.type) === 4 && Number(u.status) === 1).forEach((u) => {
      const k = u.team || 'NONE';
      m[k] = (m[k] || 0) + 1;
    });
    return m;
  }, [users]);

  const roleCounts = useMemo(() => {
    const m = {};
    users.filter((u) => Number(u.status) === 1).forEach((u) => { m[u.type] = (m[u.type] || 0) + 1; });
    return m;
  }, [users]);

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHeader
        title={`${greeting()}${name ? `, ${name}` : ''}`}
        subtitle={`${today} · ${roleLabel(userType)}${team ? ` · ${teamLabel(team)} department` : ''}`}
        actions={
          <>
            <Button icon={RefreshCw} onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</Button>
          </>
        }
      />

      {/* what the person asked GBT Bot to remind them of: first, above everything else */}
      <MyReminders />

      {(userType === 1 || userType === 3) && <EarlyEndRequests /> /* people asking to end the day early */}
      {userType !== 1 && <QuickPunchWidget /> /* Admin does not punch in */}

      {/* Sales follow-ups due within 3 days (shown only when there are some) */}
      <FollowUpAlert />

      {isManagement ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Active candidates" value={activeTotal} hint="Sales to Placed" />
            <Stat label="In marketing" value={counts.MARKETING || 0} hint="Being marketed by recruiters" />
            <Stat label="Placed / completed" value={(counts.PLACED || 0) + (counts.COMPLETED || 0)} hint={`${counts.DROPPED || 0} dropped`} />
            <Stat label="Fees collected" value={formatMoney(feesCollected, currency)} hint="Upfront and placement" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Pipeline by step</h2>
              </div>
              <ul className="p-4 space-y-2.5">
                {ACTIVE_STAGES.map((s, i) => (
                  <li key={s}>
                    <div className="w-full flex items-center gap-3 text-sm group">
                      <span className="w-28 shrink-0 text-left text-slate-600 dark:text-slate-300">{i + 1}. {stageById(s).label}</span>
                      <span className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <span className="block h-full rounded-full bg-brand-500 group-hover:bg-brand-600" style={{ width: `${((counts[s] || 0) / maxCount) * 100}%` }} />
                      </span>
                      <span className="w-8 text-right tabular-nums font-medium text-slate-900 dark:text-white">{counts[s] || 0}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Team</h2>
              </div>
              <dl className="p-4 space-y-2 text-sm">
                {[2, 3, 4].map((t) => (
                  <div key={t} className="flex justify-between">
                    <dt className="text-slate-600 dark:text-slate-300">{roleLabel(t)}s</dt>
                    <dd className="tabular-nums font-medium text-slate-900 dark:text-white">{roleCounts[t] || 0}</dd>
                  </div>
                ))}
                <div className="pt-2 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  {TEAMS.map((t) => (
                    <div key={t.id} className="flex justify-between text-xs">
                      <dt className="text-slate-500">{t.label} staff</dt>
                      <dd className="tabular-nums text-slate-700 dark:text-slate-300">{staffByTeam[t.id] || 0}</dd>
                    </div>
                  ))}
                  {staffByTeam.NONE > 0 && (
                    <div className="flex justify-between text-xs">
                      <dt className="text-amber-700 dark:text-amber-400">Staff without a department</dt>
                      <dd className="tabular-nums text-amber-700 dark:text-amber-400">{staffByTeam.NONE}</dd>
                    </div>
                  )}
                </div>
              </dl>
              {staffByTeam.NONE > 0 && (
                <div className="px-4 pb-4">
                  <Button size="sm" className="w-full" icon={UsersIcon} onClick={() => navigate('/Users')}>Assign departments</Button>
                </div>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <AlertCircle size={16} className="text-amber-600" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Needs attention</h2>
              </div>
              {attention.length === 0 ? (
                <EmptyState title="Nothing waiting">All candidates have what they need to move forward.</EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {attention.map(({ c, text }) => (
                    <li key={`${c.id}-${text}`}>
                      <button type="button" onClick={() => setOpenId(c.id)} className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-slate-900 dark:text-white truncate">{c.name}</span>
                          <span className="block text-xs text-slate-500">{text}</span>
                        </span>
                        <StageBadge stage={c.stage} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <RecentList candidates={candidates} onOpen={setOpenId} />
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <Stat label="Assigned to you" value={assignedToMe.length} />
            {team && <Stat label={`Waiting at ${teamLabel(team)}`} value={active.filter((c) => stageById(c.stage)?.team === team).length} />}
            <Stat label="Completed" value={counts.COMPLETED || 0} />
          </div>
          <AssignedList candidates={assignedToMe} onOpen={setOpenId} />
          {team && (
            <RecentList title="Your department's queue" candidates={active.filter((c) => stageById(c.stage)?.team === team)} onOpen={setOpenId}
              empty="No candidates are waiting at your step right now." />
          )}
        </>
      )}

      {openId && <CandidateDrawer id={openId} recruiters={recruiters} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}

function RecentList({ title = 'Recently updated', candidates, onOpen, onAll, empty = 'No candidates yet.' }) {
  const rows = [...candidates].sort((a, b) => new Date(b.date_updated) - new Date(a.date_updated)).slice(0, 8);
  return (
    <Card>
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
        {onAll && (
        <button type="button" onClick={onAll} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline cursor-pointer">
          View all <ArrowRight size={12} aria-hidden="true" />
        </button>
        )}
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Nothing here">{empty}</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onOpen(c.id)} className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-900 dark:text-white truncate">{c.name}</span>
                  <span className="block text-xs text-slate-500">{[c.job_role, c.recruiter_name].filter(Boolean).join(' · ') || '—'} · {formatDate(c.date_updated)}</span>
                </span>
                <StageBadge stage={c.stage} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Every candidate a manager assigned to the signed-in user, with their contact and LinkedIn at a glance. */
function AssignedList({ candidates, onOpen, onAll }) {
  return (
    <Card>
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Assigned to me <span className="ml-1 tabular-nums text-slate-500 font-normal">{candidates.length}</span></h2>
        {onAll && (
        <button type="button" onClick={onAll} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline cursor-pointer">
          View all <ArrowRight size={12} aria-hidden="true" />
        </button>
        )}
      </div>
      {candidates.length === 0 ? (
        <EmptyState title="No candidates assigned yet">When your manager assigns candidates to you, they show up here.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {candidates.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onOpen(c.id)} className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-900 dark:text-white truncate">{c.name}</span>
                  <span className="block text-xs text-slate-500 truncate">
                    {[c.job_role, c.phone, c.email].filter(Boolean).join(' · ') || '—'}
                  </span>
                  {(c.skills || c.linkedin_url) && (
                    <span className="block text-xs text-slate-500 truncate">
                      {[c.skills, c.linkedin_url && 'LinkedIn ✓'].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                <StageBadge stage={c.stage} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
