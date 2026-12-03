import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * askText({ title, label, placeholder, initial, multiline, okLabel }) → Promise<string | null>
 * A small text box in the page, used instead of window.prompt (the desktop app has no pop-up text box).
 * null when cancelled. The text selection / cursor the person had is put back before the promise resolves,
 * so "make a link from the selected words" still works.
 */
function Box({ opts, done }) {
  const [value, setValue] = useState(opts.initial || '');
  const input = useRef(null);
  useEffect(() => { setTimeout(() => { input.current?.focus(); input.current?.select?.(); }, 30); }, []);
  const cls = 'w-full px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
  return (
    <div className="fixed inset-0 z-[300000] flex items-center justify-center bg-black/50 p-3"
      onMouseDown={(e) => e.target === e.currentTarget && done(null)}>
      <form role="dialog" aria-modal="true" aria-label={opts.title || opts.label}
        onSubmit={(e) => { e.preventDefault(); done(value); }}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); } }}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl p-5">
        {opts.title && <h2 className="text-[16px] font-black text-slate-900 dark:text-white mb-3">{opts.title}</h2>}
        <label htmlFor="ask-text" className="block text-[13px] font-bold text-slate-700 dark:text-slate-200 mb-1">{opts.label}</label>
        {opts.multiline
          ? <textarea id="ask-text" ref={input} rows={3} className={`${cls} py-2`} value={value} placeholder={opts.placeholder || ''} onChange={(e) => setValue(e.target.value)} />
          : <input id="ask-text" ref={input} className={`${cls} h-11`} value={value} placeholder={opts.placeholder || ''} onChange={(e) => setValue(e.target.value)} />}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => done(null)} className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">Cancel</button>
          <button type="submit" className="h-10 px-4 rounded-xl bg-[#2563c9] hover:bg-[#0b4f85] text-white text-[14px] font-bold cursor-pointer">{opts.okLabel || 'OK'}</button>
        </div>
      </form>
    </div>
  );
}

export default function askText(opts = {}) {
  // remember where the cursor / selection was (the box takes the focus away)
  const sel = window.getSelection?.();
  const range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  const focused = document.activeElement;
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (v) => {
      root.unmount();
      host.remove();
      try {
        if (focused && focused !== document.body) focused.focus({ preventScroll: true });
        if (range) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(range); }
      } catch { /* the page changed meanwhile */ }
      resolve(v === null ? null : String(v));
    };
    root.render(<Box opts={opts} done={done} />);
  });
}
