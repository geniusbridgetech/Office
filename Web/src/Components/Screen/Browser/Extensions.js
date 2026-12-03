import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Puzzle, X, Settings, Trash2, FolderOpen, Globe, Loader2, Plus, Check, AlertTriangle } from 'lucide-react';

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

const ExtIcon = ({ src, size = 18 }) => (src
  ? <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-sm object-contain" style={{ width: size, height: size }} />
  : <Puzzle size={size - 2} className="shrink-0 text-slate-400" />);

/** Open an extension's pop-up (under the puzzle button) or its options page. Returns a message on failure. */
export async function openExtension(ext, partition, kind = 'popup', near = null) {
  const r = await bridge()?.open(ext.id, partition, kind, near);
  return r?.ok ? '' : (r?.message || 'Could not open it');
}

/** Items for the puzzle button's menu (shown with BrowserMenu). */
export function extensionMenuItems(list, { partition, near, onManage, onMessage }) {
  const on = list.filter((x) => x.enabled);
  const items = on.map((x) => ({
    label: x.name,
    icon: () => <ExtIcon src={x.icon} size={16} />,
    onClick: async () => {
      const msg = await openExtension(x, partition, x.hasPopup ? 'popup' : 'options', near);
      if (msg) onMessage?.(msg);
    },
  }));
  if (!on.length) items.push({ custom: <p className="px-3 py-2 text-[13px] text-slate-500 dark:text-slate-400">No extensions yet. Add the ones you use in Chrome.</p> });
  items.push('sep', { label: 'Manage extensions', icon: Settings, onClick: onManage });
  return items;
}

/** Full list: added extensions (turn on/off, options, remove) and the ones in Chrome that can be added. */
export function ExtensionsManager({ open, onClose, partition }) {
  const [list, refresh] = useExtensions();
  const [chrome, setChrome] = useState(null);   // { found, profiles }
  const [busy, setBusy] = useState('');         // id being worked on
  const [note, setNote] = useState('');
  const [chromeProfile, setChromeProfile] = useState('');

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
  const profileItems = chrome?.profiles?.find((p) => p.dir === chromeProfile)?.items || [];
  const btn = 'h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-default';

  return createPortal(
    <div className="fixed inset-0 z-[160000] bg-black/40 flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Extensions" className="w-full max-w-[760px] max-h-[88vh] flex flex-col rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl">
        <div className="flex items-center gap-2 px-4 h-12 border-b border-slate-200 dark:border-slate-700">
          <Puzzle size={18} className="text-[#3c267e] dark:text-violet-300" />
          <h2 className="flex-1 text-[16px] font-black text-slate-900 dark:text-white">Extensions</h2>
          <button type="button" className={btn} disabled={busy === 'folder'}
            onClick={() => run('folder', () => bridge().addFolder(), 'Extension added')}>
            {busy === 'folder' ? <Loader2 size={14} className="animate-spin" /> : <FolderOpen size={14} />} Load unpacked folder
          </button>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-md inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X size={17} /></button>
        </div>

        <div className="overflow-y-auto p-4 space-y-5">
          {note && <p role="status" className="text-[13px] rounded-md px-3 py-2 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900/50">{note}</p>}

          <section>
            <h3 className="text-[12px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">In this browser ({list.length})</h3>
            {!list.length && <p className="text-[14px] text-slate-500 dark:text-slate-400">None yet. Add one from your Chrome below.</p>}
            <ul className="grid sm:grid-cols-2 gap-2">
              {list.map((x) => (
                <li key={x.id} className={`rounded-lg border p-2.5 flex gap-2.5 ${x.error ? 'border-amber-300 dark:border-amber-800' : 'border-slate-200 dark:border-slate-700'}`}>
                  <ExtIcon src={x.icon} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold text-slate-900 dark:text-white truncate" title={x.name}>{x.name}</p>
                    <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate">{x.version && `v${x.version} · `}from {x.source || 'folder'}</p>
                    {x.error && <p className="mt-1 text-[12px] text-amber-800 dark:text-amber-300 flex gap-1"><AlertTriangle size={13} className="shrink-0 mt-0.5" /><span className="line-clamp-2" title={x.error}>{x.error}</span></p>}
                    <div className="mt-2 flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1.5 text-[12px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer mr-auto">
                        <input type="checkbox" className="keep-size w-4 h-4 accent-[#3c267e]" checked={x.enabled} disabled={busy === x.id}
                          onChange={(e) => run(x.id, () => bridge().setEnabled(x.id, e.target.checked))} />
                        {x.enabled ? 'On' : 'Off'}
                      </label>
                      {x.hasOptions && x.enabled && (
                        <button type="button" className={btn} onClick={async () => setNote(await openExtension(x, partition, 'options'))}><Settings size={13} /> Options</button>
                      )}
                      <button type="button" className={btn} aria-label={`Remove ${x.name}`} disabled={busy === x.id}
                        onClick={() => run(x.id, () => bridge().remove(x.id), `${x.name} removed`)}><Trash2 size={13} /></button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <div className="flex items-center gap-2 mb-2">
              <h3 className="flex-1 text-[12px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5"><Globe size={14} /> Add from your Chrome</h3>
              {(chrome?.profiles?.length || 0) > 1 && (
                <select value={chromeProfile} onChange={(e) => setChromeProfile(e.target.value)} aria-label="Chrome profile"
                  className="h-8 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px] px-2 text-slate-800 dark:text-slate-100">
                  {chrome.profiles.map((p) => <option key={p.dir} value={p.dir}>{p.name}</option>)}
                </select>
              )}
            </div>
            {!chrome && <p className="text-[14px] text-slate-500 inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Looking for Chrome…</p>}
            {chrome && !chrome.found && <p className="text-[14px] text-slate-500 dark:text-slate-400">Google Chrome is not installed on this computer. Use “Load unpacked folder” instead.</p>}
            {chrome?.found && !profileItems.length && <p className="text-[14px] text-slate-500 dark:text-slate-400">No extensions found in Chrome.</p>}
            <ul className="divide-y divide-slate-100 dark:divide-slate-700/60 rounded-lg border border-slate-200 dark:border-slate-700">
              {profileItems.map((x) => (
                <li key={x.id} className="flex items-center gap-2.5 px-2.5 py-2">
                  <ExtIcon src={x.icon} size={22} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold text-slate-900 dark:text-white truncate">{x.name} <span className="font-normal text-[12px] text-slate-400">v{x.version}</span></p>
                    {x.description && <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate" title={x.description}>{x.description}</p>}
                  </div>
                  {x.added
                    ? <span className="text-[12px] font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1"><Check size={14} /> Added</span>
                    : (
                      <button type="button" className={btn} disabled={!!busy}
                        onClick={() => run(x.id, () => bridge().addFromChrome(chromeProfile, x.id), `${x.name} added`)}>
                        {busy === x.id ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Add
                      </button>
                    )}
                </li>
              ))}
            </ul>
          </section>

          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            Extensions work in every profile of this browser. Scripts inside pages, pop-ups and options pages work; a few Chrome-only features (such as side panels) may not.
            They are copied from Chrome, so an update in Chrome needs “Add” again here.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
