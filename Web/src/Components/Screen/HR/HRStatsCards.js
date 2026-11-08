import React from 'react';
import { Briefcase, UserCheck, CheckCircle2, Clock } from 'lucide-react';

export default function HRStatsCards({ staffList }) {
  const hrOfficersCount = staffList.filter(s => s.dept === 'Human Resources').length;
  const presentCount = staffList.filter(s => s.attendance === 'PRESENT').length;
  const attendanceRate = staffList.length > 0 ? Math.round((presentCount / staffList.length) * 100) : 100;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {/* HR Executives */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase">HR Executives</div>
          <div className="text-lg font-black text-purple-600 dark:text-purple-400 font-mono">
            {hrOfficersCount} Active
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-600 flex items-center justify-center">
          <Briefcase size={16} />
        </div>
      </div>

      {/* Total Staff */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase">Total Personnel</div>
          <div className="text-lg font-black text-slate-900 dark:text-white font-mono">
            {staffList.length} Listed
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center">
          <UserCheck size={16} />
        </div>
      </div>

      {/* Attendance Rate */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase">Today's Attendance</div>
          <div className="text-lg font-black text-emerald-500 font-mono">{attendanceRate}%</div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 size={16} />
        </div>
      </div>

      {/* Hiring Openings */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase">Open Job Roles</div>
          <div className="text-lg font-black text-amber-500 font-mono">3 Hiring</div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
          <Clock size={16} />
        </div>
      </div>
    </div>
  );
}
