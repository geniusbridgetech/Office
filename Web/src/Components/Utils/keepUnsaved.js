import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

/**
 * Unsaved work, for every "new …" form: what is typed is kept on this device until it is saved, so closing the form
 * or going to another screen never loses it. The bar at the bottom (UnsavedTray) lists it with Continue / Discard,
 * and opening the form again starts where it stopped.
 *
 * In a form:
 *   const keep = useKeepUnsaved({ id: 'sale-new', label: 'New sale', path: '/Sales', value: form, setValue: setForm, active: !editing,
 *                                 summary: form.name });
 *   …after a successful save: keep.clear()
 *   keep.restored → show "Your unsaved work is back" with a Start blank button calling keep.discard()
 *
 * On the page that opens the form:
 *   useResumeUnsaved('sale-new', () => setAddOpen(true));   // Continue in the bar opens it
 */
const ws = () => localStorage.getItem('workspaceId') || 1;
const me = () => localStorage.getItem('id') || 0;
const listKey = () => `gbtUnsaved:${ws()}:${me()}`;
const EVENT = 'gbt-unsaved';
const RESUME = 'gbtResumeUnsaved';

export const readAllUnsaved = () => {
  try { const v = JSON.parse(localStorage.getItem(listKey()) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
};
const writeAll = (all) => {
  try { localStorage.setItem(listKey(), JSON.stringify(all)); } catch { /* storage full: nothing kept */ }
  window.dispatchEvent(new Event(EVENT));
};
export const readUnsaved = (id) => readAllUnsaved()[id] || null;
export const dropUnsaved = (id) => { const all = readAllUnsaved(); if (all[id]) { delete all[id]; writeAll(all); } };
export const putUnsaved = (id, entry) => { const all = readAllUnsaved(); all[id] = entry; writeAll(all); };
/** Listen for changes (this tab). Returns the stop function. */
export const onUnsavedChange = (fn) => { window.addEventListener(EVENT, fn); window.addEventListener('storage', fn); return () => { window.removeEventListener(EVENT, fn); window.removeEventListener('storage', fn); }; };

/** Ask the page at `path` to open the form `id` (the page uses useResumeUnsaved). */
export const resumeUnsaved = (id) => {
  try { sessionStorage.setItem(RESUME, id); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent(`${EVENT}-resume`, { detail: id }));
};

// Files and the like cannot be kept: only plain text, numbers, true/false, lists and objects of them.
const plain = (v) => JSON.parse(JSON.stringify(v ?? null, (k, x) => (typeof File !== 'undefined' && x instanceof File ? undefined : x)));

// fields the form fills in by itself (today's date, the first sales person…) do not make it "unsaved work"
const typedPart = (v, ignore) => { const o = { ...(v || {}) }; for (const k of ignore) delete o[k]; return JSON.stringify(o); };

export function useKeepUnsaved({ id, label, path, value, setValue, active = true, summary = '', ignore = [] }) {
  const [restored, setRestored] = useState(false);
  const blank = useRef(null);          // the form as it opened: only a change from it is worth keeping
  const ready = useRef(false);
  const blankTyped = useRef(null);

  // on opening: bring back what was left
  useEffect(() => {
    ready.current = false;
    if (!active) return undefined;
    blank.current = JSON.stringify(plain(value));
    blankTyped.current = typedPart(plain(value), ignore);
    const kept = readUnsaved(id);
    if (kept?.value) { setValue((cur) => ({ ...(cur || {}), ...kept.value })); setRestored(true); }
    const t = setTimeout(() => { ready.current = true; }, 0);
    return () => clearTimeout(t);
  }, [id, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // while typing: keep it (or forget it when it is back to blank)
  useEffect(() => {
    if (!active || !ready.current) return;
    const now = plain(value);
    if (typedPart(now, ignore) === blankTyped.current) { dropUnsaved(id); return; }
    putUnsaved(id, { id, label, path, summary: String(summary || '').slice(0, 80), at: Date.now(), value: now });
  }, [value, active, id, label, path, summary]); // eslint-disable-line react-hooks/exhaustive-deps

  const clear = useCallback(() => { dropUnsaved(id); setRestored(false); }, [id]);
  const discard = useCallback(() => {
    dropUnsaved(id);
    setRestored(false);
    if (blank.current) setValue(JSON.parse(blank.current));
  }, [id, setValue]);
  return { restored, clear, discard };
}

/** On the page that holds the form: open it when Continue was pressed for `id` (now, or before this page opened). */
export function useResumeUnsaved(id, open, enabled = true) {
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (!enabled) return undefined;   // a copy of the form somewhere else (a dashboard card) leaves it to the real page
    const check = () => {
      let want = null;
      try { want = sessionStorage.getItem(RESUME); } catch { /* private mode */ }
      if (want === id) { try { sessionStorage.removeItem(RESUME); } catch { /* ignore */ } openRef.current(); }
    };
    check();
    window.addEventListener(`${EVENT}-resume`, check);
    return () => window.removeEventListener(`${EVENT}-resume`, check);
  }, [id, enabled]);
}

/** "Your unsaved … is back" with Start blank: shown at the top of a form that was brought back. */
export function UnsavedNote({ keep, what = 'work', className = '' }) {
  if (!keep?.restored) return null;
  return (
    <div className={`flex items-center gap-2 rounded-lg px-3 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-[13px] text-amber-900 dark:text-amber-200 ${className}`}>
      <RotateCcw size={14} className="shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0">Your unsaved {what} is back.</span>
      <button type="button" onClick={keep.discard} className="h-7 px-2.5 rounded-md border border-amber-300 dark:border-amber-800 font-bold whitespace-nowrap cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/40">Start blank</button>
    </div>
  );
}
