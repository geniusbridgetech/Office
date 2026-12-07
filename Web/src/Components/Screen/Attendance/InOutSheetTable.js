import React, { useEffect, useState } from 'react';
import { api } from '../Office/officeCommon';
import { useServerNow, hhmmOf } from './serverClock';
import { CheckinViewer } from './CheckinCamera';
import {
  Camera as CameraIcon,
  Clock,
  Calendar,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  UserX,
  AlertCircle,
  LayoutGrid,
  Table as TableIcon,
  TableProperties,
  Coffee,
  Sparkles,
  X,
  ChevronRight,
  LogIn,
  LogOut
} from 'lucide-react';


// Phone cards: "18:30" → "6:30 PM", minutes → "8h 20m"
const time12 = (t) => {
  const mt = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
  if (!mt || /[ap]m/i.test(String(t))) return t || '—';
  const h = Number(mt[1]);
  return `${((h + 11) % 12) + 1}:${mt[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
const hm = (mins) => {
  const v = Math.max(0, Math.round(Number(mins) || 0));
  return v >= 60 ? `${Math.floor(v / 60)}h ${String(v % 60).padStart(2, '0')}m` : `${v}m`;
};
const rupees = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const minsOf = (t) => { const mt = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return mt ? Number(mt[1]) * 60 + Number(mt[2]) : null; };
// Minutes from a to b; a night shift runs past midnight
const spanMins = (a, b) => { const x = minsOf(a), y = minsOf(b); if (x == null || y == null) return 0; return y - x < 0 ? y - x + 1440 : y - x; };
const ymdLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A heading row where a new date starts: "Thursday, 4 Dec 2026 · Today · 12 entries". */
function DayHeading({ date, cols, count }) {
  const ymd = String(date || '').slice(0, 10);
  const [y, m, d] = ymd.split('-').map(Number);
  const day = y && m && d ? new Date(y, m - 1, d) : null;
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const tag = !day ? '' : ymd === ymdLocal(today) ? 'Today' : ymd === ymdLocal(yesterday) ? 'Yesterday' : '';
  const label = day ? day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }) : (date || 'No date');
  return (
    <tr className="bg-purple-50 dark:bg-purple-950/30 border-y-2 border-purple-200 dark:border-purple-900/60">
      <td colSpan={cols} className="py-2 px-3 font-sans">
        <span className="inline-flex items-center gap-2 text-[12.5px] font-bold text-purple-900 dark:text-purple-200">
          <Calendar size={14} aria-hidden="true" />
          {label}
          {tag && <span className="px-2 py-0.5 rounded-full bg-purple-600 text-white text-[10.5px] font-bold">{tag}</span>}
          <span className="text-[11.5px] font-semibold text-purple-700/80 dark:text-purple-300/80">· {count} {count === 1 ? 'entry' : 'entries'}</span>
        </span>
      </td>
    </tr>
  );
}

const Line = ({ label, value, strong }) => (
  <div className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-100 dark:border-slate-800 first:border-t-0">
    <span className="text-[13.5px] text-slate-500 dark:text-slate-400">{label}</span>
    <span className={`text-[14px] tabular-nums text-right ${strong ? 'font-black text-[#3c267e] dark:text-purple-200' : 'font-bold text-slate-900 dark:text-white'}`}>{value}</span>
  </div>
);

/** Phones: everything about one day, in a sheet that slides over the list (opened by tapping a day). */
function DayDetail({ r, personal, status, onClose, onEdit, onPhoto }) {
  const isAbsent = r.status === 'Absent' || !r.punch_in || r.punch_in === 'Ab' || r.punch_in === '--:--';
  const ended = r.punch_out && r.punch_out !== '--:--';
  const [y, m, d] = String(r.attendance_date || '').slice(0, 10).split('-').map(Number);
  const day = y && m && d ? new Date(y, m - 1, d) : null;
  const dateText = day ? day.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : (r.attendance_date || 'No date');
  const breaks = [1, 2, 3, 4, 5].filter((n) => r[`break${n}_out`]).map((n) => ({ n, out: r[`break${n}_out`], back: r[`break${n}_in`], mins: r[`break${n}_mins`] }));
  const due = parseFloat(r.due_mins);
  const note = r.notes || r.remarks || r.note || '';
  const target = Number(r.shift_hours_mins) || 465;
  // A day still running: time worked up to now (server clock), breaks taken out
  const nowHHMM = hhmmOf(useServerNow());
  const breakSoFar = breaks.reduce((t, b) => t + spanMins(b.out, b.back || nowHHMM), 0);
  const workedNow = isAbsent ? 0 : ended ? Number(r.actual_work_mins) || 0 : Math.max(0, spanMins(r.punch_in, nowHHMM) - breakSoFar);
  const leftMins = Math.max(0, target - workedNow);
  // My own pay for this day (the server only ever returns the signed-in person's)
  const [pay, setPay] = useState(null);
  useEffect(() => {
    if (!personal) return undefined;
    let alive = true;
    api('getMyEarnings', { date: String(r.attendance_date || '').slice(0, 10) })
      .then((res) => { if (alive) setPay(res?.error === 'False' ? res.data : { failed: true }); })
      .catch(() => { if (alive) setPay({ failed: true }); });
    return () => { alive = false; };
  }, [personal, r.attendance_date]);
  const soFar = pay?.has_salary ? Math.round(pay.per_day * Math.min(1, target ? workedNow / target : 0)) : 0;
  const box = 'rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 px-4';
  return (
    <div className="fixed inset-0 z-[1000] flex items-end bg-black/45" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Details for ${dateText}`}
        className="w-full max-h-[92vh] flex flex-col rounded-t-3xl overflow-hidden bg-slate-50 dark:bg-[#15131c] shadow-2xl">
        <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-[#3c267e] via-[#5b1d5c] to-[#2f1f63] text-white px-4 pt-4 pb-4">
          <span className="pointer-events-none absolute -right-10 -top-12 w-40 h-40 rounded-full bg-white/10" aria-hidden="true" />
          <div className="relative flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-[12.5px] font-bold text-white/70">{personal ? 'My day' : r.name}</p>
              <h2 className="mt-0.5 text-[20px] leading-tight font-black">{dateText}</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Close"
              className="w-9 h-9 rounded-xl bg-white/10 active:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"><X size={17} /></button>
          </div>
          <div className="relative mt-3 grid grid-cols-3 gap-2">
            {[['In', isAbsent ? '—' : time12(r.punch_in)], ['Out', isAbsent ? '—' : ended ? time12(r.punch_out) : 'now'], ['Worked', isAbsent ? '—' : hm(workedNow)]].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/10 px-3 py-2">
                <div className="text-[11.5px] font-bold text-white/70">{k}</div>
                <div className="mt-0.5 text-[16px] font-black tabular-nums">{v}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}>
          <div className={box}>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-[13.5px] text-slate-500 dark:text-slate-400">Status</span>
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-bold border ${status.bg}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />{status.label}
              </span>
            </div>
            {isAbsent
              ? <Line label="Entry" value={r.status === 'On Leave' ? 'On leave' : r.status === 'Holiday' ? 'Holiday' : 'No entry for this day'} />
              : <>
                <Line label="Shift target" value={hm(r.shift_hours_mins || 465)} />
                {ended && <Line label="Time at work" value={hm(r.total_work_mins)} />}
                <Line label="Breaks taken" value={breaks.length ? `${breaks.length} · ${hm(r.total_break_mins)}` : 'None'} />
                <Line label="Worked" value={ended ? hm(r.actual_work_mins) : `${hm(workedNow)} so far`} strong />
                {!ended && <Line label="Left to reach target" value={leftMins ? hm(leftMins) : 'Target reached'} />}
                {!ended && <Line label="On breaks so far" value={hm(breakSoFar)} />}
                {ended && !isNaN(due) && <Line label={due < 0 ? 'Extra time' : due > 0 ? 'Short by' : 'Against target'} value={due === 0 ? 'Exact' : hm(Math.abs(due))} />}
              </>}
            {r.source && <Line label="Recorded from" value={String(r.source).replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())} />}
            {r.updated_at && <Line label="Last changed" value={new Date(r.updated_at).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} />}
          </div>

          {personal && (
            <div className={box}>
              <h3 className="pt-3 pb-1 text-[15px] font-black text-slate-900 dark:text-white">My pay</h3>
              {!pay ? <p className="pb-3 text-[13.5px] text-slate-500 dark:text-slate-400">Loading…</p>
                : pay.failed ? <p className="pb-3 text-[13.5px] text-slate-500 dark:text-slate-400">Could not load your pay. Close and open this day again.</p>
                  : !pay.has_salary ? <p className="pb-3 text-[13.5px] text-slate-500 dark:text-slate-400">Your salary is not set in the app yet. Ask your Admin to add it.</p>
                    : <>
                      <div className="flex items-end justify-between gap-3 py-2">
                        <div>
                          <div className="text-[13.5px] text-slate-500 dark:text-slate-400">{!isAbsent && !ended ? 'Earned so far today' : 'Pay for this day'}</div>
                          <div className="text-[12px] text-slate-500 dark:text-slate-400">{!isAbsent && !ended ? `${hm(workedNow)} of ${hm(target)} worked` : pay.day.kind}</div>
                        </div>
                        <div className="text-[26px] leading-none font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{rupees(!isAbsent && !ended ? soFar : pay.day.pay)}</div>
                      </div>
                      {!isAbsent && !ended && <Line label="Full day's pay" value={rupees(pay.per_day)} />}
                      <Line label="Pay per day" value={`${rupees(pay.per_day)} · ${rupees(pay.monthly_gross)} ÷ ${pay.divisor} days`} />
                      <Line label="Pay per hour" value={rupees(target ? pay.per_day / (target / 60) : 0)} />
                      <Line label={`${pay.month}: paid days`} value={`${pay.paid_days}${Number(pay.lop_days) > 0 ? ` · ${pay.lop_days} without pay` : ''}`} />
                      <Line label="Month pay, before deductions" value={rupees(pay.total_earnings)} />
                      {Number(pay.total_deductions) > 0 && <Line label="Deductions" value={`− ${rupees(pay.total_deductions)}`} />}
                      <Line label="Month take-home (expected)" value={rupees(pay.net_pay)} strong />
                      <p className="pb-3 pt-1 text-[12px] text-slate-500 dark:text-slate-400">An estimate from your salary and attendance. Days still to come are counted as paid; your pay slip is final.</p>
                    </>}
            </div>
          )}

          {!isAbsent && (
            <div className={box}>
              <h3 className="pt-3 pb-1 text-[15px] font-black text-slate-900 dark:text-white">Timeline</h3>
              <div className="flex items-center gap-3 py-2.5">
                <LogIn size={16} className="text-emerald-600 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-[14px] font-bold text-slate-900 dark:text-white">Started day</span>
                <span className="text-[13.5px] text-slate-600 dark:text-slate-300 tabular-nums">{time12(r.punch_in)}</span>
              </div>
              {breaks.map((b) => (
                <div key={b.n} className="flex items-center gap-3 py-2.5 border-t border-slate-100 dark:border-slate-800">
                  <Coffee size={16} className="text-amber-600 shrink-0" aria-hidden="true" />
                  <span className="flex-1 text-[14px] font-bold text-slate-900 dark:text-white">Break {b.n}</span>
                  <span className="text-[13.5px] text-slate-600 dark:text-slate-300 tabular-nums text-right">
                    {time12(b.out)} – {b.back ? time12(b.back) : 'now'}{b.back && Number(b.mins) > 0 ? ` · ${hm(b.mins)}` : ''}
                  </span>
                </div>
              ))}
              <div className="flex items-center gap-3 py-2.5 border-t border-slate-100 dark:border-slate-800">
                <LogOut size={16} className={`shrink-0 ${ended ? 'text-rose-600' : 'text-slate-400'}`} aria-hidden="true" />
                <span className={`flex-1 text-[14px] font-bold ${ended ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>Ended day</span>
                <span className="text-[13.5px] text-slate-600 dark:text-slate-300 tabular-nums">{ended ? time12(r.punch_out) : 'Not yet'}</span>
              </div>
            </div>
          )}

          {note && (
            <div className={`${box} py-3`}>
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white">Note</h3>
              <p className="mt-1 text-[13.5px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{note}</p>
            </div>
          )}

          {(Number(r.checkins) > 0 || (!personal && onEdit)) && (
            <div className="flex gap-2">
              {Number(r.checkins) > 0 && (
                <button type="button" onClick={onPhoto}
                  className="flex-1 h-12 rounded-xl bg-[#3c267e]/[0.07] dark:bg-purple-400/15 text-[#3c267e] dark:text-purple-200 text-[14.5px] font-black inline-flex items-center justify-center gap-2 cursor-pointer">
                  <CameraIcon size={17} /> Start photo
                </button>
              )}
              {!personal && onEdit && (
                <button type="button" onClick={onEdit}
                  className="flex-1 h-12 rounded-xl bg-[#3c267e] text-white text-[14.5px] font-black inline-flex items-center justify-center gap-2 cursor-pointer">
                  <Edit3 size={16} /> Edit this day
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function InOutSheetTable({
  emptyHint,
  records = [],
  isLoading = false,
  selectedMonth,
  selectedYear,
  onEdit,
  onDelete,
  personal = false   // the signed-in person's own days: phone cards lead with the date and have no edit button
}) {
  // Layout mode: 'compact' (Single row - zero horizontal scroll) | 'spreadsheet' (20 columns full sheet view)
  const [tableLayout, setTableLayout] = useState('compact');
  const [detail, setDetail] = useState(null);         // phones: the day whose details sheet is open
  const [checkinOf, setCheckinOf] = useState(null);   // { user_id, date, name } — phone check-in being looked at

  const formatMins = (mins) => {
    if (mins === undefined || mins === null || isNaN(mins)) return '0.00';
    return Number(mins).toFixed(2);
  };

  const getDueBadge = (dueMins) => {
    const num = parseFloat(dueMins);
    if (isNaN(num)) return null;

    if (num < 0) {
      // Overtime / Extra work time completed -> GREEN
      return {
        text: num.toFixed(2),
        bg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 font-semibold',
        label: `${Math.abs(num)}m Extra`
      };
    } else if (num === 0) {
      return {
        text: '0.00',
        bg: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 font-semibold',
        label: 'Exact Shift'
      };
    } else {
      // Deficit / Short shift -> AMBER
      return {
        text: `+${num.toFixed(2)}`,
        bg: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 font-bold',
        label: `${num}m Due`
      };
    }
  };

  const getStatusBadge = (st) => {
    switch (st) {
      case 'Present':
        return {
          bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
          dot: 'bg-emerald-500',
          label: 'Present'
        };
      case 'Late':
        return {
          bg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
          dot: 'bg-amber-500',
          label: 'Late'
        };
      case 'Half Day':
        return {
          bg: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
          dot: 'bg-indigo-500',
          label: 'Half Day'
        };
      case 'On Leave':
        return {
          bg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
          dot: 'bg-blue-500',
          label: 'On Leave'
        };
      case 'Holiday':
        return {
          bg: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
          dot: 'bg-purple-500',
          label: 'Holiday'
        };
      case 'Absent':
      default:
        return {
          bg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
          dot: 'bg-rose-500',
          label: 'Absent'
        };
    }
  };

  // Helper to render compact break pill
  const offWordOf = (r) => (r.status === 'On Leave' ? 'Leave' : r.status === 'Holiday' ? 'Holiday' : 'Ab');
  const renderCompactBreak = (outTime, inTime, mins, isAbsent, isHalfDay, offWord = 'Ab') => {
    if (isAbsent) {
      return <span className={`text-[10px] font-bold ${offWord === 'Ab' ? 'text-rose-500' : 'text-amber-600 dark:text-amber-400'}`}>{offWord}</span>;
    }
    if (isHalfDay && !outTime && !inTime) {
      return <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/10 text-amber-600 font-semibold">Half day</span>;
    }
    if (!outTime && !inTime && (!mins || mins === 0)) {
      return <span className="text-slate-300 dark:text-slate-600 font-bold">—</span>;
    }

    return (
      <div className="flex flex-col items-center justify-center leading-tight">
        <div className="text-[10px] font-mono font-bold text-slate-700 dark:text-slate-200">
          {outTime || '--'} - {inTime || '--'}
        </div>
        <div className="text-[9px] font-mono font-semibold text-blue-600 dark:text-blue-400">
          {mins ? `${formatMins(mins)}m` : '0m'}
        </div>
      </div>
    );
  };

  const monthLabel = selectedMonth && selectedYear
    ? `${new Date(selectedYear, selectedMonth - 1, 1).toLocaleString('default', { month: 'long' })} ${selectedYear}`
    : 'Live Sheet';

  // how many entries each date has (for the date headings)
  const dayCounts = records.reduce((m, r) => { m[r.attendance_date] = (m[r.attendance_date] || 0) + 1; return m; }, {});
  const presentCount = records.filter(r => r.status === 'Present').length;
  const isDayOff = (r) => ['On Leave', 'Holiday'].includes(r.status);
  const absentCount = records.filter(r => !isDayOff(r) && (r.status === 'Absent' || !r.punch_in || r.punch_in === 'Ab')).length;
  const leaveCount = records.filter((r) => r.status === 'On Leave').length;

  return (
    <div className="bg-white dark:bg-slate-900 max-sm:dark:bg-[#1e1c26] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col">
      {checkinOf && <CheckinViewer person={checkinOf} onClose={() => setCheckinOf(null)} />}
      {detail && !checkinOf && (
        <DayDetail r={detail} personal={personal} status={getStatusBadge(detail.status)} onClose={() => setDetail(null)}
          onEdit={onEdit ? () => { const rec = detail; setDetail(null); onEdit(rec); } : undefined}
          onPhoto={() => setCheckinOf({ user_id: detail.user_id, date: detail.attendance_date, name: detail.name })} />
      )}
      
      {/* ─── Unified Card Header & Toolbar ─────────────────────────── */}
      <div className="px-4 py-3 max-sm:pt-3.5 max-sm:pb-2.5 border-b max-sm:border-b-0 border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 max-sm:dark:bg-transparent">
        
        {/* Left: Table Title & Month Info */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="hidden sm:block p-1.5 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400">
            <TableProperties size={16} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                <span className="sm:hidden text-[15px] font-black">{personal ? 'My days' : 'Days'}</span><span className="hidden sm:inline">In - Out Attendance Sheet</span>
              </span>
              <span className="hidden sm:inline text-[10px] font-bold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 px-2 py-0.5 rounded-md font-mono">
                {monthLabel}
              </span>
              <span className="text-[10px] sm:font-mono text-slate-500 dark:text-slate-400 font-bold bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                {records.length} {records.length === 1 ? 'day' : 'days'}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Layout Switcher & Live Stats */}
        <div className="flex items-center gap-3 flex-wrap">
          
          {/* Layout Mode Segmented Control */}
          <div className="hidden md:inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <button
              onClick={() => setTableLayout('compact')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-all cursor-pointer ${
                tableLayout === 'compact'
                  ? 'bg-[#3c267e] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid size={13} />
              <span>Compact Single Row</span>
            </button>

            <button
              onClick={() => setTableLayout('spreadsheet')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition-all cursor-pointer ${
                tableLayout === 'spreadsheet'
                  ? 'bg-[#3c267e] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TableIcon size={13} />
              <span>Full Spreadsheet (20 Cols)</span>
            </button>
          </div>

          {/* Quick Count Indicators */}
          <div className="hidden sm:flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>{presentCount} Present</span>
            </span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span>{absentCount} Absent</span>
            </span>
            {leaveCount > 0 && (
              <>
                <span className="text-slate-300 dark:text-slate-700">•</span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span>{leaveCount} Leave</span>
                </span>
              </>
            )}
          </div>

        </div>

      </div>

      {/* ─── Loading State ─────────────────────────────────────────── */}
      {isLoading ? (
        <div className="py-20 text-center text-slate-400">
          <div className="flex flex-col items-center justify-center gap-2">
            <div className="w-8 h-8 border-3 border-purple-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs font-semibold">Loading In - Out attendance records...</span>
          </div>
        </div>
      ) : records.length === 0 ? (
        <div className="py-20 text-center text-slate-400">
          <div className="flex flex-col items-center justify-center gap-2">
            <UserX size={32} className="text-slate-300 dark:text-slate-600" />
            <span className="text-[14px] font-semibold text-slate-600 dark:text-slate-300">No attendance entries for this month yet.</span>
            <span className="text-[13px] text-slate-500 dark:text-slate-400">{emptyHint || 'Press “Start my day” above to record today. Missed a day? Use “Add or fix an entry”.'}</span>
          </div>
        </div>
      ) : (
        <>
          {/* ────────────────────────────────────────────────────────────────────────
              LAYOUT A: COMPACT SINGLE ROW (Fits 100% width, Zero X-Scroll)
              ──────────────────────────────────────────────────────────────────────── */}
          {/* ─── Phones: one row per day, like the lists on the Home screen (the tables below are for wider screens) ─── */}
          <ul className="sm:hidden">
            {records.map((r, idx) => {
              const isAbsent = r.status === 'Absent' || !r.punch_in || r.punch_in === 'Ab' || r.punch_in === '--:--';
              const offWord = offWordOf(r);
              const statusBadge = getStatusBadge(r.status);
              const due = parseFloat(r.due_mins);
              const [y, m, d] = String(r.attendance_date || '').slice(0, 10).split('-').map(Number);
              const day = y && m && d ? new Date(y, m - 1, d) : null;
              const dateText = day ? day.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }) : (r.attendance_date || 'No date');
              const ended = r.punch_out && r.punch_out !== '--:--';
              const breaks = [1, 2, 3, 4, 5].filter((n) => r[`break${n}_out`]).length;
              return (
                <li key={r.id || `card-${idx}`} className="border-t border-slate-100 dark:border-slate-800 flex items-center">
                  <button type="button" onClick={() => setDetail(r)} aria-label={`Details for ${personal ? dateText : `${r.name}, ${dateText}`}`}
                    className="flex-1 min-w-0 px-4 py-3 flex items-center gap-3 text-left cursor-pointer active:bg-slate-50 dark:active:bg-white/5">
                  <span className="w-11 h-11 rounded-2xl bg-[#3c267e]/[0.07] dark:bg-purple-400/15 text-[#3c267e] dark:text-purple-200 flex flex-col items-center justify-center shrink-0 leading-none" aria-hidden="true">
                    <span className="text-[15px] font-black tabular-nums">{day ? day.getDate() : '–'}</span>
                    <span className="mt-0.5 text-[9.5px] font-bold uppercase">{day ? day.toLocaleDateString('en-US', { weekday: 'short' }) : ''}</span>
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <b className="flex-1 min-w-0 truncate text-[14px] text-slate-900 dark:text-white">{personal ? dateText : r.name}</b>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${statusBadge.bg}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />{statusBadge.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      {isAbsent
                        ? (offWord === 'Leave' ? 'On leave' : offWord === 'Holiday' ? 'Holiday' : 'No entry for this day')
                        : <>{time12(r.punch_in)} – {ended ? time12(r.punch_out) : 'now'} · <b className="text-slate-700 dark:text-slate-200">{ended ? hm(r.actual_work_mins) : 'ongoing'}</b>{breaks ? ` · ${breaks} ${breaks === 1 ? 'break' : 'breaks'}` : ''}</>}
                    </p>
                    {!isAbsent && ended && !isNaN(due) && due !== 0 && (
                      <p className={`mt-0.5 text-[12px] font-bold ${due < 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>{hm(Math.abs(due))} {due < 0 ? 'extra' : 'short'}</p>
                    )}
                  </div>
                  <ChevronRight size={17} className="shrink-0 text-slate-400" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>

          {tableLayout === 'compact' && (
            <div className="hidden sm:block w-full overflow-x-auto">
              <table className="mobile-cards w-full table-fixed text-left border-collapse text-[10.5px] select-text">
                <thead className="bg-slate-100/90 dark:bg-slate-800 text-[10px] uppercase tracking-wider font-semibold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 sticky top-0 z-10">
                  <tr>
                    <th className="py-3 px-1.5 text-center w-[70px] border-r border-slate-200 dark:border-slate-700">
                      Date
                    </th>
                    <th className="py-3 px-2 text-left w-[130px] border-r border-slate-200 dark:border-slate-700">
                      Employee
                    </th>
                    <th className="py-3 px-1 text-center w-[58px] text-emerald-700 dark:text-emerald-400 border-r border-slate-200 dark:border-slate-700">
                      Log In
                    </th>
                    <th className="py-3 px-1 text-center w-[92px] text-amber-700 dark:text-amber-400 border-r border-slate-200 dark:border-slate-700">
                      1st Break
                    </th>
                    <th className="py-3 px-1 text-center w-[92px] text-amber-700 dark:text-amber-400 border-r border-slate-200 dark:border-slate-700">
                      2nd Break
                    </th>
                    <th className="py-3 px-1 text-center w-[92px] text-amber-700 dark:text-amber-400 border-r border-slate-200 dark:border-slate-700">
                      3rd Break
                    </th>
                    <th className="py-3 px-1 text-center w-[58px] text-rose-700 dark:text-rose-400 border-r border-slate-200 dark:border-slate-700">
                      Log Out
                    </th>
                    <th className="py-3 px-1 text-center w-[55px] text-sky-700 dark:text-sky-300 border-r border-slate-200 dark:border-slate-700">
                      Tot Brk
                    </th>
                    <th className="py-3 px-1 text-center w-[48px] text-purple-700 dark:text-purple-300 border-r border-slate-200 dark:border-slate-700">
                      Target
                    </th>
                    <th className="py-3 px-1 text-center w-[48px] text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700">
                      Gross
                    </th>
                    <th className="py-3 px-1 text-center w-[55px] text-indigo-700 dark:text-indigo-300 border-r border-slate-200 dark:border-slate-700">
                      Net Work
                    </th>
                    <th className="py-3 px-1 text-center w-[65px] text-emerald-700 dark:text-emerald-300 border-r border-slate-200 dark:border-slate-700">
                      Due Time
                    </th>
                    <th className="py-3 px-1 text-center w-[65px] border-r border-slate-200 dark:border-slate-700">
                      Status
                    </th>
                    <th className="py-3 px-1 text-center w-[42px]">
                      Action
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[10.5px]">
                  {records.map((r, idx) => {
                    const isAbsent = r.status === 'Absent' || !r.punch_in || r.punch_in === 'Ab' || r.punch_in === '--:--';
                    const offWord = offWordOf(r);
                    const isHalfDay = r.status === 'Half Day';
                    const dueBadge = getDueBadge(r.due_mins);
                    const statusBadge = getStatusBadge(r.status);

                    // Format date as DD-MM
                    let formattedDate = r.attendance_date || '';
                    let yearPart = '';
                    if (r.attendance_date && r.attendance_date.includes('-')) {
                      const parts = r.attendance_date.split('-');
                      if (parts.length === 3) {
                        if (parts[0].length === 4) {
                          formattedDate = `${parts[2]}-${parts[1]}`;
                          yearPart = parts[0];
                        } else {
                          formattedDate = `${parts[0]}-${parts[1]}`;
                          yearPart = parts[2];
                        }
                      }
                    }

                    const newDay = idx === 0 || records[idx - 1].attendance_date !== r.attendance_date;
                    return (
                      <React.Fragment key={r.id || `rec-${idx}`}>
                      {newDay && <DayHeading date={r.attendance_date} cols={14} count={dayCounts[r.attendance_date] || 0} />}
                      <tr
                        className={`hover:bg-purple-50/40 dark:hover:bg-slate-800/70 transition-colors ${
                          isAbsent ? 'bg-rose-50/20 dark:bg-rose-950/10' : idx % 2 === 1 ? 'bg-slate-50/30 dark:bg-slate-800/20' : ''
                        }`}
                      >
                        {/* Date */}
                        <td className="py-2 px-1.5 text-center font-bold text-slate-800 dark:text-slate-200 border-r border-slate-100 dark:border-slate-800 truncate" title={`${formattedDate}-${yearPart}`}>
                          <div className="font-bold text-slate-900 dark:text-white leading-tight">{formattedDate}</div>
                          <div className="text-[8.5px] text-slate-400 font-normal">{yearPart}</div>
                        </td>

                        {/* Employee Name */}
                        <td className="py-2 px-2 text-left font-sans border-r border-slate-100 dark:border-slate-800 truncate" title={r.name}>
                          <div className="flex items-center gap-1.5 truncate">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isAbsent ? (offWord === 'Ab' ? 'bg-rose-500' : 'bg-amber-500') : isHalfDay ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                            <span className={`font-bold truncate text-[10.5px] ${isAbsent && offWord === 'Ab' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                              {r.name}
                            </span>
                            {Number(r.checkins) > 0 && (
                              <button type="button" onClick={() => setCheckinOf({ user_id: r.user_id, date: r.attendance_date, name: r.name })}
                                title="Start-of-day photo and location (phone app)" aria-label={`Check-in photo of ${r.name}`}
                                className="shrink-0 w-5 h-5 rounded bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 flex items-center justify-center cursor-pointer hover:bg-purple-200">
                                <CameraIcon size={11} />
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Log In */}
                        <td className={`py-2 px-1 text-center font-bold border-r border-slate-100 dark:border-slate-800 ${
                          isAbsent ? 'text-rose-500 font-sans' : 'text-slate-900 dark:text-white'
                        }`}>
                          {isAbsent ? (
                            <span className={offWord === 'Ab' ? 'text-rose-500 font-bold' : 'text-amber-600 dark:text-amber-400 font-bold'}>{offWord}</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{r.punch_in || '--:--'}</span>
                          )}
                        </td>

                        {/* 1st Break */}
                        <td className="py-1.5 px-1 text-center border-r border-slate-100 dark:border-slate-800">
                          {renderCompactBreak(r.break1_out, r.break1_in, r.break1_mins, isAbsent, isHalfDay, offWord)}
                        </td>

                        {/* 2nd Break */}
                        <td className="py-1.5 px-1 text-center border-r border-slate-100 dark:border-slate-800">
                          {renderCompactBreak(r.break2_out, r.break2_in, r.break2_mins, isAbsent, isHalfDay, offWord)}
                        </td>

                        {/* 3rd Break */}
                        <td className="py-1.5 px-1 text-center border-r border-slate-100 dark:border-slate-800">
                          {renderCompactBreak(r.break3_out, r.break3_in, r.break3_mins, isAbsent, isHalfDay, offWord)}
                        </td>

                        {/* Log Out */}
                        <td className={`py-2 px-1 text-center font-bold border-r border-slate-100 dark:border-slate-800 ${
                          isAbsent ? 'text-rose-500 font-sans' : 'text-slate-900 dark:text-white'
                        }`}>
                          {isAbsent ? (
                            <span className={offWord === 'Ab' ? 'text-rose-500 font-bold' : 'text-amber-600 dark:text-amber-400 font-bold'}>{offWord}</span>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">{r.punch_out || '--:--'}</span>
                          )}
                        </td>

                        {/* Total Break */}
                        <td className="py-2 px-1 text-center font-semibold text-sky-700 dark:text-sky-300 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0.00' : formatMins(r.total_break_mins)}
                        </td>

                        {/* Target Working Hours (Shift Target) */}
                        <td className="py-2 px-1 text-center text-purple-700 dark:text-purple-300 border-r border-slate-100 dark:border-slate-800 font-semibold">
                          {isAbsent ? '0' : r.shift_hours_mins || '465'}
                        </td>

                        {/* Total Work Time (Gross) */}
                        <td className="py-2 px-1 text-center text-slate-700 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 font-semibold">
                          {isAbsent ? '0' : r.total_work_mins || '540'}
                        </td>

                        {/* Net Remaining / Actual Work Time */}
                        <td className="py-2 px-1 text-center font-semibold text-indigo-700 dark:text-indigo-300 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0.00' : formatMins(r.actual_work_mins)}
                        </td>

                        {/* Due Time */}
                        <td className="py-2 px-1 text-center border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? (
                            <span className="text-slate-400">0.00</span>
                          ) : dueBadge ? (
                            <span className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-mono border ${dueBadge.bg}`}>
                              {dueBadge.text}
                            </span>
                          ) : (
                            <span>0.00</span>
                          )}
                        </td>

                        {/* Status Badge */}
                        <td className="py-2 px-1 text-center border-r border-slate-100 dark:border-slate-800">
                          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-sans font-bold border ${statusBadge.bg}`}>
                            <span className={`w-1 h-1 rounded-full ${statusBadge.dot}`} />
                            <span className="truncate">{statusBadge.label}</span>
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="py-2 px-1 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center">
                            <button
                              onClick={() => onEdit && onEdit(r)}
                              className="p-1 rounded text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40 cursor-pointer transition-colors"
                              title="Edit Attendance Record"
                            >
                              <Edit3 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* ────────────────────────────────────────────────────────────────────────
              LAYOUT B: SPREADSHEET VIEW (Full 20-Column Google Sheet Mirror)
              ──────────────────────────────────────────────────────────────────────── */}
          {tableLayout === 'spreadsheet' && (
            <div className="hidden sm:block overflow-x-auto custom-scrollbar">
              <table className="mobile-cards w-full text-left border-collapse text-xs select-text">
                <thead className="bg-slate-100/90 dark:bg-slate-800 text-[10.5px] font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3 min-w-[90px] border-r border-slate-200 dark:border-slate-700 bg-slate-200/60 dark:bg-slate-800 font-semibold">
                      Date
                    </th>
                    <th className="py-2.5 px-3 min-w-[120px] border-r border-slate-200 dark:border-slate-700 bg-slate-200/60 dark:bg-slate-800 font-semibold">
                      Name
                    </th>
                    <th className="py-2.5 px-2 text-center min-w-[65px] bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border-r border-slate-200 dark:border-slate-700">
                      Log In
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-amber-50/50 dark:bg-amber-950/20 text-slate-700 dark:text-slate-300">
                      1st Out
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-amber-50/50 dark:bg-amber-950/20 text-slate-700 dark:text-slate-300">
                      1st In
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-blue-100/60 dark:bg-blue-900/40 text-blue-900 dark:text-blue-200 font-semibold border-r border-slate-200 dark:border-slate-700">
                      B1 (m)
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-amber-50/50 dark:bg-amber-950/20 text-slate-700 dark:text-slate-300">
                      2nd Out
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-amber-50/50 dark:bg-amber-950/20 text-slate-700 dark:text-slate-300">
                      2nd In
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-blue-100/60 dark:bg-blue-900/40 text-blue-900 dark:text-blue-200 font-semibold border-r border-slate-200 dark:border-slate-700">
                      B2 (m)
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-amber-50/50 dark:bg-amber-950/20 text-slate-700 dark:text-slate-300">
                      3rd Out
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-amber-50/50 dark:bg-amber-950/20 text-slate-700 dark:text-slate-300">
                      3rd In
                    </th>
                    <th className="py-2.5 px-1.5 text-center min-w-[60px] bg-blue-100/60 dark:bg-blue-900/40 text-blue-900 dark:text-blue-200 font-semibold border-r border-slate-200 dark:border-slate-700">
                      B3 (m)
                    </th>
                    <th className="py-2.5 px-2 text-center min-w-[65px] bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 border-r border-slate-200 dark:border-slate-700">
                      Log Out
                    </th>
                    <th className="py-2.5 px-2 text-center min-w-[70px] bg-sky-100/80 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200 font-semibold border-r border-slate-200 dark:border-slate-700">
                      Tot Break
                    </th>
                    <th className="py-2.5 px-2 text-center min-w-[65px] bg-purple-50 dark:bg-purple-950/30 text-purple-800 dark:text-purple-300 font-bold border-r border-slate-200 dark:border-slate-700">
                      Target (m)
                    </th>
                    <th className="py-2.5 px-2 text-center min-w-[65px] bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold border-r border-slate-200 dark:border-slate-700">
                      Gross (m)
                    </th>
                    <th className="py-2.5 px-2 text-center min-w-[70px] bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-300 font-semibold border-r border-slate-200 dark:border-slate-700">
                      Net Work
                    </th>
                    <th className="py-2.5 px-2 text-center min-w-[70px] bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 font-semibold border-r border-slate-200 dark:border-slate-700">
                      Due Time
                    </th>
                    <th className="py-2.5 px-2.5 text-center min-w-[70px]">
                      Status
                    </th>
                    <th className="py-2.5 px-2 text-right min-w-[50px]">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-[10.5px]">
                  {records.map((r, idx) => {
                    const isAbsent = r.status === 'Absent' || !r.punch_in || r.punch_in === 'Ab' || r.punch_in === '--:--';
                    const isHalfDay = r.status === 'Half Day';
                    const dueBadge = getDueBadge(r.due_mins);

                    let formattedDate = r.attendance_date;
                    if (r.attendance_date && r.attendance_date.includes('-')) {
                      const parts = r.attendance_date.split('-');
                      if (parts[0].length === 4) {
                        formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
                      }
                    }

                    const newDay = idx === 0 || records[idx - 1].attendance_date !== r.attendance_date;
                    return (
                      <React.Fragment key={r.id || `rec-sheet-${idx}`}>
                      {newDay && <DayHeading date={r.attendance_date} cols={20} count={dayCounts[r.attendance_date] || 0} />}
                      <tr
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/60 transition-colors ${
                          isAbsent ? 'bg-rose-50/30 dark:bg-rose-950/10' : idx % 2 === 1 ? 'bg-slate-50/40 dark:bg-slate-800/20' : ''
                        }`}
                      >
                        <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200 border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                          {formattedDate}
                        </td>
                        <td className="py-2 px-3 font-sans font-bold text-slate-900 dark:text-white border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${isAbsent ? 'bg-rose-500' : isHalfDay ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                            <span className={isAbsent ? 'text-rose-600 dark:text-rose-400' : ''}>{r.name}</span>
                          </div>
                        </td>
                        <td className={`py-2 px-2 text-center font-bold border-r border-slate-100 dark:border-slate-800 ${
                          isAbsent ? 'text-rose-500 font-sans' : 'text-slate-900 dark:text-white'
                        }`}>
                          {isAbsent ? 'Ab' : r.punch_in || '--:--'}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-600 dark:text-slate-400">
                          {isAbsent ? 'Ab' : isHalfDay && !r.break1_out ? 'Halfday' : r.break1_out || '-'}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-600 dark:text-slate-400">
                          {isAbsent ? 'Ab' : isHalfDay && !r.break1_in ? 'Halfday' : r.break1_in || '-'}
                        </td>
                        <td className="py-2 px-1.5 text-center font-bold text-blue-600 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-950/20 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0.00' : formatMins(r.break1_mins)}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-600 dark:text-slate-400">
                          {isAbsent ? 'Ab' : isHalfDay && !r.break2_out ? 'Halfday' : r.break2_out || '-'}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-600 dark:text-slate-400">
                          {isAbsent ? 'Ab' : isHalfDay && !r.break2_in ? 'Halfday' : r.break2_in || '-'}
                        </td>
                        <td className="py-2 px-1.5 text-center font-bold text-blue-600 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-950/20 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0.00' : formatMins(r.break2_mins)}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-600 dark:text-slate-400">
                          {isAbsent ? 'Ab' : isHalfDay && !r.break3_out ? 'Halfday' : r.break3_out || '-'}
                        </td>
                        <td className="py-2 px-1.5 text-center text-slate-600 dark:text-slate-400">
                          {isAbsent ? 'Ab' : isHalfDay && !r.break3_in ? 'Half day' : r.break3_in || '-'}
                        </td>
                        <td className="py-2 px-1.5 text-center font-bold text-blue-600 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-950/20 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0.00' : formatMins(r.break3_mins)}
                        </td>
                        <td className={`py-2 px-2 text-center font-bold border-r border-slate-100 dark:border-slate-800 ${
                          isAbsent ? 'text-rose-500 font-sans' : 'text-slate-900 dark:text-white'
                        }`}>
                          {isAbsent ? 'Ab' : r.punch_out || '--:--'}
                        </td>
                        <td className="py-2 px-2 text-center font-semibold text-sky-700 dark:text-sky-300 bg-sky-50/40 dark:bg-sky-950/20 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0.00' : formatMins(r.total_break_mins)}
                        </td>
                        <td className="py-2 px-2 text-center text-purple-700 dark:text-purple-300 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0' : r.shift_hours_mins || '465'}
                        </td>
                        <td className="py-2 px-2 text-center text-slate-700 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0' : r.total_work_mins || '540'}
                        </td>
                        <td className="py-2 px-2 text-center font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50/40 dark:bg-indigo-950/20 border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? '0.00' : formatMins(r.actual_work_mins)}
                        </td>
                        <td className="py-2 px-2 text-center border-r border-slate-100 dark:border-slate-800">
                          {isAbsent ? (
                            <span className="text-slate-400">0.00</span>
                          ) : dueBadge ? (
                            <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-mono border ${dueBadge.bg}`}>
                              {dueBadge.text}
                            </span>
                          ) : (
                            <span>0.00</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[9.5px] font-sans font-bold border ${getStatusBadge(r.status).bg}`}>
                            {r.status || 'Present'}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end">
                            <button
                              onClick={() => onEdit && onEdit(r)}
                              className="p-1 rounded text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40 cursor-pointer"
                              title="Edit Punch & Breaks"
                            >
                              <Edit3 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
