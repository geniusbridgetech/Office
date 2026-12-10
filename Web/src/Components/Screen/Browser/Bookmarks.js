import React, { useEffect, useRef, useState } from 'react';
import { Globe, Star, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import BrowserMenu from './BrowserMenu';
import askText from '../../Utils/askText';
import { useBookmarks, removeBookmark, renameBookmark, findBookmark } from './browserStore';

// a website's name, or a file's name for a file from this computer
const hostOf = (u) => { try { const x = new URL(u); return x.protocol === 'file:' ? decodeURIComponent(x.pathname.split('/').pop() || 'File') : x.hostname.replace(/^www\./, ''); } catch { return ''; } };

/** A site's own small icon, or a globe when it has none (or it does not load). */
export function SiteIcon({ src, size = 14, className = '' }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  if (!src || bad) return <Globe size={size} className={`shrink-0 ${className}`} aria-hidden="true" />;
  return <img src={src} alt="" width={size} height={size} onError={() => setBad(true)} className={`shrink-0 rounded-sm ${className}`} style={{ width: size, height: size }} />;
}

/** The bar under the address bar. Click opens here; ⌘/Ctrl-click or middle-click opens a new tab; right-click for more. */
export function BookmarksBar({ onOpen, onOpenNewTab }) {
  const list = useBookmarks();
  const [menu, setMenu] = useState(null);
  if (!list.length) {
    return <div className="h-8 px-3 flex items-center text-[12px] text-slate-500 border-b border-slate-200 dark:border-slate-700">Press the ☆ star in the address bar to keep a page here.</div>;
  }
  return (
    <div className="h-8 px-1.5 flex items-center gap-0.5 overflow-x-auto border-b border-slate-200 dark:border-slate-700 no-scrollbar" aria-label="Bookmarks">
      {list.map((b) => (
        <button key={b.url} type="button" title={`${b.title || hostOf(b.url)}\n${b.url}`}
          onClick={(e) => (e.metaKey || e.ctrlKey ? onOpenNewTab(b.url) : onOpen(b.url))}
          onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onOpenNewTab(b.url); } }}
          onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, b }); }}
          className="h-7 px-2 rounded-full inline-flex items-center gap-1.5 text-[12.5px] text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer shrink-0 max-w-[180px]">
          <SiteIcon src={b.icon} size={14} /> <span className="truncate">{b.title || hostOf(b.url)}</span>
        </button>
      ))}
      {menu && (
        <BrowserMenu x={menu.x} y={menu.y} label="Bookmark" onClose={() => setMenu(null)} items={[
          { label: 'Open', icon: Globe, onClick: () => onOpen(menu.b.url) },
          { label: 'Open in new tab', icon: ExternalLink, onClick: () => onOpenNewTab(menu.b.url) },
          'sep',
          { label: 'Rename…', icon: Pencil, onClick: async () => { const t = await askText({ title: 'Rename bookmark', label: 'Name', initial: menu.b.title || hostOf(menu.b.url), okLabel: 'Save' }); if (t && t.trim()) renameBookmark(menu.b.url, t.trim()); } },
          { label: 'Remove', icon: Trash2, onClick: () => removeBookmark(menu.b.url) },
        ]} />
      )}
    </div>
  );
}

/** Small box under the ☆ star after a page is bookmarked: change its name, or remove it. */
export function BookmarkPopover({ url, anchor, onClose }) {
  const b = findBookmark(url);
  const [name, setName] = useState(b?.title || hostOf(url));
  const input = useRef(null);
  useEffect(() => { setTimeout(() => { input.current?.focus(); input.current?.select(); }, 20); }, []);
  if (!b) return null;
  const done = () => { if (name.trim() && name.trim() !== b.title) renameBookmark(url, name.trim()); onClose(); };
  return (
    <div className="fixed inset-0 z-[150000]" onMouseDown={(e) => e.target === e.currentTarget && done()}>
      <form onSubmit={(e) => { e.preventDefault(); done(); }} onKeyDown={(e) => e.key === 'Escape' && done()} role="dialog" aria-label="Bookmark added"
        style={{ top: (anchor?.bottom || 110) + 6, left: Math.max(8, Math.min((anchor?.right || window.innerWidth) - 320, window.innerWidth - 328)) }}
        className="absolute w-80 rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl p-4">
        <p className="flex items-center gap-2 text-[15px] font-black text-slate-900 dark:text-white"><Star size={16} className="fill-amber-400 text-amber-500" /> Bookmark added</p>
        <label htmlFor="bm-name" className="block mt-3 text-[12px] font-bold text-slate-600 dark:text-slate-300 mb-1">Name</label>
        <input id="bm-name" ref={input} value={name} maxLength={120} onChange={(e) => setName(e.target.value)}
          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25" />
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={() => { removeBookmark(url); onClose(); }} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">Remove</button>
          <button type="submit" className="h-9 px-4 rounded-lg bg-[#2563c9] hover:bg-[#0b4f85] text-white text-[13px] font-bold cursor-pointer">Done</button>
        </div>
      </form>
    </div>
  );
}
