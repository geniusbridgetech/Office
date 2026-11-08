import React from 'react';
import { UserCheck, Users, FolderKanban, Award } from 'lucide-react';

export default function ManagerStatsCards({ managersList }) {
  const totalManagedHeadcount = managersList.reduce((acc, m) => acc + (m.teamSize || 0), 0);
  const totalActiveProjects = managersList.reduce((acc, m) => acc + (m.activeProjects || 0), 0);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {/* Total Managers */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase">Total Managers</div>
          <div className="text-lg font-black text-blue-600 dark:text-blue-400 font-mono">
            {managersList.length} Leaders
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center">
          <UserCheck size={16} />
        </div>
      </div>

      {/* Managed Headcount */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase">Managed Headcount</div>
          <div className="text-lg font-black text-purple-600 dark:text-purple-400 font-mono">
            {totalManagedHeadcount} Staff
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-600 flex items-center justify-center">
          <Users size={16} />
        </div>
      </div>

      {/* Active Projects */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase">Active Deliveries</div>
          <div className="text-lg font-black text-emerald-500 font-mono">
            {totalActiveProjects} Projects
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
          <FolderKanban size={16} />
        </div>
      </div>

      {/* Average Performance */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase">Average Rating</div>
          <div className="text-lg font-black text-amber-500 font-mono">98% High</div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
          <Award size={16} />
        </div>
      </div>
    </div>
  );
}
