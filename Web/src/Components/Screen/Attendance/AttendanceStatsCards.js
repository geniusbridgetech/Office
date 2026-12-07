import React from 'react';
import { Users, UserCheck, Clock, AlertTriangle, UserX, Calendar } from 'lucide-react';

// mobileGrid: on phones use the Home screen's look (a heading and white number cards with a colour dot)
const DOTS = ['bg-purple-500', 'bg-emerald-500', 'bg-amber-500', 'bg-sky-500', 'bg-rose-500'];
export default function AttendanceStatsCards({ stats = {}, selectedDate, viewMode, personal = false, mobileGrid = false }) {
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

  const dayView = viewMode === 'daily';
  const personalCards = [
    {
      label: 'Hours worked',
      value: totalLoggedHours,
      subtext: 'This month, breaks excluded',
      icon: Calendar,
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-500/10 dark:bg-purple-500/15 border-purple-500/20'
    },
    {
      label: 'Days present',
      value: presentCount,
      subtext: 'On time this month',
      icon: UserCheck,
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/20'
    },
    {
      label: 'Late days',
      value: lateCount,
      subtext: 'Started after 6:35 PM',
      icon: Clock,
      color: 'text-amber-600 dark:text-amber-400',
      bg: 'bg-amber-500/10 dark:bg-amber-500/15 border-amber-500/20'
    },
    {
      label: 'Half days',
      value: halfDayCount,
      subtext: 'Worked 4 – 6 hours',
      icon: AlertTriangle,
      color: 'text-indigo-600 dark:text-indigo-400',
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/15 border-indigo-500/20'
    },
    {
      label: 'Absent / leave',
      value: absentCount + onLeaveCount,
      subtext: `${absentCount} absent · ${onLeaveCount} on leave`,
      icon: UserX,
      color: 'text-rose-600 dark:text-rose-400',
      bg: 'bg-rose-500/10 dark:bg-rose-500/15 border-rose-500/20'
    }
  ];

  const teamCards = [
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
      label: dayView ? 'Present' : 'Present days',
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

  const cards = personal ? personalCards : teamCards;
  // Phones: short words that fit a narrow card without being cut off
  const short = personal
    ? [['Hours', 'this month'], ['Present', 'days on time'], ['Late', 'days'], ['Half days', '4 – 6 hours'], ['Absent', `${onLeaveCount} on leave`]]
    : [['Staff', 'registered'], ['Present', `${attendanceRate}% rate`], ['Late', 'after grace'], ['Half day', '4 – 6 hours'], ['Absent', `${onLeaveCount} on leave`]];

  return (
    <>
    {mobileGrid && (
      <section className="sm:hidden">
        <h2 className="px-1 mb-2 text-[15px] font-black text-slate-900 dark:text-white">
          {personal ? 'My numbers · this month' : dayView ? 'Team · this day' : 'Team · this month'}
        </h2>
        <div className="-mx-3 px-3 scroll-px-3 flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1">
          {cards.map((card, idx) => (
            <div key={idx} className="snap-start shrink-0 w-[31%] min-w-[108px] px-2.5 py-2 rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOTS[idx % DOTS.length]}`} aria-hidden="true" />
                <span className="truncate">{short[idx]?.[0] || card.label}</span>
              </span>
              <span className="mt-1 block text-[19px] leading-none font-black text-slate-900 dark:text-white tabular-nums">{card.value}</span>
              <span className="mt-1 block text-[10.5px] leading-snug text-slate-500 dark:text-slate-400 truncate">{short[idx]?.[1] || card.subtext}</span>
            </div>
          ))}
        </div>
      </section>
    )}
    {mobileGrid ? (
      /* tablets and computers: the same white dot cards as the dashboard */
      <section className="hidden sm:block">
        <h2 className="mb-3 text-[16px] font-black text-slate-900 dark:text-white">
          {personal ? 'My numbers' : 'Team'} <span className="font-bold text-slate-500 dark:text-slate-400">· {personal || !dayView ? 'this month' : 'this day'}</span>
        </h2>
        <div className="grid grid-cols-3 lg:grid-cols-5 gap-3.5">
          {cards.map((card, idx) => (
            <div key={idx} className="px-[18px] py-4 min-w-0 rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <span className="flex items-center gap-2 text-[14px] font-bold text-slate-600 dark:text-slate-300">
                <span className={`w-2 h-2 rounded-full shrink-0 ${DOTS[idx % DOTS.length]}`} aria-hidden="true" />
                <span className="truncate">{card.label}</span>
              </span>
              <span className="mt-1.5 block text-[28px] leading-none font-black text-slate-900 dark:text-white tabular-nums truncate">{card.value}</span>
              <span className="mt-1.5 block text-[13px] text-slate-500 dark:text-slate-400 truncate">{card.subtext}</span>
            </div>
          ))}
        </div>
      </section>
    ) : (
    <div className={'-mx-3 px-3 scroll-px-3 flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-2.5 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:gap-3 sm:overflow-visible'}>
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={idx}
            className={`${mobileGrid ? '' : 'snap-start shrink-0 w-[31%] min-w-[104px] sm:w-auto'} px-2.5 py-2 sm:p-3.5 rounded-xl sm:rounded-lg border ${card.bg} transition-all duration-200 hover:scale-[1.01] shadow-xs flex flex-col justify-between`}
          >
            <div className="flex items-center justify-between gap-1 sm:mb-1.5">
              <span className="text-[10.5px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                {card.label}
              </span>
              <div className={`hidden sm:block p-1.5 rounded-lg ${card.bg} ${card.color} shrink-0`}>
                <Icon size={14} />
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <span className="text-[17px] sm:text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
                {card.value}
              </span>
              {card.badge && (
                <span className={`hidden sm:inline text-[9px] sm:text-[9.5px] font-bold px-1.5 py-0.5 rounded-md ${card.badgeColor || 'bg-purple-500/20 text-purple-700 dark:text-purple-300'} shrink-0 truncate max-w-[90px]`}>
                  {card.badge}
                </span>
              )}
            </div>

            <p className="hidden sm:block text-[10.5px] text-slate-400 dark:text-slate-500 mt-1 leading-snug">
              {card.subtext}
            </p>
          </div>
        );
      })}
    </div>
    )}
    </>
  );
}
