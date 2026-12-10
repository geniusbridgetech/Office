import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, FolderOpen, FileText, Pause, Play, Ban, Trash2, Eraser, Check, KeyRound, Eye, EyeOff, Copy, Search } from 'lucide-react';

/**
 * Two boxes of the work browser, in the app's purple style (like the Extensions box):
 * Downloads (the files websites gave) and Clear browsing data.
 */
const api = () => (typeof window !== 'undefined' ? window.electronAPI : null);
const size = (n) => { const b = Number(n) || 0; if (b < 1024) return `${b} B`; if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`; if (b < 1073741824) return `${(b / 1048576).toFixed(1)} MB`; return `${(b / 1073741824).toFixed(2)} GB`; };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const when = (t) => { try { return new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

/** The live list of downloads (desktop app only). */
export function useDownloads() {
  const [list, setList] = useState([]);
  useEffect(() => {
    const a = api();
    if (!a?.workBrowserDownloads) return undefined;
    a.workBrowserDownloads().then((l) => setList(Array.isArray(l) ? l : [])).catch(() => {});
    return a.onWorkBrowserDownloads ? a.onWorkBrowserDownloads(setList) : undefined;
  }, []);
  return list;
}

export function Shell({ label, icon: Icon, title, sub, onClose, children, width = 640 }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[160000] bg-[#1a1033]/55 backdrop-blur-[2px] flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={label} style={{ maxWidth: width }} className="w-full max-h-[88vh] flex flex-col overflow-hidden rounded-3xl bg-white dark:bg-[#1e1c26] shadow-2xl shadow-brand-800/30">
        <div className="relative overflow-hidden shrink-0 bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-5 py-4">
          <span className="absolute -right-12 -top-16 w-44 h-44 rounded-full bg-white/[0.08]" aria-hidden="true" />
          <span className="absolute right-28 -bottom-20 w-36 h-36 rounded-full bg-white/[0.08]" aria-hidden="true" />
          <div className="relative flex items-center gap-3">
            <span className="w-11 h-11 shrink-0 rounded-2xl bg-white/15 flex items-center justify-center"><Icon size={22} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[19px] font-black leading-tight">{title}</h2>
              <p className="text-[13px] text-white/75 truncate">{sub}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 shrink-0 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><X size={19} /></button>
          </div>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export const small = 'h-8 px-3 rounded-full border border-slate-200 dark:border-slate-600 text-[12.5px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 disabled:cursor-default';

export function DownloadsBox({ open, onClose }) {
  const list = useDownloads();
  const [note, setNote] = useState('');
  useEffect(() => { if (open) setNote(''); }, [open]);
  if (!open) return null;
  const run = async (what, d) => {
    setNote('');
    const ok = await api()?.workBrowserDownloadDo?.(what, d?.id || '').catch(() => false);
    if (!ok && (what === 'open' || what === 'show')) setNote(`“${d.name}” is no longer at the place it was saved.`);
  };
  const active = list.filter((d) => d.state === 'progressing').length;
  return (
    <Shell label="Downloads" icon={Download} title="Downloads" onClose={onClose}
      sub={list.length ? `${list.length} file${list.length === 1 ? '' : 's'}${active ? ` · ${active} downloading` : ''}` : 'Files you download in this browser show here'}>
      {note && <p role="alert" className="px-5 py-2 text-[13px] font-semibold bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">{note}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-2.5">
        {!list.length && (
          <div className="py-10 text-center">
            <span className="mx-auto w-14 h-14 rounded-2xl bg-violet-50 dark:bg-violet-500/15 text-brand-800 dark:text-violet-200 flex items-center justify-center"><Download size={26} /></span>
            <p className="mt-3 text-[15px] font-bold text-slate-800 dark:text-slate-100">No downloads yet</p>
            <p className="text-[13px] text-slate-500 dark:text-slate-400">When a website gives you a file, it is listed here.</p>
          </div>
        )}
        {list.map((d) => {
          const going = d.state === 'progressing';
          const pct = going && d.total ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0;
          const state = going ? (d.paused ? 'Paused' : d.total ? `${size(d.received)} of ${size(d.total)} · ${pct}%` : size(d.received))
            : d.state === 'completed' ? `${size(d.total || d.received)} · ${when(d.at)}` : d.state === 'cancelled' ? 'Cancelled' : 'Failed';
          return (
            <div key={d.id} className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3">
              <div className="flex items-center gap-3">
                <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${d.state === 'completed' || going ? 'bg-violet-50 text-brand-800 dark:bg-violet-500/15 dark:text-violet-200' : 'bg-slate-100 text-slate-400 dark:bg-white/5'}`}><FileText size={19} /></span>
                <div className="min-w-0 flex-1">
                  <p className={`text-[14px] font-bold truncate ${d.state === 'completed' || going ? 'text-slate-900 dark:text-white' : 'text-slate-500 line-through'}`} title={d.name}>{d.name}</p>
                  <p className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate">{[host(d.url), state].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {d.state === 'completed' && <button type="button" className={small} onClick={() => run('open', d)}>Open</button>}
                  {d.state === 'completed' && <button type="button" className={small} onClick={() => run('show', d)} title="Show in folder" aria-label={`Show ${d.name} in folder`}><FolderOpen size={14} /></button>}
                  {going && <button type="button" className={small} onClick={() => run(d.paused ? 'resume' : 'pause', d)}>{d.paused ? <><Play size={13} /> Resume</> : <><Pause size={13} /> Pause</>}</button>}
                  {going && <button type="button" className={small} onClick={() => run('cancel', d)}><Ban size={13} /> Cancel</button>}
                  {!going && <button type="button" onClick={() => run('remove', d)} aria-label={`Remove ${d.name} from the list`} title="Remove from list" className="w-8 h-8 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center cursor-pointer"><X size={15} /></button>}
                </div>
              </div>
              {going && <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden"><div className="h-full rounded-full bg-[#6d28d9] transition-[width]" style={{ width: `${d.total ? pct : 35}%` }} /></div>}
            </div>
          );
        })}
      </div>
      {list.some((d) => d.state !== 'progressing') && (
        <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
          <p className="text-[12.5px] text-slate-500 dark:text-slate-400">Removing a file from this list does not delete it from the computer.</p>
          <button type="button" className={small} onClick={() => run('clear')}><Trash2 size={13} /> Clear list</button>
        </div>
      )}
    </Shell>
  );
}

