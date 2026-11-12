import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Inbox, Star, Clock, Send, FileText, Mail as MailIcon, AlertOctagon, Trash2, Tag, Plus, Pencil, Search, SlidersHorizontal, Settings, RefreshCw,
  Archive, MailOpen, ChevronLeft, ChevronRight, ArrowLeft, Reply, ReplyAll, Forward, MoreVertical, Printer, Paperclip, Download, X, Loader2,
  Menu as MenuIcon, CalendarClock, BookmarkCheck, Bookmark, Undo2, Check, ChevronDown, Square, CheckSquare, MinusSquare, Info, ExternalLink, AlertTriangle,
} from 'lucide-react';
import DOMPurify from 'dompurify';
import SocketContext from '../../../context/SocketContext';
import { useToast } from '../../../context/ToastContext';
import { api, fileUrl, cx, iconBtn, Menu, Modal, Btn } from '../officeCommon';
import Avatar from '../../GBTConnect/chat/Avatar';
import Compose, { buildCompose, MailEditor, addrText } from './Compose';

const FOLDERS = [
  { id: 'inbox', label: 'Inbox', icon: Inbox, count: 'inbox' },
  { id: 'starred', label: 'Starred', icon: Star },
  { id: 'snoozed', label: 'Snoozed', icon: Clock, count: 'snoozed', muted: true },
  { id: 'important', label: 'Important', icon: Bookmark },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'scheduled', label: 'Scheduled', icon: CalendarClock, count: 'scheduled', muted: true },
  { id: 'drafts', label: 'Drafts', icon: FileText, count: 'drafts', muted: true },
  { id: 'all', label: 'All mail', icon: MailIcon },
  { id: 'spam', label: 'Spam', icon: AlertOctagon, count: 'spam' },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];
const LABEL_COLORS = ['#e01e5a', '#e8912d', '#ecb22e', '#2bac76', '#1d9bd1', '#1264a3', '#7c3aed', '#db2777', '#616061'];

const listDate = (d) => {
  const t = new Date(d); const now = new Date();
  if (t.toDateString() === now.toDateString()) return t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (t.getFullYear() === now.getFullYear()) return t.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return t.toLocaleDateString(undefined, { day: 'numeric', month: 'numeric', year: '2-digit' });
};
const longDate = (d) => {
  const t = new Date(d);
  const ago = Math.round((Date.now() - t) / 60000);
  const rel = ago < 1 ? 'just now' : ago < 60 ? `${ago} min ago` : ago < 1440 ? `${Math.round(ago / 60)} hours ago` : ago < 2880 ? 'yesterday' : `${Math.round(ago / 1440)} days ago`;
  return `${t.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })} (${rel})`;
};
const snoozeChoices = () => {
  const d = (h, add = 0, wd = null) => { const x = new Date(); if (wd != null) { const diff = (wd - x.getDay() + 7) % 7 || 7; x.setDate(x.getDate() + diff); } else x.setDate(x.getDate() + add); x.setHours(h, 0, 0, 0); return x; };
  const later = new Date(); later.setHours(later.getHours() + 3, 0, 0, 0);
  return [
    { label: 'Later today', at: later.getDate() === new Date().getDate() ? later : d(18) },
    { label: 'Tomorrow', at: d(8, 1) },
    { label: 'This weekend', at: d(8, 0, 6) },
    { label: 'Next week', at: d(8, 0, 1) },
  ];
};

