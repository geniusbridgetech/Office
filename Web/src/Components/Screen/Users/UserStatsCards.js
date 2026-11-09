import React from 'react';
import { Users, Shield, ShieldCheck, Briefcase, UserCheck, CheckCircle2, XCircle, GraduationCap } from 'lucide-react';

export default function UserStatsCards({ usersList = [] }) {
  const currentUserType = parseInt(localStorage.getItem('userType') || '1', 10);
  const isAdminLoggedIn = currentUserType === 1;
  const isManagerLoggedIn = currentUserType === 3;

  // Filter out deleted users (status === 2)
  const nonDeletedUsers = usersList.filter(u => parseInt(u.status) !== 2);

  // If Manager (Type 3), ONLY include User (Type 4) and Candidate (Type 5)
  // If Admin (Type 1), exclude Admin (Type 1)
  const managedUsers = isManagerLoggedIn
    ? nonDeletedUsers.filter(u => {
        const uType = parseInt(u.type);
        return uType === 4 || uType === 5 || (!u.type && ![1, 2, 3].includes(uType));
      })
    : isAdminLoggedIn
    ? nonDeletedUsers.filter(u => parseInt(u.type) !== 1)
    : nonDeletedUsers;

  const totalCount = managedUsers.length;
  const adminCount = nonDeletedUsers.filter(u => parseInt(u.type) === 1).length;
  const managerCount = managedUsers.filter(u => parseInt(u.type) === 3).length;
  const hrCount = managedUsers.filter(u => parseInt(u.type) === 2).length;
  const userCount = managedUsers.filter(u => parseInt(u.type) === 4 || (!u.type && ![1, 2, 3, 5].includes(parseInt(u.type)))).length;
  const candidateCount = managedUsers.filter(u => parseInt(u.type) === 5).length;
  const activeCount = managedUsers.filter(u => parseInt(u.status) === 1).length;
  const deactiveCount = managedUsers.filter(u => parseInt(u.status) === 0).length;

  const cards = isManagerLoggedIn
    ? [
        {
          title: 'Total',
          count: totalCount,
          color: 'text-purple-600 dark:text-purple-400',
          bg: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600',
          icon: Users,
        },
        {
          title: 'User',
          count: userCount,
          color: 'text-emerald-600 dark:text-emerald-400',
          bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
          icon: UserCheck,
        },
        {
          title: 'Candidate',
          count: candidateCount,
          color: 'text-amber-600 dark:text-amber-400',
          bg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600',
          icon: GraduationCap,
        },
        {
          title: 'Active',
          count: activeCount,
          color: 'text-teal-600 dark:text-teal-400',
          bg: 'bg-teal-50 dark:bg-teal-950/50 text-teal-600',
          icon: CheckCircle2,
        },
        {
          title: 'Deactive',
          count: deactiveCount,
          color: 'text-slate-600 dark:text-slate-400',
          bg: 'bg-slate-100 dark:bg-slate-800 text-slate-500',
          icon: XCircle,
        },
      ]
    : [
        {
          title: 'Total',
          count: totalCount,
          color: 'text-purple-600 dark:text-purple-400',
          bg: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600',
          icon: Users,
        },
        ...(!isAdminLoggedIn ? [{
          title: 'Admin',
          count: adminCount,
          color: 'text-rose-600 dark:text-rose-400',
          bg: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600',
          icon: Shield,
        }] : []),
        {
          title: 'Manager',
          count: managerCount,
          color: 'text-blue-600 dark:text-blue-400',
          bg: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600',
          icon: ShieldCheck,
        },
        {
          title: 'HR',
          count: hrCount,
          color: 'text-indigo-600 dark:text-indigo-400',
          bg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600',
          icon: Briefcase,
        },
        {
          title: 'User',
          count: userCount,
          color: 'text-emerald-600 dark:text-emerald-400',
          bg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600',
          icon: UserCheck,
        },
        {
          title: 'Candidate',
          count: candidateCount,
          color: 'text-amber-600 dark:text-amber-400',
          bg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600',
          icon: GraduationCap,
        },
        {
          title: 'Active',
          count: activeCount,
          color: 'text-teal-600 dark:text-teal-400',
          bg: 'bg-teal-50 dark:bg-teal-950/50 text-teal-600',
          icon: CheckCircle2,
        },
        {
          title: 'Deactive',
          count: deactiveCount,
          color: 'text-slate-600 dark:text-slate-400',
          bg: 'bg-slate-100 dark:bg-slate-800 text-slate-500',
          icon: XCircle,
        },
      ];

  const gridColsClass = cards.length === 5
    ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-5'
    : cards.length <= 7
    ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7'
    : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-8';

  return (
    <div className={`grid ${gridColsClass} gap-2.5`}>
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
