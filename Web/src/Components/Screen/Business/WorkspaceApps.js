import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { WORKSPACE_CATEGORIES, workspaceCategories } from '../../Utils/workspaceCategories';
import { pathAllowed } from '../../Utils/appMode';

/** Home screen: one card per thing this workspace is for (chosen when it was created). Nothing for workspaces without categories. */
export default function WorkspaceApps({ className = '' }) {
  const nav = useNavigate();
  const cats = workspaceCategories();
  // only cards whose screen this person may open (Billing is for Admins, say)
  const list = WORKSPACE_CATEGORIES.filter((c) => cats.includes(c.id) && pathAllowed(c.open));
  if (!list.length) return null;
  return (
    <section aria-labelledby="ws-apps" className={className}>
      <h2 id="ws-apps" className="mb-2 text-[13px] font-bold uppercase tracking-wide text-slate-500">Your workspace</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {list.map((c) => {
          const Icon = c.icon;
          return (
            <button key={c.id} type="button" onClick={() => nav(c.open)}
              className="group relative p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_2px_10px_rgba(15,23,42,0.05)] text-left cursor-pointer hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-md transition-[box-shadow,border-color]">
              <span className={`w-11 h-11 rounded-xl border flex items-center justify-center ${c.tone}`}><Icon size={21} strokeWidth={1.8} aria-hidden="true" /></span>
              <ChevronRight size={17} className="absolute top-4 right-4 text-slate-300 group-hover:text-slate-500" aria-hidden="true" />
              <span className="block mt-2.5 text-[16px] font-black text-slate-900 dark:text-white">{c.title}</span>
              <span className="block text-[13px] leading-snug text-slate-500 dark:text-slate-400">{c.sub}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
