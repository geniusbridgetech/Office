import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, RotateCcw, X, ChevronUp, ChevronDown } from 'lucide-react';
import { readAllUnsaved, dropUnsaved, onUnsavedChange, resumeUnsaved } from './keepUnsaved';

/**
 * The bar at the bottom of every screen: forms left unsaved (useKeepUnsaved), each with Continue and Discard.
 * One: a single line. More: "3 unsaved" that opens into the list.
 */
const when = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function UnsavedTray() {
  const nav = useNavigate();
  const [all, setAll] = useState(readAllUnsaved);
  const [open, setOpen] = useState(false);
  useEffect(() => onUnsavedChange(() => setAll(readAllUnsaved())), []);
  // a form that is open right now is being worked on: no need to point at it
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const look = () => setBusy(!!document.querySelector('[role="dialog"][aria-modal="true"]'));
    look();
    const mo = new MutationObserver(look);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  const list = Object.values(all).sort((a, b) => b.at - a.at);
  if (!list.length || busy) return null;
  const go = (u) => { setOpen(false); resumeUnsaved(u.id); nav(u.path); };
  const drop = (u) => { if (window.confirm(`Throw away this unsaved ${u.label.toLowerCase()}?`)) dropUnsaved(u.id); };
  const Row = ({ u }) => (
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0"><FileText size={16} /></span>
      <div className="flex-1 min-w-0">
        <p className="text-[13.5px] font-black text-slate-900 dark:text-white truncate">Unsaved {u.label.toLowerCase()}{u.summary ? ` · ${u.summary}` : ''}</p>
        <p className="text-[11.5px] text-slate-600 dark:text-slate-300 truncate">Left {when(u.at)}</p>
      </div>
      <button type="button" onClick={() => drop(u)} aria-label={`Discard unsaved ${u.label}`} title="Discard" className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-white/70 dark:hover:bg-white/10 cursor-pointer shrink-0"><X size={15} /></button>
      <button type="button" onClick={() => go(u)} className="h-8 px-3 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"><RotateCcw size={14} /> Continue</button>
    </div>
  );

  return (
    <div role="status" aria-label="Unsaved work"
      className="fixed z-[800] left-3 right-3 bottom-[76px] md:left-auto md:right-5 md:bottom-4 md:w-[420px] rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-[#2a2418] shadow-xl p-2.5">
      {list.length === 1 ? <Row u={list[0]} /> : (
        <>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center gap-2.5 cursor-pointer text-left">
            <span className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0"><FileText size={16} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-[13.5px] font-black text-slate-900 dark:text-white">{list.length} unsaved forms</span>
              <span className="block text-[11.5px] text-slate-600 dark:text-slate-300 truncate">{list.map((u) => u.label).join(' · ')}</span>
            </span>
            {open ? <ChevronDown size={18} className="text-slate-500" /> : <ChevronUp size={18} className="text-slate-500" />}
          </button>
          {open && <div className="mt-2 pt-2 border-t border-amber-200 dark:border-amber-900/60 space-y-2 max-h-[50vh] overflow-y-auto">{list.map((u) => <Row key={u.id} u={u} />)}</div>}
        </>
      )}
    </div>
  );
}
