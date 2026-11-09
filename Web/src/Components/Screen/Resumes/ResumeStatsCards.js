import React from 'react';
import { FileText, UserCheck, Clock, CheckCircle2, XCircle, Users, Award } from 'lucide-react';

export default function ResumeStatsCards({ candidates = [] }) {
  const totalCount = candidates.length;
  const newCount = candidates.filter(c => c.status === 'NEW' || c.status === 'APPLIED').length;
  const shortlistedCount = candidates.filter(c => c.status === 'SHORTLISTED' || c.status === 'SCREENING').length;
  const interviewCount = candidates.filter(c => c.status === 'INTERVIEW').length;
  const hiredCount = candidates.filter(c => c.status === 'HIRED' || c.status === 'OFFERED').length;
  const rejectedCount = candidates.filter(c => c.status === 'REJECTED').length;

  const cards = [
    {
      title: 'Total Resumes',
      count: totalCount,
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600',
      icon: FileText,
    },
    {
      title: 'Screening',
      count: shortlistedCount,
      color: 'text-blue-600 dark:text-blue-400',
      bg: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600',
      icon: Clock,
    },
    {
      title: 'In Interview',
      count: interviewCount,
      color: 'text-indigo-600 dark:text-indigo-400',
      bg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600',
      icon: Users,
    },
    {
      title: 'Selected / Hired',
      count: hiredCount,
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
      icon: CheckCircle2,
    },
    {
      title: 'Rejected',
      count: rejectedCount,
      color: 'text-rose-600 dark:text-rose-400',
      bg: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600',
      icon: XCircle,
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
              <div className={`text-lg font-semibold font-mono mt-0.5 ${card.color}`}>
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
