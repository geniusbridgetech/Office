import React, { useState } from 'react';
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
  Sparkles
} from 'lucide-react';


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

export default function InOutSheetTable({
  emptyHint,
  records = [],
  isLoading = false,
  selectedMonth,
  selectedYear,
  onEdit,
  onDelete
}) {
  // Layout mode: 'compact' (Single row - zero horizontal scroll) | 'spreadsheet' (20 columns full sheet view)
  const [tableLayout, setTableLayout] = useState('compact');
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
    <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/80 dark:border-slate-800/80 shadow-xs overflow-hidden flex flex-col">
      {checkinOf && <CheckinViewer person={checkinOf} onClose={() => setCheckinOf(null)} />}
      
      {/* ─── Unified Card Header & Toolbar ─────────────────────────── */}
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900">
        
        {/* Left: Table Title & Month Info */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="hidden sm:block p-1.5 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400">
            <TableProperties size={16} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                <span className="sm:hidden">My days</span><span className="hidden sm:inline">In - Out Attendance Sheet</span>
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
                  ? 'bg-purple-600 text-white shadow-xs'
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
                  ? 'bg-purple-600 text-white shadow-xs'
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
          {tableLayout === 'compact' && (
            <div className="w-full overflow-x-auto">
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
            <div className="overflow-x-auto custom-scrollbar">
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