const CHOICES = [
  { id: 'cookies', title: 'Cookies and sign-ins', text: 'Signs you out of most websites in this profile.' },
  { id: 'site', title: 'Other site data', text: 'What websites saved on this computer (settings, offline data).' },
  { id: 'cache', title: 'Cached pictures and files', text: 'Frees space. Pages may open a little slower the first time.' },
  { id: 'downloads', title: 'Download list', text: 'Only the list. The files stay on the computer.' },
];

export function ClearDataBox({ open, onClose, partition, profileName, onCleared }) {
  const [pick, setPick] = useState({ cookies: true, site: true, cache: true, downloads: false });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  useEffect(() => { if (open) { setDone(''); setBusy(false); } }, [open]);
  if (!open) return null;
  const any = Object.values(pick).some(Boolean);
  const clear = async () => {
    setBusy(true); setDone('');
    const ok = await api()?.clearWorkBrowserData?.(partition, pick).catch(() => false);
    setBusy(false);
    setDone(ok ? 'ok' : 'bad');
    if (ok) onCleared?.(pick);
  };
  return (
    <Shell label="Clear browsing data" icon={Eraser} title="Clear browsing data" sub={`For the ${profileName} profile`} onClose={onClose} width={520}>
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-2">
        {CHOICES.map((c) => (
          <label key={c.id} className={`flex items-start gap-3 rounded-2xl border p-3 cursor-pointer ${pick[c.id] ? 'border-[#6d28d9] bg-violet-50/60 dark:bg-violet-500/10' : 'border-slate-200 dark:border-slate-700'}`}>
            <input type="checkbox" checked={!!pick[c.id]} onChange={(e) => setPick((p) => ({ ...p, [c.id]: e.target.checked }))} className="mt-0.5 w-[18px] h-[18px] accent-[#6d28d9] cursor-pointer" />
            <span className="min-w-0">
              <span className="block text-[14px] font-bold text-slate-900 dark:text-white">{c.title}</span>
              <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">{c.text}</span>
            </span>
          </label>
        ))}
        <p className="pt-1 px-1 text-[12.5px] text-slate-500 dark:text-slate-400">The browsing history your company keeps (History) is not cleared here. Bookmarks and pinned tabs stay.</p>
        {done === 'ok' && <p role="status" className="px-3 py-2 rounded-xl text-[13px] font-semibold bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200 flex items-center gap-2"><Check size={15} /> Cleared.</p>}
        {done === 'bad' && <p role="alert" className="px-3 py-2 rounded-xl text-[13px] font-semibold bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">Could not clear. Try again.</p>}
      </div>
      <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2">
        <button type="button" className="h-10 px-4 rounded-full border border-slate-200 dark:border-slate-600 text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap" onClick={onClose}>{done === 'ok' ? 'Close' : 'Cancel'}</button>
        <button type="button" disabled={!any || busy} onClick={clear} className="h-10 px-5 rounded-full bg-brand-800 hover:bg-[#4b3199] text-white text-[14px] font-black cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-default">{busy ? 'Clearing…' : 'Clear data'}</button>
      </div>
    </Shell>
  );
}

