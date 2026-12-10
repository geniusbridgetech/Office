import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, Check, X, Mic } from 'lucide-react';
import { api } from '../Office/officeCommon';

/**
 * The reminders and to-dos the person gave GBT Bot ("remind me at 5 to call the client"), at the top of Home.
 * Hidden when there are none. Tick = done, × = remove.
 */
const dayOf = (d) => {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  const n = Math.round((x - t) / 86400000);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : x.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const when = (s) => {
  if (!s) return null;
  const d = new Date(String(s).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return null;
  return { d, text: `${dayOf(d)}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`, late: d < new Date() };
};

export default function MyReminders({ className = '', showEmpty = false, hideAdd = false }) {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const load = useCallback(() => {
    api('getBotReminders').then((r) => setList(r?.error === 'False' ? r.data.reminders || [] : [])).catch(() => setList([]));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    window.addEventListener('focus', load);
    window.addEventListener('gbt-reminders', load); // GBT Bot just saved one
    return () => { clearInterval(t); window.removeEventListener('focus', load); window.removeEventListener('gbt-reminders', load); };
  }, [load]);

  const tick = async (r, remove) => {
    setList((l) => (l || []).filter((x) => x.id !== r.id));
    const res = await api('doneBotReminder', { id: r.id, remove });
    if (res?.error !== 'False') load();
  };

  if (!list || (!list.length && !showEmpty)) return null;
  if (!list.length) {
    return (
      <section className={`${className} rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4`}>
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-200 inline-flex items-center justify-center shrink-0"><BellRing size={16} /></span>
          <h2 className="text-[15px] font-black text-slate-900 dark:text-white">My reminders</h2>
        </div>
        <p className="mt-2 text-[13.5px] text-slate-500 dark:text-slate-400">Nothing yet. Say or type “Remind me at 5 pm to call the client”.</p>
      </section>
    );
  }
  return (
    <section className={`${className} rounded-2xl border border-brand-200 dark:border-brand-800 bg-gradient-to-br from-brand-50 to-white dark:from-brand-950/40 dark:to-slate-900 overflow-hidden`}>
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-brand-100 dark:border-brand-900">
        <span className="w-8 h-8 rounded-xl bg-brand-600 text-white inline-flex items-center justify-center shrink-0"><BellRing size={16} /></span>
        <h2 className="flex-1 min-w-0 text-[15px] font-black text-slate-900 dark:text-white">My reminders <span className="ml-1 text-[12px] font-bold text-brand-700 dark:text-brand-300">{list.length}</span></h2>
        {!hideAdd && <button type="button" onClick={() => navigate('/Voice')} className="h-8 px-3 rounded-lg text-[12.5px] font-bold text-brand-700 dark:text-brand-200 hover:bg-brand-100 dark:hover:bg-brand-900/50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
          <Mic size={14} /> Add with GBT Bot
        </button>}
      </div>
      <ul className="divide-y divide-brand-100/70 dark:divide-slate-800 max-h-[260px] overflow-y-auto">
        {list.map((r) => {
          const w = when(r.due_at);
          return (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2.5">
              <button type="button" onClick={() => tick(r, false)} title="Done" aria-label="Mark as done"
                className="w-6 h-6 rounded-full border-2 border-brand-300 dark:border-brand-700 hover:bg-emerald-500 hover:border-emerald-500 hover:text-white text-transparent inline-flex items-center justify-center shrink-0 cursor-pointer transition">
                <Check size={13} strokeWidth={3} />
              </button>
              <div className="flex-1 min-w-0">
                <div className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">{r.text}</div>
                {w && <div className={`text-[12px] font-bold ${w.late ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>{w.late ? 'Was due ' : ''}{w.text}</div>}
              </div>
              <button type="button" onClick={() => tick(r, true)} title="Remove" aria-label="Remove"
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center shrink-0 cursor-pointer">
                <X size={15} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
