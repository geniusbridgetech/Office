import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, ShieldCheck, Search, Hourglass, Loader2, CheckCircle2, XCircle, Circle, MinusCircle, ChevronRight, CalendarDays, Building2, Eye, EyeOff, Lock, Unlock, KeyRound } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { api, cx } from '../Office/officeCommon';
import StageBadge from '../Pipeline/StageBadge';
import CandidateDrawer from '../Pipeline/CandidateDrawer';
import { formatDate } from '../Pipeline/pipelineConfig';
import StaffBgc from './StaffBgc';
import { getCurrentUserType, getCurrentUserTeam } from '../../Utils/roles';

const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const sub = 'text-[13.5px] text-slate-500 dark:text-slate-400';
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/* status: [label, pill colours, icon, tile icon colours] */
const STATUS = {
  PENDING: ['Pending', 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300', Hourglass, 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'],
  IN_PROGRESS: ['In progress', 'bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300', Loader2, 'bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'],
  CLEARED: ['Cleared', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300', CheckCircle2, 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'],
  FAILED: ['Failed', 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300', XCircle, 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'],
  NOT_REQUIRED: ['Not required', 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300', MinusCircle, ''],
};
const CHECKS = [['employment_check', 'Employment'], ['education_check', 'Education'], ['identity_check', 'Identity'], ['criminal_check', 'Criminal']];
/* one small check: quiet grey while pending, coloured once something happened */
const CHECK_TONE = {
  PENDING: ['text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700', Circle],
  IN_PROGRESS: ['text-sky-800 dark:text-sky-300 border-sky-200 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/30', Loader2],
  CLEARED: ['text-emerald-800 dark:text-emerald-300 border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30', CheckCircle2],
  FAILED: ['text-rose-700 dark:text-rose-300 border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30', XCircle],
  NOT_REQUIRED: ['text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700 line-through', MinusCircle],
};

/** Background checks: staff profiles sent by HR (first tab) and placed candidates (second tab). */
export default function BGC() {
  const bgcOnly = getCurrentUserType() === 4 && getCurrentUserTeam() === 'BGC';
  const [tab, setTab] = useState('staff');
  // what the server allows: a BGC user sees Candidates only when an Admin turned it on for them
  const [access, setAccess] = useState(null);
  const showCandidates = !!access?.can_candidates;
  const tabs = showCandidates ? [['staff', 'Staff profiles'], ['candidates', 'Candidates']] : [['staff', 'Staff profiles']];
  const current = showCandidates ? tab : 'staff';
  return (
    <div className="w-full min-w-0 space-y-4 p-4 sm:p-6 max-w-[1400px] mx-auto">
      <div className="relative overflow-hidden rounded-3xl px-5 sm:px-7 py-6 text-white bg-gradient-to-br from-brand-800 via-[#4a2270] to-brand-plum shadow-[0_6px_24px_rgba(60,38,126,0.25)]">
<FestivalCardDecor />
        <div className="flex items-center gap-4">
          <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><ShieldCheck size={24} aria-hidden="true" /></span>
          <div className="min-w-0">
            <h1 className="text-[26px] leading-tight font-black">Background checks</h1>
            <p className="text-[14.5px] text-white/80">{bgcOnly ? 'Check the profiles HR sends you, then pass or fail them.' : 'Send a staff profile to BGC. When BGC passes it, it comes back here.'}</p>
          </div>
        </div>
        {tabs.length > 1 && (
          <div className="mt-4 flex gap-2" role="tablist" aria-label="Background checks">
            {tabs.map(([k, t]) => (
              <button key={k} type="button" role="tab" aria-selected={current === k} onClick={() => setTab(k)}
                className={`h-10 px-4 rounded-xl text-[14.5px] font-black whitespace-nowrap cursor-pointer ${current === k ? 'bg-white text-brand-800' : 'bg-white/15 text-white hover:bg-white/25'}`}>{t}</button>
            ))}
          </div>
        )}
      </div>
      {/* StaffBgc stays mounted so a change by the Admin reaches this page live */}
      <div className={current === 'staff' ? '' : 'hidden'}><StaffBgc onData={setAccess} /></div>
      {current === 'candidates' && (
        <>
          {getCurrentUserType() === 1 && <CandidateAccess users={access?.bgc_users || []} />}
          <CandidateBgcGate />
        </>
      )}
    </div>
  );
}

/** Admin only: which BGC users see the Candidates option. */
function CandidateAccess({ users }) {
  const toast = useToast();
  const [on, setOn] = useState(() => Object.fromEntries(users.map((u) => [u.id, u.on])));
  const [busy, setBusy] = useState(0);
  useEffect(() => { setOn(Object.fromEntries(users.map((u) => [u.id, u.on]))); }, [users]);
  const flip = async (u) => {
    setBusy(u.id);
    const r = await api('setBgcCandidates', { user_id: u.id, on: !on[u.id] }).catch(() => null);
    setBusy(0);
    if (r?.error === 'False') { setOn((m) => ({ ...m, [u.id]: !m[u.id] })); toast.success(r.message); } else toast.error(r?.message || 'Could not save');
  };
  return (
    <section className={cx(card, 'p-3 sm:p-4')}>
      <h2 className="text-[15px] font-black text-slate-900 dark:text-white">BGC users who can see Candidates</h2>
      <p className={sub}>A BGC user sees this Candidates option only when you turn it on for them.</p>
      {!users.length ? <p className={cx(sub, 'mt-2')}>There is no BGC user yet.</p> : (
        <div className="mt-2 flex flex-wrap gap-2">
          {users.map((u) => (
            <button key={u.id} type="button" disabled={busy === u.id} aria-pressed={!!on[u.id]} onClick={() => flip(u)}
              className={cx('h-10 px-3.5 rounded-xl border text-[14px] font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50',
                on[u.id] ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-white/5')}>
              {on[u.id] ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}{u.name}: {on[u.id] ? 'allowed' : 'not allowed'}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Corner password lock for Candidate BGC records: hidden until unlocked. */
function CandidateBgcGate() {
  const toast = useToast();
  const isAdmin = getCurrentUserType() === 1;
  const [hasPassword, setHasPassword] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showSetPwd, setShowSetPwd] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadLock = useCallback(async () => {
    const r = await api('getBgcLockStatus').catch(() => null);
    if (r?.error === 'False' && r.data) setHasPassword(Boolean(r.data.has_password));
  }, []);

  useEffect(() => { loadLock(); }, [loadLock]);

  const handleUnlock = async (e) => {
    e.preventDefault();
    if (!password.trim()) return toast.error('Enter the BGC password.');
    setBusy(true);
    const r = await api('unlockBgcCandidates', { password }).catch(() => null);
    setBusy(false);
    if (r?.error === 'False' && r.data?.unlocked) {
      setUnlocked(true);
      setPassword('');
      toast.success('Candidate BGC unlocked.');
    } else {
      toast.error(r?.message || 'Incorrect password.');
    }
  };

  const handleSetPassword = async (e) => {
    e.preventDefault();
    if (newPassword.trim().length < 4) return toast.error('Password must be at least 4 characters.');
    setBusy(true);
    const r = await api('setBgcPassword', { password: newPassword.trim() }).catch(() => null);
    setBusy(false);
    if (r?.error === 'False') {
      setHasPassword(true);
      setNewPassword('');
      setShowSetPwd(false);
      toast.success(r.message || 'BGC password saved.');
    } else {
      toast.error(r?.message || 'Could not save password.');
    }
  };

  return (
    <div className="space-y-3">
      {/* Corner password bar */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {isAdmin && (
          showSetPwd ? (
            <form onSubmit={handleSetPassword} className="flex items-center gap-2">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New BGC password (min 4)"
                className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13.5px] text-slate-900 dark:text-white outline-none focus:border-brand-800"
              />
              <button type="submit" disabled={busy} className="h-9 px-3 rounded-xl bg-brand-800 text-white text-[13.5px] font-bold cursor-pointer disabled:opacity-50">
                Save
              </button>
              <button type="button" onClick={() => setShowSetPwd(false)} className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-600 text-[13.5px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                Cancel
              </button>
            </form>
          ) : (
            <button type="button" onClick={() => setShowSetPwd(true)}
              className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-600 text-[13.5px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
              <KeyRound size={14} aria-hidden="true" /> {hasPassword ? 'Change BGC password' : 'Set BGC password'}
            </button>
          )
        )}

        {unlocked ? (
          <button type="button" onClick={() => setUnlocked(false)}
            className="h-9 px-3.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <Unlock size={14} aria-hidden="true" /> Unlocked · Lock
          </button>
        ) : (
          <form onSubmit={handleUnlock} className="flex items-center gap-2">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter BGC password"
              aria-label="Enter BGC password"
              className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13.5px] text-slate-900 dark:text-white outline-none focus:border-brand-800"
            />
            <button type="submit" disabled={busy || !hasPassword}
              className="h-9 px-3.5 rounded-xl bg-brand-800 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              <Lock size={14} aria-hidden="true" /> Unlock
            </button>
          </form>
        )}
      </div>

      {!unlocked ? (
        <section className={cx(card, 'p-8 text-center')}>
          <Lock size={34} className="mx-auto text-slate-400 dark:text-slate-500" aria-hidden="true" />
          <p className="mt-2 text-[16px] font-black text-slate-900 dark:text-white">
            Candidate BGC is locked
          </p>
          <p className={cx(sub, 'mt-1')}>
            {hasPassword
              ? 'Enter the BGC password in the top-right corner to view candidate background checks.'
              : isAdmin
                ? 'Click "Set BGC password" in the top-right corner to set an unlock password first.'
                : 'Admin has not set a BGC unlock password yet.'}
          </p>
        </section>
      ) : (
        <CandidateBgc />
      )}
    </div>
  );
}

/** Background checks of placed candidates (saved on each candidate's pipeline file). */
function CandidateBgc() {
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
    <div className="w-full min-w-0 space-y-3">
      {/* the four numbers; press one to see only those candidates */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {['PENDING', 'IN_PROGRESS', 'CLEARED', 'FAILED'].map((k) => {
          const [text, , Icon, tone] = STATUS[k];
          const on = filter === k;
          return (
            <button key={k} type="button" aria-pressed={on} onClick={() => setFilter(on ? 'ALL' : k)}
              className={cx(card, 'p-4 text-left flex items-center gap-3 cursor-pointer transition-colors', on ? '!border-brand-800 ring-2 ring-brand-800/25 dark:!border-purple-400' : 'hover:border-slate-300 dark:hover:border-slate-600')}>
              <span className={cx('w-11 h-11 rounded-xl flex items-center justify-center shrink-0', tone)}><Icon size={20} aria-hidden="true" /></span>
              <span className="min-w-0">
                <b className="block text-[26px] leading-none font-black tabular-nums text-slate-900 dark:text-white">{counts[k] || 0}</b>
                <span className={cx(sub, 'block mt-1 truncate')}>{text}</span>
              </span>
            </button>
          );
        })}
      </div>

      <section className={cx(card, 'p-3 sm:p-4 flex flex-wrap items-center gap-2')}>
        <p className="text-[15px] font-black text-slate-900 dark:text-white whitespace-nowrap mr-1">
          {filter === 'ALL' ? 'All candidates' : STATUS[filter][0]} <span className="font-bold text-slate-500 dark:text-slate-400 tabular-nums">{shown.length}</span>
        </p>
        {filter !== 'ALL' && <button type="button" onClick={() => setFilter('ALL')} className="h-9 px-3 rounded-full text-[13.5px] font-black bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200 cursor-pointer whitespace-nowrap">Show all {rows.length}</button>}
        <div className="relative flex-1 min-w-[180px] sm:max-w-[340px] sm:ml-auto">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search candidate or client" aria-label="Search candidate or client"
            className="keep-size w-full h-10 pl-9 pr-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none placeholder:text-slate-400 focus:border-brand-800" />
        </div>
        <button type="button" onClick={load} disabled={loading} aria-label="Refresh" title="Refresh"
          className="h-10 w-10 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center justify-center cursor-pointer disabled:opacity-50">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
        </button>
      </section>

      {shown.length === 0 ? (
        <section className={cx(card, 'p-8 text-center')}>
          <ShieldCheck size={34} className="mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <p className="mt-2 text-[15px] font-bold text-slate-800 dark:text-slate-100">{loading ? 'Loading…' : rows.length ? 'Nothing matches' : 'No background checks'}</p>
          {!loading && <p className={cx(sub, 'mt-1')}>{rows.length ? 'Try another search or show all candidates.' : 'Candidates appear here once they are placed.'}</p>}
        </section>
      ) : (
        <ul className={cx(card, 'divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden')}>
          {shown.map((r) => {
            const [text, tone, Icon] = STATUS[r.status] || STATUS.PENDING;
            return (
              <li key={r.candidate_id}>
                <button type="button" onClick={() => setOpenId(r.candidate_id)} className="w-full text-left flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
                  <span className="flex items-center gap-3 flex-1 min-w-[220px]">
                    <span className="w-10 h-10 rounded-full bg-brand-800 text-white text-[13px] font-black flex items-center justify-center shrink-0" aria-hidden="true">{initials(r.name)}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 min-w-0">
                        <b className="text-[15px] text-slate-900 dark:text-white truncate">{r.name}</b>
                        {r.stage !== 'PLACED' && <StageBadge stage={r.stage} />}
                      </span>
                      <span className={cx(sub, 'flex flex-wrap items-center gap-x-3 gap-y-0.5')}>
                        <span className="truncate">{r.job_role || 'No job role'}</span>
                        {r.placement_client && <span className="inline-flex items-center gap-1 truncate"><Building2 size={13} aria-hidden="true" />{r.placement_client}</span>}
                        {r.placement_start_date && <span className="inline-flex items-center gap-1 whitespace-nowrap"><CalendarDays size={13} aria-hidden="true" />Starts {formatDate(r.placement_start_date)}</span>}
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {CHECKS.map(([k, t]) => {
                      const st = CHECK_TONE[r[k]] ? r[k] : 'PENDING';
                      const [ctone, CIcon] = CHECK_TONE[st];
                      return (
                        <span key={k} title={`${t}: ${STATUS[st][0]}`} className={cx('h-7 px-2.5 rounded-full border text-[12.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap', ctone)}>
                          <CIcon size={13} aria-hidden="true" />{t}<span className="sr-only">: {STATUS[st][0]}</span>
                        </span>
                      );
                    })}
                  </span>
                  <span className="flex items-center gap-2 ml-auto">
                    <span className={cx('text-[12px] font-black px-2.5 py-1 rounded-full whitespace-nowrap inline-flex items-center gap-1', tone)}><Icon size={12} aria-hidden="true" />{text}</span>
                    <ChevronRight size={18} className="text-slate-400" aria-hidden="true" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {openId && <CandidateDrawer id={openId} recruiters={recruiters} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
