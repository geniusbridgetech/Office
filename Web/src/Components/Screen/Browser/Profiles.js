import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Plus, Pencil, Trash2, Users, X, MoreVertical } from 'lucide-react';

/**
 * Work browser profiles, like Chrome profiles: each one has its own sign-ins and cookies (its own storage in the
 * desktop app) and its own tabs. "Main" always exists. Profiles are kept on this computer.
 */
const KEY = 'workBrowserProfiles';
const PICKER_KEY = 'workBrowserPickerOnStart';
export const COLORS = ['#3c267e', '#2563c9', '#e11d48', '#12a150', '#f59e0b', '#7c3aed', '#ea580c', '#0891b2', '#64748b'];
const MAIN = { id: 'main', name: 'Main', color: '#3c267e' };
const clean = (p) => ({ id: p.id, name: String(p.name || '').trim().slice(0, 40) || 'Profile', color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#64748b' });

/** All profiles, "Main" first (its name and colour can be changed too). */
export const loadProfiles = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    const seen = new Set();
    const list = (Array.isArray(raw) ? raw : [])
      .filter((p) => p && /^[a-z0-9]{1,24}$/.test(p.id) && !seen.has(p.id) && seen.add(p.id)).map(clean);
    const main = list.find((p) => p.id === 'main');
    return [main || MAIN, ...list.filter((p) => p.id !== 'main')];
  } catch { return [MAIN]; }
};
export const saveProfiles = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.map(clean))); } catch { /* ignore */ } };
export const newProfileId = () => Math.random().toString(36).slice(2, 10);
/** Show the "Who's browsing?" picker when the Browser opens (on unless the person turned it off). */
export const loadPickerOnStart = () => { try { return localStorage.getItem(PICKER_KEY) !== 'off'; } catch { return true; } };
export const savePickerOnStart = (on) => { try { localStorage.setItem(PICKER_KEY, on ? 'on' : 'off'); } catch { /* ignore */ } };
/** The storage a profile's tabs use in the desktop app (the desktop app only accepts these names). */
/** Incognito: a window whose sign-ins, cookies and site data are kept in memory only and deleted when it closes. */
export const INCOGNITO = { id: 'incognito', name: 'Incognito', color: '#334155' };
export const partitionOf = (id) => (id === 'incognito' ? 'gbt-work-browser-incognito' : id && id !== 'main' ? `persist:gbt-work-browser-p${id}` : 'persist:gbt-work-browser');
export const profileOfPartition = (partition) => (partition === 'gbt-work-browser-incognito' ? 'incognito' : '') || (/^persist:gbt-work-browser-p([a-z0-9]{1,24})$/.exec(String(partition || '')) || [])[1] || 'main';
/** Delete a removed profile's cookies, sign-ins and site storage (desktop app only). */
export const clearProfileData = (id) => {
  if (!id || id === 'main') return;
  try { window.electronAPI?.clearWorkBrowserProfile?.(partitionOf(id))?.catch?.(() => { }); } catch { /* not the desktop app */ }
};
export const colorOf = (list, id) => (list.find((p) => p.id === id) || list[0] || MAIN).color;
export const nameOf = (list, id) => (list.find((p) => p.id === id) || list[0] || MAIN).name;

export const Avatar = ({ p, size = 22 }) => (
  <span className="rounded-full text-white font-black flex items-center justify-center shrink-0" style={{ width: size, height: size, background: p.color, fontSize: size * 0.48 }} aria-hidden="true">
    {(p.name || '?').trim().charAt(0).toUpperCase()}
  </span>
);

