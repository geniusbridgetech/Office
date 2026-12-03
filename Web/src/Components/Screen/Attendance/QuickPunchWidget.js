import { companyYmd } from '../../Utils/companyTime';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Play,
  Coffee,
  Utensils,
  Moon,
  LogOut,
  CheckCircle2,
  Loader2,
  PencilLine,
  Undo2,
  HelpCircle,
  Lock,
  X
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { playPunch, playError } from '../../Sound/SoundManager';
import Backend from '../../Backend/Backend';
import { useServerNow, hhmmOf, officeTimeZone, serverAttendanceDate } from './serverClock';
import { getCurrentUserType } from '../../Utils/roles';
import CheckinCamera, { needsPhoneCheckin, isPhoneApp, phonePlatform } from './CheckinCamera';

/*
 * "My day" card: the one place staff press to record their day.
 * Order: Start day → (Tea break → back) → (Dinner break → back) → (Night tea → back) → End day.
 * Breaks are optional: "End my day" works at any time while working.
 */

// Default plan for people with no assigned shift (same as the server's DEFAULT_SHIFT)
const DEFAULT_PLAN = {
  name: null,
  start: '18:30',
  end: '03:30',
  grace: 5,
  breaks: [
    { n: 1, name: 'Tea break', from: '20:30', to: '20:45', icon: Coffee },
    { n: 2, name: 'Dinner break', from: '22:30', to: '23:15', icon: Utensils },
    { n: 3, name: 'Night tea', from: '01:30', to: '01:45', icon: Moon },
  ],
};
const breakIcon = (name) => (/dinner|lunch|meal|food/i.test(name) ? Utensils : /night|late/i.test(name) ? Moon : Coffee);
// The signed-in person's shift from the server → the plan the card shows (break n = break{n}_out/in)
const toPlan = (s) => (s && s.start_time && s.end_time ? {
  name: s.is_default ? null : s.name,
  start: s.start_time,
  end: s.end_time,
  grace: Number(s.grace_mins) || 0,
  breaks: (s.breaks || []).slice(0, 5).map((b, i) => ({ n: i + 1, name: b.name, from: b.start, to: b.end, icon: breakIcon(b.name) })),
} : DEFAULT_PLAN);
// Sized for Start + breaks + End (Tailwind needs the full class names)
const GRID_COLS = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4', 5: 'sm:grid-cols-5', 6: 'sm:grid-cols-6', 7: 'sm:grid-cols-7' };

