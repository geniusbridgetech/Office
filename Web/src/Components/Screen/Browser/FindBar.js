import React, { useEffect, useRef, useState } from 'react';
import { ChevronUp, ChevronDown, X } from 'lucide-react';

/** Find on this page (⌘F / Ctrl+F), like Chrome: Enter next, Shift+Enter previous, Esc closes. */
export default function FindBar({ view, result, focusTick, onClose }) {
  const [text, setText] = useState('');
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, [focusTick]);
  useEffect(() => {
    const el = view();
    if (!el) return;
    try { if (text) el.findInPage(text); else el.stopFindInPage('clearSelection'); } catch { /* page not ready */ }
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (forward) => { const el = view(); if (el && text) { try { el.findInPage(text, { forward, findNext: true }); } catch { /* ignore */ } } };
  // ⌘G / F3 (next) and ⇧⌘G / Shift+F3 (previous) from the keyboard
  const stepRef = useRef(step); stepRef.current = step;
  useEffect(() => {
    const on = (e) => stepRef.current(e.detail?.forward !== false);
    window.addEventListener('wb-find-step', on);
    return () => window.removeEventListener('wb-find-step', on);
  }, []);
  const btn = 'w-8 h-8 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer disabled:opacity-35';

  return (
    <div role="search" className="absolute right-4 top-2 z-30 flex items-center gap-1 pl-3 pr-1 h-11 rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-xl">
      <input ref={input} value={text} onChange={(e) => setText(e.target.value)} aria-label="Find on this page" placeholder="Find on page"
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); step(!e.shiftKey); }
          if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        }}
        className="w-56 h-8 bg-transparent text-[14px] text-slate-900 dark:text-white outline-none" />
      <span className="text-[12px] text-slate-500 min-w-[48px] text-right tabular-nums" aria-live="polite">
        {text ? `${result.matches ? result.active : 0}/${result.matches || 0}` : ''}
      </span>
      <span className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1" />
      <button type="button" className={btn} onClick={() => step(false)} disabled={!result.matches} aria-label="Previous match" title="Previous (Shift+Enter)"><ChevronUp size={17} /></button>
      <button type="button" className={btn} onClick={() => step(true)} disabled={!result.matches} aria-label="Next match" title="Next (Enter)"><ChevronDown size={17} /></button>
      <button type="button" className={btn} onClick={onClose} aria-label="Close find" title="Close (Esc)"><X size={16} /></button>
    </div>
  );
}