export default function ProfileMenu({ profiles, current, onSwitch, onChange, onManage, counts = {} }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null); // { id: 'new' | profile id, name } while typing a name
  const box = useRef(null);
  const pop = useRef(null);   // the list floats above the page (the tab strip scrolls sideways and would cut it off)
  const [at, setAt] = useState({ left: 0, top: 0 });
  const me = profiles.find((p) => p.id === current) || profiles[0];
  useEffect(() => { if (!open) setEdit(null); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current?.contains(e.target) || pop.current?.contains(e.target)) return; setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  // The desktop app has no pop-up text box, so the name is typed right in the menu
  const saveName = () => {
    const name = String(edit?.name || '').trim().slice(0, 40);
    if (!name) return;
    if (edit.id === 'new') {
      const id = newProfileId();
      onChange([...profiles, { id, name, color: COLORS[(profiles.length % (COLORS.length - 1)) + 1] }]);
      onSwitch(id);
      setOpen(false);
    } else {
      onChange(profiles.map((x) => (x.id === edit.id ? { ...x, name } : x)));
    }
    setEdit(null);
  };
  const nameBox = (placeholder) => (
    <form onSubmit={(e) => { e.preventDefault(); saveName(); }} className="flex items-center gap-1.5 px-2 py-1.5">
      <input autoFocus value={edit.name} maxLength={40} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder={placeholder}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEdit(null); } }} aria-label="Profile name"
        className="flex-1 min-w-0 h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25" />
      <button type="submit" disabled={!String(edit.name || '').trim()} className="h-9 px-3 rounded-lg bg-[#2563c9] text-white text-[13px] font-bold cursor-pointer disabled:opacity-50">{edit.id === 'new' ? 'Add' : 'Save'}</button>
      <button type="button" onClick={() => setEdit(null)} aria-label="Cancel" className="h-9 w-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">✕</button>
    </form>
  );
  const remove = (p) => {
    if (!window.confirm(`Remove the profile "${p.name}"? Its tabs close, and its sign-ins and cookies are deleted from this computer.`)) return;
    onChange(profiles.filter((x) => x.id !== p.id), p.id);
  };

  return (
    <div ref={box} className="relative shrink-0 mb-0.5 mr-1">
      <button type="button" onClick={() => { const r = box.current?.getBoundingClientRect(); if (r) setAt({ left: Math.max(8, Math.min(r.left, window.innerWidth - 288 - 8)), top: r.bottom + 6 }); setOpen((o) => !o); }} aria-haspopup="menu" aria-expanded={open} title="Browser profile: each has its own sign-ins"
        className="h-8 pl-1 pr-2 rounded-full inline-flex items-center gap-1.5 bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 hover:border-slate-400 text-[13px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
        <Avatar p={me} /> <span className="max-w-[110px] truncate">{me.name}</span> <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div ref={pop} role="menu" style={{ left: at.left, top: at.top }} className="fixed z-[150000] w-72 rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-xl p-1.5">
          <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-black uppercase tracking-wide text-slate-500">Profiles · each opens its own window</p>
          {profiles.map((p) => (edit && edit.id === p.id ? <div key={p.id}>{nameBox('Profile name')}</div> : (
            <div key={p.id} className={`group flex items-center gap-2 rounded-lg px-2 h-10 ${p.id === current ? 'bg-slate-100 dark:bg-white/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
              <button type="button" role="menuitemradio" aria-checked={p.id === current} onClick={() => { onSwitch(p.id); setOpen(false); }}
                className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer">
                <Avatar p={p} size={26} />
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] font-bold text-slate-900 dark:text-white truncate">{p.name}</span>
                  <span className="block text-[11px] text-slate-500">{counts[p.id] ? `${counts[p.id]} tab${counts[p.id] === 1 ? '' : 's'} open` : (p.id === 'main' ? 'The Browser in the app' : 'Opens in its own window')}</span>
                </span>
                {p.id === current && <Check size={16} className="text-[#2563c9]" aria-hidden="true" />}
              </button>
              <button type="button" onClick={() => setEdit({ id: p.id, name: p.name })} aria-label={`Rename ${p.name}`} className="w-7 h-7 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10 items-center justify-center cursor-pointer hidden group-hover:flex"><Pencil size={13} /></button>
              {p.id !== 'main' && (
                <button type="button" onClick={() => remove(p)} aria-label={`Remove ${p.name}`} className="w-7 h-7 rounded-md text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 items-center justify-center cursor-pointer hidden group-hover:flex"><Trash2 size={13} /></button>
              )}
            </div>
          )))}
          {edit?.id === 'new' ? nameBox('e.g. Sahil LinkedIn') : (
          <button type="button" role="menuitem" onClick={() => setEdit({ id: 'new', name: '' })} className="mt-1 w-full flex items-center gap-2 rounded-lg px-2 h-10 text-[14px] font-bold text-[#2563c9] hover:bg-sky-50 dark:hover:bg-white/5 cursor-pointer">
            <span className="w-[26px] h-[26px] rounded-full border-2 border-dashed border-current flex items-center justify-center"><Plus size={14} /></span> Add profile
          </button>
          )}
          {onManage && (
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onManage(); }} className="w-full flex items-center gap-2 rounded-lg px-2 h-9 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer border-t border-slate-100 dark:border-slate-700 mt-1 pt-1">
              <Users size={15} className="ml-1.5" /> Manage profiles…
            </button>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}

/**
 * "Who's browsing?" — the Chrome-style profile picker shown when the Browser opens (and from "Manage profiles…").
 * Picking a profile opens its own browser window (the first profile, Main, is the Browser inside the app's window).
 * Every tile is the same size; adding, editing and removing happen in a small dialog over the picker.
 */
const TILE = 'relative w-[152px] h-[184px] rounded-2xl border bg-white dark:bg-[#1e1c26] transition-colors';
const btnGhost = 'h-9 px-4 rounded-lg text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer';
const btnMain = 'h-9 px-4 rounded-lg text-[14px] font-bold text-white cursor-pointer disabled:opacity-50 disabled:cursor-default';

function PickerDialog({ title, children, onClose, labelId }) {
  const box = useRef(null);
  useEffect(() => { box.current?.querySelector('input, button[data-autofocus]')?.focus(); }, []);
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center p-4 bg-slate-900/40 dark:bg-black/60" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={labelId} className="w-full max-w-[400px] rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl p-6">
        <h3 id={labelId} className="text-[18px] font-black text-slate-900 dark:text-white">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function ProfilePicker({ profiles, counts = {}, onPick, onChange, onClose, canClose = true }) {
  const [edit, setEdit] = useState(null);         // { id: 'new' | profile id, name, color }
  const [removing, setRemoving] = useState(null); // the profile waiting for "Remove?"
  const [menuFor, setMenuFor] = useState(null);   // the tile whose ⋯ menu is open
  const [onStart, setOnStart] = useState(loadPickerOnStart);
  useEffect(() => {
    const esc = (e) => {
      if (e.key !== 'Escape') return;
      if (edit) setEdit(null); else if (removing) setRemoving(null); else if (menuFor) setMenuFor(null); else if (canClose) onClose();
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [edit, removing, menuFor, canClose, onClose]);
  useEffect(() => {
    if (!menuFor) return undefined;
    const away = (e) => { if (!e.target.closest?.('[data-tile-menu]')) setMenuFor(null); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [menuFor]);

  const save = (e) => {
    e.preventDefault();
    const name = String(edit?.name || '').trim().slice(0, 40);
    if (!name) return;
    if (edit.id === 'new') {
      const id = newProfileId();
      onChange([...profiles, { id, name, color: edit.color }]);
      onPick(id);
    } else {
      onChange(profiles.map((x) => (x.id === edit.id ? { ...x, name, color: edit.color } : x)));
    }
    setEdit(null);
  };
  const isNew = edit?.id === 'new';

  return (
    <div className="absolute inset-0 z-[60] flex flex-col bg-[#f1f3f4] dark:bg-[#16151c]">
      {/* top bar: what this is, and the way back to the tabs */}
      <div className="shrink-0 h-14 px-4 flex items-center gap-2 border-b border-slate-200/80 dark:border-slate-700/80">
        <Users size={18} className="text-slate-500" aria-hidden="true" />
        <span className="flex-1 text-[14px] font-bold text-slate-700 dark:text-slate-200">Browser profiles</span>
        {canClose && (
          <button type="button" onClick={onClose} className="h-9 pl-3 pr-2.5 rounded-lg inline-flex items-center gap-1.5 text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer">
            Back to tabs <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-auto">
        <div role="region" aria-labelledby="wb-picker-title" className="min-h-full max-w-[760px] mx-auto px-4 py-10 flex flex-col items-center justify-center">
          <h2 id="wb-picker-title" className="text-[28px] sm:text-[32px] font-black tracking-tight text-slate-900 dark:text-white text-center">Who’s browsing?</h2>
          <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300 text-center max-w-md">Each profile opens in a window of its own, with its own sign-ins, cookies and tabs — like Chrome. Put two side by side.</p>

          <ul className="mt-8 w-full grid gap-4 justify-center [grid-template-columns:repeat(auto-fit,152px)]">
            {profiles.map((p) => (
              <li key={p.id} className={`group ${TILE} border-slate-200 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 hover:shadow-md`}>
                <button type="button" onClick={() => onPick(p.id)} aria-label={`Open ${p.name}`}
                  className="w-full h-full rounded-2xl flex flex-col items-center justify-center gap-1 px-3 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#2563c9]">
                  <Avatar p={p} size={72} />
                  <span className="mt-3 w-full truncate text-center text-[15px] font-bold text-slate-900 dark:text-white">{p.name}</span>
                  <span className="text-[12px] text-slate-500 dark:text-slate-400">{counts[p.id] ? `${counts[p.id]} tab${counts[p.id] === 1 ? '' : 's'} open` : (p.id === 'main' ? 'The Browser in the app' : 'Opens in its own window')}</span>
                </button>
                <div data-tile-menu className="absolute right-2 top-2">
                  <button type="button" onClick={() => setMenuFor(menuFor === p.id ? null : p.id)} aria-label={`More for ${p.name}`} aria-haspopup="menu" aria-expanded={menuFor === p.id}
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer focus-visible:opacity-100 ${menuFor === p.id ? 'opacity-100 bg-slate-100 dark:bg-white/10' : 'opacity-0 group-hover:opacity-100'}`}>
                    <MoreVertical size={16} />
                  </button>
                  {menuFor === p.id && (
                    <div role="menu" className="absolute right-0 top-9 z-10 w-40 rounded-xl bg-white dark:bg-[#2b2e33] border border-slate-200 dark:border-slate-600 shadow-xl p-1">
                      <button type="button" role="menuitem" onClick={() => { setMenuFor(null); setEdit({ id: p.id, name: p.name, color: p.color }); }}
                        className="w-full h-9 px-2.5 rounded-lg flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><Pencil size={14} /> Edit</button>
                      {p.id !== 'main' && (
                        <button type="button" role="menuitem" onClick={() => { setMenuFor(null); setRemoving(p); }}
                          className="w-full h-9 px-2.5 rounded-lg flex items-center gap-2 text-[14px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"><Trash2 size={14} /> Remove</button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
            <li className={`${TILE} border-dashed border-slate-300 dark:border-slate-600 hover:border-[#2563c9] dark:hover:border-sky-400`}>
              <button type="button" onClick={() => setEdit({ id: 'new', name: '', color: COLORS[(profiles.length % (COLORS.length - 1)) + 1] })}
                className="w-full h-full rounded-2xl flex flex-col items-center justify-center gap-1 cursor-pointer text-[#2563c9] dark:text-sky-400 outline-none focus-visible:ring-2 focus-visible:ring-[#2563c9]">
                <span className="w-[72px] h-[72px] rounded-full bg-sky-50 dark:bg-white/5 flex items-center justify-center"><Plus size={30} /></span>
                <span className="mt-3 text-[15px] font-bold">Add profile</span>
                <span className="text-[12px] text-slate-500 dark:text-slate-400">Separate sign-ins</span>
              </button>
            </li>
          </ul>

          <label className="mt-10 inline-flex items-center gap-2 text-[14px] text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={onStart} onChange={(e) => { setOnStart(e.target.checked); savePickerOnStart(e.target.checked); }} className="w-4 h-4 accent-[#2563c9]" />
            Show this when the Browser opens
          </label>
        </div>
      </div>

      {edit && (
        <PickerDialog title={isNew ? 'Add profile' : 'Edit profile'} labelId="wb-profile-edit" onClose={() => setEdit(null)}>
          <form onSubmit={save} className="mt-5">
            <div className="flex justify-center"><Avatar p={{ name: edit.name.trim() || (isNew ? '+' : '?'), color: edit.color }} size={88} /></div>
            <label htmlFor="wb-profile-name" className="block mt-5 mb-1.5 text-[13px] font-bold text-slate-700 dark:text-slate-200">Name</label>
            <input id="wb-profile-name" value={edit.name} maxLength={40} onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              placeholder={isNew ? 'e.g. Sahil LinkedIn' : 'Profile name'} aria-label="Profile name" autoComplete="off"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25" />
            <p id="wb-colour-label" className="mt-4 mb-2 text-[13px] font-bold text-slate-700 dark:text-slate-200">Colour</p>
            <div role="radiogroup" aria-labelledby="wb-colour-label" className="flex justify-between gap-1">
              {COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={edit.color === c} aria-label={`Colour ${c}`} onClick={() => setEdit({ ...edit, color: c })}
                  className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-full flex items-center justify-center cursor-pointer ring-1 ring-inset ring-black/10 dark:ring-white/25 ring-offset-2 ring-offset-white dark:ring-offset-[#1e1c26] hover:scale-110 transition-transform"
                  style={{ background: c, boxShadow: edit.color === c ? `0 0 0 2px var(--tw-ring-offset-color, #fff), 0 0 0 4px ${c}` : undefined }}>
                  {edit.color === c && <Check size={15} className="text-white" strokeWidth={3} aria-hidden="true" />}
                </button>
              ))}
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setEdit(null)} className={btnGhost}>Cancel</button>
              <button type="submit" disabled={!edit.name.trim()} className={`${btnMain} bg-[#2563c9] hover:bg-[#0f578f]`}>{isNew ? 'Add' : 'Save'}</button>
            </div>
          </form>
        </PickerDialog>
      )}

      {removing && (
        <PickerDialog title={`Remove “${removing.name}”?`} labelId="wb-profile-remove" onClose={() => setRemoving(null)}>
          <p className="mt-2 text-[14px] text-slate-600 dark:text-slate-300">Its tabs close, and its sign-ins, cookies and saved site data are deleted from this computer. This can’t be undone.</p>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" data-autofocus onClick={() => setRemoving(null)} className={btnGhost}>Cancel</button>
            <button type="button" onClick={() => { const p = removing; setRemoving(null); onChange(profiles.filter((x) => x.id !== p.id), p.id); }} className={`${btnMain} bg-rose-600 hover:bg-rose-700`}>Remove</button>
          </div>
        </PickerDialog>
      )}
    </div>
  );
}