/* ====================================================================== */
export default function Mail() {
  const socket = useContext(SocketContext);
  const toast = useToast();
  const navigate = useNavigate();
  const params = useParams();
  const folder = params.folder ? decodeURIComponent(params.folder) : 'inbox';
  const openKey = params.thread || null;
  const isLabel = folder.startsWith('label:');
  const labelName = isLabel ? folder.slice(6) : null;

  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [counts, setCounts] = useState({ labels: [] });
  const [selected, setSelected] = useState(new Set());
  const [focusIdx, setFocusIdx] = useState(0);
  const [settings, setSettings] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [compose, setCompose] = useState(null);
  const [pending, setPending] = useState(null); // sending with undo
  const [navOpen, setNavOpen] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [labelDlg, setLabelDlg] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const searchRef = useRef(null);

  const go = (f, t) => navigate(`/Mail/${encodeURIComponent(f)}${t ? `/${t}` : ''}`);

  const loadCounts = useCallback(async () => {
    const r = await api('getMailCounts', {});
    if (r?.error === 'False') { setCounts(r.data); window.dispatchEvent(new CustomEvent('gbt_mail_unread', { detail: r.data.inbox })); }
  }, []);
  const load = useCallback(async (quiet) => {
    if (!quiet) setData(null);
    const r = await api('getMailbox', { folder: isLabel ? 'inbox' : folder, label: labelName, q: query, page });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load mail'); setData({ threads: [], total: 0, page: 0, page_size: 50 }); return; }
    setData(r.data);
  }, [folder, isLabel, labelName, query, page, toast]);

  useEffect(() => { load(); setSelected(new Set()); setFocusIdx(0); }, [load]);
  useEffect(() => { setPage(0); }, [folder, query]);
  useEffect(() => {
    loadCounts();
    api('getMailSettings', {}).then((r) => r?.error === 'False' && setSettings(r.data));
    api('getMailContacts', {}).then((r) => setContacts(r?.data || []));
  }, [loadCounts]);
  useEffect(() => {
    if (!socket) return undefined;
    let t;
    const refresh = () => { clearTimeout(t); t = setTimeout(() => { loadCounts(); if (!openKey) load(true); }, 400); };
    const onNew = (p) => { toast.info(`New email from ${p.from_name}${p.subject ? `: ${p.subject}` : ''}`); refresh(); };
    socket.on('mail_new', onNew);
    socket.on('mail_changed', refresh);
    return () => { clearTimeout(t); socket.off('mail_new', onNew); socket.off('mail_changed', refresh); };
  }, [socket, load, loadCounts, openKey, toast]);

  const threads = data?.threads || [];
  const act = useCallback(async (keys, action, value, { quiet, undoable } = {}) => {
    const list = [...keys];
    if (!list.length) return;
    const r = await api('updateMailThreads', { thread_keys: list, action, value });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not update'); return; }
    const msg = {
      archive: 'Conversation archived', trash: 'Moved to trash', spam: 'Reported as spam', notspam: 'Moved to inbox', inbox: 'Moved to inbox', untrash: 'Restored',
      delete_forever: 'Deleted forever', snooze: `Snoozed until ${new Date(value).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`,
      cancel_schedule: 'Send cancelled. The message is in Drafts.', move_label: `Moved to “${value}”`,
    }[action];
    if (msg && !quiet) toast.success(list.length > 1 ? `${msg} (${list.length})` : msg);
    void undoable;
    setSelected(new Set());
    loadCounts();
    load(true);
    if (openKey && ['archive', 'trash', 'spam', 'delete_forever', 'snooze', 'move_label', 'untrash', 'notspam'].includes(action)) go(folder);
  }, [toast, loadCounts, load, openKey, folder]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------------- sending with Undo ---------------- */
  const doSend = useCallback(async (p, { scheduled }) => {
    if (scheduled) {
      const r = await api('sendMail', p);
      if (r?.error !== 'False') { toast.error(r?.message || 'Could not schedule'); return false; }
      toast.success(`Send scheduled for ${new Date(r.data.scheduled_at).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`);
      loadCounts(); load(true);
      return true;
    }
    const secs = settings?.undo_seconds ?? 5;
    const fire = async () => {
      setPending((x) => (x ? { ...x, sending: true } : x));
      const r = await api('sendMail', p);
      setPending(null);
      if (r?.error !== 'False') { toast.error(r?.message || 'Could not send'); setCompose({ ...p, to: (p.to || []).map(parse), cc: (p.cc || []).map(parse), bcc: (p.bcc || []).map(parse) }); return; }
      if (r.data?.warning) toast.warning(r.message); else toast.success('Message sent');
      loadCounts(); load(true);
      window.dispatchEvent(new Event('gbt_mail_sent'));
    };
    if (!secs) { await fire(); return true; }
    const timer = setTimeout(fire, secs * 1000);
    setPending({ payload: p, timer, until: Date.now() + secs * 1000 });
    return true;
  }, [settings, toast, loadCounts, load]);
  const undoSend = () => {
    if (!pending || pending.sending) return;
    clearTimeout(pending.timer);
    const p = pending.payload;
    setPending(null);
    setCompose({ ...p, to: (p.to || []).map(parse), cc: (p.cc || []).map(parse), bcc: (p.bcc || []).map(parse) });
    toast.info('Sending undone');
  };

  const openDraft = async (draftId) => {
    const r = await api('getMailDraft', { draft_id: draftId });
    if (r?.error !== 'False') { toast.error(r?.message); return; }
    setCompose({ ...r.data, attachments: r.data.attachments });
  };
  const newCompose = (init = {}) => setCompose({ ...buildCompose('new', null, { signature: settings?.signature_html }), ...init });

  /* ---------------- keyboard shortcuts ---------------- */
  useEffect(() => {
    const k = (e) => {
      const t = e.target;
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      const cur = threads[focusIdx];
      if (e.key === 'c') { e.preventDefault(); newCompose(); }
      else if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
      else if (!openKey && (e.key === 'j' || e.key === 'ArrowDown')) { e.preventDefault(); setFocusIdx((i) => Math.min(threads.length - 1, i + 1)); }
      else if (!openKey && (e.key === 'k' || e.key === 'ArrowUp')) { e.preventDefault(); setFocusIdx((i) => Math.max(0, i - 1)); }
      else if (!openKey && (e.key === 'Enter' || e.key === 'o') && cur) { e.preventDefault(); openThread(cur); }
      else if (!openKey && e.key === 'x' && cur) { e.preventDefault(); toggleSel(cur.thread_key); }
      else if (e.key === 'u' && openKey) { e.preventDefault(); go(folder); }
      else {
        const keys = openKey ? [openKey] : selected.size ? [...selected] : cur ? [cur.thread_key] : [];
        if (!keys.length) return;
        if (e.key === 'e') act(keys, folder === 'inbox' || openKey ? 'archive' : 'inbox');
        else if (e.key === '#') act(keys, folder === 'trash' ? 'untrash' : 'trash');
        else if (e.key === '!') act(keys, folder === 'spam' ? 'notspam' : 'spam');
        else if (e.key === 's' && !openKey && cur) act([cur.thread_key], cur.starred ? 'unstar' : 'star', null, { quiet: true });
        else if (e.key === 'I' && e.shiftKey) act(keys, 'read', null, { quiet: true });
        else if (e.key === 'U' && e.shiftKey) act(keys, 'unread', null, { quiet: true });
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const toggleSel = (key) => setSelected((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const openThread = (t) => {
    if (folder === 'drafts' && t.draft_id && t.count <= 1) { openDraft(t.draft_id); return; }
    go(folder, t.thread_key);
  };

  const doSearch = (text) => { setQuery(text.trim()); if (openKey) go(folder); };
  const folderLabel = isLabel ? labelName : FOLDERS.find((f) => f.id === folder)?.label || 'Inbox';
  const sel = [...selected];
  const allChecked = threads.length > 0 && threads.every((t) => selected.has(t.thread_key));
  const someChecked = selected.size > 0 && !allChecked;
  const selThreads = threads.filter((t) => selected.has(t.thread_key));
  const total = data?.total || 0;
  const from = total ? page * 50 + 1 : 0;
  const to = Math.min(total, (page + 1) * 50);

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#f6f8fc] dark:bg-[#16181b]">
      {/* Top bar: search */}
      <div className="flex items-center gap-2 px-2 sm:px-4 py-2 shrink-0">
        <button type="button" className={cx(iconBtn, 'w-10 h-10 md:hidden')} onClick={() => setNavOpen(true)} aria-label="Folders"><MenuIcon size={20} /></button>
        <span className="hidden md:flex items-center gap-2 w-[214px] shrink-0 pl-2">
          <span className="w-9 h-9 rounded-lg bg-[#e01e5a] text-white flex items-center justify-center"><MailIcon size={20} /></span>
          <span className="text-[20px] font-black text-slate-800 dark:text-white">Mail</span>
        </span>
        <form className="relative flex-1 max-w-[720px]" onSubmit={(e) => { e.preventDefault(); doSearch(q); }} role="search">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search mail" aria-label="Search mail"
            className="w-full h-12 pl-12 pr-24 rounded-full bg-[#e9eef6] dark:bg-[#2a2d31] focus:bg-white dark:focus:bg-[#222529] focus:shadow-md outline-none text-[15px] text-slate-900 dark:text-white" />
          {q && <button type="button" onClick={() => { setQ(''); doSearch(''); }} className={cx(iconBtn, 'absolute right-12 top-1/2 -translate-y-1/2')} aria-label="Clear search"><X size={17} /></button>}
          <button type="button" onClick={() => setAdvanced((a) => !a)} className={cx(iconBtn, 'absolute right-3 top-1/2 -translate-y-1/2')} aria-label="Search options" title="Search options"><SlidersHorizontal size={17} /></button>
          {advanced && <AdvancedSearch labels={counts.labels} onClose={() => setAdvanced(false)} onSearch={(s) => { setQ(s); doSearch(s); setAdvanced(false); }} />}
        </form>
        <div className="hidden md:block flex-1" />
        <button type="button" className={cx(iconBtn, 'w-10 h-10')} onClick={() => setSettingsOpen(true)} aria-label="Mail settings" title="Settings"><Settings size={20} /></button>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* Left: compose + folders */}
        {navOpen && <div className="fixed inset-0 z-[600] bg-black/40 md:hidden" onClick={() => setNavOpen(false)} />}
        <nav aria-label="Mail folders"
          className={cx('w-[256px] shrink-0 flex flex-col pb-4 overflow-y-auto bg-[#f6f8fc] dark:bg-[#16181b]',
            navOpen ? 'fixed inset-y-0 left-0 z-[610] shadow-2xl pt-3' : 'hidden md:flex')}>
          <button type="button" onClick={() => { setNavOpen(false); newCompose(); }}
            className="ml-2 mb-4 h-14 w-[142px] rounded-2xl bg-[#c2e7ff] dark:bg-[#1264a3] hover:shadow-md text-[#001d35] dark:text-white font-bold text-[15px] inline-flex items-center gap-3 px-5 cursor-pointer">
            <Pencil size={20} /> Compose
          </button>
          <ul>
            {FOLDERS.map((f) => {
              const n = f.count ? counts[f.count] : 0;
              const on = folder === f.id;
              return (
                <li key={f.id}>
                  <button type="button" onClick={() => { setNavOpen(false); setQuery(''); setQ(''); go(f.id); }} aria-current={on ? 'page' : undefined}
                    className={cx('w-[calc(100%-8px)] h-8 pl-6 pr-4 rounded-r-full flex items-center gap-4 text-[14px] cursor-pointer',
                      on ? 'bg-[#d3e3fd] dark:bg-[#1d3a5c] font-bold text-[#001d35] dark:text-white' : 'text-slate-700 dark:text-slate-300 hover:bg-[#e9eef6] dark:hover:bg-white/5',
                      n && !f.muted && !on ? 'font-bold' : '')}>
                    <f.icon size={18} className="shrink-0" />
                    <span className="flex-1 text-left truncate">{f.label}</span>
                    {n > 0 && <span className="text-[12px]">{n}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center pl-6 pr-2 mt-4 mb-1">
            <h3 className="flex-1 text-[15px] font-bold text-slate-700 dark:text-slate-200">Labels</h3>
            <button type="button" className={iconBtn} onClick={() => setLabelDlg({})} aria-label="Create new label" title="Create new label"><Plus size={18} /></button>
          </div>
          <ul>
            {(counts.labels || []).map((l) => {
              const on = labelName === l.name;
              return (
                <li key={l.name} className="relative group">
                  <button type="button" onClick={() => { setNavOpen(false); setQuery(''); setQ(''); go(`label:${l.name}`); }}
                    className={cx('w-[calc(100%-8px)] h-8 pl-6 pr-10 rounded-r-full flex items-center gap-4 text-[14px] cursor-pointer',
                      on ? 'bg-[#d3e3fd] dark:bg-[#1d3a5c] font-bold' : 'text-slate-700 dark:text-slate-300 hover:bg-[#e9eef6] dark:hover:bg-white/5', l.unread && !on ? 'font-bold' : '')}>
                    <Tag size={17} style={{ color: l.color || '#616061', fill: l.color || 'transparent' }} className="shrink-0" />
                    <span className="flex-1 text-left truncate">{l.name}</span>
                    {l.unread > 0 && <span className="text-[12px]">{l.unread}</span>}
                  </button>
                  <button type="button" onClick={() => setMenu({ type: 'label', name: l.name, color: l.color })} aria-label={`${l.name} options`}
                    className={cx(iconBtn, 'absolute right-3 top-0 opacity-0 group-hover:opacity-100 focus:opacity-100')}><MoreVertical size={15} /></button>
                  {menu?.type === 'label' && menu.name === l.name && (
                    <Menu onClose={() => setMenu(null)} className="left-40 top-7" items={[
                      { label: 'Edit', icon: Pencil, onClick: () => setLabelDlg({ old: l.name, name: l.name, color: l.color }) },
                      { label: 'Remove label', icon: Trash2, danger: true, onClick: async () => { if (!window.confirm(`Remove the label “${l.name}”? Conversations keep their place.`)) return; await api('deleteMailLabel', { name: l.name }); loadCounts(); if (on) go('inbox'); } },
                    ]} />
                  )}
                </li>
              );
            })}
          </ul>
          {settings && (
            <p className="mt-auto pt-6 px-6 text-[12px] text-slate-500 break-all">
              Your address<br /><b className="text-slate-700 dark:text-slate-300">{settings.address}</b>
              {!settings.can_send_outside && <span className="block mt-1">Mail to and from outside addresses isn’t set up yet; mail between GBT colleagues works.</span>}
            </p>
          )}
        </nav>

        {/* Main panel */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-white dark:bg-[#1a1d21] md:rounded-2xl md:mr-3 md:mb-3 overflow-hidden">
          {openKey ? (
            <ThreadView key={openKey} threadKey={openKey} folder={folder} labels={counts.labels || []} settings={settings} contacts={contacts}
              onBack={() => go(folder)} act={act} onSend={doSend} toast={toast} onOpenDraft={openDraft}
              onPrevNext={(d) => { const i = threads.findIndex((t) => t.thread_key === openKey); const n = threads[i + d]; if (n) go(folder, n.thread_key); }}
              position={{ i: threads.findIndex((t) => t.thread_key === openKey), n: threads.length }} />
          ) : (
            <>
              {/* list toolbar */}
              <div className="flex items-center gap-1 h-12 px-2 sm:px-4 shrink-0 border-b border-slate-100 dark:border-slate-800">
                <span className="relative inline-flex items-center">
                  <button type="button" className={iconBtn} onClick={() => setSelected(allChecked || someChecked ? new Set() : new Set(threads.map((t) => t.thread_key)))} aria-label={allChecked ? 'Select none' : 'Select all'}>
                    {allChecked ? <CheckSquare size={18} /> : someChecked ? <MinusSquare size={18} /> : <Square size={18} />}
                  </button>
                  <button type="button" className={cx(iconBtn, 'w-5')} onClick={() => setMenu({ type: 'select' })} aria-label="Select options"><ChevronDown size={14} /></button>
                  {menu?.type === 'select' && <Menu onClose={() => setMenu(null)} className="left-0 top-9" items={[
                    { label: 'All', onClick: () => setSelected(new Set(threads.map((t) => t.thread_key))) },
                    { label: 'None', onClick: () => setSelected(new Set()) },
                    { label: 'Read', onClick: () => setSelected(new Set(threads.filter((t) => !t.unread).map((t) => t.thread_key))) },
                    { label: 'Unread', onClick: () => setSelected(new Set(threads.filter((t) => t.unread).map((t) => t.thread_key))) },
                    { label: 'Starred', onClick: () => setSelected(new Set(threads.filter((t) => t.starred).map((t) => t.thread_key))) },
                    { label: 'Unstarred', onClick: () => setSelected(new Set(threads.filter((t) => !t.starred).map((t) => t.thread_key))) },
                  ]} />}
                </span>
                {!selected.size ? (
                  <>
                    <button type="button" className={iconBtn} onClick={() => { load(); loadCounts(); }} aria-label="Refresh" title="Refresh"><RefreshCw size={17} /></button>
                    {folder === 'trash' && threads.length > 0 && <Btn className="ml-2 h-8 text-[13px]" onClick={() => { if (window.confirm('Delete everything in Trash forever? This can’t be undone.')) act(threads.map((t) => t.thread_key), 'delete_forever'); }}>Empty trash now</Btn>}
                    {folder === 'spam' && threads.length > 0 && <Btn className="ml-2 h-8 text-[13px]" onClick={() => { if (window.confirm('Delete all spam messages forever? This can’t be undone.')) act(threads.map((t) => t.thread_key), 'delete_forever'); }}>Delete all spam now</Btn>}
                  </>
                ) : (
                  <BulkActions folder={folder} keys={sel} threads={selThreads} labels={counts.labels || []} act={act} menu={menu} setMenu={setMenu} />
                )}
                <div className="flex-1" />
                <span className="text-[12px] text-slate-500 whitespace-nowrap">{total ? `${from}–${to} of ${total.toLocaleString()}` : ''}</span>
                <button type="button" className={iconBtn} disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label="Newer"><ChevronLeft size={18} /></button>
                <button type="button" className={iconBtn} disabled={to >= total} onClick={() => setPage((p) => p + 1)} aria-label="Older"><ChevronRight size={18} /></button>
              </div>
              {query && <div className="px-4 py-2 text-[13px] text-slate-600 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">Results for <b>{query}</b> <button type="button" onClick={() => { setQ(''); doSearch(''); }} className="ml-2 text-[#1264a3] dark:text-[#1d9bd1] hover:underline cursor-pointer">Clear</button></div>}

              <div className="flex-1 min-h-0 overflow-y-auto" role="list" aria-label={`${folderLabel} conversations`}>
                {data === null && <p className="py-16 flex items-center justify-center gap-2 text-slate-500"><Loader2 size={18} className="animate-spin" /> Loading…</p>}
                {data && !threads.length && <EmptyFolder folder={folder} query={query} label={labelName} />}
                {threads.map((t, i) => (
                  <ThreadRow key={t.thread_key} t={t} folder={folder} labels={counts.labels || []} focused={i === focusIdx}
                    selected={selected.has(t.thread_key)} onSelect={() => toggleSel(t.thread_key)} onOpen={() => openThread(t)} act={act} />
                ))}
              </div>
            </>
          )}
        </main>
      </div>

      {!compose && (
        <button type="button" onClick={() => newCompose()} aria-label="Compose"
          className="md:hidden fixed right-4 bottom-[84px] z-[500] h-14 px-5 rounded-2xl bg-[#c2e7ff] dark:bg-[#1264a3] text-[#001d35] dark:text-white font-bold shadow-lg inline-flex items-center gap-2 cursor-pointer">
          <Pencil size={20} /> Compose
        </button>
      )}
      {compose && (
        <Compose key={compose.draft_id || compose.key || 'new'} init={compose} contacts={contacts} settings={settings} toast={toast}
          onSend={doSend} onClose={(r) => { setCompose(null); if (r?.saved) { toast.info('Saved to Drafts'); loadCounts(); if (folder === 'drafts') load(true); } if (r?.discarded) { toast.info('Draft discarded'); loadCounts(); load(true); } }} />
      )}
      {pending && (
        <div className="fixed left-4 bottom-4 z-[900] flex items-center gap-4 pl-5 pr-2 h-12 rounded-lg bg-[#1d1d1d] text-white shadow-2xl text-[14px]" role="status">
          {pending.sending ? <><Loader2 size={16} className="animate-spin" /> Sending…</> : <>Sending…<button type="button" onClick={undoSend} className="px-3 h-8 rounded font-bold text-[#8ab4f8] hover:bg-white/10 cursor-pointer">Undo</button>
            <button type="button" onClick={() => { clearTimeout(pending.timer); const p = pending.payload; setPending({ ...pending, sending: true }); api('sendMail', p).then((r) => { setPending(null); if (r?.error !== 'False') toast.error(r?.message || 'Could not send'); else toast.success('Message sent'); loadCounts(); load(true); }); }} className="px-3 h-8 rounded font-bold text-[#8ab4f8] hover:bg-white/10 cursor-pointer">Send now</button></>}
        </div>
      )}
      {labelDlg && <LabelDialog init={labelDlg} onClose={() => setLabelDlg(null)} onSaved={() => { setLabelDlg(null); loadCounts(); if (labelDlg.old && labelName === labelDlg.old) go('inbox'); }} toast={toast} />}
      {settingsOpen && settings && <SettingsDialog settings={settings} onClose={() => setSettingsOpen(false)} onSaved={(s) => { setSettings((x) => ({ ...x, ...s })); setSettingsOpen(false); }} toast={toast} />}
    </div>
  );
}

const parse = (s) => {
  if (typeof s === 'object') return s;
  const m = String(s).match(/^"?([^"<]*?)"?\s*<([^>]+)>$/);
  return { address: (m ? m[2] : s).trim().toLowerCase(), name: m ? m[1].trim() : '' };
};

/* ---------------------------------------------------------------- list row */
function ThreadRow({ t, folder, labels, focused, selected, onSelect, onOpen, act }) {
  const colorOf = (n) => labels.find((l) => l.name === n)?.color || '#616061';
  const who = folder === 'sent' || folder === 'scheduled' || folder === 'drafts'
    ? (t.to?.length ? `To: ${t.to.join(', ')}` : '(no recipients)')
    : t.people.length ? t.people.slice(-3).join(', ') : '(no sender)';
  return (
    <div role="listitem"
      className={cx('group relative flex items-center gap-1 sm:gap-2 h-auto xl:h-10 py-2 xl:py-0 pl-2 pr-3 sm:pr-4 border-b border-slate-100 dark:border-slate-800 cursor-pointer hover:shadow-[inset_1px_0_0_#dadce0,inset_-1px_0_0_#dadce0,0_1px_2px_0_rgba(60,64,67,.3)] hover:z-[1]',
        selected ? 'bg-[#c2dbff] dark:bg-[#1d3a5c]' : t.unread ? 'bg-white dark:bg-[#1a1d21]' : 'bg-[#f2f6fc] dark:bg-[#1e2125]', focused && 'shadow-[inset_3px_0_0_#1264a3]')}
      onClick={onOpen}>
      <button type="button" className={cx(iconBtn, 'shrink-0')} onClick={(e) => { e.stopPropagation(); onSelect(); }} aria-label={selected ? 'Unselect' : 'Select'}>
        {selected ? <CheckSquare size={18} /> : <Square size={18} className="text-slate-400" />}
      </button>
      <button type="button" className={cx(iconBtn, 'shrink-0')} onClick={(e) => { e.stopPropagation(); act([t.thread_key], t.starred ? 'unstar' : 'star', null, { quiet: true }); }} aria-label={t.starred ? 'Unstar' : 'Star'}>
        <Star size={17} className={t.starred ? 'fill-[#f4b400] text-[#f4b400]' : 'text-slate-400'} />
      </button>
      <button type="button" className={cx(iconBtn, 'shrink-0 hidden sm:inline-flex')} onClick={(e) => { e.stopPropagation(); act([t.thread_key], t.important ? 'unimportant' : 'important', null, { quiet: true }); }} aria-label={t.important ? 'Not important' : 'Mark as important'}>
        <BookmarkCheck size={16} className={t.important ? 'fill-[#f4b400] text-[#f4b400]' : 'text-slate-300 dark:text-slate-600'} />
      </button>
      <div className="flex-1 min-w-0 flex flex-col xl:flex-row xl:items-center xl:gap-3">
        <span className={cx('xl:w-[200px] shrink-0 truncate text-[14px]', t.unread ? 'font-black text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300')}>
          {folder === 'drafts' || t.has_draft ? <><span className="text-red-600">Draft</span>{folder !== 'drafts' && <>, {who}</>}{folder === 'drafts' && <span className="ml-1 font-normal text-slate-500">{who}</span>}</> : who}
          {t.count > 1 && <span className="ml-1 text-[12px] font-normal text-slate-500">{t.count}</span>}
        </span>
        <span className="flex-1 min-w-0 flex items-center gap-1.5 text-[14px] truncate">
          {t.scheduled_at && <span className="shrink-0 inline-flex items-center gap-1 text-[12px] px-1.5 rounded bg-[#e8f0fe] dark:bg-[#1d3a5c] text-[#1264a3] dark:text-white"><CalendarClock size={12} /> {new Date(t.scheduled_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
          {t.failed && <span className="shrink-0 inline-flex items-center gap-1 text-[12px] px-1.5 rounded bg-red-50 dark:bg-red-950/40 text-red-700"><AlertTriangle size={12} /> Not delivered outside</span>}
          {folder !== 'inbox' && t.in_inbox && !['starred', 'important', 'all'].includes(folder) ? null : null}
          {(folder === 'all' || folder === 'starred' || folder === 'important') && t.in_inbox && <span className="shrink-0 text-[11px] px-1.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">Inbox</span>}
          {t.labels.map((l) => <span key={l} className="shrink-0 text-[11px] px-1.5 rounded text-white" style={{ background: colorOf(l) }}>{l}</span>)}
          <span className={cx('truncate', t.unread ? 'font-black text-slate-900 dark:text-white' : 'text-slate-800 dark:text-slate-200')}>{t.subject || '(no subject)'}</span>
          <span className="truncate text-slate-500 hidden xl:inline"> – {t.snippet}</span>
        </span>
        <span className="xl:hidden truncate text-[13px] text-slate-500">{t.snippet}</span>
      </div>
      {t.has_attachment && <Paperclip size={14} className="text-slate-500 shrink-0" aria-label="has attachment" />}
      <span className={cx('shrink-0 w-[64px] text-right text-[12px] group-hover:invisible', t.unread ? 'font-black text-slate-900 dark:text-white' : 'text-slate-500')}>
        {t.snoozed_until && folder === 'snoozed' ? <span className="text-[#c5221f]">{listDate(t.snoozed_until)}</span> : listDate(t.date)}
      </span>
      {/* hover actions */}
      <span className="absolute right-3 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 bg-inherit" onClick={(e) => e.stopPropagation()}>
        {folder !== 'trash' && folder !== 'drafts' && <button type="button" className={iconBtn} onClick={() => act([t.thread_key], folder === 'inbox' ? 'archive' : 'inbox')} aria-label={folder === 'inbox' ? 'Archive' : 'Move to inbox'} title={folder === 'inbox' ? 'Archive' : 'Move to inbox'}>{folder === 'inbox' ? <Archive size={16} /> : <Inbox size={16} />}</button>}
        <button type="button" className={iconBtn} onClick={() => act([t.thread_key], folder === 'trash' ? 'delete_forever' : folder === 'drafts' ? 'trash' : 'trash')} aria-label={folder === 'trash' ? 'Delete forever' : 'Delete'} title={folder === 'trash' ? 'Delete forever' : 'Delete'}><Trash2 size={16} /></button>
        <button type="button" className={iconBtn} onClick={() => act([t.thread_key], t.unread ? 'read' : 'unread', null, { quiet: true })} aria-label={t.unread ? 'Mark as read' : 'Mark as unread'} title={t.unread ? 'Mark as read' : 'Mark as unread'}>{t.unread ? <MailOpen size={16} /> : <MailIcon size={16} />}</button>
        {folder !== 'trash' && <SnoozeButton onSnooze={(at) => act([t.thread_key], 'snooze', at.toISOString())} />}
      </span>
    </div>
  );
}

function SnoozeButton({ onSnooze, className = 'right-0 top-9' }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(null);
  return (
    <span className="relative">
      <button type="button" className={iconBtn} onClick={() => setOpen((o) => !o)} aria-label="Snooze" title="Snooze"><Clock size={16} /></button>
      {open && <Menu onClose={() => setOpen(false)} className={className} items={[
        { header: 'Snooze until…' },
        ...snoozeChoices().map((c) => ({ label: `${c.label} · ${c.at.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`, onClick: () => onSnooze(c.at) })),
        { label: 'Pick date & time', icon: CalendarClock, onClick: () => { const d = new Date(Date.now() + 86400000); d.setMinutes(0); setPick(d.toISOString().slice(0, 16)); } },
      ]} />}
      {pick && (
        <Modal title="Snooze until" onClose={() => setPick(null)} footer={<><Btn onClick={() => setPick(null)}>Cancel</Btn><Btn primary onClick={() => { const d = new Date(pick); if (d > new Date()) { onSnooze(d); setPick(null); } }}>Snooze</Btn></>}>
          <input type="datetime-local" value={pick} onChange={(e) => setPick(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1a1d21]" />
        </Modal>
      )}
    </span>
  );
}

function LabelPicker({ labels, current, onApply, onClose, className, move }) {
  const [chk, setChk] = useState(() => new Set(current));
  const [f, setF] = useState('');
  return (
    <div className={cx('absolute z-[900] w-64 rounded-lg bg-white dark:bg-[#222529] shadow-xl border border-slate-200 dark:border-slate-700 py-2', className)} onMouseDown={(e) => e.stopPropagation()}>
      <p className="px-3 text-[13px] font-bold mb-1">{move ? 'Move to:' : 'Label as:'}</p>
      <input autoFocus value={f} onChange={(e) => setF(e.target.value)} placeholder="Search labels" className="mx-3 mb-1 w-[calc(100%-24px)] h-8 px-2 rounded border border-slate-300 dark:border-slate-600 bg-transparent text-[13px]" />
      <ul className="max-h-60 overflow-y-auto">
        {labels.filter((l) => l.name.toLowerCase().includes(f.toLowerCase())).map((l) => (
          <li key={l.name}>
            {move ? (
              <button type="button" onClick={() => { onApply({ move: l.name }); onClose(); }} className="w-full flex items-center gap-2 px-3 h-8 text-[14px] hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><Tag size={14} style={{ color: l.color || '#616061' }} /> {l.name}</button>
            ) : (
              <label className="flex items-center gap-2 px-3 h-8 text-[14px] hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">
                <input type="checkbox" checked={chk.has(l.name)} onChange={() => setChk((s) => { const n = new Set(s); if (n.has(l.name)) n.delete(l.name); else n.add(l.name); return n; })} />
                <Tag size={14} style={{ color: l.color || '#616061' }} /> {l.name}
              </label>
            )}
          </li>
        ))}
        {!labels.length && <li className="px-3 py-2 text-[13px] text-slate-500">No labels yet. Create one with ＋ next to “Labels”.</li>}
      </ul>
      {!move && labels.length > 0 && (
        <div className="px-3 pt-2 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-700 mt-1">
          <Btn className="h-8 text-[13px]" onClick={onClose}>Cancel</Btn>
          <Btn primary className="h-8 text-[13px]" onClick={() => { onApply({ add: [...chk].filter((x) => !current.includes(x)), remove: current.filter((x) => !chk.has(x)) }); onClose(); }}>Apply</Btn>
        </div>
      )}
    </div>
  );
}

function BulkActions({ folder, keys, threads, labels, act, menu, setMenu }) {
  const anyUnread = threads.some((t) => t.unread);
  const current = [...new Set(threads.flatMap((t) => t.labels))];
  const applyLabels = async ({ add = [], remove = [], move }) => {
    if (move) return act(keys, 'move_label', move);
    for (const l of add) await act(keys, 'label_add', l, { quiet: true });
    for (const l of remove) await act(keys, 'label_remove', l, { quiet: true });
    return undefined;
  };
  return (
    <div className="flex items-center gap-0.5">
      {folder === 'trash' ? (
        <>
          <button type="button" className={iconBtn} onClick={() => act(keys, 'untrash')} aria-label="Restore" title="Restore"><Undo2 size={17} /></button>
          <button type="button" className={iconBtn} onClick={() => { if (window.confirm(`Delete ${keys.length} conversation${keys.length > 1 ? 's' : ''} forever? This can’t be undone.`)) act(keys, 'delete_forever'); }} aria-label="Delete forever" title="Delete forever"><Trash2 size={17} /></button>
        </>
      ) : folder === 'spam' ? (
        <>
          <Btn className="h-8 text-[13px]" onClick={() => act(keys, 'notspam')}>Not spam</Btn>
          <button type="button" className={iconBtn} onClick={() => { if (window.confirm('Delete these forever?')) act(keys, 'delete_forever'); }} aria-label="Delete forever" title="Delete forever"><Trash2 size={17} /></button>
        </>
      ) : folder === 'drafts' ? (
        <Btn className="h-8 text-[13px]" onClick={async () => { if (!window.confirm(`Discard ${keys.length} draft${keys.length > 1 ? 's' : ''}?`)) return; for (const t of threads) if (t.draft_id) await api('deleteMailDraft', { draft_id: t.draft_id }); act(keys, 'read', null, { quiet: true }); }}>Discard drafts</Btn>
      ) : folder === 'scheduled' ? (
        <Btn className="h-8 text-[13px]" onClick={() => act(keys, 'cancel_schedule')}>Cancel send</Btn>
      ) : (
        <>
          <button type="button" className={iconBtn} onClick={() => act(keys, folder === 'inbox' ? 'archive' : 'inbox')} aria-label={folder === 'inbox' ? 'Archive' : 'Move to inbox'} title={folder === 'inbox' ? 'Archive' : 'Move to inbox'}>{folder === 'inbox' ? <Archive size={17} /> : <Inbox size={17} />}</button>
          <button type="button" className={iconBtn} onClick={() => act(keys, 'spam')} aria-label="Report spam" title="Report spam"><AlertOctagon size={17} /></button>
          <button type="button" className={iconBtn} onClick={() => act(keys, 'trash')} aria-label="Delete" title="Delete"><Trash2 size={17} /></button>
        </>
      )}
      <span className="w-px h-5 bg-slate-300 dark:bg-slate-600 mx-1" />
      <button type="button" className={iconBtn} onClick={() => act(keys, anyUnread ? 'read' : 'unread', null, { quiet: true })} aria-label={anyUnread ? 'Mark as read' : 'Mark as unread'} title={anyUnread ? 'Mark as read' : 'Mark as unread'}>{anyUnread ? <MailOpen size={17} /> : <MailIcon size={17} />}</button>
      {folder !== 'trash' && <SnoozeButton className="left-0 top-9" onSnooze={(at) => act(keys, 'snooze', at.toISOString())} />}
      <span className="relative">
        <button type="button" className={iconBtn} onClick={() => setMenu(menu?.type === 'move' ? null : { type: 'move' })} aria-label="Move to" title="Move to"><Inbox size={17} /></button>
        {menu?.type === 'move' && <LabelPicker move labels={labels} current={current} onApply={applyLabels} onClose={() => setMenu(null)} className="left-0 top-9" />}
      </span>
      <span className="relative">
        <button type="button" className={iconBtn} onClick={() => setMenu(menu?.type === 'labels' ? null : { type: 'labels' })} aria-label="Labels" title="Labels"><Tag size={17} /></button>
        {menu?.type === 'labels' && <LabelPicker labels={labels} current={current} onApply={applyLabels} onClose={() => setMenu(null)} className="left-0 top-9" />}
      </span>
      <span className="relative">
        <button type="button" className={iconBtn} onClick={() => setMenu(menu?.type === 'more' ? null : { type: 'more' })} aria-label="More" title="More"><MoreVertical size={17} /></button>
        {menu?.type === 'more' && <Menu onClose={() => setMenu(null)} className="left-0 top-9" items={[
          { label: 'Mark as read', onClick: () => act(keys, 'read', null, { quiet: true }) },
          { label: 'Mark as unread', onClick: () => act(keys, 'unread', null, { quiet: true }) },
          { label: 'Mark as important', onClick: () => act(keys, 'important', null, { quiet: true }) },
          { label: 'Mark as not important', onClick: () => act(keys, 'unimportant', null, { quiet: true }) },
          { label: 'Add star', onClick: () => act(keys, 'star', null, { quiet: true }) },
          { label: 'Remove star', onClick: () => act(keys, 'unstar', null, { quiet: true }) },
        ]} />}
      </span>
    </div>
  );
}

function EmptyFolder({ folder, query, label }) {
  const text = query ? 'No messages matched your search' : label ? 'There are no conversations with this label.' : {
    inbox: 'Your inbox is empty', starred: 'No starred messages. Stars let you give messages a special status to make them easier to find.',
    snoozed: 'Nothing snoozed. Snooze messages to bring them back to your inbox later.', important: 'No important messages.',
    sent: 'No sent messages! Send one now?', scheduled: 'Nothing scheduled. Use the arrow next to Send to send later.',
    drafts: 'You don’t have any saved drafts.', all: 'No mail yet.', spam: 'Hooray, no spam here!',
    trash: 'No conversations in Trash.',
  }[folder] || 'Nothing here';
  return <p className="py-16 px-6 text-center text-[14px] text-slate-600 dark:text-slate-400">{text}</p>;
}

/* ---------------------------------------------------------------- thread */
function ThreadView({ threadKey, folder, labels, settings, contacts, onBack, act, onSend, toast, onPrevNext, position, onOpenDraft }) {
  const [t, setT] = useState(null);
  const [open, setOpen] = useState(new Set());
  const [reply, setReply] = useState(null);
  const [menu, setMenu] = useState(null);
  const socket = useContext(SocketContext);
  const bottomRef = useRef(null);

  const load = useCallback(async (keepOpen) => {
    const r = await api('getMailThread', { thread_key: threadKey, include_trashed: folder === 'trash' });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not open'); onBack(); return; }
    setT(r.data);
    if (!keepOpen) {
      const msgs = r.data.messages;
      const last = msgs.filter((m) => !m.is_draft).pop();
      setOpen(new Set(msgs.filter((m) => m.was_unread || m === last).map((m) => m.id)));
    }
  }, [threadKey, folder]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!socket) return undefined;
    const on = (p) => { if (p.thread_key === threadKey) load(true); };
    socket.on('mail_new', on);
    return () => socket.off('mail_new', on);
  }, [socket, threadKey, load]);

  if (!t) return <p className="flex-1 flex items-center justify-center gap-2 text-slate-500"><Loader2 size={18} className="animate-spin" /> Opening…</p>;
  const msgs = t.messages;
  const real = msgs.filter((m) => !m.is_draft);
  const last = real[real.length - 1] || msgs[msgs.length - 1];
  const threadLabels = [...new Set(msgs.flatMap((m) => m.labels))];
  const important = msgs.some((m) => m.is_important);
  const inInbox = msgs.some((m) => m.in_inbox);
  const colorOf = (n) => labels.find((l) => l.name === n)?.color || '#616061';
  const startReply = (mode, m = last) => { setReply({ ...buildCompose(mode, m, { me: settings?.address, signature: settings?.signature_html }), key: `${mode}-${m.id}-${Date.now()}` }); setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50); };
  const printThread = () => {
    const w = window.open('', '_blank'); if (!w) return;
    const e = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    w.document.write(`<!doctype html><title>${e(t.subject)}</title><style>body{font:14px Arial,sans-serif;margin:24px;color:#222}h1{font-size:20px}.m{border-top:1px solid #ccc;padding:12px 0}.h{color:#555;font-size:12px;margin-bottom:8px}</style><h1>${e(t.subject)}</h1>${real.map((m) => `<div class="m"><div class="h"><b>${e(m.from.name)}</b> &lt;${e(m.from.address)}&gt;<br>${e(new Date(m.date).toLocaleString())}<br>To: ${e(m.to.map(addrText).join(', '))}</div>${DOMPurify.sanitize(m.html)}</div>`).join('')}<script>onload=()=>{print();setTimeout(()=>close(),300)}<\/script>`);
    w.document.close();
  };
  const applyLabels = async ({ add = [], remove = [], move }) => {
    if (move) return act([threadKey], 'move_label', move);
    for (const l of add) await act([threadKey], 'label_add', l, { quiet: true });
    for (const l of remove) await act([threadKey], 'label_remove', l, { quiet: true });
    load(true);
    return undefined;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center gap-0.5 h-12 px-2 sm:px-4 shrink-0 border-b border-slate-100 dark:border-slate-800">
        <button type="button" className={iconBtn} onClick={onBack} aria-label="Back to list" title="Back (u)"><ArrowLeft size={18} /></button>
        {folder === 'trash' ? (
          <button type="button" className={iconBtn} onClick={() => act([threadKey], 'untrash')} aria-label="Restore" title="Restore"><Undo2 size={17} /></button>
        ) : folder === 'spam' ? (
          <Btn className="h-8 text-[13px] ml-1" onClick={() => act([threadKey], 'notspam')}>Not spam</Btn>
        ) : (
          <>
            <button type="button" className={iconBtn} onClick={() => act([threadKey], inInbox ? 'archive' : 'inbox')} aria-label={inInbox ? 'Archive' : 'Move to inbox'} title={inInbox ? 'Archive (e)' : 'Move to inbox'}>{inInbox ? <Archive size={17} /> : <Inbox size={17} />}</button>
            <button type="button" className={iconBtn} onClick={() => act([threadKey], 'spam')} aria-label="Report spam" title="Report spam (!)"><AlertOctagon size={17} /></button>
            <button type="button" className={iconBtn} onClick={() => act([threadKey], 'trash')} aria-label="Delete" title="Delete (#)"><Trash2 size={17} /></button>
          </>
        )}
        <span className="w-px h-5 bg-slate-300 dark:bg-slate-600 mx-1" />
        <button type="button" className={iconBtn} onClick={async () => { await act([threadKey], 'unread', null, { quiet: true }); onBack(); }} aria-label="Mark as unread" title="Mark as unread"><MailIcon size={17} /></button>
        {folder !== 'trash' && <SnoozeButton className="left-0 top-9" onSnooze={(at) => act([threadKey], 'snooze', at.toISOString())} />}
        <span className="relative">
          <button type="button" className={iconBtn} onClick={() => setMenu(menu === 'move' ? null : 'move')} aria-label="Move to" title="Move to"><Inbox size={17} /></button>
          {menu === 'move' && <LabelPicker move labels={labels} current={threadLabels} onApply={applyLabels} onClose={() => setMenu(null)} className="left-0 top-9" />}
        </span>
        <span className="relative">
          <button type="button" className={iconBtn} onClick={() => setMenu(menu === 'labels' ? null : 'labels')} aria-label="Labels" title="Labels"><Tag size={17} /></button>
          {menu === 'labels' && <LabelPicker labels={labels} current={threadLabels} onApply={applyLabels} onClose={() => setMenu(null)} className="left-0 top-9" />}
        </span>
        <span className="relative">
          <button type="button" className={iconBtn} onClick={() => setMenu(menu === 'more' ? null : 'more')} aria-label="More" title="More"><MoreVertical size={17} /></button>
          {menu === 'more' && <Menu onClose={() => setMenu(null)} className="left-0 top-9" items={[
            { label: important ? 'Mark as not important' : 'Mark as important', onClick: async () => { await act([threadKey], important ? 'unimportant' : 'important', null, { quiet: true }); load(true); } },
            { label: 'Print all', icon: Printer, onClick: printThread },
            ...(real.some((m) => m.status === 'scheduled') ? [{ label: 'Cancel scheduled send', icon: CalendarClock, onClick: () => act([threadKey], 'cancel_schedule') }] : []),
            ...(folder === 'trash' ? [{ label: 'Delete forever', icon: Trash2, danger: true, onClick: () => { if (window.confirm('Delete this conversation forever?')) act([threadKey], 'delete_forever'); } }] : []),
          ]} />}
        </span>
        <div className="flex-1" />
        {position.i >= 0 && <span className="text-[12px] text-slate-500 hidden sm:inline">{position.i + 1} of {position.n}</span>}
        <button type="button" className={iconBtn} disabled={position.i <= 0} onClick={() => onPrevNext(-1)} aria-label="Newer conversation"><ChevronLeft size={18} /></button>
        <button type="button" className={iconBtn} disabled={position.i < 0 || position.i >= position.n - 1} onClick={() => onPrevNext(1)} aria-label="Older conversation"><ChevronRight size={18} /></button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 pb-10">
        <div className="flex items-start gap-3 pt-5 pb-3 pl-0 sm:pl-14">
          <h1 className="flex-1 min-w-0 text-[22px] text-slate-900 dark:text-white break-words">
            {t.subject || '(no subject)'}
            {threadLabels.map((l) => (
              <span key={l} className="ml-2 inline-flex items-center gap-1 align-middle text-[12px] px-1.5 rounded text-white" style={{ background: colorOf(l) }}>
                {l}<button type="button" onClick={() => applyLabels({ remove: [l] })} aria-label={`Remove label ${l}`} className="cursor-pointer"><X size={11} /></button>
              </span>
            ))}
            {inInbox && folder !== 'inbox' && <span className="ml-2 align-middle text-[12px] px-1.5 rounded bg-slate-200 dark:bg-slate-700">Inbox</span>}
          </h1>
          <button type="button" className={iconBtn} onClick={printThread} aria-label="Print all" title="Print all"><Printer size={17} /></button>
        </div>

        {msgs.map((m) => (m.is_draft ? (
          <div key={m.id} className="sm:pl-14 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
            <span className="text-red-600 text-[14px] font-bold">Draft</span>
            <span className="flex-1 truncate text-[14px] text-slate-500">{m.html.replace(/<[^>]+>/g, ' ').slice(0, 120)}</span>
            <Btn className="h-8 text-[13px]" onClick={() => onOpenDraft(m.id)}>Edit</Btn>
            <Btn className="h-8 text-[13px]" onClick={async () => { await api('deleteMailDraft', { draft_id: m.id }); load(true); }}>Discard</Btn>
          </div>
        ) : (
          <MessageCard key={m.id} m={m} me={settings?.address} expanded={open.has(m.id)} toggle={() => setOpen((s) => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
            onReply={(mode) => startReply(mode, m)} onStar={async () => { await act([threadKey], m.is_starred ? 'unstar' : 'star', null, { quiet: true }); load(true); }} />
        )))}

        <div ref={bottomRef} className="sm:pl-14 pt-4">
          {reply ? (
            <Compose key={reply.key} variant="inline" init={reply} contacts={contacts} settings={settings} toast={toast}
              onSend={async (p, o) => { const r = await onSend(p, o); return r; }} onClose={(r) => { setReply(null); if (r?.sent) setTimeout(() => load(true), (settings?.undo_seconds ?? 5) * 1000 + 1200); if (r?.saved) load(true); }} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => startReply('reply')} className="h-10 px-5 rounded-full border border-slate-400 dark:border-slate-500 text-[14px] font-bold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><Reply size={17} /> Reply</button>
              {(last.to.length + (last.cc?.length || 0)) > 1 && <button type="button" onClick={() => startReply('replyAll')} className="h-10 px-5 rounded-full border border-slate-400 dark:border-slate-500 text-[14px] font-bold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><ReplyAll size={17} /> Reply all</button>}
              <button type="button" onClick={() => startReply('forward')} className="h-10 px-5 rounded-full border border-slate-400 dark:border-slate-500 text-[14px] font-bold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><Forward size={17} /> Forward</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MessageCard({ m, me, expanded, toggle, onReply, onStar }) {
  const [details, setDetails] = useState(false);
  const [menu, setMenu] = useState(false);
  const toLine = [...m.to, ...(m.cc || [])].map((a) => (a.address === me ? 'me' : (a.name || a.address).split(' ')[0])).join(', ');
  if (!expanded) {
    return (
      <button type="button" onClick={toggle} className="w-full flex items-center gap-3 py-3 border-b border-slate-100 dark:border-slate-800 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03] rounded">
        <Avatar name={m.from.name || m.from.address} size="md" />
        <span className="w-[160px] shrink-0 truncate text-[14px] font-bold">{m.mine ? 'me' : m.from.name || m.from.address}</span>
        <span className="flex-1 min-w-0 truncate text-[14px] text-slate-500">{(m.html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').slice(0, 160)}</span>
        <span className="shrink-0 text-[12px] text-slate-500">{listDate(m.date)}</span>
      </button>
    );
  }
  return (
    <article className="py-3 border-b border-slate-100 dark:border-slate-800">
      <header className="flex items-start gap-3">
        <button type="button" onClick={toggle} className="shrink-0 cursor-pointer" aria-label="Collapse"><Avatar name={m.from.name || m.from.address} size="md" /></button>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-[14px] font-black text-slate-900 dark:text-white">{m.from.name || m.from.address}</span>
            <span className="text-[12px] text-slate-500">&lt;{m.from.address}&gt;</span>
            {m.is_external && <span className="text-[11px] px-1 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200">outside GBT</span>}
          </div>
          <button type="button" onClick={() => setDetails((d) => !d)} className="text-[12px] text-slate-500 inline-flex items-center gap-0.5 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200">
            to {toLine || '(no recipients)'}{m.bcc?.length ? `, bcc: ${m.bcc.map((a) => a.name || a.address).join(', ')}` : ''} <ChevronDown size={12} />
          </button>
          {details && (
            <table className="mt-1 text-[12px] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded p-2 block w-fit">
              <tbody>
                <tr><td className="pr-3 text-right align-top">from:</td><td>{addrText(m.from)}</td></tr>
                <tr><td className="pr-3 text-right align-top">to:</td><td>{m.to.map(addrText).join(', ')}</td></tr>
                {m.cc?.length > 0 && <tr><td className="pr-3 text-right align-top">cc:</td><td>{m.cc.map(addrText).join(', ')}</td></tr>}
                {m.bcc?.length > 0 && <tr><td className="pr-3 text-right align-top">bcc:</td><td>{m.bcc.map(addrText).join(', ')}</td></tr>}
                <tr><td className="pr-3 text-right align-top">date:</td><td>{new Date(m.date).toLocaleString()}</td></tr>
                <tr><td className="pr-3 text-right align-top">subject:</td><td>{m.subject}</td></tr>
              </tbody>
            </table>
          )}
        </div>
        <span className="shrink-0 text-[12px] text-slate-500 hidden sm:inline whitespace-nowrap pt-0.5">{longDate(m.date)}</span>
        <button type="button" className={iconBtn} onClick={onStar} aria-label={m.is_starred ? 'Unstar' : 'Star'}><Star size={17} className={m.is_starred ? 'fill-[#f4b400] text-[#f4b400]' : ''} /></button>
        <button type="button" className={iconBtn} onClick={() => onReply('reply')} aria-label="Reply" title="Reply"><Reply size={17} /></button>
        <span className="relative">
          <button type="button" className={iconBtn} onClick={() => setMenu((x) => !x)} aria-label="More options"><MoreVertical size={17} /></button>
          {menu && <Menu onClose={() => setMenu(false)} className="right-0 top-9" items={[
            { label: 'Reply', icon: Reply, onClick: () => onReply('reply') },
            { label: 'Reply all', icon: ReplyAll, onClick: () => onReply('replyAll') },
            { label: 'Forward', icon: Forward, onClick: () => onReply('forward') },
          ]} />}
        </span>
      </header>
      {m.status === 'scheduled' && <p className="mt-2 ml-[52px] text-[13px] px-2 py-1 rounded bg-[#e8f0fe] dark:bg-[#1d3a5c] inline-flex items-center gap-1.5"><CalendarClock size={14} /> Scheduled for {new Date(m.scheduled_at).toLocaleString()}</p>}
      {m.status === 'failed' && <p className="mt-2 ml-[52px] text-[13px] px-2 py-1 rounded bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 inline-flex items-center gap-1.5"><AlertTriangle size={14} /> Delivered to GBT colleagues, but not to outside addresses: {m.send_error}</p>}
      {m.is_spam && <p className="mt-2 ml-[52px] text-[13px] px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/40 inline-flex items-center gap-1.5"><Info size={14} /> This message is in Spam. Be careful with links and attachments.</p>}
      <div className="mt-3 sm:ml-[52px]"><MailBody html={m.html} /></div>
      {m.attachments?.length > 0 && (
        <div className="mt-4 sm:ml-[52px]">
          <p className="text-[13px] font-bold text-slate-600 dark:text-slate-400 mb-2">{m.attachments.length} attachment{m.attachments.length > 1 ? 's' : ''}</p>
          <ul className="flex flex-wrap gap-3">
            {m.attachments.map((a) => {
              const img = /\.(png|jpe?g|gif|webp)$/i.test(a.url);
              return (
                <li key={a.url} className="w-[180px] rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden group">
                  <a href={fileUrl(a.url)} target="_blank" rel="noreferrer" className="block h-[100px] bg-slate-50 dark:bg-white/5 flex items-center justify-center">
                    {img ? <img src={fileUrl(a.url)} alt="" className="w-full h-full object-cover" /> : <FileText size={34} className="text-slate-400" />}
                  </a>
                  <div className="flex items-center gap-1 px-2 py-1.5">
                    <span className="flex-1 min-w-0"><span className="block text-[13px] font-bold truncate" title={a.name}>{a.name}</span><span className="block text-[11px] text-slate-500">{a.size}</span></span>
                    <a href={fileUrl(a.url)} target="_blank" rel="noreferrer" className={iconBtn} aria-label={`Open ${a.name}`}><ExternalLink size={14} /></a>
                    <a href={fileUrl(a.url)} download={a.name} className={iconBtn} aria-label={`Download ${a.name}`}><Download size={14} /></a>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </article>
  );
}

/** Mail HTML shown in a sandboxed frame: no scripts run, outside styles can't leak into the app. */
function MailBody({ html }) {
  const ref = useRef(null);
  const [h, setH] = useState(60);
  const [showQuote, setShowQuote] = useState(false);
  const dark = document.documentElement.classList.contains('dark');
  const clean = useMemo(() => {
    const safe = DOMPurify.sanitize(html || '', { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed'], ADD_ATTR: ['target'] });
    const doc = new DOMParser().parseFromString(`<div>${safe}</div>`, 'text/html');
    doc.querySelectorAll('a').forEach((a) => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
    const q = doc.querySelector('.gmail_quote');
    const hasQuote = !!q;
    if (q && !showQuote) q.remove();
    return { html: doc.body.firstChild.innerHTML, hasQuote };
  }, [html, showQuote]);
  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>
    html,body{margin:0;padding:0;font:14px/1.5 Lato,Arial,sans-serif;color:${dark ? '#e8eaed' : '#222'};background:transparent;overflow-wrap:anywhere}
    img{max-width:100%;height:auto} a{color:${dark ? '#8ab4f8' : '#1155cc'}} p{margin:0 0 0} blockquote{margin:6px 0 6px 6px;padding-left:10px;border-left:2px solid #ccc;color:${dark ? '#bbb' : '#555'}}
    table{max-width:100%} pre{white-space:pre-wrap} ul,ol{padding-left:24px}
  </style></head><body>${clean.html}</body></html>`;
  const fit = () => { const d = ref.current?.contentDocument; if (d?.body) setH(Math.max(40, d.documentElement.scrollHeight + 4)); };
  return (
    <div>
      <iframe ref={ref} title="Message" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={srcDoc} onLoad={() => { fit(); setTimeout(fit, 300); setTimeout(fit, 1500); }}
        className="w-full border-0 block" style={{ height: h }} />
      {clean.hasQuote && (
        <button type="button" onClick={() => setShowQuote((s) => !s)} aria-label={showQuote ? 'Hide quoted text' : 'Show trimmed content'} title={showQuote ? 'Hide quoted text' : 'Show trimmed content'}
          className="mt-1 h-5 px-2 rounded bg-slate-200 dark:bg-slate-700 text-[14px] leading-none text-slate-700 dark:text-slate-200 cursor-pointer">•••</button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- dialogs */
function AdvancedSearch({ onSearch, onClose, labels }) {
  const [f, setF] = useState({ from: '', to: '', subject: '', has: '', not: '', attach: false, unread: false, label: '', after: '', before: '' });
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    setTimeout(() => document.addEventListener('mousedown', down), 0);
    return () => document.removeEventListener('mousedown', down);
  }, [onClose]);
  const qv = (k, v) => (v ? `${k}:${/\s/.test(v) ? `"${v}"` : v}` : '');
  const build = () => [qv('from', f.from), qv('to', f.to), qv('subject', f.subject), f.has, f.attach ? 'has:attachment' : '', f.unread ? 'is:unread' : '', qv('label', f.label), qv('after', f.after), qv('before', f.before)].filter(Boolean).join(' ');
  const row = (label, k, type = 'text') => (
    <label className="flex items-center gap-3 mb-2"><span className="w-24 text-[13px] text-slate-600 dark:text-slate-400">{label}</span>
      <input type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="flex-1 h-8 px-2 border-b border-slate-300 dark:border-slate-600 bg-transparent outline-none text-[14px] focus:border-[#1264a3]" /></label>
  );
  return (
    <div ref={ref} className="absolute z-[650] left-0 right-0 top-14 rounded-xl bg-white dark:bg-[#222529] shadow-2xl border border-slate-200 dark:border-slate-700 p-5">
      {row('From', 'from')}{row('To', 'to')}{row('Subject', 'subject')}{row('Has the words', 'has')}
      <div className="flex gap-3">{row('After', 'after', 'date')}{row('Before', 'before', 'date')}</div>
      <label className="flex items-center gap-3 mb-2"><span className="w-24 text-[13px] text-slate-600 dark:text-slate-400">Label</span>
        <select value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} className="flex-1 h-8 bg-transparent border-b border-slate-300 dark:border-slate-600 text-[14px]">
          <option value="">Any</option>{labels.map((l) => <option key={l.name} value={l.name}>{l.name}</option>)}
        </select></label>
      <div className="flex gap-5 my-3 text-[14px]">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.attach} onChange={(e) => setF({ ...f, attach: e.target.checked })} /> Has attachment</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.unread} onChange={(e) => setF({ ...f, unread: e.target.checked })} /> Unread only</label>
      </div>
      <div className="flex justify-end gap-2"><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={() => onSearch(build())}><Search size={15} /> Search</Btn></div>
    </div>
  );
}

function LabelDialog({ init, onClose, onSaved, toast }) {
  const [name, setName] = useState(init.name || '');
  const [color, setColor] = useState(init.color || LABEL_COLORS[0]);
  const save = async () => {
    const r = await api('saveMailLabel', { name, color, old_name: init.old });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    onSaved();
  };
  return (
    <Modal title={init.old ? 'Edit label' : 'New label'} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={save} disabled={!name.trim()}>{init.old ? 'Save' : 'Create'}</Btn></>}>
      <label className="block text-[13px] font-bold mb-1">Label name</label>
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && save()} className="w-full h-10 px-3 mb-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1a1d21]" />
      <p className="text-[13px] font-bold mb-1">Color</p>
      <div className="flex gap-2">{LABEL_COLORS.map((c) => <button key={c} type="button" onClick={() => setColor(c)} aria-label={c} className={cx('w-7 h-7 rounded-full cursor-pointer', color === c && 'ring-2 ring-offset-2 ring-[#1264a3]')} style={{ background: c }}>{color === c && <Check size={14} className="mx-auto text-white" />}</button>)}</div>
    </Modal>
  );
}

function SettingsDialog({ settings, onClose, onSaved, toast }) {
  const [undo, setUndo] = useState(settings.undo_seconds ?? 5);
  const [vac, setVac] = useState(!!settings.vacation_on);
  const [vacSubject, setVacSubject] = useState(settings.vacation_subject || '');
  const sigRef = useRef(null);
  const vacRef = useRef(null);
  const save = async () => {
    const data = { undo_seconds: undo, signature_html: sigRef.current?.innerHTML || '', vacation_on: vac, vacation_subject: vacSubject, vacation_html: vacRef.current?.innerHTML || '' };
    const r = await api('saveMailSettings', data);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success('Settings saved');
    onSaved(r.data);
  };
  return (
    <Modal wide title="Mail settings" onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary onClick={save}>Save changes</Btn></>}>
      <section className="mb-5">
        <h3 className="text-[14px] font-black mb-1">Your address</h3>
        <p className="text-[14px]">{settings.name} &lt;{settings.address}&gt;</p>
        <p className="text-[13px] text-slate-500 mt-1">
          {settings.can_send_outside ? 'You can send to outside addresses.' : 'Sending to outside addresses isn’t set up on the server yet.'}{' '}
          {settings.can_receive_outside ? 'Mail from outside arrives here.' : 'Mail from outside can’t arrive yet.'}
          {(!settings.can_send_outside || !settings.can_receive_outside) && ' Mail between GBT colleagues works now.'}
        </p>
      </section>
      <section className="mb-5">
        <h3 className="text-[14px] font-black mb-1">Undo send</h3>
        <label className="text-[14px] flex items-center gap-2">Send cancellation period:
          <select value={undo} onChange={(e) => setUndo(Number(e.target.value))} className="h-8 px-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1a1d21]">
            {[0, 5, 10, 20, 30].map((s) => <option key={s} value={s}>{s ? `${s} seconds` : 'Off'}</option>)}
          </select></label>
      </section>
      <section className="mb-5">
        <h3 className="text-[14px] font-black mb-1">Signature</h3>
        <p className="text-[13px] text-slate-500 mb-1">Added to the end of new messages and replies.</p>
        <div className="rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden flex flex-col min-h-[140px]">
          <MailEditor initialHtml={settings.signature_html || `<p>${settings.name}</p><p>GeniusBridgeTech</p>`} editorRef={sigRef} minHeight={90} />
        </div>
      </section>
      <section>
        <h3 className="text-[14px] font-black mb-1">Out of office reply</h3>
        <label className="flex items-center gap-2 text-[14px] mb-2"><input type="checkbox" checked={vac} onChange={(e) => setVac(e.target.checked)} /> Reply automatically while I’m away</label>
        {vac && (
          <>
            <input value={vacSubject} onChange={(e) => setVacSubject(e.target.value)} placeholder="Subject (for example: Out of office)" className="w-full h-9 px-3 mb-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#1a1d21] text-[14px]" />
            <div className="rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden flex flex-col min-h-[140px]">
              <MailEditor initialHtml={settings.vacation_html || '<p>Thanks for your message. I’m away at the moment and will reply when I’m back.</p>'} editorRef={vacRef} minHeight={90} />
            </div>
            <p className="text-[12px] text-slate-500 mt-1">Each person gets this reply at most once every 4 days.</p>
          </>
        )}
      </section>
    </Modal>
  );
}