/** Saved passwords of this profile: see, copy and delete them; sites where the browser was told never to save.
 * (One page of the Passwords and autofill box: Autofill.js.) */
export function PasswordsPane({ partition }) {
  const [data, setData] = useState({ available: true, items: [], never: [] });
  const [shown, setShown] = useState({});   // id → the password, while it is shown
  const [find, setFind] = useState('');
  const [note, setNote] = useState('');
  const load = () => api()?.workBrowserPasswords?.(partition).then((d) => { if (d) setData(d); }).catch(() => {});
  useEffect(() => { setShown({}); setFind(''); setNote(''); load(); }, [partition]); // eslint-disable-line react-hooks/exhaustive-deps
  const reveal = async (x, copy) => {
    setNote('');
    let pw = shown[x.id];
    if (!pw) pw = await api()?.workBrowserPasswordDo?.('reveal', x.id, partition).catch(() => null);
    if (!pw) { setNote('The password could not be shown.'); return; }
    if (copy) { try { await navigator.clipboard.writeText(pw); setNote(`Password for ${x.site} copied.`); } catch { setNote('Could not copy.'); } return; }
    setShown((s) => ({ ...s, [x.id]: pw }));
  };
  const remove = async (x) => { await api()?.workBrowserPasswordDo?.('delete', x.id, partition).catch(() => {}); load(); };
  const allow = async (x) => { await api()?.workBrowserPasswordDo?.('allow', x.origin, partition).catch(() => {}); load(); };
  const q = find.trim().toLowerCase();
  const items = q ? data.items.filter((x) => `${x.site} ${x.username}`.toLowerCase().includes(q)) : data.items;
  const round = 'w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10';
  return (
    <>
      {note && <p role="status" className="px-5 py-2 text-[13px] font-semibold bg-violet-50 text-brand-800 dark:bg-violet-500/15 dark:text-violet-200">{note}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-2.5">
        {!data.available && <p role="alert" className="px-3 py-2 rounded-xl text-[13px] font-semibold bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-100">This computer has no secure key store, so passwords cannot be saved here.</p>}
        {data.items.length > 4 && (
          <label className="flex items-center gap-2 h-10 px-3 rounded-full border border-slate-200 dark:border-slate-600">
            <Search size={15} className="text-slate-400 shrink-0" />
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search passwords" aria-label="Search passwords" className="flex-1 bg-transparent text-[14px] text-slate-900 dark:text-white outline-none" />
          </label>
        )}
        {!data.items.length && (
          <div className="py-8 text-center">
            <span className="mx-auto w-14 h-14 rounded-2xl bg-violet-50 dark:bg-violet-500/15 text-brand-800 dark:text-violet-200 flex items-center justify-center"><KeyRound size={26} /></span>
            <p className="mt-3 text-[15px] font-bold text-slate-800 dark:text-slate-100">No saved passwords yet</p>
            <p className="text-[13px] text-slate-500 dark:text-slate-400">Sign in to a website and choose Save. Next time it is filled in for you.</p>
          </div>
        )}
        {items.map((x) => (
          <div key={x.id} className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 flex items-center gap-3">
            <span className="w-10 h-10 shrink-0 rounded-xl bg-violet-50 text-brand-800 dark:bg-violet-500/15 dark:text-violet-200 flex items-center justify-center"><KeyRound size={18} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-bold text-slate-900 dark:text-white truncate">{x.site}</p>
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate">{x.username || 'No user name'} · <span className="font-mono">{shown[x.id] || '••••••••'}</span></p>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button type="button" className={round} onClick={() => (shown[x.id] ? setShown((s) => ({ ...s, [x.id]: '' })) : reveal(x))} aria-label={shown[x.id] ? `Hide the password for ${x.site}` : `Show the password for ${x.site}`} title={shown[x.id] ? 'Hide' : 'Show'}>{shown[x.id] ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              <button type="button" className={round} onClick={() => reveal(x, true)} aria-label={`Copy the password for ${x.site}`} title="Copy password"><Copy size={15} /></button>
              <button type="button" className={`${round} hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15`} onClick={() => remove(x)} aria-label={`Delete the password for ${x.site}`} title="Delete"><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
        {!!data.never.length && (
          <div className="pt-2">
            <p className="text-[12px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">Never saved</p>
            {data.never.map((x) => (
              <div key={x.origin} className="flex items-center gap-2 py-1">
                <span className="flex-1 truncate text-[13.5px] text-slate-700 dark:text-slate-200">{x.site}</span>
                <button type="button" className={small} onClick={() => allow(x)}>Ask again</button>
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="shrink-0 px-5 py-3 border-t border-slate-200 dark:border-slate-700 text-[12.5px] text-slate-500 dark:text-slate-400">Passwords are kept on this computer only, locked with the computer's own key store. They are not sent to GBT Office or to your company.</p>
    </>
  );
}
