import { FestivalCardDecor } from '../../../Utils/Festival/Festival';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Inbox, Star, Clock, Send, FileText, Mail as MailIcon, AlertOctagon, Trash2, Tag, Plus, Pencil, Search, SlidersHorizontal, Settings, RefreshCw,
  Archive, MailOpen, ChevronLeft, ChevronRight, ArrowLeft, Reply, ReplyAll, Forward, MoreVertical, Printer, Paperclip, Download, X, Loader2,
  Menu as MenuIcon, CalendarClock, CheckCheck, Eye, BookmarkCheck, Bookmark, Undo2, Check, ChevronDown, Square, CheckSquare, MinusSquare, Info, ExternalLink, AlertTriangle, AtSign, Users, UserRound, UserPlus, ShieldOff, Ban, Lock, MailX, SendHorizontal, PenLine, ImagePlus,
} from 'lucide-react';
import DOMPurify from 'dompurify';
import SocketContext from '../../../context/SocketContext';
import { useToast } from '../../../context/ToastContext';
import { api as baseApi, fileUrl, uploadFile, cx, iconBtn, Menu, Modal, Btn } from '../officeCommon';
import { api, getMailAs, setMailAs, boxOfThread } from './mailAs';
import MailLogo from './MailLogo';
import Avatar from '../../GBTConnect/chat/Avatar';
import Compose, { buildCompose, MailEditor, addrText, signatureFor } from './Compose';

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
const LABEL_COLORS = ['#e11d48', '#e8912d', '#f59e0b', '#12a150', '#0891b2', '#2563c9', '#7c3aed', '#db2777', '#616061'];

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
  // computer: the folder list folds down to icons (the ☰ button), and stays that way next time
  const [slim, setSlimState] = useState(() => { try { return localStorage.getItem('mailNavSlim') === '1'; } catch { return false; } });
  const setSlim = (v) => { setSlimState(v); try { localStorage.setItem('mailNavSlim', v ? '1' : '0'); } catch { /* private mode */ } };
  const thin = slim && !navOpen;   // the phone's slide-in list is always full
  const [advanced, setAdvanced] = useState(false);
  const [labelDlg, setLabelDlg] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  // Admin: the address this screen works in ('' = my own) and the pop-up that picks or makes one
  const [box, setBox] = useState(getMailAs());
  const [boxDlg, setBoxDlg] = useState(false);
  const [boxTick, setBoxTick] = useState(0);
  const searchRef = useRef(null);

  const go = (f, t) => navigate(`/Mail/${encodeURIComponent(f)}${t ? `/${t}` : ''}`);

  const loadCounts = useCallback(async () => {
    const r = await api('getMailCounts', {});
    // the bell in the top bar counts my own mail only
    if (r?.error === 'False') { setCounts(r.data); if (!box) window.dispatchEvent(new CustomEvent('gbt_mail_unread', { detail: r.data.inbox })); }
  }, [box]);
  const load = useCallback(async (quiet) => {
    if (!quiet) setData(null);
    const r = await api('getMailbox', { folder: isLabel ? 'inbox' : folder, label: labelName, q: query, page });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load mail'); setData({ threads: [], total: 0, page: 0, page_size: 50 }); return; }
    setData(r.data);
  }, [folder, isLabel, labelName, query, page, toast, box]);

  useEffect(() => { load(); setSelected(new Set()); setFocusIdx(0); }, [load]);
  useEffect(() => { setPage(0); }, [folder, query]);
  useEffect(() => {
    loadCounts();
    api('getMailSettings', {}).then((r) => {
      if (r?.error === 'False') setSettings(r.data);
      else if (getMailAs()) { setMailAs(''); setBox(''); }   // that address is gone or was taken back from me: back to my own
    });
    api('getMailContacts', {}).then((r) => setContacts(r?.data || []));
  }, [loadCounts, box, boxTick]);
  // an address was given to me or taken back: the picker appears / disappears at once
  useEffect(() => {
    if (!socket) return undefined;
    const on = () => setBoxTick((n) => n + 1);
    socket.on('mail_addresses_changed', on);
    return () => socket.off('mail_addresses_changed', on);
  }, [socket]);
  useEffect(() => {
    const on = () => setSettingsOpen(true);
    window.addEventListener('gbt_mail_settings', on);
    return () => window.removeEventListener('gbt_mail_settings', on);
  }, []);
  // opened from a new-mail alert: go to the mailbox that conversation came to
  useEffect(() => {
    const want = openKey ? boxOfThread(openKey) : undefined;
    if (want !== undefined && want !== getMailAs()) { setMailAs(want); setBox(want); }
  }, [openKey]);
  const switchBox = (address) => {
    const next = address || '';
    setMailAs(next); setBox(next); setBoxDlg(false); setCompose(null); setSelected(new Set()); setQuery(''); setQ('');
    navigate('/Mail/inbox');
  };
  useEffect(() => {
    if (!socket) return undefined;
    let t;
    const refresh = () => { clearTimeout(t); t = setTimeout(() => { loadCounts(); if (!openKey) load(true); }, 400); };
    const onNew = refresh;   // the pop-up for new mail is shown by MailAlerts on every screen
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
  const newCompose = (init = {}) => { const sig = signatureFor(settings, 'new'); setCompose({ ...buildCompose('new', null, { signature: sig?.html }), signature_id: sig?.id || '', ...init }); };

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
        <button type="button" className={cx(iconBtn, 'w-10 h-10 hidden md:inline-flex shrink-0')} onClick={() => setSlim(!slim)}
          aria-label={slim ? 'Open the folder list' : 'Hide the folder list'} aria-expanded={!slim} title={slim ? 'Open the folder list' : 'Hide the folder list'}><MenuIcon size={20} /></button>
        <span className="hidden md:flex items-center gap-2 w-[166px] shrink-0">
          <MailLogo size={38} className="shrink-0" />
          <span className="text-[20px] font-black text-slate-800 dark:text-white leading-none"><span className="text-brand-800 dark:text-brand-200">GBT</span> Mail</span>
        </span>
        <form className="relative flex-1 max-w-[720px]" onSubmit={(e) => { e.preventDefault(); doSearch(q); }} role="search">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search mail" aria-label="Search mail"
            className="w-full h-12 pl-12 pr-24 rounded-full bg-[#e9eef6] dark:bg-[#2a2d31] focus:bg-white dark:focus:bg-[#1e1c26] focus:shadow-md outline-none text-[15px] text-slate-900 dark:text-white" />
          {q && <button type="button" onClick={() => { setQ(''); doSearch(''); }} className={cx(iconBtn, 'absolute right-12 top-1/2 -translate-y-1/2')} aria-label="Clear search"><X size={17} /></button>}
          <button type="button" onClick={() => setAdvanced((a) => !a)} className={cx(iconBtn, 'absolute right-3 top-1/2 -translate-y-1/2')} aria-label="Search options" title="Search options"><SlidersHorizontal size={17} /></button>
          {advanced && <AdvancedSearch labels={counts.labels} onClose={() => setAdvanced(false)} onSearch={(s) => { setQ(s); doSearch(s); setAdvanced(false); }} />}
        </form>
        <div className="hidden md:block flex-1" />
        {settings && (settings.can_switch_address || box) && (
          <button type="button" onClick={() => setBoxDlg(true)} aria-haspopup="dialog" title="Choose the mail address to work in"
            className={cx('h-10 max-w-[300px] pl-2 pr-2.5 rounded-full inline-flex items-center gap-2 text-[13.5px] font-bold cursor-pointer whitespace-nowrap shrink-0',
              box ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-100' : 'bg-[#e9eef6] dark:bg-[#2a2d31] text-slate-800 dark:text-slate-100 hover:bg-[#dde4ee]')}>
            <span className={cx('w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0', box ? 'bg-amber-600' : 'bg-brand-800')}><AtSign size={15} /></span>
            <span className="hidden sm:block truncate">{settings.address}</span>
            <ChevronDown size={16} className="shrink-0" />
          </button>
        )}
        <button type="button" className={cx(iconBtn, 'w-10 h-10')} onClick={() => setSettingsOpen(true)} aria-label="Mail settings" title="Settings"><Settings size={20} /></button>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* Left: compose + folders */}
        {navOpen && <div className="fixed inset-0 z-[600] bg-black/40 md:hidden" onClick={() => setNavOpen(false)} />}
        <nav aria-label="Mail folders"
          className={cx(thin ? 'w-[72px]' : 'w-[256px]', 'shrink-0 flex flex-col pb-4 overflow-y-auto overflow-x-hidden bg-[#f6f8fc] dark:bg-[#16181b] transition-[width] duration-200',
            navOpen ? 'fixed inset-y-0 left-0 z-[610] shadow-2xl pt-3' : 'hidden md:flex')}>
          <button type="button" onClick={() => { setNavOpen(false); newCompose(); }} aria-label="Compose" title={thin ? 'Compose' : undefined}
            className={cx('ml-2 mb-4 h-14 rounded-2xl bg-[#c2e7ff] dark:bg-[#2563c9] hover:shadow-md text-[#001d35] dark:text-white font-bold text-[15px] inline-flex items-center gap-3 cursor-pointer shrink-0 whitespace-nowrap',
              thin ? 'w-14 justify-center px-0' : 'w-[142px] px-5')}>
            <Pencil size={20} />{!thin && ' Compose'}
          </button>
          <ul>
            {FOLDERS.map((f) => {
              const n = f.count ? counts[f.count] : 0;
              const on = folder === f.id;
              return (
                <li key={f.id}>
                  <button type="button" onClick={() => { setNavOpen(false); setQuery(''); setQ(''); go(f.id); }} aria-current={on ? 'page' : undefined}
                    aria-label={thin ? `${f.label}${n > 0 ? `, ${n}` : ''}` : undefined} title={thin ? f.label : undefined}
                    className={cx('relative h-8 flex items-center gap-4 text-[14px] cursor-pointer', thin ? 'w-12 ml-3 justify-center rounded-full' : 'w-[calc(100%-8px)] pl-6 pr-4 rounded-r-full',
                      on ? 'bg-[#d3e3fd] dark:bg-[#1d3a5c] font-bold text-[#001d35] dark:text-white' : 'text-slate-700 dark:text-slate-300 hover:bg-[#e9eef6] dark:hover:bg-white/5',
                      n && !f.muted && !on ? 'font-bold' : '')}>
                    <f.icon size={18} className="shrink-0" />
                    {!thin && <span className="flex-1 text-left truncate">{f.label}</span>}
                    {n > 0 && (thin
                      ? <span className="absolute top-0 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-brand-800 text-white text-[10px] leading-4 text-center">{n > 99 ? '99+' : n}</span>
                      : <span className="text-[12px]">{n}</span>)}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className={cx('flex items-center mt-4 mb-1', thin ? 'justify-center' : 'pl-6 pr-2')}>
            {!thin && <h3 className="flex-1 text-[15px] font-bold text-slate-700 dark:text-slate-200">Labels</h3>}
            <button type="button" className={iconBtn} onClick={() => setLabelDlg({})} aria-label="Create new label" title="Create new label"><Plus size={18} /></button>
          </div>
          <ul>
            {(counts.labels || []).map((l) => {
              const on = labelName === l.name;
              return (
                <li key={l.name} className="relative group">
                  <button type="button" onClick={() => { setNavOpen(false); setQuery(''); setQ(''); go(`label:${l.name}`); }}
                    aria-label={thin ? l.name : undefined} title={thin ? l.name : undefined}
                    className={cx('h-8 flex items-center gap-4 text-[14px] cursor-pointer', thin ? 'w-12 ml-3 justify-center rounded-full' : 'w-[calc(100%-8px)] pl-6 pr-10 rounded-r-full',
                      on ? 'bg-[#d3e3fd] dark:bg-[#1d3a5c] font-bold' : 'text-slate-700 dark:text-slate-300 hover:bg-[#e9eef6] dark:hover:bg-white/5', l.unread && !on ? 'font-bold' : '')}>
                    <Tag size={17} style={{ color: l.color || '#616061', fill: l.color || 'transparent' }} className="shrink-0" />
                    {!thin && <span className="flex-1 text-left truncate">{l.name}</span>}
                    {!thin && l.unread > 0 && <span className="text-[12px]">{l.unread}</span>}
                  </button>
                  {!thin && <button type="button" onClick={() => setMenu({ type: 'label', name: l.name, color: l.color })} aria-label={`${l.name} options`}
                    className={cx(iconBtn, 'absolute right-3 top-0 opacity-0 group-hover:opacity-100 focus:opacity-100')}><MoreVertical size={15} /></button>}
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
          {settings && !thin && (
            <p className="mt-auto pt-6 px-6 text-[12px] text-slate-500 break-all">
              {box ? 'Working in' : 'Your address'}<br /><b className="text-slate-700 dark:text-slate-300">{settings.address}</b>
              {!settings.can_send_outside && <span className="block mt-1">Mail to and from outside addresses isn’t set up yet; mail between GBT colleagues works.</span>}
            </p>
          )}
        </nav>

        {/* Main panel */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-white dark:bg-[#16151c] md:rounded-2xl md:mr-3 md:mb-3 overflow-hidden">
          {settings && controlText(settings.controls) && (
            <div role="status" className="flex items-center gap-2 px-4 py-2 bg-rose-50 dark:bg-rose-500/10 border-b border-rose-200 dark:border-rose-500/30 text-[13.5px] font-bold text-rose-800 dark:text-rose-100 shrink-0">
              <ShieldOff size={16} className="shrink-0" />
              <span className="flex-1 min-w-0">{settings.address}: {controlText(settings.controls)}.{settings.kept_out ? ' Ask your Admin to switch it back on.' : ''}</span>
              {settings.kept_out && box && <button type="button" onClick={() => switchBox('')} className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-bold whitespace-nowrap cursor-pointer shrink-0">Back to my mail</button>}
            </div>
          )}
          {box && settings?.acting && (
            <div role="status" className="flex items-center gap-2 px-4 py-2 bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/30 text-[13.5px] text-amber-900 dark:text-amber-100 shrink-0">
              <AtSign size={16} className="shrink-0" />
              <span className="flex-1 min-w-0 truncate">You are working in <b>{settings.address}</b>{settings.acting === 'person' ? ` (${settings.name}'s mail)` : ''}. Mail you send goes out from this address.</span>
              <button type="button" onClick={() => switchBox('')} className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[13px] font-bold whitespace-nowrap cursor-pointer shrink-0">Back to my mail</button>
            </div>
          )}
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
              {query && <div className="px-4 py-2 text-[13px] text-slate-600 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">Results for <b>{query}</b> <button type="button" onClick={() => { setQ(''); doSearch(''); }} className="ml-2 text-[#2563c9] dark:text-[#0891b2] hover:underline cursor-pointer">Clear</button></div>}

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
          className="md:hidden fixed right-4 bottom-[84px] z-[500] h-14 px-5 rounded-2xl bg-[#c2e7ff] dark:bg-[#2563c9] text-[#001d35] dark:text-white font-bold shadow-lg inline-flex items-center gap-2 cursor-pointer">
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
      {boxDlg && <AddressDialog current={box} onPick={switchBox} onClose={() => setBoxDlg(false)} toast={toast} />}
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
        selected ? 'bg-[#c2dbff] dark:bg-[#1d3a5c]' : t.unread ? 'bg-white dark:bg-[#16151c]' : 'bg-[#f2f6fc] dark:bg-[#1e2125]', focused && 'shadow-[inset_3px_0_0_#2563c9]')}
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
          {t.scheduled_at && <span className="shrink-0 inline-flex items-center gap-1 text-[12px] px-1.5 rounded bg-[#e8f0fe] dark:bg-[#1d3a5c] text-[#2563c9] dark:text-white"><CalendarClock size={12} /> {new Date(t.scheduled_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
          {t.failed && <span className="shrink-0 inline-flex items-center gap-1 text-[12px] px-1.5 rounded bg-red-50 dark:bg-red-950/40 text-red-700"><AlertTriangle size={12} /> Not delivered outside</span>}
          {folder === 'sent' && !t.failed && !t.scheduled_at && <Ticks status={t.sent_status} opens={t.opens} />}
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
          <input type="datetime-local" value={pick} onChange={(e) => setPick(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]" />
        </Modal>
      )}
    </span>
  );
}

function LabelPicker({ labels, current, onApply, onClose, className, move }) {
  const [chk, setChk] = useState(() => new Set(current));
  const [f, setF] = useState('');
  return (
    <div className={cx('absolute z-[900] w-64 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700 py-2', className)} onMouseDown={(e) => e.stopPropagation()}>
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
    // someone opened a mail I sent in this conversation: refresh the read receipts
    const opened = (p) => { if (p.thread_key === threadKey && mineRef.current) load(true); };
    socket.on('mail_opened', opened);
    return () => { socket.off('mail_new', on); socket.off('mail_opened', opened); };
  }, [socket, threadKey, load]);
  const mineRef = useRef(false);
  mineRef.current = !!t?.messages?.some((m) => m.mine && m.opens);
  // while this mail is on screen, tell the sender how long it was read (every 15 s, only while the window is in front)
  const openIds = (t?.messages || []).map((m) => m.open_id).filter(Boolean).join(',');
  useEffect(() => {
    if (!openIds) return undefined;
    const ids = openIds.split(',');
    const tick = setInterval(() => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
      ids.forEach((id) => api('mailReadPing', { open_id: Number(id), seconds: 15 }));
    }, 15000);
    return () => clearInterval(tick);
  }, [openIds]);

  if (!t) return <p className="flex-1 flex items-center justify-center gap-2 text-slate-500"><Loader2 size={18} className="animate-spin" /> Opening…</p>;
  const msgs = t.messages;
  const real = msgs.filter((m) => !m.is_draft);
  const last = real[real.length - 1] || msgs[msgs.length - 1];
  const threadLabels = [...new Set(msgs.flatMap((m) => m.labels))];
  const important = msgs.some((m) => m.is_important);
  const inInbox = msgs.some((m) => m.in_inbox);
  const colorOf = (n) => labels.find((l) => l.name === n)?.color || '#616061';
  const startReply = (mode, m = last) => { const sig = signatureFor(settings, 'reply'); setReply({ ...buildCompose(mode, m, { me: settings?.address, signature: sig?.html, beforeQuote: settings?.sig_before_quote !== false }), signature_id: sig?.id || '', key: `${mode}-${m.id}-${Date.now()}` }); setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50); };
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

/** Sender's view: was this mail opened, by whom, when, how long after sending, and how long it was read. */
const dur = (sec) => {
  const v = Math.max(0, Math.round(sec));
  if (v < 60) return `${v}s`;
  const mm = Math.floor(v / 60);
  if (mm < 60) return `${mm}m${v % 60 ? ` ${v % 60}s` : ''}`;
  const h = Math.floor(mm / 60);
  if (h < 48) return `${h}h${mm % 60 ? ` ${mm % 60}m` : ''}`;
  return `${Math.floor(h / 24)} days`;
};
/** WhatsApp-style ticks: 1 grey = sent, 2 grey = delivered to them, 2 blue = they read it. */
function Ticks({ status, opens }) {
  if (opens > 0) return <span className="shrink-0 inline-flex text-sky-500" title={`Read${opens > 1 ? ` (opened ${opens} times)` : ''}`} aria-label="Read"><CheckCheck size={16} strokeWidth={2.5} /></span>;
  if (status === 'sent') return <span className="shrink-0 inline-flex text-slate-400" title="Delivered, not read yet" aria-label="Delivered"><CheckCheck size={16} strokeWidth={2.5} /></span>;
  return <span className="shrink-0 inline-flex text-slate-400" title="Sent" aria-label="Sent"><Check size={16} strokeWidth={2.5} /></span>;
}
function ReadReceipt({ m }) {
  const [show, setShow] = useState(false);
  const opens = m.opens || [];
  const sentAt = +new Date(m.date);
  const when = (d) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  if (!opens.length) {
    return <p className="mt-2 sm:ml-[52px] text-[12.5px] text-slate-500 inline-flex items-center gap-1.5"><Ticks status={m.status} opens={0} /> {m.status === 'sent' ? 'Delivered · not read yet' : 'Sending…'}</p>;
  }
  const first = opens[0];
  const readers = new Map();
  opens.forEach((o) => {
    const k = o.reader || o.ip || 'outside';
    const r = readers.get(k) || { name: o.name || o.reader || 'Outside reader', reader: o.reader, kind: o.kind, count: 0, first: o.at, last: o.at, seconds: 0 };
    r.count += 1; r.last = o.at; r.seconds += o.seconds || 0;
    readers.set(k, r);
  });
  const total = opens.reduce((n, o) => n + (o.seconds || 0), 0);
  return (
    <div className="mt-2 sm:ml-[52px]">
      <button type="button" onClick={() => setShow((x) => !x)} aria-expanded={show}
        className="text-[12.5px] font-bold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/30 cursor-pointer hover:bg-sky-100 dark:hover:bg-sky-900/40">
        <Ticks status="sent" opens={1} /> Read · opened {opens.length === 1 ? 'once' : `${opens.length} times`} · first {dur((+new Date(first.at) - sentAt) / 1000)} after sending{total > 0 ? ` · read for ${dur(total)}` : ''}
        <ChevronDown size={13} className={show ? 'rotate-180' : ''} />
      </button>
      {show && (
        <div className="mt-2 max-w-[640px] rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-[12.5px]">
          <div className="px-3 py-2 bg-slate-50 dark:bg-white/5 font-bold text-slate-700 dark:text-slate-200">By person</div>
          {[...readers.values()].map((r, i) => (
            <div key={i} className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-x-4 gap-y-0.5">
              <span className="font-bold text-slate-800 dark:text-slate-100">{r.name}</span>
              <span className="text-slate-500">opened {r.count === 1 ? 'once' : `${r.count} times`}</span>
              <span className="text-slate-500">first {when(r.first)} ({dur((+new Date(r.first) - sentAt) / 1000)} after sending)</span>
              {r.count > 1 && <span className="text-slate-500">last {when(r.last)}</span>}
              {r.kind === 'app' ? <span className="text-slate-500">read for {dur(r.seconds)}</span> : <span className="text-slate-400">outside mail app</span>}
            </div>
          ))}
          <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5 font-bold text-slate-700 dark:text-slate-200">Every open</div>
          {opens.slice().reverse().map((o, i) => (
            <div key={i} className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3">
              <Eye size={13} className="text-slate-400 shrink-0" />
              <span className="w-[130px] shrink-0 whitespace-nowrap text-slate-700 dark:text-slate-200">{when(o.at)}</span>
              <span className="flex-1 min-w-0 truncate text-slate-600 dark:text-slate-300">{o.name || o.reader || 'Outside reader'}</span>
              <span className="shrink-0 text-slate-500 whitespace-nowrap">{o.kind === 'app' ? (o.seconds ? `read ${dur(o.seconds)}` : 'just a look') : 'outside'}</span>
            </div>
          ))}
          {opens.some((o) => o.kind !== 'app') && <p className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 text-[11.5px] text-slate-400">Outside opens come from a hidden image. Some mail apps block images (then an open is not seen) or load them by themselves (then an open may show early). Reading time is only known for GBT Mail.</p>}
        </div>
      )}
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
            {m.is_external && <span className="text-[11px] px-1 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200">external</span>}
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
      {m.mine && m.opens && m.status !== 'scheduled' && <ReadReceipt m={m} />}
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
      <input type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="flex-1 h-8 px-2 border-b border-slate-300 dark:border-slate-600 bg-transparent outline-none text-[14px] focus:border-[#2563c9]" /></label>
  );
  return (
    <div ref={ref} className="absolute z-[650] left-0 right-0 top-14 rounded-xl bg-white dark:bg-[#1e1c26] shadow-2xl border border-slate-200 dark:border-slate-700 p-5">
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
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && save()} className="w-full h-10 px-3 mb-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]" />
      <p className="text-[13px] font-bold mb-1">Color</p>
      <div className="flex gap-2">{LABEL_COLORS.map((c) => <button key={c} type="button" onClick={() => setColor(c)} aria-label={c} className={cx('w-7 h-7 rounded-full cursor-pointer', color === c && 'ring-2 ring-offset-2 ring-[#2563c9]')} style={{ background: c }}>{color === c && <Check size={14} className="mx-auto text-white" />}</button>)}</div>
    </Modal>
  );
}

function SettingsDialog({ settings, onClose, onSaved, toast }) {
  const [undo, setUndo] = useState(settings.undo_seconds ?? 5);
  const [vac, setVac] = useState(!!settings.vacation_on);
  const [vacSubject, setVacSubject] = useState(settings.vacation_subject || '');
  const sigRef = useRef(null);
  const vacRef = useRef(null);
  // Signatures (like Gmail): a list of named ones, the one being edited, and which is used when
  const [sigs, setSigs] = useState(() => (settings.signatures || []).map((x) => ({ ...x })));
  const [cur, setCur] = useState(settings.signatures?.[0]?.id || '');
  const [sigNew, setSigNew] = useState(settings.sig_new || '');
  const [sigReply, setSigReply] = useState(settings.sig_reply || '');
  const [sigBefore, setSigBefore] = useState(settings.sig_before_quote !== false);
  const [renaming, setRenaming] = useState(null);
  /** The list with what is typed in the editor right now put into the signature being edited. */
  const withTyped = (list = sigs) => (cur && sigRef.current ? list.map((x) => (x.id === cur ? { ...x, html: sigRef.current.innerHTML } : x)) : list);
  const pickSig = (id) => { if (id === cur) return; setSigs(withTyped()); setCur(id); setSelImg(null); };
  const addSig = () => {
    const id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const first = sigs.length === 0;
    setSigs([...withTyped(), { id, name: first ? 'My signature' : `Signature ${sigs.length + 1}`, html: `<p>${settings.name}</p><p>GeniusBridgeTech</p>` }]);
    setCur(id); setRenaming(id);
    if (first) { setSigNew(id); setSigReply(id); }
  };
  const rename = (id, name) => { setSigs((l) => l.map((x) => (x.id === id ? { ...x, name: name.trim() || x.name } : x))); setRenaming(null); };
  const removeSig = (id) => {
    const x = sigs.find((y) => y.id === id);
    if (!window.confirm(`Delete the signature “${x?.name}”?`)) return;
    const left = withTyped().filter((y) => y.id !== id);
    setSigs(left);
    if (cur === id) setCur(left[0]?.id || '');
    if (sigNew === id) setSigNew('');
    if (sigReply === id) setSigReply('');
  };
  // Logo or picture in a signature: upload it, put it where the cursor is, and let the person set any size (a slider, or the width typed in pixels)
  const logoRef = useRef(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [selImg, setSelImg] = useState(null);
  const addLogo = async (file) => {
    if (!file || !cur) return;
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type)) { toast.error('Choose a PNG, JPG, GIF or WebP picture'); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error('The picture is larger than 2 MB. Choose a smaller one'); return; }
    setLogoBusy(true);
    try {
      const up = await uploadFile(file);
      const ed = sigRef.current;
      const img = document.createElement('img');
      img.src = fileUrl(up.url); img.alt = 'Logo'; img.width = 160; img.style.maxWidth = '100%'; img.style.height = 'auto';
      const sel = window.getSelection();
      if (ed && sel && sel.rangeCount && ed.contains(sel.anchorNode)) { const r = sel.getRangeAt(0); r.deleteContents(); r.insertNode(img); r.setStartAfter(img); r.collapse(true); }
      else if (ed) { const p2 = document.createElement('p'); p2.appendChild(img); ed.appendChild(p2); }
      setSelImg(img);
    } catch (e) { toast.error(e.message || 'Could not add the picture'); }
    setLogoBusy(false);
  };
  const sizeLogo = (w) => { if (selImg && sigRef.current?.contains(selImg)) { selImg.width = w; selImg.removeAttribute('height'); selImg.style.height = 'auto'; setSelImg(selImg); setSigs((l) => [...l]); } };
  const removeLogo = () => { if (selImg && sigRef.current?.contains(selImg)) selImg.remove(); setSelImg(null); };
  const save = async () => {
    const data = {
      undo_seconds: undo, signatures: withTyped(), sig_new: sigNew || null, sig_reply: sigReply || null, sig_before_quote: sigBefore,
      vacation_on: vac, vacation_subject: vacSubject, vacation_html: vacRef.current?.innerHTML || '',
    };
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
          <select value={undo} onChange={(e) => setUndo(Number(e.target.value))} className="h-8 px-2 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]">
            {[0, 5, 10, 20, 30].map((s) => <option key={s} value={s}>{s ? `${s} seconds` : 'Off'}</option>)}
          </select></label>
      </section>
      <section className="mb-5">
        <h3 className="text-[14px] font-black mb-1">Signature</h3>
        <p className="text-[13px] text-slate-500 mb-2">Added to the end of the messages you send. You can keep several and choose one while writing.</p>
        <div className="rounded-xl border border-slate-300 dark:border-slate-600 overflow-hidden sm:flex min-h-[210px]">
          {/* names */}
          <div className="sm:w-[210px] shrink-0 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5 flex flex-col">
            <ul className="flex-1 max-h-[180px] sm:max-h-[240px] overflow-y-auto">
              {sigs.length === 0 && <li className="p-3 text-[13px] text-slate-500">No signatures</li>}
              {sigs.map((x) => (
                <li key={x.id} className={cx('group flex items-center gap-1 pl-3 pr-1 h-10 cursor-pointer text-[14px]', x.id === cur ? 'bg-[#e8f0fe] dark:bg-[#1d3a5c] font-bold text-[#0b57d0] dark:text-white' : 'hover:bg-slate-100 dark:hover:bg-white/5')} onClick={() => pickSig(x.id)}>
                  {renaming === x.id
                    ? <input autoFocus defaultValue={x.name} maxLength={80} onClick={(e) => e.stopPropagation()} onBlur={(e) => rename(x.id, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setRenaming(null); }}
                      aria-label="Signature name" className="keep-size flex-1 min-w-0 h-8 px-2 rounded border border-[#0b57d0] bg-white dark:bg-[#16151c] text-[14px] font-normal text-slate-900 dark:text-white outline-none" />
                    : <span className="flex-1 min-w-0 truncate">{x.name}</span>}
                  <button type="button" className={cx(iconBtn, 'w-8 h-8')} onClick={(e) => { e.stopPropagation(); setRenaming(x.id); }} aria-label={`Rename ${x.name}`} title="Rename"><Pencil size={15} /></button>
                  <button type="button" className={cx(iconBtn, 'w-8 h-8')} onClick={(e) => { e.stopPropagation(); removeSig(x.id); }} aria-label={`Delete ${x.name}`} title="Delete"><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={addSig} className="m-2 h-9 px-3 rounded-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] hover:bg-slate-50 text-[#0b57d0] dark:text-brand-200 text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"><Plus size={16} /> Create new</button>
          </div>
          {/* text of the chosen one */}
          <div className="flex-1 min-w-0 flex flex-col" onClick={(e) => { if (e.target.tagName === 'IMG' && sigRef.current?.contains(e.target)) setSelImg(e.target); }}>
            {cur && (
              <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-white/5">
                <button type="button" onClick={() => logoRef.current?.click()} disabled={logoBusy}
                  className="h-8 px-3 rounded-full bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60">
                  {logoBusy ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />} Add logo or image
                </button>
                <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={(e) => { addLogo(e.target.files?.[0]); e.target.value = ''; }} />
                {selImg && sigRef.current?.contains(selImg) ? (
                  <>
                    <span className="ml-1 text-[12.5px] text-slate-500">Size</span>
                    <input type="range" min={24} max={600} step={2} value={Math.min(600, Math.max(24, Number(selImg.width) || 160))} onChange={(e) => sizeLogo(Number(e.target.value))}
                      aria-label="Picture size" className="w-36 sm:w-48 accent-brand-800 cursor-pointer" />
                    <input type="number" min={24} max={600} value={Number(selImg.width) || 160} onChange={(e) => { const w = Math.round(Number(e.target.value)); if (w >= 24 && w <= 600) sizeLogo(w); }}
                      aria-label="Picture width in pixels" className="w-[68px] h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px] text-slate-900 dark:text-white outline-none focus:border-brand-800" />
                    <span className="text-[12.5px] text-slate-500">px</span>
                    <button type="button" onClick={removeLogo} className="h-8 px-2.5 rounded-full text-[12.5px] font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer whitespace-nowrap">Remove</button>
                  </>
                ) : <span className="ml-1 text-[12.5px] text-slate-500">PNG or JPG, up to 2 MB. Click a picture to make it any size.</span>}
              </div>
            )}
            {cur
              ? <MailEditor key={cur} initialHtml={sigs.find((x) => x.id === cur)?.html || ''} editorRef={sigRef} minHeight={150} />
              : <p className="m-auto p-6 text-center text-[13.5px] text-slate-500">Press “Create new” to make your first signature.</p>}
          </div>
        </div>
        <h4 className="mt-3 mb-1.5 text-[13px] font-black text-slate-700 dark:text-slate-200">Signature defaults</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-[12px] font-bold uppercase tracking-wide text-slate-500">For new emails use
            <select value={sigNew} onChange={(e) => setSigNew(e.target.value)} className="mt-1 w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] font-normal normal-case text-slate-900 dark:text-white">
              <option value="">No signature</option>{sigs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label className="block text-[12px] font-bold uppercase tracking-wide text-slate-500">On reply / forward use
            <select value={sigReply} onChange={(e) => setSigReply(e.target.value)} className="mt-1 w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] font-normal normal-case text-slate-900 dark:text-white">
              <option value="">No signature</option>{sigs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        </div>
        <label className="mt-3 flex items-start gap-2 text-[13.5px]"><input type="checkbox" className="mt-0.5" checked={sigBefore} onChange={(e) => setSigBefore(e.target.checked)} />
          <span>Insert signature before quoted text in replies and remove the “--” line that precedes it.</span></label>
      </section>
      <section>
        <h3 className="text-[14px] font-black mb-1">Out of office reply</h3>
        <label className="flex items-center gap-2 text-[14px] mb-2"><input type="checkbox" checked={vac} onChange={(e) => setVac(e.target.checked)} /> Reply automatically while I’m away</label>
        {vac && (
          <>
            <input value={vacSubject} onChange={(e) => setVacSubject(e.target.value)} placeholder="Subject (for example: Out of office)" className="w-full h-9 px-3 mb-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px]" />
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

/** What is switched off for a mailbox, in words ('' when it works normally). */
const controlText = (c) => {
  if (!c) return '';
  if (c.disabled) return 'this mailbox is disabled';
  const off = [c.no_access && 'access is suspended', c.no_receive && 'receiving is suspended', c.no_send && 'sending is suspended'].filter(Boolean);
  return off.join(', ');
};
const CONTROL_ROWS = [
  ['no_access', Lock, 'Suspend access', 'The people who use this address cannot open it. Mail still arrives and waits.'],
  ['no_receive', MailX, 'Suspend receiving', 'New mail to this address is not delivered. The sender is told.'],
  ['no_send', SendHorizontal, 'Suspend sending', 'Nobody can send mail from this address. Reading still works.'],
  ['disabled', Ban, 'Disable mailbox', 'Everything off: no access, no receiving, no sending. Old mail is kept.'],
];

/* ---------------- Mail addresses: pick one to work in, make one, give it to people ---------------- */
const BOX_FIELD = 'keep-size w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20 text-[15px] font-normal text-slate-900 dark:text-white';
const BOX_MAIN = 'h-11 px-4 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[14px] font-black inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const BOX_SOFT = 'h-11 px-4 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 text-[14px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer';
const initials = (name) => String(name || '?').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

function AddressDialog({ current, onPick, onClose, toast }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('mine');       // mine | people
  const [find, setFind] = useState('');
  const [view, setView] = useState('list');      // list | new | give | controls
  const [ctl, setCtl] = useState(null);          // the mailbox whose switches are open: { x, c }
  const [local, setLocal] = useState('');
  const [name, setName] = useState('');
  const [giving, setGiving] = useState(null);    // the address being given to people
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => baseApi('getMailAddresses', {}).then((r) => setData(r?.data || { shared: [], people: [], staff: [] })), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const openGive = (x) => { setGiving(x); setPicked(new Set((x.users || []).map((u) => Number(u.id)))); setFind(''); setError(''); setView('give'); };
  const backToList = () => { setView('list'); setFind(''); setError(''); setGiving(null); setCtl(null); };
  const openControls = (x) => { setCtl({ x, c: { no_access: false, no_receive: false, no_send: false, disabled: false, ...(x.controls || {}) } }); setError(''); setView('controls'); };
  const saveControls = async () => {
    setBusy(true); setError('');
    const r = await baseApi('setMailControls', { owner_id: ctl.x.owner_id, ...ctl.c });
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Could not save'); return; }
    toast.success(r.message || 'Saved');
    await load(); backToList();
  };

  const create = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    const r = await baseApi('createMailAddress', { local_part: local, name });
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Could not create the address'); return; }
    toast.success(r.message || 'Address created');
    setLocal(''); setName('');
    await load();
    openGive(r.data);   // next step: who works in it
  };
  const saveGive = async () => {
    setBusy(true); setError('');
    const r = await baseApi('assignMailAddress', { id: giving.id, user_ids: [...picked] });
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Could not save'); return; }
    toast.success(r.message || 'Saved');
    await load(); backToList();
  };
  const remove = async (x) => {
    if (!window.confirm(`Remove ${x.address}? New mail to it will no longer arrive. Its old mail is kept and comes back if you make this address again.`)) return;
    const r = await baseApi('deleteMailAddress', { id: x.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove'); return; }
    if (current === x.address) onPick(''); else load();
  };

  const f = find.trim().toLowerCase();
  const hit = (x) => !f || String(x.address || '').includes(f) || String(x.name || '').toLowerCase().includes(f) || String(x.department || '').toLowerCase().includes(f);
  const manage = !!data?.can_manage;
  const shared = (data?.shared || []).filter(hit);
  const people = (data?.people || []).filter(hit);
  const staff = (data?.staff || []).filter(hit);
  const here = current || data?.mine?.address || '';
  // company addresses: Admin or Manager. A colleague's own mailbox: Admin only. Never your own.
  const canControl = (x, kind) => !x.me && (kind === 'shared' ? manage : !!data?.can_open_people);

  const Row = ({ x, kind, sub, children }) => {
    const on = current ? current === x.address : !!x.me;
    return (
      <li className={cx('rounded-2xl border bg-white dark:bg-[#1e1c26] transition-colors', on ? 'border-brand-800 ring-2 ring-brand-800/15' : 'border-slate-200/80 dark:border-slate-700/70 hover:border-slate-300')}>
        <div className="flex items-center gap-3 p-3">
          <span className={cx('w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-white text-[14px] font-black', kind === 'shared' ? 'bg-gradient-to-br from-amber-500 to-orange-600' : 'bg-gradient-to-br from-brand-800 to-brand-plum')}>
            {kind === 'shared' ? <AtSign size={19} /> : initials(x.name || x.address)}
          </span>
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-2 min-w-0">
              <span className="text-[15px] font-black text-slate-900 dark:text-white truncate">{x.address}</span>
              {x.unread > 0 && <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-[#e11d48] text-white text-[11.5px] font-black flex items-center justify-center shrink-0" title={`${x.unread} unread`}>{x.unread}</span>}
            </span>
            <span className="block text-[13px] text-slate-500 truncate">{sub}</span>
            {controlText(x.controls) && <span className="mt-1 inline-flex items-center gap-1 h-6 px-2 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 text-[12px] font-black max-w-full"><ShieldOff size={12} className="shrink-0" /><span className="truncate">{x.controls.disabled ? 'Disabled' : controlText(x.controls).replace(/ is suspended/g, '').replace(/^./, (ch) => ch.toUpperCase()) + ' suspended'}</span></span>}
          </span>
          {canControl(x, kind) && <button type="button" onClick={() => openControls(x)} aria-label={`Suspend or disable ${x.address}`} title="Suspend or disable" className={cx('w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer shrink-0', controlText(x.controls) ? 'text-rose-600 bg-rose-50 dark:bg-rose-500/10' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10')}><ShieldOff size={17} /></button>}
          {on
            ? <span className="h-9 px-3 rounded-xl bg-[#ece8f8] dark:bg-brand-800/40 text-brand-800 dark:text-brand-200 text-[13px] font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0"><Check size={15} /> Working here</span>
            : <button type="button" onClick={() => onPick(x.me ? '' : x.address)} className="h-9 px-4 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-black whitespace-nowrap cursor-pointer shrink-0">Open</button>}
        </div>
        {children}
      </li>
    );
  };
  const Head = ({ children }) => <h3 className="mt-4 mb-2 px-1 text-[12px] font-black uppercase tracking-wide text-slate-500">{children}</h3>;

  return (
    <div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center sm:p-4 bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Mail addresses"
        className="w-full sm:max-w-2xl h-full sm:h-[min(760px,92vh)] flex flex-col bg-[#f6f5fa] dark:bg-[#16151c] sm:rounded-3xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="relative overflow-hidden shrink-0 px-5 pt-5 pb-4 bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white">
<FestivalCardDecor bigIcon="right-3 -bottom-4" iconSize={86} />
          <div className="flex items-center gap-3">
            {view !== 'list'
              ? <button type="button" onClick={backToList} aria-label="Back" className="w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"><ArrowLeft size={20} /></button>
              : <span className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><AtSign size={21} /></span>}
            <div className="flex-1 min-w-0">
              <h2 className="text-[20px] font-black leading-tight truncate">{view === 'new' ? 'New mail address' : view === 'give' ? `Who works in ${giving?.address}` : view === 'controls' ? ctl?.x?.address : 'Mail addresses'}</h2>
              <p className="text-[13px] text-white/75 truncate">{view === 'new' ? 'It gets its own inbox at once' : view === 'give' ? 'Tick the people. They can open it from their own Mail' : view === 'controls' ? 'Suspend or disable this mailbox' : <>Working in <b className="text-white">{here}</b></>}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"><X size={19} /></button>
          </div>
          {view !== 'new' && view !== 'controls' && (
            <div className="mt-4 flex items-center gap-2">
              <span className="relative flex-1 min-w-0">
                <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60" />
                <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={view === 'give' ? 'Search a person' : 'Search an address or a name'} aria-label="Search"
                  className="keep-size w-full h-11 pl-10 pr-3 rounded-xl bg-white/12 border border-white/15 placeholder-white/55 text-white text-[15px] outline-none focus:bg-white/20" style={{ backgroundColor: 'rgba(255,255,255,0.12)' }} />
              </span>
              {view === 'list' && manage && (
                <button type="button" onClick={() => { setError(''); setView('new'); }} className="h-11 px-4 rounded-xl bg-white text-brand-800 text-[14px] font-black inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"><Plus size={17} /> New address</button>
              )}
            </div>
          )}
          {view === 'list' && data?.can_open_people && (
            <div role="tablist" aria-label="Kind of address" className="mt-3 grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/10">
              {[['mine', 'Addresses', (data?.shared?.length || 0) + 1], ['people', 'Colleagues', data?.people?.length || 0]].map(([k, label, n]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={cx('h-9 rounded-lg text-[13.5px] font-black whitespace-nowrap cursor-pointer', tab === k ? 'bg-white text-brand-800' : 'text-white/85 hover:bg-white/10')}>{label} ({n})</button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pb-5">
          {!data ? <div className="py-16 flex justify-center text-slate-400"><Loader2 className="animate-spin" /></div>
            : view === 'new' ? (
              <form onSubmit={create} className="mt-4 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] space-y-4">
                <label className="block text-[13.5px] font-bold text-slate-700 dark:text-slate-200">Address
                  <span className="mt-1.5 flex items-stretch rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] focus-within:border-brand-800 focus-within:ring-2 focus-within:ring-brand-800/20 overflow-hidden">
                    <input autoFocus value={local} onChange={(e) => setLocal(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))} maxLength={40} placeholder="info" required aria-label="Name before the @ sign"
                      className="keep-size flex-1 min-w-0 h-12 px-3.5 bg-transparent outline-none text-[16px] font-normal text-slate-900 dark:text-white" />
                    <span className="px-3.5 flex items-center bg-slate-100 dark:bg-white/10 text-[14.5px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">@{data.domain}</span>
                  </span>
                  <span className="mt-1 block text-[12.5px] font-normal text-slate-500">Small letters, numbers, dots or dashes. For example info, hr, support.</span>
                </label>
                <label className="block text-[13.5px] font-bold text-slate-700 dark:text-slate-200">Name people see as the sender
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} placeholder="GBT Info" className={cx(BOX_FIELD, 'mt-1.5 h-12')} />
                </label>
                {error && <p role="alert" className="text-[13.5px] font-bold text-rose-600">{error}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" className={BOX_SOFT} onClick={backToList}>Cancel</button>
                  <button type="submit" className={BOX_MAIN} disabled={busy || !local}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Create address</button>
                </div>
              </form>
            ) : view === 'controls' ? (
              <ul className="mt-4 space-y-2">
                {CONTROL_ROWS.map(([k, Icon, title, text]) => {
                  const on = !!ctl.c[k];
                  const covered = k !== 'disabled' && ctl.c.disabled;   // "Disable" already switches the other three off
                  return (
                    <li key={k}>
                      <label className={cx('flex items-center gap-3 p-3.5 rounded-2xl border bg-white dark:bg-[#1e1c26] cursor-pointer', on || covered ? 'border-rose-300 dark:border-rose-500/40' : 'border-slate-200/80 dark:border-slate-700/70', covered && 'opacity-60')}>
                        <span className={cx('w-11 h-11 rounded-xl flex items-center justify-center shrink-0', on || covered ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300')}><Icon size={19} /></span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-[15px] font-black text-slate-900 dark:text-white">{title}</span>
                          <span className="block text-[13px] text-slate-500">{text}</span>
                        </span>
                        <input type="checkbox" role="switch" checked={on || covered} disabled={covered} onChange={(e) => setCtl((v) => ({ ...v, c: { ...v.c, [k]: e.target.checked } }))} className="sr-only peer" aria-label={title} />
                        <span aria-hidden="true" className={cx('relative w-12 h-7 rounded-full shrink-0 transition-colors', on || covered ? 'bg-rose-600' : 'bg-slate-300 dark:bg-slate-600')}>
                          <span className={cx('absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all', on || covered ? 'left-[22px]' : 'left-0.5')} />
                        </span>
                      </label>
                    </li>
                  );
                })}
                <li className="px-1 pt-1 text-[12.5px] text-slate-500">Admins can still open a suspended mailbox to look inside and to switch it back on.</li>
              </ul>
            ) : view === 'give' ? (
              <>
                <p className="mt-4 mb-2 px-1 text-[13px] text-slate-600 dark:text-slate-300"><b>{picked.size}</b> {picked.size === 1 ? 'person' : 'people'} chosen</p>
                <ul className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {staff.length === 0 && <li className="p-4 text-[13.5px] text-slate-500">Nobody matches.</li>}
                  {staff.map((u) => {
                    const on = picked.has(Number(u.id));
                    return (
                      <li key={u.id}>
                        <label className={cx('flex items-center gap-3 px-3.5 py-2.5 cursor-pointer', on ? 'bg-[#f3f0fb] dark:bg-brand-800/25' : 'hover:bg-slate-50 dark:hover:bg-white/5')}>
                          <input type="checkbox" checked={on} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(Number(u.id))) n.delete(Number(u.id)); else n.add(Number(u.id)); return n; })}
                            className="w-5 h-5 rounded accent-brand-800 shrink-0" />
                          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-800 to-brand-plum text-white text-[12.5px] font-black flex items-center justify-center shrink-0">{initials(u.name)}</span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-[14.5px] font-bold text-slate-900 dark:text-white truncate">{u.name}</span>
                            <span className="block text-[12.5px] text-slate-500 truncate">{[u.department, u.address].filter(Boolean).join(' · ')}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : tab === 'people' && data.can_open_people ? (
              <>
                <Head>Colleagues' own addresses</Head>
                {people.length === 0 ? <p className="px-1 text-[13.5px] text-slate-500">Nobody matches.</p>
                  : <ul className="space-y-2">{people.map((x) => <Row key={x.address} x={x} kind="person" sub={[x.name, x.department].filter(Boolean).join(' · ')} />)}</ul>}
              </>
            ) : (
              <>
                {data.mine && hit(data.mine) && <><Head>My address</Head><ul><Row x={data.mine} kind="person" sub={data.mine.name} /></ul></>}
                <Head>{manage ? `Company addresses (${shared.length})` : `Addresses given to you (${shared.length})`}</Head>
                {shared.length === 0
                  ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 p-6 text-center">
                      <p className="text-[14px] text-slate-600 dark:text-slate-300">{f ? 'Nothing matches.' : manage ? 'No company address yet. Make one, for example info or hr.' : 'No address was given to you yet.'}</p>
                      {!f && manage && <button type="button" className={cx(BOX_MAIN, 'mt-3')} onClick={() => setView('new')}><Plus size={16} /> New address</button>}
                    </div>
                  )
                  : (
                    <ul className="space-y-2">
                      {shared.map((x) => (
                        <Row key={x.address} x={x} kind="shared" sub={x.name}>
                          {manage && (
                            <div className="flex items-center gap-2 px-3 pb-3 -mt-0.5">
                              <span className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5">
                                {(x.users || []).length === 0
                                  ? <span className="text-[12.5px] text-slate-500">Given to nobody yet</span>
                                  : <>
                                    {x.users.slice(0, 4).map((u) => <span key={u.id} className="h-7 px-2.5 rounded-full bg-slate-100 dark:bg-white/10 text-[12.5px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center max-w-[140px] truncate">{u.name}</span>)}
                                    {x.users.length > 4 && <span className="text-[12.5px] font-bold text-slate-500">+{x.users.length - 4} more</span>}
                                  </>}
                              </span>
                              <button type="button" onClick={() => openGive(x)} className="h-9 px-3 rounded-xl border border-brand-800/30 text-brand-800 dark:text-brand-200 dark:border-white/20 hover:bg-[#f3f0fb] dark:hover:bg-white/5 text-[13px] font-black inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"><UserPlus size={15} /> Give to people</button>
                              <button type="button" onClick={() => remove(x)} aria-label={`Remove ${x.address}`} title="Remove this address" className="w-9 h-9 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center justify-center cursor-pointer shrink-0"><Trash2 size={16} /></button>
                            </div>
                          )}
                        </Row>
                      ))}
                    </ul>
                  )}
              </>
            )}
        </div>

        {(view === 'give' || view === 'controls') && (
          <div className="shrink-0 px-5 py-3 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] flex items-center gap-2">
            {error ? <p role="alert" className="flex-1 text-[13px] font-bold text-rose-600">{error}</p> : <span className="flex-1" />}
            <button type="button" className={BOX_SOFT} onClick={backToList}>Cancel</button>
            <button type="button" className={BOX_MAIN} onClick={view === 'controls' ? saveControls : saveGive} disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Save</button>
          </div>
        )}
      </div>
    </div>
  );
}
