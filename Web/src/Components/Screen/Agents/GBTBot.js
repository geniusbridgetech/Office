import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X, Loader2, Check, Search, FilePlus2, CalendarClock, ShieldCheck, ListTodo, Trash2, Settings2, SquarePen, ArrowUp, MessagesSquare, Maximize2, Minimize2, Paperclip, FileText, PanelLeft, PanelLeftClose, MoreHorizontal, Pin, PinOff, Pencil, ChevronDown, ChevronLeft, ChevronRight, Folder, FolderInput, LibraryBig, Blocks, LayoutGrid, Lightbulb, CircleHelp, Plus, Clock, Sheet } from 'lucide-react';
import { api, cx, myName } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { getCurrentUserType, roleLabel, myRoleLabel } from '../../Utils/roles';
import { pathAllowed } from '../../Utils/appMode';
import { getVoicePrefs } from '../Voice/speech';

/**
 * GBT Bot: the assistant people message (top-bar button, and "GBT Bot" at the top of Direct messages).
 * It looks things up and does work in GBT Office as the signed-in person; anything that sends or changes
 * something waits for their Confirm. The server does the work (Api/Route/Api/Agents/Bot.js).
 */
export const BOT_EVENT = 'gbt_open_bot';
export const openBot = (text) => window.dispatchEvent(new CustomEvent(BOT_EVENT, { detail: { text } }));
export const botAllowed = () => { const t = getCurrentUserType(); return t > 0 && t !== 5; };

/** GBT Bot's logo: a friendly robot head on a brand-colour tile. */
export function BotFace({ size = 20, className = '' }) {
  const gid = `gbtbot-${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={cx('shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="currentColor" className="text-brand-400" />
          <stop offset="1" stopColor="currentColor" className="text-brand-800" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="10" fill={`url(#${gid})`} />
      {/* antenna */}
      <path d="M16 6.2v3" stroke="white" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="16" cy="5.4" r="1.7" fill="white" />
      {/* ears */}
      <rect x="4.6" y="14" width="2.4" height="5.4" rx="1.2" fill="white" opacity="0.85" />
      <rect x="25" y="14" width="2.4" height="5.4" rx="1.2" fill="white" opacity="0.85" />
      {/* head */}
      <rect x="7.6" y="9.6" width="16.8" height="14.2" rx="5.2" fill="white" />
      {/* eyes and smile */}
      <circle cx="12.7" cy="15.6" r="1.75" className="fill-brand-700" />
      <circle cx="19.3" cy="15.6" r="1.75" className="fill-brand-700" />
      <path d="M12.9 19.4c1.9 1.5 4.3 1.5 6.2 0" stroke="currentColor" className="text-brand-700" strokeWidth="1.7" fill="none" strokeLinecap="round" />
    </svg>
  );
}

const QUICK = [
  { icon: Search, title: 'Find', ask: 'Which of my candidates are in interviews?' },
  { icon: MessagesSquare, title: 'Catch up', ask: 'Summarise my unread chats' },
  { icon: FilePlus2, title: 'Write', ask: 'Write my daily work report' },
  { icon: CalendarClock, title: 'Plan', ask: 'Set up a meeting tomorrow at 11 with my manager' },
];
const MORE = ['What’s new in my inbox?', 'Punch me in', 'Remind me to call the client at 4 pm', 'How is my attendance this month?', 'Make a sheet to track this week’s calls', 'Who is in the Sales team?'];

/* ------------------------------------------------------------------ the chat both views share */
// The open chat is shared by the side panel and the full page (same browser), so a chat started in one continues in the other.
const THREAD_KEY = 'gbtBotThread';
const THREAD_EVENT = 'gbt_bot_thread';
const getThread = () => Number(localStorage.getItem(THREAD_KEY)) || 0;
export const setBotThread = (n) => { localStorage.setItem(THREAD_KEY, String(n || 0)); window.dispatchEvent(new Event(THREAD_EVENT)); };
function useBotThread() {
  const [thread, setThread] = useState(getThread);
  useEffect(() => {
    const on = () => setThread(getThread());
    window.addEventListener(THREAD_EVENT, on);
    window.addEventListener('storage', on);
    return () => { window.removeEventListener(THREAD_EVENT, on); window.removeEventListener('storage', on); };
  }, []);
  return thread;
}
const isPhone = () => typeof window !== 'undefined' && window.innerWidth < 1024;

/** Line breaks kept; **bold** and `code` lightly styled. */
function BotText({ text }) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <div className="whitespace-pre-wrap break-words text-[14.5px] leading-relaxed">
      {parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <b key={i}>{p.slice(2, -2)}</b>
        : p.startsWith('`') && p.endsWith('`') && p.length > 2 ? <code key={i} className="px-1 rounded bg-slate-100 dark:bg-white/10 text-[13px]">{p.slice(1, -1)}</code>
          : <React.Fragment key={i}>{p}</React.Fragment>))}
    </div>
  );
}

/** A sent message: the typed words, with any attached files shown as chips (not their whole text). */
const splitFiles = (text) => {
  const [head, ...rest] = String(text || '').split('\n\nAttached file \u201c');
  return { text: head, files: rest.map((r) => r.slice(0, r.indexOf('\u201d')) || 'file') };
};
function UserText({ text }) {
  const [more, setMore] = useState(false);
  const { text: t, files } = splitFiles(text);
  const long = t.length > 1200;
  return (
    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-700 text-white px-3.5 py-2 shadow-sm">
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-1.5">
          {files.map((f, i) => <span key={i} className="inline-flex items-center gap-1.5 max-w-[220px] text-[12.5px] px-2 py-1 rounded-lg bg-white/15"><FileText size={13} className="shrink-0" /><span className="truncate">{f}</span></span>)}
        </div>
      )}
      <BotText text={long && !more ? `${t.slice(0, 1200)}…` : t} />
      {long && <button type="button" onClick={() => setMore(!more)} className="mt-1 text-[12.5px] font-bold underline text-white/85 hover:text-white cursor-pointer">{more ? 'Show less' : 'Show more'}</button>}
    </div>
  );
}

/* text files the bot can read: their text goes along with the message */
const ATTACH_TYPES = '.txt,.csv,.tsv,.md,.json,.log,.html,.xml';
const ATTACH_MAX = 60 * 1024;
const MAX_MESSAGE = 30000;

