import React from 'react';
import { Clock, Laptop, Edit3, User, CheckCircle2, AlertTriangle, AlertCircle, Calendar } from 'lucide-react';

export default function AttendanceRow({
  record,
  onEdit,
  onQuickStatusChange
}) {
  const {
    id,
    user_id,
    name = 'Employee',
    username = 'user',
    email = '',
    department = 'General',
    attendance_date = '',
    punch_in = '--:--',
    punch_out = '--:--',
    total_hours = '00:00',
    status = 'Present',
    source = 'MANUAL',
    device_id = 'PUNCH_PORTAL'
  } = record;

  const getStatusBadge = (st) => {
    switch (st) {
      case 'Present':
        return {
          bg: 'bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
          dot: 'bg-emerald-500',
          label: 'Present'
        };
      case 'Late':
        return {
          bg: 'bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/20',
          dot: 'bg-amber-500',
          label: 'Late'
        };
      case 'Half Day':
        return {
          bg: 'bg-indigo-500/10 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
          dot: 'bg-indigo-500',
          label: 'Half Day'
        };
      case 'On Leave':
        return {
          bg: 'bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-500/20',
          dot: 'bg-blue-500',
          label: 'On Leave'
        };
      case 'Holiday':
        return {
          bg: 'bg-purple-500/10 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 border-purple-500/20',
          dot: 'bg-purple-500',
          label: 'Holiday'
        };
      case 'Week Off':
        return {
          bg: 'bg-slate-500/10 dark:bg-slate-500/20 text-slate-600 dark:text-slate-400 border-slate-500/20',
          dot: 'bg-slate-500',
          label: 'Week Off'
        };
      case 'Absent':
      default:
        return {
          bg: 'bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/20',
          dot: 'bg-rose-500',
          label: 'Absent'
        };
    }
  };

  const statusBadge = getStatusBadge(status);

  // Format date display (e.g. Wed, 09 Sep 2026)
  let formattedDateDisplay = attendance_date;
  try {
    if (attendance_date) {
      const d = new Date(attendance_date + 'T00:00:00');
      formattedDateDisplay = d.toLocaleDateString('en-US', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    }
  } catch (e) { }

  return (
    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors border-b border-slate-100 dark:border-slate-800 text-xs">
      {/* Employee Column */}
      <td className="py-3 px-3.5 sm:px-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-pink-500 text-white flex items-center justify-center font-bold text-xs shadow-xs shrink-0">
            {name ? name.charAt(0).toUpperCase() : 'U'}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-white truncate max-w-[140px] sm:max-w-[180px]">
              {name}
            </div>
            <div className="text-[10px] text-slate-400 font-mono truncate">
              @{username} {department ? `• ${department}` : ''}
            </div>
          </div>
        </div>
      </td>

      {/* Date Column */}
      <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300">
        <div className="flex items-center gap-1.5">
          <Calendar size={12} className="text-slate-400 shrink-0" />
          <span className="font-semibold">{formattedDateDisplay}</span>
        </div>
      </td>

      {/* Punch In */}
      <td className="py-3 px-3 font-mono">
        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-[11px]">
          <Clock size={11} className="text-emerald-500" />
          <span>{punch_in || '--:--'}</span>
        </div>
      </td>

      {/* Punch Out */}
      <td className="py-3 px-3 font-mono">
        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-[11px]">
          <Clock size={11} className="text-rose-500" />
          <span>{punch_out || '--:--'}</span>
        </div>
      </td>

      {/* Total Hours */}
      <td className="py-3 px-3 font-mono">
        <span className="font-extrabold text-purple-600 dark:text-purple-400">
          {total_hours || '00:00'} hrs
        </span>
      </td>

      {/* Status Badge */}
      <td className="py-3 px-3">
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.bg}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
          <span>{statusBadge.label}</span>
        </span>
      </td>

      {/* Device / Source */}
      <td className="py-3 px-3 hidden md:table-cell">
        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate max-w-[120px] block" title={device_id || source}>
          {source === 'PDF_IMPORT' ? 'PDF Import' : source === 'MANUAL' ? 'Admin Portal' : device_id || 'Punch Machine'}
        </span>
      </td>

      {/* Actions */}
      <td className="py-3 px-3.5 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => onEdit(record)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-colors"
            title="Edit Punch Record"
          >
            <Edit3 size={13} />
          </button>
        </div>
      </td>
    </tr>
  );
}
