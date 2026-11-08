import React from 'react';
import { Award, CheckCircle2, Clock, DollarSign, Building2, UserCheck } from 'lucide-react';

export default function PlacementStatsCards({ placements = [] }) {
  const totalCount = placements.length;
  const joinedCount = placements.filter(p => p.status === 'JOINED' || p.status === 'COMPLETED').length;
  const offerAcceptedCount = placements.filter(p => p.status === 'OFFER_ACCEPTED' || p.status === 'ONBOARDING').length;
  const pendingCount = placements.filter(p => p.status === 'OFFER_EXTENDED' || p.status === 'PENDING').length;

  const totalCTC = placements.reduce((acc, curr) => {
    const val = parseFloat(curr.ctc) || 0;
    return acc + val;
  }, 0);

  const cards = [
    {
      title: 'Total Placements',
      count: totalCount,
      color: 'text-purple-600 dark:text-purple-400',
      bg: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600',
      icon: Award,
    },
    {
      title: 'Joined & Active',
      count: joinedCount,
      color: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
      icon: CheckCircle2,
    },
    {
      title: 'Onboarding',
      count: offerAcceptedCount,
      color: 'text-blue-600 dark:text-blue-400',
      bg: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600',
      icon: UserCheck,
    },
    {
      title: 'Offer Pending',
      count: pendingCount,
      color: 'text-amber-600 dark:text-amber-400',
      bg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600',
      icon: Clock,
    },
    {
      title: 'Avg. Package (CTC)',
      count: totalCount > 0 ? `₹${(totalCTC / totalCount).toFixed(1)} LPA` : '₹0 LPA',
      color: 'text-teal-600 dark:text-teal-400',
      bg: 'bg-teal-50 dark:bg-teal-950/50 text-teal-600',
      icon: DollarSign,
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
