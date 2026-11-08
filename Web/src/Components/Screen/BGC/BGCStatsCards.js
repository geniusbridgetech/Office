import React from 'react';
import { UserCheck, Clock, AlertTriangle, CheckCircle2, ShieldCheck, FileSearch } from 'lucide-react';

export default function BGCStatsCards({ cases = [] }) {
  const totalCount = cases.length;
  const verifiedCount = cases.filter(c => c.status === 'CLEARED' || c.status === 'VERIFIED').length;
  const inProgressCount = cases.filter(c => c.status === 'IN_PROGRESS' || c.status === 'PENDING').length;
  const flaggedCount = cases.filter(c => c.status === 'FLAGGED' || c.status === 'DISCREPANCY').length;
  const clearRate = totalCount > 0 ? Math.round((verifiedCount / totalCount) * 100) : 100;

  const cards = [
    {
      title: 'Total BGC Cases',
      count: totalCount,
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600',
      icon: FileSearch,
    },
    {
      title: 'Cleared & Verified',
      count: verifiedCount,
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
      icon: CheckCircle2,
    },
    {
      title: 'Verification In Progress',
      count: inProgressCount,
      color: 'text-blue-600 dark:text-blue-400',
      bg: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600',
      icon: Clock,
    },
    {
      title: 'Discrepancy / Flagged',
      count: flaggedCount,
      color: 'text-rose-600 dark:text-rose-400',
      bg: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600',
      icon: AlertTriangle,
    },
    {
      title: 'Clearance Rate',
      count: `${clearRate}%`,
      color: 'text-teal-600 dark:text-teal-400',
      bg: 'bg-teal-50 dark:bg-teal-950/50 text-teal-600',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.title}
            className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between transition-all"
          >
            <div>
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                {card.title}
              </div>
              <div className={`text-lg font-black font-mono mt-0.5 ${card.color}`}>
                {card.count}
              </div>
            </div>
            <div className={`w-8 h-8 rounded-lg ${card.bg} flex items-center justify-center shrink-0`}>
              <Icon size={16} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
