import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Puzzle, X, Pin, PinOff, Lock, Settings, Trash2, FolderOpen, Globe, Loader2, Plus, Check, AlertTriangle, Search, Store } from 'lucide-react';

/**
 * Extensions (Chrome plugins) in the work browser — desktop app only.
 * Added from the Chrome installed on this computer, or from an unpacked extension folder; they work in every profile.
 * The puzzle button by the address bar opens an extension's pop-up, like Chrome.
 */
const bridge = () => (typeof window !== 'undefined' ? window.electronAPI?.workExtensions : null);
export const extensionsSupported = () => !!bridge();
const CHANGED = 'gbt-work-extensions-changed';

/** The added extensions, kept fresh across the toolbar and the manager. */
export function useExtensions() {
  const [list, setList] = useState([]);
  const refresh = useCallback(async () => {
    const r = await bridge()?.list();
    if (r?.ok) setList(r.data || []);
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener(CHANGED, refresh);
    return () => window.removeEventListener(CHANGED, refresh);
  }, [refresh]);
  return [list, refresh];
}
const changed = () => window.dispatchEvent(new Event(CHANGED));

/** The extension a Chrome Web Store page is about ('' on any other page). */
export const storeExtensionId = (url) => (/^https:\/\/chromewebstore\.google\.com\/detail\/(?:[^/?#]+\/)?([a-p]{32})(?:[/?#]|$)/i.exec(url || '')?.[1] || '').toLowerCase();
/** Add the extension of a Chrome Web Store page to the browser. Returns '' when added, else what went wrong. */
export async function addStoreExtension(id) {
  if (!bridge()?.addFromStore) return 'Update GBT Office to add extensions from the store.';
  const r = await bridge().addFromStore(id);
  if (!r?.ok) return r?.message || 'This extension could not be added.';
  changed();
  const item = (r.data || []).find((x) => x.id === id);
  return item?.error ? `Added, but it did not start: ${item.error}` : '';
}

const ExtIcon = ({ src, size = 18 }) => (src
  ? <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-sm object-contain" style={{ width: size, height: size }} />
  : <Puzzle size={size - 2} className="shrink-0 text-slate-400" />);

/** Open an extension's pop-up (under the puzzle button) or its options page. Returns a message on failure. */
export async function openExtension(ext, partition, kind = 'popup', near = null) {
  const r = await bridge()?.open(ext.id, partition, kind, near);
  return r?.ok ? '' : (r?.message || 'Could not open it');
}

/** Pinned extensions: their icons stay beside the puzzle button, like Chrome's pin. Kept on this computer. */
const PIN_KEY = 'workBrowserPinnedExtensions';
const PIN_CHANGED = 'gbt-work-extensions-pinned';
export const loadPinnedExtensions = () => { try { const l = JSON.parse(localStorage.getItem(PIN_KEY) || '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string').slice(0, 12) : []; } catch { return []; } };
export const togglePinnedExtension = (id) => {
  const now = loadPinnedExtensions();
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(0, 12);
  try { localStorage.setItem(PIN_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(PIN_CHANGED));
};
/** The ids of the pinned extensions, fresh in every window. */
export function usePinnedExtensions() {
  const [ids, setIds] = useState(loadPinnedExtensions);
  useEffect(() => {
    const on = (e) => { if (e.type !== 'storage' || !e.key || e.key === PIN_KEY) setIds(loadPinnedExtensions()); };
    window.addEventListener(PIN_CHANGED, on); window.addEventListener('storage', on);
    return () => { window.removeEventListener(PIN_CHANGED, on); window.removeEventListener('storage', on); };
  }, []);
  return ids;
}

/** The pinned extensions' icons on the toolbar: a click opens the extension, like Chrome. */
export function PinnedExtensions({ list, partition, onMessage, className = '' }) {
  const ids = usePinnedExtensions();
  // built-in extensions (GBT Apply) are always pinned, first
  const shown = [...list.filter((x) => x.builtin), ...ids.map((id) => list.find((x) => x.id === id && x.enabled && !x.builtin))].filter(Boolean);
  if (!shown.length) return null;
  return shown.map((x) => (
    <button key={x.id} type="button" className={className} aria-label={x.name} title={x.name}
      onClick={async (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const msg = await openExtension(x, partition, x.hasPopup ? 'popup' : 'options', { x: r.right, y: r.bottom + 4 });
        if (msg) onMessage?.(msg);
      }}>
      <ExtIcon src={x.icon} size={18} />
    </button>
  ));
}

/** Items for the puzzle button's menu (shown with BrowserMenu): each extension with a pin button, like Chrome. */
export function extensionMenuItems(list, { partition, near, onManage, onMessage, onClose, pinned = [] }) {
  const on = list.filter((x) => x.enabled);
  const items = on.map((x) => {
    const isPinned = x.builtin || pinned.includes(x.id);
    return {
      custom: (
        <div className="flex items-center gap-1 px-1.5">
          <button type="button" role="menuitem" className="flex-1 min-w-0 h-9 px-2 rounded-lg flex items-center gap-2.5 text-left text-[13.5px] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            onClick={async () => {
              onClose?.();
              const msg = await openExtension(x, partition, x.hasPopup ? 'popup' : 'options', near);
              if (msg) onMessage?.(msg);
            }}>
            <ExtIcon src={x.icon} size={16} /><span className="truncate">{x.name}</span>
          </button>
          {x.builtin ? (
            <span role="img" aria-label={`${x.name} is always pinned`} title="Built into GBT Browser: always pinned"
              className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-[#6d28d9] dark:text-violet-300"><Lock size={14} /></span>
          ) : (
          <button type="button" aria-pressed={isPinned} aria-label={isPinned ? `Unpin ${x.name}` : `Pin ${x.name}`} title={isPinned ? 'Unpin from the toolbar' : 'Pin to the toolbar'}
            className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 ${isPinned ? 'text-[#6d28d9] dark:text-violet-300' : 'text-slate-400'}`}
            onClick={(e) => { e.stopPropagation(); togglePinnedExtension(x.id); }}>
            {isPinned ? <PinOff size={15} /> : <Pin size={15} />}
          </button>
          )}
        </div>
      ),
    };
  });
  if (!on.length) items.push({ custom: <p className="px-3 py-2 text-[13px] text-slate-500 dark:text-slate-400">No extensions yet. Add the ones you use in Chrome.</p> });
  items.push('sep', { label: 'Manage extensions', icon: Settings, onClick: onManage });
  return items;
}

/** Full list: added extensions (turn on/off, options, remove) and the ones in Chrome that can be added. */
export function ExtensionsManager({ open, onClose, partition, onOpenStore }) {
  const [list, refresh] = useExtensions();
  const [chrome, setChrome] = useState(null);   // { found, profiles }
  const [busy, setBusy] = useState('');         // id being worked on
  const [note, setNote] = useState('');
  const [chromeProfile, setChromeProfile] = useState('');
  const [find, setFind] = useState('');

  const loadChrome = useCallback(async () => {
    const r = await bridge()?.chrome();
    if (r?.ok) {
      setChrome(r.data);
      setChromeProfile((p) => p || r.data?.profiles?.[0]?.dir || '');
    } else setChrome({ found: false, profiles: [], error: r?.message });
  }, []);
  useEffect(() => { if (open) { refresh(); loadChrome(); setNote(''); } }, [open, refresh, loadChrome]);
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open, onClose]);
  if (!open) return null;

  const run = async (id, fn, okText) => {
    setBusy(id); setNote('');
    try {
      const r = await fn();
      if (!r?.ok) { setNote(r?.message || 'Something went wrong'); return; }
      const added = (r.data || []).find?.((x) => x.id === id);
      setNote(added?.error ? `${added.name} was added, but did not start: ${added.error}` : okText || '');
      changed();
      loadChrome();
    } finally { setBusy(''); }
  };
  const allItems = chrome?.profiles?.find((p) => p.dir === chromeProfile)?.items || [];
  const q = find.trim().toLowerCase();
  const profileItems = q ? allItems.filter((x) => `${x.name} ${x.description || ''}`.toLowerCase().includes(q)) : allItems;
  const quiet = 'h-9 px-3 rounded-full border border-slate-200 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 disabled:cursor-default';
  const main = 'h-9 px-3.5 rounded-full bg-brand-800 hover:bg-[#4b3199] text-white text-[13px] font-bold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 disabled:cursor-default';
  const heading = 'text-[12px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400';

  return createPortal(
    <div className="fixed inset-0 z-[160000] bg-[#1a1033]/55 backdrop-blur-[2px] flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Extensions" className="w-full max-w-[780px] max-h-[88vh] flex flex-col overflow-hidden rounded-3xl bg-white dark:bg-[#1e1c26] shadow-2xl shadow-brand-800/30">
        {/* purple header, like the Home screen */}
        <div className="relative overflow-hidden shrink-0 bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-5 py-4">
          <span className="absolute -right-12 -top-16 w-44 h-44 rounded-full bg-white/[0.08]" aria-hidden="true" />
          <span className="absolute right-28 -bottom-20 w-36 h-36 rounded-full bg-white/[0.08]" aria-hidden="true" />
          <div className="relative flex items-center gap-3">
            <span className="w-11 h-11 shrink-0 rounded-2xl bg-white/15 flex items-center justify-center"><Puzzle size={22} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[19px] font-black leading-tight">Extensions</h2>
              <p className="text-[13px] text-white/75">{list.length ? `${list.length} in this browser · ${list.filter((x) => x.enabled).length} on` : 'Add Chrome extensions to this browser'}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 shrink-0 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><X size={19} /></button>
          </div>
          <div className="relative mt-3.5 flex flex-wrap gap-2">
            {onOpenStore && (
              <button type="button" onClick={() => { onOpenStore(); onClose(); }} className="h-10 px-4 rounded-full bg-white text-brand-800 text-[14px] font-black cursor-pointer inline-flex items-center gap-2 whitespace-nowrap hover:bg-violet-50">
                <Store size={16} /> Chrome Web Store
              </button>
            )}
            <button type="button" disabled={busy === 'folder'} onClick={() => run('folder', () => bridge().addFolder(), 'Extension added')}
              className="h-10 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-[14px] font-bold cursor-pointer inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60">
              {busy === 'folder' ? <Loader2 size={16} className="animate-spin" /> : <FolderOpen size={16} />} Load from a folder
            </button>
          </div>
        </div>

        <div className="overflow-y-auto custom-scrollbar p-5 space-y-6 bg-slate-50/60 dark:bg-transparent">
          {note && <p role="status" className="text-[13px] font-semibold rounded-2xl px-4 py-2.5 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900/50">{note}</p>}

          <section>
            <h3 className={`${heading} mb-2.5`}>In this browser</h3>
            {!list.length && (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-white/[0.03] px-4 py-6 text-center">
                <span className="mx-auto w-11 h-11 rounded-2xl bg-violet-50 dark:bg-violet-500/15 text-brand-800 dark:text-violet-300 flex items-center justify-center"><Puzzle size={20} /></span>
                <p className="mt-2 text-[14px] font-bold text-slate-800 dark:text-slate-100">No extensions yet</p>
                <p className="text-[13px] text-slate-500 dark:text-slate-400">Open the Chrome Web Store, or add one from your Chrome below.</p>
              </div>
            )}
            <ul className="grid sm:grid-cols-2 gap-3">
              {list.map((x) => (
                <li key={x.id} className={`rounded-2xl border bg-white dark:bg-white/[0.04] p-3.5 shadow-sm ${x.error ? 'border-amber-300 dark:border-amber-800' : 'border-slate-200 dark:border-slate-700'}`}>
                  <div className="flex items-start gap-3">
                    <span className="w-11 h-11 shrink-0 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center"><ExtIcon src={x.icon} size={26} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-black text-slate-900 dark:text-white leading-snug line-clamp-2" title={x.name}>{x.name}</p>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate">{x.version && `v${x.version} · `}{x.source || 'Folder'}</p>
                    </div>
                    {/* on / off switch (built-in extensions are always on) */}
                    {x.builtin ? (
                      <span title="Built into GBT Browser: always on, cannot be removed" className="shrink-0 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-violet-50 dark:bg-violet-500/15 text-[#6d28d9] dark:text-violet-300 px-2.5 py-1 text-[11.5px] font-bold"><Lock size={12} /> Built in</span>
                    ) : (
                    <button type="button" role="switch" aria-checked={x.enabled} aria-label={`${x.name}: ${x.enabled ? 'on' : 'off'}`} disabled={busy === x.id}
                      onClick={() => run(x.id, () => bridge().setEnabled(x.id, !x.enabled))}
                      className={`relative w-11 h-6 shrink-0 rounded-full cursor-pointer transition-colors disabled:opacity-50 ${x.enabled ? 'bg-brand-800' : 'bg-slate-300 dark:bg-slate-600'}`}>
                      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${x.enabled ? 'translate-x-5' : ''}`} />
                    </button>
                    )}
                  </div>
                  {x.error && <p className="mt-2 text-[12px] text-amber-800 dark:text-amber-300 flex gap-1"><AlertTriangle size={13} className="shrink-0 mt-0.5" /><span className="line-clamp-2" title={x.error}>{x.error}</span></p>}
                  <div className="mt-3 flex items-center gap-2">
                    <span className={`text-[12px] font-bold mr-auto ${x.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>{x.enabled ? 'On' : 'Off'}</span>
                    {x.hasOptions && x.enabled && (
                      <button type="button" className={quiet} onClick={async () => setNote(await openExtension(x, partition, 'options'))}><Settings size={14} /> Options</button>
                    )}
                    {x.builtin ? <span className="text-[12px] text-slate-500 dark:text-slate-400 whitespace-nowrap">Always pinned</span> : (
                    <button type="button" aria-label={`Remove ${x.name}`} title="Remove" disabled={busy === x.id}
                      onClick={() => run(x.id, () => bridge().remove(x.id), `${x.name} removed`)}
                      className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-600 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer inline-flex items-center justify-center disabled:opacity-40"><Trash2 size={15} /></button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <h3 className={`${heading} flex-1 inline-flex items-center gap-1.5 whitespace-nowrap`}><Globe size={14} /> Add from your Chrome</h3>
              {allItems.length > 5 && (
                <label className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find an extension" aria-label="Find an extension"
                    className="keep-size h-9 w-48 rounded-full border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#16151c] pl-8 pr-3 text-[13px] text-slate-800 dark:text-slate-100 outline-none focus:border-brand-800" />
                </label>
              )}
              {(chrome?.profiles?.length || 0) > 1 && (
                <select value={chromeProfile} onChange={(e) => setChromeProfile(e.target.value)} aria-label="Chrome profile"
                  className="keep-size h-9 rounded-full border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px] font-bold px-3 text-slate-800 dark:text-slate-100 cursor-pointer">
                  {chrome.profiles.map((p) => <option key={p.dir} value={p.dir}>{p.name}</option>)}
                </select>
              )}
            </div>
            {!chrome && <p className="text-[14px] text-slate-500 inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Looking for Chrome…</p>}
            {chrome && !chrome.found && <p className="text-[14px] text-slate-500 dark:text-slate-400">Google Chrome is not installed on this computer. Use the Chrome Web Store or “Load from a folder” instead.</p>}
            {chrome?.found && !allItems.length && <p className="text-[14px] text-slate-500 dark:text-slate-400">No extensions found in Chrome.</p>}
            {chrome?.found && !!allItems.length && !profileItems.length && <p className="text-[14px] text-slate-500 dark:text-slate-400">Nothing matches “{find.trim()}”.</p>}
            {!!profileItems.length && (
              <ul className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-white/[0.04] shadow-sm divide-y divide-slate-100 dark:divide-slate-700/60 overflow-hidden">
                {profileItems.map((x) => (
                  <li key={x.id} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                    <span className="w-9 h-9 shrink-0 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center"><ExtIcon src={x.icon} size={22} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-bold text-slate-900 dark:text-white truncate">{x.name} <span className="font-normal text-[12px] text-slate-400">v{x.version}</span></p>
                      {x.description && <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate" title={x.description}>{x.description}</p>}
                    </div>
                    {x.added
                      ? <span className="h-9 px-3 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-[13px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 whitespace-nowrap"><Check size={14} /> Added</span>
                      : (
                        <button type="button" className={main} disabled={!!busy}
                          onClick={() => run(x.id, () => bridge().addFromChrome(chromeProfile, x.id), `${x.name} added`)}>
                          {busy === x.id ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add
                        </button>
                      )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            Extensions work in every profile of this browser. Scripts inside pages, pop-ups and options pages work; a few Chrome-only features (such as side panels) may not.
            An extension copied from Chrome needs “Add” again here after it updates in Chrome.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
