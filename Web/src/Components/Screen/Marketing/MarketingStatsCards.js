import React from 'react';
import { Send, Clock, Users, CheckCircle2, Award, Globe, FileText } from 'lucide-react';

export default function MarketingStatsCards({ marketingEntries = [], candidates = [] }) {
  const totalSubmissions = marketingEntries.length;
  const activeSubmissions = marketingEntries.filter(
    m => m.status === 'SUBMITTED' || m.status === 'CLIENT_REVIEW'
  ).length;
  const interviewCount = marketingEntries.filter(m => m.status === 'INTERVIEW_SCHEDULED').length;
  const placedCount = marketingEntries.filter(m => m.status === 'PLACED' || m.status === 'OFFER_EXTENDED').length;

  // Compute unique platforms count
  const uniquePlatforms = Array.from(new Set(marketingEntries.map(m => m.platform))).length;

  const cards = [
    {
      title: 'Total Submissions',
      count: totalSubmissions,
      sub: `${candidates.length} candidates in pool`,
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600',
      icon: Send,
    },
    {
      title: 'Active In-Review',
      count: activeSubmissions,
      sub: 'Awaiting client response',
      color: 'text-blue-600 dark:text-blue-400',
      bg: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600',
      icon: Clock,
    },
    {
      title: 'Interviews Scheduled',
      count: interviewCount,
      sub: 'Client screening rounds',
      color: 'text-indigo-600 dark:text-indigo-400',
      bg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600',
      icon: Users,
    },
    {
      title: 'Offers & Placements',
      count: placedCount,
      sub: 'Successful hires',
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
      icon: CheckCircle2,
    },
    {
      title: 'Platforms Covered',
      count: uniquePlatforms || 1,
      sub: 'Job boards & vendor channels',
      color: 'text-pink-600 dark:text-pink-400',
      bg: 'bg-pink-50 dark:bg-pink-950/50 text-pink-600',
      icon: Globe,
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
              <div className="text-[9.5px] text-slate-400 truncate max-w-[120px]">
                {card.sub}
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
