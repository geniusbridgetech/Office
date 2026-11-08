import React from 'react';
import { Target, CheckCircle2, PhoneCall, TrendingUp } from 'lucide-react';

export default function SalesStatsCards({ sales = [], activeMonth = 'September' }) {
  const totalRecords = sales.length;

  const closedWon = sales.filter(s => {
    const fb = (s.feedback || '').toLowerCase();
    return fb.includes('closed') || fb.includes('signed') || fb.includes('won');
  }).length;

  const meetingsAndCalls = sales.filter(s => {
    const fb = (s.feedback || '').toLowerCase();
    return fb.includes('google meet') || fb.includes('call on') || fb.includes('reschedule') || fb.includes('follow-up');
  }).length;

  const companyDetailsSent = sales.filter(s => {
    const fb = (s.feedback || '').toLowerCase();
    return fb.includes('company detail') || fb.includes('$200') || fb.includes('$300') || fb.includes('$500');
  }).length;

  const stats = [
    {
      title: 'Total Sales Leads',
      value: totalRecords,
      subtext: `In ${activeMonth} Sheet Tab`,
      icon: TrendingUp,
      color: 'from-purple-600 to-indigo-600',
      textColor: 'text-purple-600 dark:text-purple-400',
      bgGlow: 'bg-purple-500/10 dark:bg-purple-500/20'
    },
    {
      title: 'Deals Closed / Signed',
      value: closedWon,
      subtext: 'Won candidate agreements',
      icon: CheckCircle2,
      color: 'from-emerald-500 to-teal-600',
      textColor: 'text-emerald-500',
      bgGlow: 'bg-emerald-500/10 dark:bg-emerald-500/20'
    },
    {
      title: 'Meetings & Calls',
      value: meetingsAndCalls,
      subtext: 'Scheduled or in follow-up',
      icon: PhoneCall,
      color: 'from-blue-500 to-cyan-600',
      textColor: 'text-blue-500',
      bgGlow: 'bg-blue-500/10 dark:bg-blue-500/20'
    },
    {
      title: 'Proposals / Details Sent',
      value: companyDetailsSent,
      subtext: 'Quote sent ($200-$1000)',
      icon: Target,
      color: 'from-amber-500 to-orange-600',
      textColor: 'text-amber-500',
      bgGlow: 'bg-amber-500/10 dark:bg-amber-500/20'
    }
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map((stat, i) => {
        const Icon = stat.icon;
        return (
          <div
            key={i}
            className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between transition-all hover:border-purple-500/30"
          >
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {stat.title}
              </p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {stat.value}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {stat.subtext}
              </p>
            </div>
            <div className={`p-3 rounded-xl ${stat.bgGlow} ${stat.textColor}`}>
              <Icon size={22} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
