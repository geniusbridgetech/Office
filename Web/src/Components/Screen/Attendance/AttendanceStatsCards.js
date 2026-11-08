import React from 'react';
import { Users, UserCheck, Clock, AlertTriangle, UserX, Calendar } from 'lucide-react';

export default function AttendanceStatsCards({ stats = {}, selectedDate, viewMode }) {
  const {
    totalEmployees = 0,
    presentCount = 0,
    lateCount = 0,
    halfDayCount = 0,
    absentCount = 0,
    onLeaveCount = 0,
    holidayCount = 0,
    attendanceRate = 0,
    totalLoggedHours = '00:00'
  } = stats;

  const cards = [
    {
      label: 'Total Workforce',
      value: totalEmployees,
      subtext: 'Registered Employees',
      icon: Users,
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-500/10 dark:bg-purple-500/15 border-purple-500/20',
      badge: 'All Staff'
    },
    {
      label: 'Present Today',
      value: presentCount,
      subtext: `${attendanceRate}% Attendance Rate`,
      icon: UserCheck,
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/20',
      badge: `${attendanceRate}% on duty`,
      badgeColor: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
    },
    {
      label: 'Late / Short Hours',
      value: lateCount,
      subtext: 'Punched after grace time',
      icon: Clock,
      color: 'text-amber-600 dark:text-amber-400',
      bg: 'bg-amber-500/10 dark:bg-amber-500/15 border-amber-500/20',
      badge: 'Flagged',
      badgeColor: 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
    },
    {
      label: 'Half Day',
      value: halfDayCount,
      subtext: '4 - 6 Hours Shift',
      icon: AlertTriangle,
      color: 'text-indigo-600 dark:text-indigo-400',
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/15 border-indigo-500/20',
      badge: 'Partial',
      badgeColor: 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
    },
    {
      label: 'Absent / On Leave',
      value: absentCount + onLeaveCount,
      subtext: `${absentCount} Absent • ${onLeaveCount} Approved Leave`,
      icon: UserX,
      color: 'text-rose-600 dark:text-rose-400',
      bg: 'bg-rose-500/10 dark:bg-rose-500/15 border-rose-500/20',
      badge: absentCount > 0 ? 'Action Req' : 'Normal',
      badgeColor: absentCount > 0 ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
    }
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={idx}
            className={`p-3 sm:p-3.5 rounded-xl sm:rounded-2xl border ${card.bg} backdrop-blur-sm transition-all duration-200 hover:scale-[1.01] shadow-xs flex flex-col justify-between`}
          >
            <div className="flex items-center justify-between gap-1 mb-1.5">
              <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                {card.label}
              </span>
              <div className={`p-1.5 rounded-lg ${card.bg} ${card.color} shrink-0`}>
                <Icon size={14} />
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                {card.value}
              </span>
              {card.badge && (
                <span className={`text-[9px] sm:text-[9.5px] font-bold px-1.5 py-0.5 rounded-md ${card.badgeColor || 'bg-purple-500/20 text-purple-700 dark:text-purple-300'} shrink-0 truncate max-w-[90px]`}>
                  {card.badge}
                </span>
              )}
            </div>

            <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 truncate">
              {card.subtext}
            </p>
          </div>
        );
      })}
    </div>
  );
}
