import React from 'react';
import { Target, CheckCircle2, PhoneCall, TrendingUp, CircleDollarSign } from 'lucide-react';
import { isDealClosed } from './NewCandidate';

export default function SalesStatsCards({ sales = [], activeMonth = 'September' }) {
  const totalRecords = sales.length;

  const closedWon = sales.filter(s => isDealClosed(s.feedback)).length;

  const meetingsAndCalls = sales.filter(s => {
    const fb = (s.feedback || '').toLowerCase();
    return fb.includes('google meet') || fb.includes('call on') || fb.includes('reschedule') || fb.includes('follow-up');
  }).length;

  const companyDetailsSent = sales.filter(s => {
    const fb = (s.feedback || '').toLowerCase();
    return fb.includes('company detail') || fb.includes('$200') || fb.includes('$300') || fb.includes('$500');
  }).length;

  const paymentPending = sales.filter(s => s.paymentStatus === 'PENDING').length;

  // One slim strip instead of four tall cards, so more Sales rows fit on the screen
  const stats = [
    { title: 'Leads', value: totalRecords, hint: `In the ${activeMonth} sheet`, icon: TrendingUp, tone: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 dark:bg-purple-500/20' },
    { title: 'Closed / Signed', value: closedWon, hint: 'Won candidate agreements', icon: CheckCircle2, tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 dark:bg-emerald-500/20' },
    { title: 'Meetings & calls', value: meetingsAndCalls, hint: 'Scheduled or in follow-up', icon: PhoneCall, tone: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 dark:bg-blue-500/20' },
    { title: 'Details sent', value: companyDetailsSent, hint: 'Quote sent ($200-$1000)', icon: Target, tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 dark:bg-amber-500/20' },
    { title: 'Pay pending', value: paymentPending, hint: 'Payment promised, not received yet', icon: CircleDollarSign, tone: 'text-orange-600 dark:text-orange-400 bg-orange-500/10 dark:bg-orange-500/20' },
  ];

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label={`Numbers for the ${activeMonth} sheet`}>
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <span key={stat.title} title={stat.hint} className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className={`w-5 h-5 rounded flex items-center justify-center ${stat.tone}`}><Icon size={12} aria-hidden="true" /></span>
            <span className="text-[13px] font-bold tabular-nums text-slate-900 dark:text-white">{stat.value}</span>
            <span className="text-[11.5px] text-slate-500 dark:text-slate-400">{stat.title}</span>
          </span>
        );
      })}
    </div>
  );
}