/** The message box (with text-file attachments, Enter to send). */
function Composer({ disabled, busy, sending, onSend, usedToday, dailyLimit, big, boxRef, text, setText }) {
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const fileRef = useRef(null);
  const [multi, setMulti] = useState(false);
  // one line at rest (text, clip and send on one centre line); grows to 8 lines, then scrolls
  useLayoutEffect(() => {
    const el = boxRef?.current;
    if (!el) return;
    el.style.height = '36px';
    const max = 8 * 24 + 12;
    const h = Math.min(max, Math.max(36, el.scrollHeight));
    el.style.height = `${h}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
    setMulti(h > 40);
  }, [text, boxRef, big]);
  const pick = async (list) => {
    const next = [...files];
    for (const f of Array.from(list || [])) {
      if (f.size > ATTACH_MAX) { toast.error(`${f.name} is too big (60 KB of text at most)`); continue; }
      const body = await f.text().catch(() => null);
      if (body == null || /\u0000/.test(body)) { toast.error(`${f.name} is not a text file GBT Bot can read`); continue; }
      next.push({ name: f.name, body });
    }
    setFiles(next.slice(0, 5));
    if (fileRef.current) fileRef.current.value = '';
  };
  const send = () => {
    const t = text.trim();
    if ((!t && !files.length) || disabled || busy || sending) return;
    const full = [t || 'Please look at the attached file.', ...files.map((f) => `\n\nAttached file “${f.name}”:\n\`\`\`\n${f.body}\n\`\`\``)].join('');
    if (full.length > MAX_MESSAGE) { toast.error('That is too much text for one message. Attach a smaller file.'); return; }
    onSend(full, () => setFiles([]));
  };
  return (
    <div>
      <div className={cx('rounded-2xl border bg-white dark:bg-slate-800 shadow-sm transition',
        disabled ? 'border-slate-200 dark:border-slate-700 opacity-70' : 'border-slate-300 dark:border-slate-600 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/10')}>
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-2.5">
            {files.map((f, i) => (
              <span key={i} className="inline-flex items-center gap-1.5 max-w-[220px] text-[12.5px] pl-2 pr-1 py-1 rounded-lg bg-brand-50 dark:bg-brand-900/40 text-brand-800 dark:text-brand-100">
                <FileText size={13} className="shrink-0" /><span className="truncate">{f.name}</span>
                <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="w-5 h-5 rounded inline-flex items-center justify-center hover:bg-brand-100 dark:hover:bg-white/10 cursor-pointer"><X size={12} /></button>
              </span>
            ))}
          </div>
        )}
        <div className={cx('flex gap-1.5 p-2', multi ? 'items-end' : 'items-center')}>
          <input ref={fileRef} type="file" multiple accept={ATTACH_TYPES} className="hidden" onChange={(e) => pick(e.target.files)} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={disabled} title="Attach a text file (.txt, .csv, .md…)" aria-label="Attach a text file"
            className="w-9 h-9 shrink-0 rounded-xl inline-flex items-center justify-center text-slate-500 hover:text-brand-700 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"><Paperclip size={17} /></button>
          <textarea ref={boxRef} rows={1} value={text} maxLength={8000} disabled={disabled}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
            placeholder={disabled ? 'GBT Bot isn’t ready yet' : busy ? 'GBT Bot is working…' : 'Ask GBT Bot anything…'} aria-label="Message GBT Bot"
            className={cx('keep-size block flex-1 min-w-0 resize-none m-0 px-1 py-1.5 leading-6 bg-transparent border-0 outline-none shadow-none text-slate-900 dark:text-white placeholder:text-slate-400 disabled:cursor-not-allowed', big ? 'text-[15.5px]' : 'text-[14.5px]')}
            style={{ height: 36, minHeight: 36 }} />
          <button type="button" onClick={send} disabled={(!text.trim() && !files.length) || sending || busy || disabled} aria-label="Send"
            className="w-9 h-9 shrink-0 rounded-xl bg-brand-700 hover:bg-brand-800 text-white inline-flex items-center justify-center cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-700 disabled:cursor-not-allowed transition">
            {sending ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={18} strokeWidth={2.5} />}
          </button>
        </div>
      </div>
      <div className="mt-1.5 px-1 flex justify-between gap-2 text-[11px] text-slate-400">
        <span>Enter to send · Shift+Enter for a new line</span>
        {dailyLimit > 0 && <span>{usedToday}/{dailyLimit} today</span>}
      </div>
    </div>
  );
}

/**
 * The conversation: used by the side panel (full=false) and the full page (full=true).
 * Panel header: to-dos, new chat, full screen, close. Full page: title bar with "open as panel".
 */
