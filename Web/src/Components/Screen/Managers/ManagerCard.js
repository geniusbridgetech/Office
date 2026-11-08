import React from 'react';
import { Phone, MessageSquare, Mail } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function ManagerCard({ manager }) {
  const toast = useToast();

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between gap-3 hover:border-blue-400/50 transition-all">
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-md">
              {manager.name.charAt(0)}
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{manager.name}</h3>
              <p className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold">{manager.role}</p>
            </div>
          </div>

          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            {manager.rating}
          </span>
        </div>

        {/* Department & ID Badge */}
        <div className="mt-3 flex items-center gap-2 text-[10px]">
          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-slate-500 dark:text-slate-400 font-bold">
            {manager.managerId}
          </span>
          <span className="text-slate-400">•</span>
          <span className="font-semibold text-slate-600 dark:text-slate-300">
            {manager.dept}
          </span>
        </div>

        {/* Stats Box */}
        <div className="mt-3 grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 text-center text-xs">
          <div>
            <div className="text-[10px] text-slate-400 font-medium">Team Members</div>
            <div className="font-black text-slate-900 dark:text-white font-mono">{manager.teamSize} Staff</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 font-medium">Active Projects</div>
            <div className="font-black text-purple-600 dark:text-purple-400 font-mono">{manager.activeProjects} Sprints</div>
          </div>
        </div>
      </div>

      {/* Bottom Actions */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => toast.info(`Calling ${manager.name} (${manager.phone})`)}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
            title="Call Manager"
          >
            <Phone size={12} />
          </button>
          <button
            onClick={() => toast.info(`WhatsApp chat opened for ${manager.phone}`)}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
            title="WhatsApp"
          >
            <MessageSquare size={12} />
          </button>
          <button
            onClick={() => toast.info(`Emailing ${manager.email}`)}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-500 hover:text-white transition-colors cursor-pointer"
            title="Email"
          >
            <Mail size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
