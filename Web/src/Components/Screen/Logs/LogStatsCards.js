import React from 'react';
import {
  Activity,
  Server,
  Touchpad,
  Cpu,
  AlertTriangle,
  Zap,
  Clock,
  ArrowUpRight
} from 'lucide-react';

export default function LogStatsCards({ stats = {}, isLive = true }) {
  const cards = [
    {
      title: 'Total Telemetry',
      value: (stats.totalLogs || 0).toLocaleString(),
      subtitle: isLive ? 'Live tracking active' : 'Stream paused',
      icon: Activity,
      color: 'bg-purple-500 ',
      textColor: 'text-purple-600 dark:text-purple-400',
      badgeBg: 'bg-purple-50 dark:bg-purple-950/40 border-purple-500/20',
      indicator: isLive ? 'bg-emerald-500 ' : 'bg-slate-400'
    },
    {
      title: 'API Gateway Calls',
      value: (stats.apiCalls || 0).toLocaleString(),
      subtitle: 'Backend Fastify traces',
      icon: Server,
      color: 'bg-blue-500 ',
      textColor: 'text-blue-600 dark:text-blue-400',
      badgeBg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-500/20',
      indicator: 'bg-blue-500'
    },
    {
      title: 'User Touch Logs',
      value: (stats.touchLogs || 0).toLocaleString(),
      subtitle: 'Clicks & gesture touches',
      icon: Touchpad,
      color: 'bg-emerald-500 ',
      textColor: 'text-emerald-600 dark:text-emerald-400',
      badgeBg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/20',
      indicator: 'bg-emerald-500'
    },
    {
      title: 'System Operations',
      value: (stats.systemEvents || 0).toLocaleString(),
      subtitle: 'Auth & background events',
      icon: Cpu,
      color: 'bg-violet-500 ',
      textColor: 'text-violet-600 dark:text-violet-400',
      badgeBg: 'bg-violet-50 dark:bg-violet-950/40 border-violet-500/20',
      indicator: 'bg-violet-500'
    },
    {
      title: 'Errors & Warnings',
      value: (stats.errors || 0).toLocaleString(),
      subtitle: stats.errors === 0 ? 'Zero active faults' : 'Requires attention',
      icon: AlertTriangle,
      color: 'bg-rose-500 ',
      textColor: 'text-rose-600 dark:text-rose-400',
      badgeBg: 'bg-rose-50 dark:bg-rose-950/40 border-rose-500/20',
      indicator: stats.errors > 0 ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
    },
    {
      title: 'Avg Latency',
      value: `${stats.avgExecutionTimeMs || 18}ms`,
      subtitle: 'Fastify execution time',
      icon: Zap,
      color: 'bg-amber-500 ',
      textColor: 'text-amber-600 dark:text-amber-400',
      badgeBg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-500/20',
      indicator: 'bg-amber-500'
    }
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 mb-4">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={idx}
            className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between group"
          >
            <div className="flex items-center justify-between gap-1 mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                {card.title}
              </span>
              <div className={`w-6 h-6 rounded-lg ${card.color} text-white flex items-center justify-center shrink-0 shadow-xs transition-transform`}>
                <Icon size={12} />
              </div>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {card.value}
              </span>
            </div>

            <div className="mt-1 flex items-center gap-1.5 text-[9.5px] font-medium text-slate-400 truncate">
              <span className="relative flex h-1.5 w-1.5">
                <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${card.indicator}`}></span>
                <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${card.indicator.replace('animate-ping', '').replace('animate-pulse', '')}`}></span>
              </span>
              <span className="truncate">{card.subtitle}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