function Conversation({ full, onClose, onExpand, onCollapse, onMenu, onChanged, prefill, onNewChat }) {
  const toast = useToast();
  const navigate = useNavigate();
  const thread = useBotThread();
  const [state, setState] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [answering, setAnswering] = useState(null);
  const [todos, setTodos] = useState(null);
  const endRef = useRef(null);
  const boxRef = useRef(null);

  const load = useCallback(async () => {
    const r = await api('getBot', { thread: getThread() || undefined });
    if (r?.error !== 'False') {
      // an older server without GBT Bot answers "Route … not found"
      const reason = /not found|cannot reach/i.test(r?.message || '') ? 'GBT Bot is not on this server yet. The server needs the latest update.' : (r?.message || 'Could not load GBT Bot.');
      setState((s) => s || { agent: null, reason, offline: true, messages: [] });
      return;
    }
    setState(r.data);
    if (r.data.thread && r.data.thread !== getThread()) localStorage.setItem(THREAD_KEY, String(r.data.thread));
  }, []);
  useEffect(() => { setState(null); load(); }, [thread, load]);
  useEffect(() => { window.addEventListener(THREAD_EVENT, load); return () => window.removeEventListener(THREAD_EVENT, load); }, [load]);
  // while the bot works, look again every 1.5 seconds
  useEffect(() => {
    if (!state?.busy) return undefined;
    const t = setTimeout(load, 1500);
    return () => clearTimeout(t);
  }, [state, load]);
  useEffect(() => { if (state?.messages?.length) endRef.current?.scrollIntoView({ block: 'end' }); }, [state?.messages?.length, state?.busy]);
  useEffect(() => {
    const on = (e) => { if (e.detail?.text) { setText(e.detail.text); setTimeout(() => { const el = boxRef.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 50); } };
    window.addEventListener(BOT_EVENT, on);
    return () => window.removeEventListener(BOT_EVENT, on);
  }, []);
  useEffect(() => { setTimeout(() => boxRef.current?.focus(), 50); }, [thread]);
  useEffect(() => { if (prefill) { setText(prefill.text || ''); setTimeout(() => { const el = boxRef.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 50); } }, [prefill]);

  const send = async (msg, done) => {
    const t = String(msg ?? text).trim();
    if (!t || sending || state?.busy) return;
    setSending(true);
    const vp = getVoicePrefs();
    const r = await api('askBot', { text: t, thread: state?.thread || getThread() || undefined, lang: vp.picked ? vp.lang : undefined });
    setSending(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not send'); return; }
    setText('');
    done?.();
    setState((s) => ({ ...s, busy: true, messages: [...(s?.messages || []).map((m) => (m.status === 'CONFIRM' ? { ...m, status: 'CANCELLED' } : m)), { id: `u${Date.now()}`, role: 'user', text: t }] }));
    onChanged?.();
  };
  const answer = async (m, approve) => {
    setAnswering(m.id);
    const r = await api('confirmBot', { id: m.id, approve });
    setAnswering(null);
    if (r?.error !== 'False') toast.error(r?.message || 'Could not finish this');
    load();
  };
  const fresh = async () => {
    if (onNewChat) { setTodos(null); onNewChat(); return; }
    const r = await api('newBotThread', { thread: state?.thread });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not start a new chat'); return; }
    setTodos(null);
    setBotThread(r.data.thread);
    onChanged?.();
  };
  const showTodos = async () => {
    if (todos) { setTodos(null); return; }
    const r = await api('getBotReminders');
    setTodos(r?.error === 'False' ? r.data.reminders : []);
  };
  const tick = async (t, remove) => {
    const r = await api('doneBotReminder', { id: t.id, remove });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not update'); return; }
    setTodos((l) => (l || []).filter((x) => x.id !== t.id));
  };

  const messages = state?.messages || [];
  const isAdmin = getCurrentUserType() === 1;
  const blocked = !!state && !state.agent;
  const onClickLinks = (e) => {
    const a = e.target.closest?.('[data-app-link]');
    if (a) { e.preventDefault(); navigate(a.getAttribute('data-app-link')); if (!full) onClose?.(); }
  };
  const withLinks = (t) => String(t || '').split(/(#\/(?:Docs|Sheets|Meet)\/[A-Za-z0-9_-]+)/g).map((p, i) => (
    /^#\/(Docs|Sheets|Meet)\//.test(p)
      ? <a key={i} href={p} data-app-link={p.slice(1)} className="inline-flex items-center gap-1 my-1 px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-200 font-bold text-[13.5px] no-underline hover:bg-brand-100">{p.startsWith('#/Meet') ? 'Join the meeting' : 'Open it'} →</a>
      : <BotText key={i} text={p} />));
  const first = String(myName() || '').trim().split(/\s+/)[0];
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '');
  const iconBtnCls = 'w-8 h-8 rounded-lg inline-flex items-center justify-center text-white/80 hover:text-white hover:bg-white/15 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
  const fullBtnCls = 'w-9 h-9 rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40';
  const column = full ? 'w-full max-w-[760px] mx-auto' : '';
  const composer = (
    <Composer disabled={false} busy={state?.busy} sending={sending} onSend={send} big={full}
      usedToday={state?.used_today} dailyLimit={state?.daily_limit} boxRef={boxRef} text={text} setText={setText} />
  );

  const suggestions = (
    <>
      <div className={cx('grid gap-2.5', full ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
        {QUICK.map((q) => (
          <button key={q.title} type="button" onClick={() => send(q.ask)}
            className="group text-left p-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm hover:border-brand-300 hover:shadow-md transition cursor-pointer">
            <span className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-200 inline-flex items-center justify-center group-hover:bg-brand-600 group-hover:text-white transition"><q.icon size={18} /></span>
            <div className="mt-2 text-[14px] font-black text-slate-900 dark:text-white">{q.title}</div>
            <div className="mt-0.5 text-[12.5px] leading-snug text-slate-500 dark:text-slate-400">{q.ask}</div>
          </button>
        ))}
      </div>
      <div>
        <div className={cx('text-[12px] font-black uppercase tracking-wider text-slate-400 mb-2', full && 'text-center')}>More ideas</div>
        <div className={cx('flex flex-wrap gap-1.5', full && 'justify-center')}>
          {MORE.map((t) => (
            <button key={t} type="button" onClick={() => send(t)}
              className="text-[13px] px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-brand-300 hover:text-brand-700 dark:hover:text-brand-200 text-slate-700 dark:text-slate-300 cursor-pointer">{t}</button>
          ))}
        </div>
      </div>
      <p className={cx('text-[12px] text-slate-500 flex items-start gap-1.5', full && 'justify-center text-center')}><ShieldCheck size={14} className="shrink-0 mt-px text-ok-600" />I only see what you can see, and I always ask before I send, create or change anything.</p>
    </>
  );

  const setupCard = blocked && (
    <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden text-left">
      <div className="px-4 py-3 bg-brand-50 dark:bg-brand-900/40 flex items-center gap-2">
        <Settings2 size={16} className="text-brand-700 dark:text-brand-200" />
        <span className="font-black text-[14px] text-brand-900 dark:text-white">{state.offline ? 'This server needs the latest update' : 'One step left'}</span>
      </div>
      <div className="p-4 text-[14px] text-slate-700 dark:text-slate-300">
        <p>{state.reason}</p>
        {!state.offline && isAdmin && (
          <button type="button" onClick={() => { navigate('/Agents'); onClose?.(); }}
            className="mt-3 h-9 px-4 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer">
            <Settings2 size={15} />Open AI Hub
          </button>
        )}
      </div>
    </div>
  );

  const messageList = (
    <div className={cx('flex flex-col gap-4', column)}>
      {messages.map((m) => (m.role === 'user' ? (
        <div key={m.id} className="flex flex-col items-end">
          <UserText text={m.text} />
          {m.at && <div className="mt-1 text-[11px] text-slate-400">{fmtTime(m.at)}</div>}
        </div>
      ) : (
        <div key={m.id} className="flex gap-2.5 items-start">
          <BotFace size={28} className="mt-0.5" />
          <div className="flex-1 min-w-0">
            {m.used?.length > 0 && (
              <div className="flex flex-wrap gap-1 mb-1.5">
                {m.used.map((u) => <span key={u} className="inline-flex items-center gap-1 text-[11.5px] px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300"><Check size={11} />{u}</span>)}
              </div>
            )}
            {m.text && (
              <div className={cx('inline-block max-w-full rounded-2xl rounded-tl-md px-3.5 py-2 shadow-sm border',
                m.status === 'ERROR' ? 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100')}>
                {withLinks(m.text)}
              </div>
            )}
            {m.actions?.length > 0 && (
              <div className={cx('mt-2 max-w-[520px] rounded-2xl border overflow-hidden shadow-sm bg-white dark:bg-slate-800', m.status === 'CONFIRM' ? 'border-brand-300 dark:border-brand-600' : 'border-slate-200 dark:border-slate-700')}>
                {m.status === 'CONFIRM' && (
                  <div className="px-3.5 py-2 bg-brand-50 dark:bg-brand-900/40 flex items-center gap-1.5 text-[12.5px] font-black text-brand-800 dark:text-brand-100"><ShieldCheck size={14} />Needs your OK</div>
                )}
                {m.actions.map((a, i) => (
                  <div key={i} className="px-3.5 py-2.5 border-t first:border-t-0 border-slate-100 dark:border-slate-700">
                    <div className="whitespace-pre-wrap text-[14px] text-slate-900 dark:text-white">{a.summary}</div>
                    {a.result && (
                      <div className={cx('mt-1.5 inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 rounded-full', a.ok ? 'bg-ok-50 text-ok-700' : 'bg-slate-100 dark:bg-white/10 text-slate-500')}>
                        {a.ok ? <><Check size={12} />Done</> : a.result}
                      </div>
                    )}
                  </div>
                ))}
                {m.status === 'CONFIRM' && (
                  <div className="flex gap-2 px-3.5 py-2.5 border-t border-slate-100 dark:border-slate-700">
                    <button type="button" disabled={answering === m.id} onClick={() => answer(m, true)}
                      className="flex-1 h-9 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-[14px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                      {answering === m.id ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}Yes, do it
                    </button>
                    <button type="button" disabled={answering === m.id} onClick={() => answer(m, false)}
                      className="flex-1 h-9 rounded-xl border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50">No, cancel</button>
                  </div>
                )}
              </div>
            )}
            {m.at && <div className="mt-1 text-[11px] text-slate-400">{fmtTime(m.at)}</div>}
          </div>
        </div>
      )))}
      {state?.busy && (
        <div className="flex gap-2.5 items-center" role="status" aria-label="GBT Bot is working">
          <BotFace size={28} />
          <span className="inline-flex items-center gap-1 px-3.5 py-3 rounded-2xl rounded-tl-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm">
            {[0, 1, 2].map((i) => <span key={i} className="w-1.5 h-1.5 rounded-full bg-brand-400 animate-bounce" style={{ animationDelay: `${i * 150}ms` }} />)}
          </span>
        </div>
      )}
      <div ref={endRef} />
    </div>
  );

  /* ---------- full page ---------- */
  if (full) {
    const title = state?.title && state.title !== 'New chat' ? state.title : (splitFiles(messages.find((m) => m.role === 'user')?.text).text.replace(/\s+/g, ' ').slice(0, 80) || 'New chat');
    return (
      <div className="flex flex-col h-full min-h-0 bg-slate-50 dark:bg-slate-900" onClick={onClickLinks}>
        <div className="shrink-0 h-14 px-3 flex items-center gap-2 border-b border-slate-200/70 dark:border-slate-800">
          {onMenu && <button type="button" onClick={onMenu} className={fullBtnCls} title="Chats" aria-label="Show chats"><PanelLeft size={18} /></button>}
          <BotFace size={26} />
          <div className="flex-1 min-w-0">
            <div className="text-[15px] font-black text-slate-900 dark:text-white truncate">{messages.length ? title : 'GBT Bot'}</div>
            <div className="text-[11.5px] text-slate-500 truncate flex items-center gap-1.5">
              <span className={cx('w-1.5 h-1.5 rounded-full shrink-0', state?.agent ? 'bg-ok-500' : 'bg-slate-400')} />
              {state === null ? 'Connecting…' : state.agent ? (state.agent.id === 'local' ? 'Private AI on your server' : `Powered by ${state.agent.name}`) : 'Not set up yet'}
            </div>
          </div>
          <button type="button" onClick={fresh} disabled={!messages.length || state?.busy} className={fullBtnCls} title="New chat" aria-label="New chat"><SquarePen size={17} /></button>
          {onCollapse && <button type="button" onClick={onCollapse} className={cx(fullBtnCls, 'hidden lg:inline-flex')} title="Open as a side panel" aria-label="Open as a side panel"><Minimize2 size={17} /></button>}
        </div>
        {state === null ? (
          <div className="flex-1 flex items-center justify-center text-slate-500 text-[14px] gap-2"><Loader2 size={16} className="animate-spin" />Starting GBT Bot…</div>
        ) : !messages.length ? (
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="min-h-full flex flex-col justify-center px-4 py-10">
              <div className={cx(column, 'flex flex-col gap-6')}>
                <div className="text-center">
                  <div className="inline-block"><BotFace size={56} /></div>
                  <div className="mt-3 text-[14px] font-bold text-brand-600 dark:text-brand-300">{greeting}{first ? `, ${first}` : ''} 👋</div>
                  <h1 className="mt-1 text-[28px] sm:text-[32px] leading-tight font-black text-slate-900 dark:text-white">How can I help today?</h1>
                </div>
                {blocked ? setupCard : (
                  <>
                    {composer}
                    {suggestions}
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-6">{messageList}</div>
            <div className="shrink-0 px-4 pb-4 pt-2"><div className={column}>{composer}</div></div>
          </>
        )}
      </div>
    );
  }

  /* ---------- side panel ---------- */
  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-50 dark:bg-slate-900" onClick={onClickLinks}>
      <div className="shrink-0 flex items-center gap-3 px-4 h-16 bg-gradient-to-br from-brand-700 to-brand-900 text-white">
        <span className="rounded-[11px] bg-white/10 p-[3px]"><BotFace size={34} /></span>
        <div className="flex-1 min-w-0">
          <div className="font-black text-[16px] leading-tight">GBT Bot</div>
          <div className="text-[12px] text-white/75 leading-tight truncate flex items-center gap-1.5">
            <span className={cx('w-1.5 h-1.5 rounded-full shrink-0', state?.agent ? 'bg-ok-500' : 'bg-white/40')} />
            {state === null ? 'Connecting…' : state.agent ? (state.agent.id === 'local' ? 'Private AI on your server' : `Powered by ${state.agent.name}`) : 'Not set up yet'}
          </div>
        </div>
        <button type="button" onClick={showTodos} title="My to-dos" aria-label="My to-dos" aria-pressed={!!todos} className={cx(iconBtnCls, todos && 'bg-white/20 text-white')}><ListTodo size={17} /></button>
        <button type="button" onClick={fresh} title="New chat" aria-label="New chat" disabled={!messages.length || state?.busy} className={iconBtnCls}><SquarePen size={16} /></button>
        {onExpand && <button type="button" onClick={onExpand} title="Full screen" aria-label="Open GBT Bot full screen" className={iconBtnCls}><Maximize2 size={16} /></button>}
        {onClose && <button type="button" onClick={onClose} title="Close" aria-label="Close GBT Bot" className={iconBtnCls}><X size={18} /></button>}
      </div>

      {todos && <TodoList todos={todos} onTick={tick} className="shrink-0 max-h-60 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3" />}

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5">
        {state === null ? (
          <div className="h-full flex items-center justify-center text-slate-500 text-[14px] gap-2"><Loader2 size={16} className="animate-spin" />Starting GBT Bot…</div>
        ) : !messages.length ? (
          <div className="flex flex-col gap-5">
            <div>
              <div className="text-[13px] font-bold text-brand-600 dark:text-brand-300">{greeting}{first ? `, ${first}` : ''} 👋</div>
              <h2 className="mt-1 text-[24px] leading-tight font-black text-slate-900 dark:text-white">How can I help today?</h2>
              <p className="mt-1.5 text-[14px] text-slate-600 dark:text-slate-400">Ask me in your own words. I can find things, write for you and get work done in GBT Office.</p>
            </div>
            {blocked ? setupCard : suggestions}
          </div>
        ) : messageList}
      </div>

      <div className="shrink-0 px-3 pt-2 pb-3">{composer}</div>
    </div>
  );
}

/** Open to-dos with tick / delete. */
function TodoList({ todos, onTick, className = '' }) {
  return (
    <div className={cx('overflow-y-auto', className)}>
      <div className="flex items-center gap-2 mb-2">
        <ListTodo size={15} className="text-brand-600 dark:text-brand-300" />
        <span className="flex-1 text-[13px] font-black text-slate-900 dark:text-white">My to-dos</span>
        <span className="text-[12px] text-slate-500">{todos.length} open</span>
      </div>
      {!todos.length ? <div className="text-[13px] text-slate-500 py-1">All clear. Try “Remind me to call the client at 4 pm”.</div>
        : todos.map((t) => (
          <div key={t.id} className="group flex items-center gap-2.5 py-1.5">
            <button type="button" onClick={() => onTick(t)} aria-label={`Mark “${t.text}” done`}
              className="w-[18px] h-[18px] shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-600 hover:border-ok-600 hover:bg-ok-50 cursor-pointer" />
            <span className="flex-1 min-w-0 text-[13.5px] text-slate-800 dark:text-slate-200">{t.text}
              {t.due_at && <span className="block text-[11.5px] text-brand-600 dark:text-brand-300">{new Date(t.due_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}
            </span>
            <button type="button" onClick={() => onTick(t, true)} aria-label={`Delete “${t.text}”`}
              className="w-6 h-6 rounded inline-flex items-center justify-center text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"><Trash2 size={13} /></button>
          </div>
        ))}
    </div>
  );
}

/* ------------------------------------------------------------------ full page: /Bot */
const navRowCls = (active) => cx('w-full flex items-center gap-2.5 h-9 px-3 rounded-lg text-[14px] cursor-pointer transition',
  active ? 'bg-brand-100 dark:bg-brand-900/50 text-brand-900 dark:text-white font-bold' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/5');
const menuItemCls = 'w-full flex items-center gap-2 px-3 h-8 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-slate-100 cursor-pointer text-left';
const sectionCls = 'px-3 pt-4 pb-1 flex items-center gap-1 text-[12px] font-black uppercase tracking-wider text-slate-400';

/** One chat in the list, with its "…" menu (pin, rename, move to a project, delete). */
function ChatRow({ t, active, projects, menuOpen, setMenu, onOpen, onUpdate }) {
  const [renaming, setRenaming] = useState(false);
  const [moving, setMoving] = useState(false);
  if (renaming) {
    const save = (v) => { setRenaming(false); if (v.trim() && v !== t.title) onUpdate(t, { title: v }); };
    return (
      <li className="px-1">
        <input defaultValue={t.title} autoFocus aria-label="Chat name" onBlur={(e) => save(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(false); }}
          className="keep-size w-full h-9 px-2.5 rounded-lg border border-brand-400 bg-white dark:bg-slate-800 text-[14px] text-slate-900 dark:text-white outline-none" />
      </li>
    );
  }
  return (
    <li className="relative group">
      <button type="button" onClick={() => onOpen(t)} className={cx(navRowCls(active), 'pr-9')} title={t.title}>
        {Number(t.pinned) ? <Pin size={13} className="shrink-0 text-brand-500" /> : null}
        <span className="truncate">{t.title}</span>
      </button>
      <button type="button" onClick={() => { setMoving(false); setMenu(menuOpen ? null : t.thread); }} aria-label={`More for ${t.title}`} aria-expanded={menuOpen}
        className={cx('absolute right-1 top-1 w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:bg-slate-300/60 dark:hover:bg-white/10 cursor-pointer', menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100')}>
        <MoreHorizontal size={16} />
      </button>
      {menuOpen && (
        <div className="absolute right-1 top-9 z-30 w-52 py-1 rounded-xl bg-white dark:bg-slate-800 shadow-xl ring-1 ring-black/10 dark:ring-white/10 text-[13.5px]" role="menu">
          {!moving ? (
            <>
              <button type="button" role="menuitem" onClick={() => onUpdate(t, { pinned: !Number(t.pinned) })} className={menuItemCls}>
                {Number(t.pinned) ? <><PinOff size={14} />Unpin</> : <><Pin size={14} />Pin</>}
              </button>
              <button type="button" role="menuitem" onClick={() => { setMenu(null); setRenaming(true); }} className={menuItemCls}><Pencil size={14} />Rename</button>
              <button type="button" role="menuitem" onClick={() => setMoving(true)} className={menuItemCls}><FolderInput size={14} /><span className="flex-1">Move to project</span><ChevronRight size={14} /></button>
              <div className="my-1 border-t border-slate-100 dark:border-slate-700" />
              <button type="button" role="menuitem" onClick={() => { if (window.confirm(`Delete “${t.title}”? This cannot be undone.`)) onUpdate(t, { delete: true }, 'Chat deleted'); else setMenu(null); }}
                className={cx(menuItemCls, 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10')}><Trash2 size={14} />Delete</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setMoving(false)} className={cx(menuItemCls, 'font-bold')}><ChevronLeft size={14} />Move to project</button>
              {!projects.length && <div className="px-3 py-1.5 text-[12.5px] text-slate-500">No projects yet. Make one with + next to Projects.</div>}
              {projects.map((p) => (
                <button key={p.id} type="button" role="menuitem" onClick={() => onUpdate(t, { project_id: p.id }, `Moved to ${p.name}`)} className={menuItemCls}>
                  <Folder size={14} /><span className="flex-1 truncate">{p.name}</span>{Number(t.project_id) === p.id && <Check size={14} />}
                </button>
              ))}
              {t.project_id && <button type="button" role="menuitem" onClick={() => onUpdate(t, { project_id: 0 }, 'Removed from the project')} className={menuItemCls}><X size={14} />Remove from project</button>}
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** Left column of the full page: new chat, search, scheduled, library, apps, more, projects, recent chats, me. */
function BotSidebar({ refreshKey, view, project, onView, onProject, onNewChat, onPicked, onCollapse, onPanel, todoCount, onChanged }) {
  const toast = useToast();
  const navigate = useNavigate();
  const thread = useBotThread();
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const [list, setList] = useState(null);
  const [projects, setProjects] = useState([]);
  const [listError, setListError] = useState('');
  const [menu, setMenu] = useState(null);
  const [projMenu, setProjMenu] = useState(null);
  const [naming, setNaming] = useState(null); // 'new' or a project id being renamed
  const [more, setMore] = useState(false);

  const load = useCallback(async (query) => {
    const r = await api('getBotThreads', { q: query });
    setListError(r?.error === 'False' ? '' : /not found/i.test(r?.message || '') ? 'Saved chats need the latest server update. Restart the GBT Office server to see them.' : (r?.message || 'Could not load your chats.'));
    setList(r?.error === 'False' ? r.data.threads : []);
    if (r?.error === 'False') setProjects(r.data.projects || []);
  }, []);
  useEffect(() => { const t = setTimeout(() => load(q), q ? 250 : 0); return () => clearTimeout(t); }, [q, load, refreshKey, thread]);

  const update = async (t, patch, okMsg) => {
    setMenu(null);
    const r = await api('updateBotThread', { thread: t.thread, ...patch });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not update'); return; }
    if (okMsg) toast.success(okMsg);
    if (t.thread === thread) setBotThread(patch.delete ? 0 : thread);
    onChanged?.();
  };
  const saveProject = async (id, name) => {
    setNaming(null);
    if (!String(name || '').trim()) return;
    const r = await api('saveBotProject', { id: id === 'new' ? undefined : id, name });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save the project'); return; }
    if (id === 'new') onProject(r.data.id);
    onChanged?.();
  };
  const deleteProject = async (p) => {
    setProjMenu(null);
    if (!window.confirm(`Delete the project “${p.name}”? Its chats stay in your recent chats.`)) return;
    const r = await api('saveBotProject', { id: p.id, delete: true });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not delete'); return; }
    toast.success('Project deleted');
    if (project === p.id) onProject(null);
    onChanged?.();
  };

  const open = (t) => { setBotThread(t.thread); onView('chat'); onPicked?.(); };
  const all = list || [];
  const shown = q ? all : all.filter((t) => !t.project_id);
  const pinned = shown.filter((t) => Number(t.pinned));
  const recent = shown.filter((t) => !Number(t.pinned));
  const rows = (items) => <ul className="space-y-px">{items.map((t) => <ChatRow key={t.thread} t={t} active={view === 'chat' && t.thread === thread} projects={projects} menuOpen={menu === t.thread} setMenu={setMenu} onOpen={open} onUpdate={update} />)}</ul>;
  const me = String(myName() || '').trim();
  const initials = me.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  const nameInput = (id, value) => (
    <input defaultValue={value} autoFocus placeholder="Project name" aria-label="Project name" maxLength={80}
      onBlur={(e) => saveProject(id, e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNaming(null); }}
      className="keep-size w-full h-9 px-2.5 rounded-lg border border-brand-400 bg-white dark:bg-slate-800 text-[14px] text-slate-900 dark:text-white outline-none" />
  );

  return (
    <div className="flex flex-col h-full min-h-0" onClick={(e) => { if (!e.target.closest('[role=menu]') && !e.target.closest('[aria-expanded]')) { setMenu(null); setProjMenu(null); } }}>
      {/* top: name, search, hide */}
      <div className="shrink-0 h-14 px-3 flex items-center gap-2">
        <BotFace size={26} />
        <span className="flex-1 text-[16px] font-black text-slate-900 dark:text-white">GBT Bot</span>
        <button type="button" onClick={() => { setSearching(!searching); if (searching) setQ(''); }} title="Search chats" aria-label="Search chats" aria-pressed={searching}
          className={cx('w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer', searching ? 'text-brand-700 dark:text-brand-200 bg-slate-200/60 dark:bg-white/10' : 'text-slate-500')}><Search size={18} /></button>
        {onCollapse && <button type="button" onClick={onCollapse} title="Hide sidebar" aria-label="Hide sidebar" className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"><PanelLeftClose size={18} /></button>}
      </div>
      {searching && (
        <div className="shrink-0 px-3 pb-2">
          <label className="relative block">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={q} autoFocus onChange={(e) => setQ(e.target.value)} placeholder="Search all chats" aria-label="Search all chats"
              onKeyDown={(e) => { if (e.key === 'Escape') { setQ(''); setSearching(false); } }}
              className="keep-size w-full h-9 pl-8 pr-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[14px] text-slate-900 dark:text-white outline-none focus:border-brand-400" />
          </label>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
        {/* main menu */}
        <nav aria-label="GBT Bot" className="space-y-px">
          <button type="button" onClick={() => { onNewChat(null); onPicked?.(); }} className={navRowCls(false)}><SquarePen size={17} />New chat</button>
          <button type="button" onClick={() => { onView('scheduled'); onPicked?.(); }} className={navRowCls(view === 'scheduled')}>
            <CalendarClock size={17} /><span className="flex-1 text-left">Scheduled</span>
            {todoCount > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand-600 text-white text-[11px] font-bold inline-flex items-center justify-center">{todoCount}</span>}
          </button>
          <button type="button" onClick={() => { onView('library'); onPicked?.(); }} className={navRowCls(view === 'library')}><LibraryBig size={17} />Library</button>
          <button type="button" onClick={() => navigate('/Agents')} className={navRowCls(false)}><Blocks size={17} />AI apps</button>
          <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className={navRowCls(false)}>
            <LayoutGrid size={17} /><span className="flex-1 text-left">More</span><ChevronDown size={15} className={cx('transition', !more && '-rotate-90')} />
          </button>
          {more && (
            <div className="pl-4 space-y-px">
              <button type="button" onClick={() => { onView('ideas'); onPicked?.(); }} className={navRowCls(view === 'ideas')}><Lightbulb size={16} />Ideas to try</button>
              <button type="button" onClick={() => { onView('help'); onPicked?.(); }} className={navRowCls(view === 'help')}><CircleHelp size={16} />What GBT Bot can do</button>
              {onPanel && <button type="button" onClick={onPanel} className={cx(navRowCls(false), 'max-lg:hidden')}><Minimize2 size={16} />Open as side panel</button>}
            </div>
          )}
        </nav>

        {listError ? <div className="mx-1 mt-4 px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-[13px] text-amber-800 dark:text-amber-200">{listError}</div> : (
          <>
            {/* projects */}
            {!q && (
              <>
                <div className={sectionCls}>
                  <span className="flex-1">Projects</span>
                  <button type="button" onClick={() => setNaming('new')} title="New project" aria-label="New project" className="w-6 h-6 rounded-md inline-flex items-center justify-center hover:bg-slate-200/60 dark:hover:bg-white/10 text-slate-500 cursor-pointer"><Plus size={15} /></button>
                </div>
                <ul className="space-y-px">
                  {naming === 'new' && <li className="px-1">{nameInput('new', '')}</li>}
                  {!projects.length && naming !== 'new' && <li className="px-3 py-1 text-[13px] text-slate-400">No projects yet</li>}
                  {projects.map((p) => (naming === p.id ? <li key={p.id} className="px-1">{nameInput(p.id, p.name)}</li> : (
                    <li key={p.id} className="relative group">
                      <button type="button" onClick={() => { onProject(p.id); onPicked?.(); }} className={cx(navRowCls(view === 'project' && project === p.id), 'pr-9')}>
                        <Folder size={16} className="shrink-0" /><span className="truncate">{p.name}</span>
                        <span className="ml-auto text-[11.5px] text-slate-400 group-hover:hidden">{all.filter((t) => Number(t.project_id) === p.id).length || ''}</span>
                      </button>
                      <button type="button" onClick={() => setProjMenu(projMenu === p.id ? null : p.id)} aria-label={`More for ${p.name}`} aria-expanded={projMenu === p.id}
                        className={cx('absolute right-1 top-1 w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:bg-slate-300/60 dark:hover:bg-white/10 cursor-pointer', projMenu === p.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100')}><MoreHorizontal size={16} /></button>
                      {projMenu === p.id && (
                        <div className="absolute right-1 top-9 z-30 w-44 py-1 rounded-xl bg-white dark:bg-slate-800 shadow-xl ring-1 ring-black/10 dark:ring-white/10 text-[13.5px]" role="menu">
                          <button type="button" role="menuitem" onClick={() => { setProjMenu(null); onNewChat(p.id); onPicked?.(); }} className={menuItemCls}><SquarePen size={14} />New chat here</button>
                          <button type="button" role="menuitem" onClick={() => { setProjMenu(null); setNaming(p.id); }} className={menuItemCls}><Pencil size={14} />Rename</button>
                          <button type="button" role="menuitem" onClick={() => deleteProject(p)} className={cx(menuItemCls, 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10')}><Trash2 size={14} />Delete project</button>
                        </div>
                      )}
                    </li>
                  )))}
                </ul>
              </>
            )}

            {/* chats */}
            {list === null ? <div className="px-3 py-3 text-[13px] text-slate-500"><Loader2 size={14} className="animate-spin inline" /> Loading…</div>
              : !shown.length ? <><div className={sectionCls}>{q ? 'Results' : 'Recents'}</div><div className="px-3 py-1 text-[13px] text-slate-400">{q ? 'No chats match.' : 'Your chats show here.'}</div></>
                : (
                  <>
                    {pinned.length > 0 && <><div className={sectionCls}>Pinned</div>{rows(pinned)}</>}
                    {recent.length > 0 && <><div className={sectionCls}>{q ? 'Results' : 'Recents'}</div>{rows(recent)}</>}
                  </>
                )}
          </>
        )}
      </div>

      {/* me */}
      <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2.5">
        <span className="w-9 h-9 shrink-0 rounded-full bg-brand-600 text-white text-[13px] font-black inline-flex items-center justify-center">{initials}</span>
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-bold text-slate-900 dark:text-white truncate">{me || 'You'}</div>
          <div className="text-[12px] text-slate-500 truncate">{myRoleLabel()} · {localStorage.getItem('workspaceName') || 'GBT Office'}</div>
        </div>
      </div>
    </div>
  );
}

/** Centre views besides the chat. */
function CenterShell({ title, icon: Icon, onMenu, children, action }) {
  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-50 dark:bg-slate-900">
      <div className="shrink-0 h-14 px-3 flex items-center gap-2 border-b border-slate-200/70 dark:border-slate-800">
        {onMenu && <button type="button" onClick={onMenu} className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer" title="Show sidebar" aria-label="Show sidebar"><PanelLeft size={18} /></button>}
        <Icon size={20} className="text-brand-600 dark:text-brand-300" />
        <h1 className="flex-1 min-w-0 truncate text-[16px] font-black text-slate-900 dark:text-white">{title}</h1>
        {action}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-6"><div className="w-full max-w-[760px] mx-auto">{children}</div></div>
    </div>
  );
}

function ScheduledView({ onMenu, onAsk, onChanged }) {
  const toast = useToast();
  const [todos, setTodos] = useState(null);
  const load = useCallback(async () => {
    const r = await api('getBotReminders');
    setTodos(r?.error === 'False' ? r.data.reminders : []);
  }, []);
  useEffect(() => { load(); }, [load]);
  const tick = async (t, remove) => {
    const r = await api('doneBotReminder', { id: t.id, remove });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not update'); return; }
    setTodos((l) => (l || []).filter((x) => x.id !== t.id));
    onChanged?.();
  };
  const timed = (todos || []).filter((t) => t.due_at);
  const plain = (todos || []).filter((t) => !t.due_at);
  const fmt = (d) => new Date(d).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const late = (d) => new Date(d) < new Date();
  const row = (t) => (
    <li key={t.id} className="group flex items-center gap-3 px-4 py-3 border-t first:border-t-0 border-slate-100 dark:border-slate-700">
      <button type="button" onClick={() => tick(t)} aria-label={`Mark “${t.text}” done`} className="w-5 h-5 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-600 hover:border-ok-600 hover:bg-ok-50 cursor-pointer" />
      <div className="flex-1 min-w-0">
        <div className="text-[14.5px] text-slate-900 dark:text-white">{t.text}</div>
        {t.due_at && <div className={cx('text-[12.5px] mt-0.5 inline-flex items-center gap-1', late(t.due_at) ? 'text-red-600 dark:text-red-400' : 'text-brand-600 dark:text-brand-300')}><Clock size={12} />{fmt(t.due_at)}{late(t.due_at) && ' · overdue'}</div>}
      </div>
      <button type="button" onClick={() => tick(t, true)} aria-label={`Delete “${t.text}”`} className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"><Trash2 size={15} /></button>
    </li>
  );
  const card = 'rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden';
  return (
    <CenterShell title="Scheduled" icon={CalendarClock} onMenu={onMenu}
      action={<button type="button" onClick={() => onAsk('Remind me to ')} className="h-9 px-3.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Plus size={16} />New reminder</button>}>
      <p className="text-[14px] text-slate-600 dark:text-slate-400 mb-4">Reminders and to-dos you asked GBT Bot to keep. When one is due, it pops up wherever you are in GBT Office.</p>
      {todos === null ? <div className="text-slate-500 text-[14px]"><Loader2 size={15} className="animate-spin inline" /> Loading…</div>
        : !todos.length ? (
          <div className={cx(card, 'p-8 text-center')}>
            <CalendarClock size={32} className="mx-auto text-brand-400" />
            <div className="mt-2 text-[15px] font-bold text-slate-900 dark:text-white">Nothing scheduled</div>
            <div className="mt-1 text-[13.5px] text-slate-500">Try “Remind me to call the client at 4 pm” or “Add a to-do: send the offer letter”.</div>
          </div>
        ) : (
          <div className="space-y-5">
            {timed.length > 0 && <section><h2 className="text-[12px] font-black uppercase tracking-wider text-slate-400 mb-2">Reminders</h2><ul className={card}>{timed.map(row)}</ul></section>}
            {plain.length > 0 && <section><h2 className="text-[12px] font-black uppercase tracking-wider text-slate-400 mb-2">To-dos</h2><ul className={card}>{plain.map(row)}</ul></section>}
          </div>
        )}
    </CenterShell>
  );
}

function LibraryView({ onMenu }) {
  const navigate = useNavigate();
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [files, setFiles] = useState(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      const kinds = kind === 'all' ? ['doc', 'sheet'] : [kind];
      const lists = await Promise.all(kinds.map((k) => api('listOfficeFiles', { kind: k, filter: 'recent', q }).then((r) => (r?.error === 'False' ? (r.data || []).map((f) => ({ ...f, kind: f.kind || k })) : []))));
      if (live) setFiles(lists.flat().sort((a, b) => new Date(b.date_updated || 0) - new Date(a.date_updated || 0)).slice(0, 60));
    }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [kind, q]);
  const tabCls = (on) => cx('h-8 px-3 rounded-full text-[13px] font-bold cursor-pointer border', on ? 'bg-brand-700 border-brand-700 text-white' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-brand-300');
  return (
    <CenterShell title="Library" icon={LibraryBig} onMenu={onMenu}>
      <p className="text-[14px] text-slate-600 dark:text-slate-400 mb-4">Your recent Docs and Sheets, including the ones GBT Bot made for you.</p>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {[['all', 'All'], ['doc', 'Docs'], ['sheet', 'Sheets']].map(([k, l]) => <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k} className={tabCls(kind === k)}>{l}</button>)}
        <label className="relative ml-auto w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search the library"
            className="keep-size w-full h-9 pl-8 pr-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[14px] text-slate-900 dark:text-white outline-none focus:border-brand-400" />
        </label>
      </div>
      {files === null ? <div className="text-slate-500 text-[14px]"><Loader2 size={15} className="animate-spin inline" /> Loading…</div>
        : !files.length ? <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-8 text-center text-[14px] text-slate-500">{q ? 'Nothing matches that name.' : 'No files yet. Ask GBT Bot to “Write my daily work report as a doc”.'}</div>
          : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {files.map((f) => (
                <button key={`${f.kind}${f.id}`} type="button" onClick={() => navigate(`/${f.kind === 'sheet' ? 'Sheets' : 'Docs'}/${f.id}`)}
                  className="text-left p-3.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm hover:border-brand-300 hover:shadow-md transition cursor-pointer flex gap-3 items-start">
                  <span className={cx('w-10 h-10 shrink-0 rounded-xl inline-flex items-center justify-center', f.kind === 'sheet' ? 'bg-ok-50 text-ok-700' : 'bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-200')}>
                    {f.kind === 'sheet' ? <Sheet size={19} /> : <FileText size={19} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-bold text-slate-900 dark:text-white truncate">{f.title || 'Untitled'}</span>
                    <span className="block text-[12px] text-slate-500 truncate">{f.kind === 'sheet' ? 'Sheet' : 'Doc'}{f.owner_name ? ` · ${f.owner_name}` : ''}</span>
                    {f.date_updated && <span className="block text-[12px] text-slate-400">{new Date(f.date_updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
    </CenterShell>
  );
}

const IDEAS = [
  { title: 'Find', icon: Search, items: ['Which of my candidates are in interviews?', 'Find the offer letter doc', 'Who is in the Sales team?', 'Show me candidates for Java roles'] },
  { title: 'Catch up', icon: MessagesSquare, items: ['Summarise my unread chats', 'What’s new in my inbox?', 'What meetings do I have this week?', 'Who is on leave this week?'] },
  { title: 'Write', icon: FilePlus2, items: ['Write my daily work report', 'Draft an email to a client about a follow-up call', 'Make a doc with interview questions for a React developer', 'Make a sheet to track this week’s calls'] },
  { title: 'Get things done', icon: CalendarClock, items: ['Punch me in', 'Set up a meeting tomorrow at 11 with my manager', 'Remind me to call the client at 4 pm', 'Apply for leave next Friday'] },
];
function IdeasView({ onMenu, onAsk }) {
  return (
    <CenterShell title="Ideas to try" icon={Lightbulb} onMenu={onMenu}>
      <p className="text-[14px] text-slate-600 dark:text-slate-400 mb-4">Pick one to start a chat. You can change the words before you send.</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {IDEAS.map((g) => (
          <section key={g.title} className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm p-4">
            <h2 className="flex items-center gap-2 text-[14.5px] font-black text-slate-900 dark:text-white"><span className="w-8 h-8 rounded-lg bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-200 inline-flex items-center justify-center"><g.icon size={16} /></span>{g.title}</h2>
            <ul className="mt-2 space-y-1">
              {g.items.map((t) => <li key={t}><button type="button" onClick={() => onAsk(t)} className="w-full text-left text-[13.5px] px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-brand-50 dark:hover:bg-white/5 hover:text-brand-800 dark:hover:text-white cursor-pointer">{t}</button></li>)}
            </ul>
          </section>
        ))}
      </div>
    </CenterShell>
  );
}

function HelpView({ onMenu, onAsk }) {
  const items = [
    [Search, 'Finds things', 'People, chats, files, candidates, sales, meetings, leave and attendance. Only what you can already see.'],
    [FilePlus2, 'Writes for you', 'Docs, sheets, emails, messages and your daily work report.'],
    [CalendarClock, 'Gets work done', 'Punch in or out, book meetings, apply for leave, keep reminders.'],
    [ShieldCheck, 'Asks first', 'Before it sends, creates or changes anything, it shows you what it will do and waits for “Yes, do it”.'],
    [Paperclip, 'Reads your files', 'Attach a text file (.txt, .csv, .md…) and ask about it.'],
    [Folder, 'Keeps you organised', 'Pin chats, sort them into projects, and search everything you asked before.'],
  ];
  return (
    <CenterShell title="What GBT Bot can do" icon={CircleHelp} onMenu={onMenu}>
      <div className="grid sm:grid-cols-2 gap-3">
        {items.map(([I, t, d]) => (
          <div key={t} className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm p-4 flex gap-3">
            <span className="w-9 h-9 shrink-0 rounded-xl bg-brand-50 dark:bg-brand-900/50 text-brand-700 dark:text-brand-200 inline-flex items-center justify-center"><I size={17} /></span>
            <div><div className="text-[14.5px] font-black text-slate-900 dark:text-white">{t}</div><div className="mt-0.5 text-[13.5px] text-slate-600 dark:text-slate-400">{d}</div></div>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onAsk('')} className="mt-5 h-10 px-4 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"><SquarePen size={16} />Start a chat</button>
    </CenterShell>
  );
}

function ProjectView({ id, onMenu, onNewChat, refreshKey }) {
  const [data, setData] = useState(null);
  useEffect(() => { api('getBotThreads', {}).then((r) => setData(r?.error === 'False' ? r.data : { threads: [], projects: [] })); }, [id, refreshKey]);
  const p = data?.projects?.find((x) => x.id === id);
  const chats = (data?.threads || []).filter((t) => Number(t.project_id) === id);
  return (
    <CenterShell title={p?.name || 'Project'} icon={Folder} onMenu={onMenu}
      action={<button type="button" onClick={() => onNewChat(id)} className="h-9 px-3.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><SquarePen size={16} />New chat here</button>}>
      {data === null ? <div className="text-slate-500 text-[14px]"><Loader2 size={15} className="animate-spin inline" /> Loading…</div>
        : !chats.length ? <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-8 text-center text-[14px] text-slate-500">No chats in this project yet. Start one here, or move a chat in from its “…” menu.</div>
          : (
            <ul className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
              {chats.map((t) => (
                <li key={t.thread} className="border-t first:border-t-0 border-slate-100 dark:border-slate-700">
                  <button type="button" onClick={() => setBotThread(t.thread) || window.dispatchEvent(new CustomEvent('gbt_bot_view', { detail: 'chat' }))}
                    className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
                    <MessagesSquare size={16} className="shrink-0 text-slate-400" />
                    <span className="flex-1 min-w-0 truncate text-[14.5px] text-slate-900 dark:text-white">{t.title}</span>
                    <span className="text-[12px] text-slate-400">{t.date_updated ? new Date(t.date_updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
    </CenterShell>
  );
}

/** The full-page GBT Bot (route /Bot). */
export function BotPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const thread = useBotThread();
  const [open, setOpen] = useState(() => !isPhone() && localStorage.getItem('gbtBotHistory') !== '0'); // sidebar
  const [view, setView] = useState('chat');
  const [project, setProject] = useState(null);
  const [prefill, setPrefill] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [todoCount, setTodoCount] = useState(0);
  const toggle = (v) => { setOpen(v); if (!isPhone()) localStorage.setItem('gbtBotHistory', v ? '1' : '0'); };
  useEffect(() => {
    const on = (e) => setView(e.detail || 'chat');
    window.addEventListener('gbt_bot_view', on);
    return () => window.removeEventListener('gbt_bot_view', on);
  }, []);
  useEffect(() => { api('getBotReminders').then((r) => setTodoCount(r?.error === 'False' ? r.data.reminders.length : 0)); }, [refreshKey, view]);
  const newChat = async (projectId) => {
    const r = await api('newBotThread', { thread, project_id: projectId || undefined });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not start a new chat'); return; }
    setBotThread(r.data.thread);
    setView('chat');
    setRefreshKey((k) => k + 1);
  };
  const ask = async (text) => { await newChat(null); setPrefill({ text, at: Date.now() }); };
  const toPanel = () => { if ((window.history.state?.idx || 0) > 0) navigate(-1); else navigate('/'); setTimeout(() => openBot(), 50); };
  if (!botAllowed()) return <div className="p-8 text-slate-500">GBT Bot is for staff accounts.</div>;
  const onMenu = !open || isPhone() ? () => toggle(true) : null;
  const changed = () => setRefreshKey((k) => k + 1);
  return (
    <div className="relative h-full min-h-0 flex bg-slate-50 dark:bg-slate-900">
      {/* sidebar: a column on wide screens, a slide-over on phones */}
      {open && <div className="lg:hidden fixed inset-0 z-[65] bg-black/40" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside aria-label="GBT Bot menu" className={cx(
        'shrink-0 w-72 bg-slate-100 dark:bg-[rgb(0_0_0/0.25)] border-r border-slate-200 dark:border-slate-800',
        'max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-[66] max-lg:shadow-2xl max-lg:transition-transform max-lg:bg-slate-100 max-lg:dark:bg-slate-900',
        open ? 'max-lg:translate-x-0' : 'max-lg:-translate-x-full lg:hidden',
      )} style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <BotSidebar refreshKey={refreshKey} view={view} project={project} todoCount={todoCount}
          onView={setView} onProject={(id) => { setProject(id); setView(id ? 'project' : 'chat'); }}
          onNewChat={newChat} onPicked={() => { if (isPhone()) setOpen(false); }} onCollapse={() => toggle(false)} onPanel={toPanel} onChanged={() => setRefreshKey((k) => k + 1)} />
      </aside>
      <div className="flex-1 min-w-0 min-h-0">
        {view === 'scheduled' ? <ScheduledView onMenu={onMenu} onAsk={ask} onChanged={changed} />
          : view === 'library' ? <LibraryView onMenu={onMenu} />
            : view === 'ideas' ? <IdeasView onMenu={onMenu} onAsk={ask} />
              : view === 'help' ? <HelpView onMenu={onMenu} onAsk={ask} />
                : view === 'project' && project ? <ProjectView id={project} onMenu={onMenu} onNewChat={newChat} refreshKey={refreshKey} />
                  : <Conversation full onMenu={onMenu} onCollapse={toPanel} onChanged={changed} prefill={prefill} onNewChat={() => newChat(null)} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ side panel */
/** The side panel (mounted once in the app layout) + the to-do reminders that pop up when due. */
export function BotPanel() {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const onBotPage = /^\/bot\b/i.test(location.pathname);
  useEffect(() => {
    const on = () => { if (isPhone()) navigate('/Bot'); else setOpen(true); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener(BOT_EVENT, on);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener(BOT_EVENT, on); window.removeEventListener('keydown', key); };
  }, [navigate]);
  useEffect(() => { if (onBotPage) setOpen(false); }, [onBotPage]);
  // reminders: look every minute
  useEffect(() => {
    if (!botAllowed()) return undefined;
    let stop = false;
    const check = async () => {
      if (document.hidden) return;
      const r = await api('getBotReminders');
      if (stop || r?.error !== 'False') return;
      for (const t of r.data.due_now || []) {
        toast(`⏰ Reminder: ${t.text}`, { duration: 20000 });
        try { if (window.Notification?.permission === 'granted') new window.Notification('GBT Bot reminder', { body: t.text }); } catch { /* ignore */ }
      }
    };
    const first = setTimeout(check, 5000);
    const timer = setInterval(check, 60000);
    return () => { stop = true; clearTimeout(first); clearInterval(timer); };
  }, [toast]);
  if (!open || onBotPage || !botAllowed()) return null;
  return (
    <div className="fixed z-[70] inset-0 lg:inset-auto lg:right-3 lg:top-12 lg:bottom-3 lg:w-[420px] bg-white dark:bg-slate-900 lg:rounded-2xl shadow-2xl ring-1 ring-black/10 dark:ring-white/10 overflow-hidden flex flex-col"
      role="dialog" aria-label="GBT Bot" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
      <Conversation onClose={() => setOpen(false)} onExpand={() => { setOpen(false); navigate('/Bot'); }} />
    </div>
  );
}

/** Top-bar button. */
export function BotButton({ className = '' }) {
  // Not where the Bot page is switched off (the staff phone app): a button that goes nowhere looks broken
  if (!botAllowed() || !pathAllowed('/Bot')) return null;
  return (
    <button type="button" onClick={() => openBot()} title="Ask GBT Bot" aria-label="Open GBT Bot"
      className={cx('flex items-center justify-center rounded-md hover:bg-white/15 cursor-pointer', className)}>
      <BotFace size={20} />
    </button>
  );
}
