import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent || '');
/** "⌘T" on a Mac, "Ctrl+T" elsewhere. */
export const keyLabel = (k, shift = false) => (isMac ? `${shift ? '⇧' : ''}⌘${k}` : `Ctrl+${shift ? 'Shift+' : ''}${k}`);

/**
 * A right-click style menu at a screen point. A see-through layer under it catches the click away (also over the
 * web page, which does not tell the app about clicks). items: { label, icon, onClick, disabled, keys, checked } | 'sep' | { custom }.
 */
export default function BrowserMenu({ x, y, items, onClose, label = 'Menu', align = 'left' }) {
  const box = useRef(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = align === 'right' ? x - r.width : x;
    setPos({ left: Math.max(6, Math.min(left, window.innerWidth - r.width - 6)), top: Math.max(6, Math.min(y, window.innerHeight - r.height - 6)) });
  }, [x, y, align]);
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const btns = [...(box.current?.querySelectorAll('button[role="menuitem"]:not(:disabled), button[role="menuitemcheckbox"]') || [])];
      const i = btns.indexOf(document.activeElement);
      btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length]?.focus();
    };
    document.addEventListener('keydown', key);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => { document.removeEventListener('keydown', key); window.removeEventListener('blur', onClose); window.removeEventListener('resize', onClose); };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[150000]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onContextMenu={(e) => { e.preventDefault(); onClose(); }}>
      <div ref={box} role="menu" aria-label={label} style={pos}
        className="fixed min-w-[230px] max-w-[340px] py-1.5 rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl text-[14px]">
        {items.filter(Boolean).map((it, i) => {
          if (it === 'sep') return <div key={`s${i}`} role="separator" className="my-1 h-px bg-slate-200 dark:bg-slate-700" />;
          if (it.custom) return <div key={`c${i}`}>{it.custom}</div>;
          const Icon = it.icon;
          return (
            <button key={it.label} type="button" role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.checked} disabled={it.disabled}
              onClick={() => { onClose(); it.onClick?.(); }}
              className="w-full flex items-center gap-3 px-3 h-9 text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 focus:bg-slate-100 dark:focus:bg-white/10 outline-none cursor-pointer disabled:opacity-40 disabled:cursor-default">
              <span className="w-4 shrink-0 flex justify-center text-slate-500">{Icon ? <Icon size={15} /> : it.checked ? '✓' : null}</span>
              <span className="flex-1 truncate">{it.label}</span>
              {it.keys && <span className="text-[12px] text-slate-400">{it.keys}</span>}
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
}