const has = (v) => !!v && v !== '--:--' && v !== '-';
const toMins = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};
// Minutes from a to b, wrapping past midnight (night shift)
const span = (a, b) => {
  const x = toMins(a); const y = toMins(b);
  if (x == null || y == null) return 0;
  let d = y - x;
  if (d < 0) d += 1440;
  return d;
};
const fmtDur = (mins) => {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
const fmt12 = (hhmm) => {
  const v = toMins(hhmm);
  if (v == null) return hhmm || '';
  const h = Math.floor(v / 60); const m = v % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

const planned = (b) => `${fmt12(b.from)} – ${fmt12(b.to)}`;

export default function QuickPunchWidget({ onOpenFullModal, onPunchSuccess, refreshKey = 0, className = '' }) {
  const toast = useToast();
  const now = useServerNow(); // server time — changing the device clock has no effect
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [rec, setRec] = useState(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [showHelp, setShowHelpState] = useState(() => { try { return window.innerWidth >= 768 && localStorage.getItem('attendanceHelpSeen') !== '1'; /* phones: closed, the ? button opens it */ } catch { return false; } });
  const setShowHelp = (v) => { setShowHelpState((prev) => { const next = typeof v === 'function' ? v(prev) : v; if (!next) { try { localStorage.setItem('attendanceHelpSeen', '1'); } catch { /* ignore */ } } return next; }); };
  const [plan, setPlan] = useState(DEFAULT_PLAN);
  const BREAKS = plan.breaks;
  const SHIFT_START = plan.start;
  const SHIFT_END = plan.end;

  const currentUserId = localStorage.getItem('id');
  const currentUsername = localStorage.getItem('username');

  const nowHHMM = hhmmOf(now);
  // The day the server files punches under: the day the shift started (a night shift stays one day after midnight)
  const todayStr = serverAttendanceDate() || companyYmd(now);

  const fetchToday = useCallback(async () => {
    if (!currentUserId) return;
    try {
      const backend = await new Backend().init();
      const res = await backend.getUserAttendance({ user_id: currentUserId, date: todayStr });
      const found = res?.error === 'False' && Array.isArray(res.data)
        ? res.data.find((r) => (String(r.user_id) === String(currentUserId) || (currentUsername && r.username === currentUsername)) && r.attendance_date === todayStr)
        : null;
      setRec(found || null);
    } catch (e) {
      console.error('Failed to load today\'s attendance:', e);
    } finally {
      setIsLoading(false);
    }
  }, [currentUserId, currentUsername, todayStr]);

  useEffect(() => { fetchToday(); }, [fetchToday, refreshKey]);

  // The signed-in person's assigned shift (falls back to the default plan)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const backend = await new Backend().init();
        const res = await backend.getMyShift();
        if (alive && res?.error === 'False') setPlan(toPlan(res.data));
      } catch (e) { /* keep the default plan */ }
    })();
    return () => { alive = false; };
  }, [refreshKey]);

  // Where the person is in their day
  const state = useMemo(() => {
    const r = rec || {};
    if (!has(r.punch_in)) return { kind: 'not_started' };
    if (has(r.punch_out)) return { kind: 'done' };
    for (const b of BREAKS) {
      if (has(r[`break${b.n}_out`]) && !has(r[`break${b.n}_in`])) return { kind: 'on_break', brk: b };
    }
    const next = BREAKS.find((b) => !has(r[`break${b.n}_out`]));
    return { kind: 'working', nextBreak: next || null };
  }, [rec, BREAKS]);

  // Live totals
  const totals = useMemo(() => {
    const r = rec || {};
    if (!has(r.punch_in)) return { worked: 0, breaks: 0 };
    const end = has(r.punch_out) ? r.punch_out : nowHHMM;
    let breaks = 0;
    for (const b of BREAKS) {
      const o = r[`break${b.n}_out`]; const i = r[`break${b.n}_in`];
      if (has(o)) breaks += span(o, has(i) ? i : end);
    }
    return { worked: Math.max(0, span(r.punch_in, end) - breaks), breaks };
  }, [rec, nowHHMM, BREAKS]);

  // Phone app: "Start my day" first takes a live photo and the location (recruiters, Sales, HR, Managers)
  const [checkinFor, setCheckinFor] = useState(null);   // { field, label } while the check-in camera is open
  // "Start my day" pressed on Home: start right away here (the phone app opens the photo step first)
  const routeLoc = useLocation();
  const routeNav = useNavigate();
  const autoStarted = useRef(false);
  const save = async (field, label, checkin = null) => {
    if (isSaving) return;
    if (field === 'punch_in' && !checkin && needsPhoneCheckin(getCurrentUserType())) { setCheckinFor({ field, label }); return; }
    setIsSaving(true);
    try {
      // The server records its own time (and checks the order); the device clock is never sent
      const backend = await new Backend().init();
      const res = await backend.punchAttendance({ action: field, ...(isPhoneApp() ? { platform: phonePlatform() } : {}), ...(checkin || {}) });
      if (res?.error === 'False') {
        setCheckinFor(null);
        playPunch();
        toast.success(`${label} at ${fmt12(res.data?.time || nowHHMM)}`);
        setConfirmEnd(false);
        await fetchToday();
        onPunchSuccess && onPunchSuccess(res.data?.record || null);
      } else {
        playError();
        toast.error(res?.message || 'Could not save. Please try again.');
      }
    } catch (e) {
      toast.error('Could not reach the server. Check your connection and try again.');
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    if (autoStarted.current || isLoading || !routeLoc.state?.autoStart) return;
    autoStarted.current = true;
    routeNav(routeLoc.pathname, { replace: true, state: null });   // a refresh must not start it again
    if (getCurrentUserType() !== 1 && !has(rec?.punch_in)) save('punch_in', 'Day started');
  }, [isLoading, rec, routeLoc, routeNav]); // eslint-disable-line react-hooks/exhaustive-deps

  // Net target: shift length minus planned breaks
  const target = Math.max(0, span(SHIFT_START, SHIFT_END) - BREAKS.reduce((t, b) => t + span(b.from, b.to), 0));

  // Admins don't punch in/out
  if (getCurrentUserType() === 1) return null;

  const r = rec || {};
  const dateLabel = now.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: officeTimeZone() });
  const clock = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true, timeZone: officeTimeZone() });

  // ---------- headline + main action ----------
  let tone = 'slate';
  let headline = '';
  let detail = '';
  let primary = null;
  let secondary = null;

  // End Day unlocks only when today's minimum work (shift minus planned breaks) is done.
  // The server checks this too, so it can't be skipped.
  const pendingMins = state.kind === 'working' ? Math.max(0, target - totals.worked) : 0;
  const endLocked = pendingMins > 0;
  const tryEndDay = () => {
    if (endLocked) {
      playError();
      toast.error(`Your ${fmtDur(pendingMins)} of work is still pending. Complete it first, then end your day.`);
      return;
    }
    setConfirmEnd(true);
  };
  const endLabel = endLocked ? `End my day · ${fmtDur(pendingMins)} left` : 'End my day';

  if (state.kind === 'not_started') {
    tone = 'slate';
    headline = "You haven't started your day";
    detail = `Shift starts at ${fmt12(SHIFT_START)}. Press the button when you arrive at your desk.`;
    primary = { label: 'Start my day', icon: Play, color: 'bg-emerald-600 hover:bg-emerald-500', onClick: () => save('punch_in', 'Day started') };
  } else if (state.kind === 'working') {
    tone = 'emerald';
    headline = 'You are working';
    detail = `Started at ${fmt12(r.punch_in)} · ${fmtDur(totals.worked)} worked so far`;
    if (state.nextBreak) {
      const b = state.nextBreak;
      primary = { label: `Start ${b.name.toLowerCase()}`, icon: b.icon, color: 'bg-amber-600 hover:bg-amber-500', onClick: () => save(`break${b.n}_out`, `${b.name} started`) };
    }
    secondary = { label: endLabel, icon: endLocked ? Lock : LogOut, onClick: tryEndDay, locked: endLocked };
    if (!primary) {
      primary = { label: endLabel, icon: endLocked ? Lock : LogOut, color: endLocked ? 'bg-slate-400 dark:bg-slate-700' : 'bg-rose-600 hover:bg-rose-500', onClick: tryEndDay, locked: endLocked };
      secondary = null;
    }
  } else if (state.kind === 'on_break') {
    const b = state.brk;
    const since = r[`break${b.n}_out`];
    tone = 'amber';
    headline = `You are on ${b.name.toLowerCase()}`;
    detail = `Since ${fmt12(since)} · ${fmtDur(span(since, nowHHMM))} so far (planned ${planned(b)})`;
    primary = { label: "I'm back at my desk", icon: Undo2, color: 'bg-emerald-600 hover:bg-emerald-500', onClick: () => save(`break${b.n}_in`, 'Welcome back') };
  } else {
    tone = 'purple';
    headline = 'Your day is complete';
    detail = `${fmt12(r.punch_in)} – ${fmt12(r.punch_out)} · ${fmtDur(totals.worked)} worked · ${fmtDur(totals.breaks)} on breaks`;
  }

  const toneBox = {
    slate: 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800',
    emerald: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60',
    amber: 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60',
    purple: 'bg-purple-50/70 dark:bg-purple-950/30 border-purple-200 dark:border-purple-900/60',
  }[tone];
  const toneDot = { slate: 'bg-slate-400', emerald: 'bg-emerald-500 animate-pulse', amber: 'bg-amber-500 animate-pulse', purple: 'bg-purple-500' }[tone];

  // ---------- timeline ----------
  const steps = [
    { key: 'in', label: 'Start day', icon: Play, time: has(r.punch_in) ? fmt12(r.punch_in) : null, plan: fmt12(SHIFT_START), done: has(r.punch_in), current: state.kind === 'not_started' },
    ...BREAKS.map((b) => {
      const o = r[`break${b.n}_out`]; const i = r[`break${b.n}_in`];
      const skipped = !has(o) && has(r.punch_out);
      return {
        key: `b${b.n}`, label: b.name, icon: b.icon,
        time: has(o) ? `${fmt12(o)} – ${has(i) ? fmt12(i) : 'now'}` : skipped ? 'Not taken' : null,
        extra: has(o) && has(i) ? fmtDur(span(o, i)) : null,
        plan: planned(b), done: has(o) && has(i), skipped,
        current: (state.kind === 'on_break' && state.brk.n === b.n),
      };
    }),
    { key: 'out', label: 'End day', icon: LogOut, time: has(r.punch_out) ? fmt12(r.punch_out) : null, plan: fmt12(SHIFT_END), done: has(r.punch_out), current: false },
  ];

  return (
    <div className={`rounded-lg border shadow-xs overflow-hidden ${toneBox} ${className}`}>
      <CheckinCamera open={!!checkinFor} busy={isSaving} onClose={() => setCheckinFor(null)}
        onConfirm={(c) => checkinFor && save(checkinFor.field, checkinFor.label, c)} />
      {/* Top line: date, clock, help */}
      <div className="flex items-center justify-between gap-2 flex-wrap px-4 pt-3.5">
        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          My day · <span className="text-slate-700 dark:text-slate-200">{dateLabel}</span>
          {plan.name && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" title={`${fmt12(SHIFT_START)} – ${fmt12(SHIFT_END)}`}>{plan.name}</span>}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums">{clock}</span>
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            title="How attendance works"
            aria-label="How attendance works"
          >
            <HelpCircle size={16} />
          </button>
        </div>
      </div>

      {showHelp && (
        <div className="mx-4 mt-3 p-3 pr-8 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[14px] text-slate-700 dark:text-slate-300 relative">
          <button type="button" onClick={() => setShowHelp(false)} className="absolute top-2 right-2 text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Close help"><X size={14} /></button>
          <div className="font-semibold text-slate-800 dark:text-slate-100 mb-1.5">How it works</div>
          <ol className="list-decimal pl-4 space-y-1">
            <li>When you arrive, press <b>Start my day</b>.</li>
            <li>When you leave your desk for a break, press its <b>Start … break</b> button. When you return, press <b>I'm back at my desk</b>.</li>
            <li>When you go home, press <b>End my day</b>. Breaks you didn't take are skipped.</li>
          </ol>
          <div className="mt-1.5 text-slate-500 dark:text-slate-400">Each press saves the current time. {onOpenFullModal ? <>Forgot to press, or pressed the wrong button? Use <b>Add or fix an entry</b> to type the times yourself.</> : <>Forgot to press, or pressed the wrong button? Ask your manager to fix the time.</>}</div>
        </div>
      )}

      {/* Status + action */}
      <div className="px-4 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${toneDot}`} />
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
              {isLoading ? 'Loading your day…' : headline}
            </h2>
          </div>
          {!isLoading && <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 pl-[18px]">{detail}</p>}
        </div>

        {!isLoading && (
          <div className="flex flex-col sm:flex-row gap-2 shrink-0 w-full md:w-auto">
            {confirmEnd ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-950 border border-rose-200 dark:border-rose-900/60">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 px-1">End your day at {fmt12(nowHHMM)}?</span>
                <div className="flex gap-2">
                  <button type="button" disabled={isSaving} onClick={() => save('punch_out', 'Day ended')}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold cursor-pointer disabled:opacity-50">
                    {isSaving ? <Loader2 size={15} className="animate-spin" /> : <LogOut size={15} />} Yes, end day
                  </button>
                  <button type="button" onClick={() => setConfirmEnd(false)}
                    className="flex-1 sm:flex-none h-9 px-3 rounded-lg text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                {secondary && (
                  <button type="button" onClick={secondary.onClick} disabled={isSaving} aria-disabled={secondary.locked || undefined}
                    title={secondary.locked ? 'Unlocks when your minimum work time is done' : undefined}
                    className={`order-2 sm:order-1 flex items-center justify-center gap-1.5 h-11 px-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold disabled:opacity-50 ${secondary.locked ? 'opacity-60 cursor-not-allowed' : 'hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer'}`}>
                    <secondary.icon size={16} /> {secondary.label}
                  </button>
                )}
                {primary && (
                  <button type="button" onClick={primary.onClick} disabled={isSaving} aria-disabled={primary.locked || undefined}
                    title={primary.locked ? 'Unlocks when your minimum work time is done' : undefined}
                    className={`order-1 sm:order-2 flex items-center justify-center gap-2 h-11 px-6 rounded-lg ${primary.color} text-white text-sm font-semibold shadow-sm transition-all disabled:opacity-50 ${primary.locked ? 'cursor-not-allowed' : 'active:scale-[0.98] cursor-pointer'}`}>
                    {isSaving ? <Loader2 size={17} className="animate-spin" /> : <primary.icon size={17} />}
                    {primary.label}
                  </button>
                )}
                {state.kind === 'done' && (
                  <div className="flex items-center gap-1.5 h-11 px-4 rounded-lg bg-white/70 dark:bg-slate-900 border border-purple-200 dark:border-purple-900/60 text-purple-700 dark:text-purple-300 text-sm font-semibold">
                    <CheckCircle2 size={17} /> See you next shift
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Timeline of the day */}
      <div className="px-4 pb-3.5">
        <ol className={`grid grid-cols-1 ${GRID_COLS[steps.length] || 'sm:grid-cols-7'} gap-1.5 sm:gap-2`}>
          {steps.map((s) => {
            const Icon = s.icon;
            const box = s.current
              ? 'border-amber-400 dark:border-amber-600 bg-white dark:bg-slate-950 ring-2 ring-amber-400/30'
              : s.done
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-white/80 dark:bg-slate-950/60'
                : 'border-dashed border-slate-200 dark:border-slate-800 bg-white/40 dark:bg-slate-950/30';
            const iconColor = s.current ? 'text-amber-600' : s.done ? 'text-emerald-600' : 'text-slate-400';
            return (
              <li key={s.key} className={`flex sm:flex-col sm:items-start items-center gap-2 sm:gap-1 p-2 sm:p-2.5 rounded-lg border ${box}`}>
                <div className="flex items-center gap-1.5 shrink-0 sm:w-full">
                  {s.done ? <CheckCircle2 size={14} className="text-emerald-600 shrink-0" /> : <Icon size={14} className={`${iconColor} shrink-0`} />}
                  <span className={`text-xs font-semibold ${s.done || s.current ? 'text-slate-800 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}`}>{s.label}</span>
                </div>
                <div className="text-[11px] ml-auto sm:ml-0 text-right sm:text-left">
                  {s.time ? (
                    <span className={`font-mono ${s.skipped ? 'text-slate-400' : 'text-slate-700 dark:text-slate-200'}`}>
                      {s.time}{s.extra ? <span className="text-slate-400"> · {s.extra}</span> : null}
                    </span>
                  ) : (
                    <span className="text-slate-400">Planned {s.plan}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="flex items-center justify-between gap-2 flex-wrap mt-2.5 text-xs">
          <div className="text-slate-500 dark:text-slate-400">
            {has(r.punch_in) && (
              <>Worked <b className="text-slate-700 dark:text-slate-200">{fmtDur(totals.worked)}</b> · Breaks <b className="text-slate-700 dark:text-slate-200">{fmtDur(totals.breaks)}</b> · Target {fmtDur(target)}</>
            )}
          </div>
          {onOpenFullModal && (
            <button type="button" onClick={onOpenFullModal}
              title="Type the times yourself for today or a day you missed"
              className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
              <PencilLine size={14} /> Add or fix an entry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
