import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot, Workflow, LayoutGrid, Search, Plus, Settings2, Trash2, Loader2, ArrowLeft, Send, Copy, Check, Lock,
  CalendarCheck, Sheet as SheetIcon, Ticket, HardDrive, CalendarDays, Video, Mail as MailIcon, GitBranch, Sparkles, MessageSquare, Server,
} from 'lucide-react';
import { api, Modal, Btn, cx, iconBtn } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { BotFace } from './GBTBot';

/**
 * AI Hub: AI assistants (Claude, ChatGPT) to chat with, plus Automations and Connections (coming next).
 * The Admin installs an agent with the company's API key; everyone allowed can then chat with it. Chats are private.
 */
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800';
const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[15px] text-slate-900 dark:text-white outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/25';
const label = 'block text-[13px] font-bold text-slate-700 dark:text-slate-300 mb-1';
const ROLE_OPTIONS = [[1, 'Admin'], [2, 'HR'], [3, 'Managers'], [4, 'Recruiters & staff']];

const LOGO = {
  claude: { bg: 'bg-brand-600', letter: 'C' },
  chatgpt: { bg: 'bg-brand-800', letter: 'G' },
  local: { bg: 'bg-ok-600', letter: 'L' },
};
const AgentLogo = ({ id, size = 40 }) => {
  const l = LOGO[id] || { bg: 'bg-brand-700', letter: '?' };
  return (
    <span className={cx('shrink-0 inline-flex items-center justify-center rounded-lg text-white font-black', l.bg)}
      style={{ width: size, height: size, fontSize: size * 0.45 }} aria-hidden="true">
      {id === 'claude' ? <Sparkles size={size * 0.55} /> : id === 'local' ? <Server size={size * 0.5} /> : l.letter}
    </span>
  );
};

/* What comes next: shown honestly as "coming next", not as working buttons */
const SOON_AGENTS = [
  { id: 'jira', name: 'Jira', maker: 'Atlassian', description: 'Track Jira issues from GBT Office.', icon: Ticket, bg: 'bg-brand-500' },
  { id: 'github', name: 'GitHub', maker: 'GitHub', description: 'See code changes and issues next to your team chat.', icon: GitBranch, bg: 'bg-slate-700' },
];
const WORKFLOWS = [
  { name: 'Monday team update', text: 'Each Monday, GBT asks everyone for their plan for the week and gathers the replies in one place.', icon: CalendarCheck, bg: 'bg-ok-600' },
  { name: 'Replies to a spreadsheet', text: 'Collect answers people give in chat into a GBT Sheet, one row each.', icon: SheetIcon, bg: 'bg-brand-600' },
  { name: 'Ticket from a message', text: 'Turn any chat message into a tracked task for your team.', icon: Ticket, bg: 'bg-brand-500' },
  { name: 'First-week guide', text: 'Greet a new joiner and walk them through their first days, step by step.', icon: Sparkles, bg: 'bg-brand-400' },
];
const APPS = [
  { name: 'Google Drive', text: 'Open and attach Drive files from GBT Office.', icon: HardDrive, bg: 'bg-brand-600' },
  { name: 'Google Calendar', text: 'Bring your Google events into the GBT calendar.', icon: CalendarDays, bg: 'bg-brand-500' },
  { name: 'Jira Cloud', text: 'Create and follow Jira issues.', icon: Ticket, bg: 'bg-brand-500' },
  { name: 'Zoom', text: 'Add Zoom links to your GBT meetings.', icon: Video, bg: 'bg-brand-700' },
  { name: 'Outlook', text: 'See Outlook mail and events alongside GBT Mail.', icon: MailIcon, bg: 'bg-slate-600' },
];

const SoonIcon = ({ icon: Icon, bg }) => (
  <span className={cx('shrink-0 w-10 h-10 rounded-lg inline-flex items-center justify-center text-white', bg)} aria-hidden="true"><Icon size={20} /></span>
);
const SoonTag = () => <span className="text-[12px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">Coming next</span>;

/* ------------------------------------------------------------------ messages */
/** Text with ``` code blocks: code shown in a box with a Copy button, the rest keeps its line breaks. */
function MessageText({ text }) {
  const parts = String(text || '').split(/```/);
  return (
    <div className="text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 break-words">
      {parts.map((p, i) => (i % 2 === 1
        ? <CodeBlock key={i} code={p} />
        : p && <div key={i} className="whitespace-pre-wrap">{p.replace(/^\n+|\n+$/g, '')}</div>))}
    </div>
  );
}
function CodeBlock({ code }) {
  const [copied, setCopied] = useState(false);
  const nl = code.indexOf('\n');
  const lang = nl > 0 && /^[\w+#.-]{1,20}$/.test(code.slice(0, nl).trim()) ? code.slice(0, nl).trim() : '';
  const body = (lang ? code.slice(nl + 1) : code).replace(/\n$/, '');
  return (
    <div className="my-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
      <div className="flex items-center px-3 h-8 border-b border-slate-200 dark:border-slate-700 text-[12px] text-slate-500">
        <span className="flex-1">{lang || 'code'}</span>
        <button type="button" className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          onClick={() => { navigator.clipboard?.writeText(body); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          {copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[13px] leading-snug"><code>{body}</code></pre>
    </div>
  );
}

/* ------------------------------------------------------------------ chat with one agent */
function AgentChat({ agent, onBack, onUsed }) {
  const toast = useToast();
  const [chats, setChats] = useState(null);
  const [chatId, setChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const endRef = useRef(null);
  const boxRef = useRef(null);
  const openId = useRef(null);
  const waiting = messages.some((m) => m.status === 'PENDING');

  const loadChats = useCallback(async () => {
    const r = await api('getAgentChats');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load your chats'); setChats([]); return; }
    setChats((r.data.chats || []).filter((c) => c.provider === agent.id));
  }, [agent.id, toast]);
  useEffect(() => { loadChats(); }, [loadChats]);

  const openChat = useCallback(async (id, quiet) => {
    openId.current = id;
    setChatId(id);
    if (!id) { setMessages([]); return; }
    if (!quiet) setLoadingChat(true);
    const r = await api('getAgentChat', { id });
    if (openId.current !== id) return;
    setLoadingChat(false);
    if (r?.error !== 'False') { if (!quiet) toast.error(r?.message || 'Could not open this chat'); return; }
    setMessages(r.data.messages || []);
  }, [toast]);

  // while an answer is on its way, look again every 2 seconds
  useEffect(() => {
    if (!waiting || !chatId) return undefined;
    const t = setTimeout(async () => {
      await openChat(chatId, true);
      loadChats();
    }, 2000);
    return () => clearTimeout(t);
  }, [waiting, chatId, messages, openChat, loadChats]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages]);
  useEffect(() => { boxRef.current?.focus(); }, [chatId]);

  const send = async () => {
    const t = text.trim();
    if (!t || sending || waiting) return;
    setSending(true);
    const r = await api('askAgent', { agent: agent.id, chat_id: chatId, text: t });
    setSending(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not send'); return; }
    setText('');
    onUsed?.();
    openId.current = r.data.chat_id;
    setChatId(r.data.chat_id);
    setMessages((m) => [...m,
      { id: r.data.user_message_id, role: 'user', content: t, status: 'OK' },
      { id: r.data.answer_id, role: 'assistant', content: '', status: 'PENDING' }]);
    loadChats();
  };

  const remove = async (c) => {
    if (!window.confirm(`Delete the chat “${c.title}”? This cannot be undone.`)) return;
    const r = await api('deleteAgentChat', { id: c.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not delete'); return; }
    if (chatId === c.id) openChat(null);
    loadChats();
  };

  return (
    <div className="flex-1 min-h-0 flex">
      {/* past chats */}
      <div className="hidden md:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        <div className="p-3 flex items-center gap-2">
          <button type="button" className={iconBtn} onClick={onBack} aria-label="Back to all agents"><ArrowLeft size={18} /></button>
          <AgentLogo id={agent.id} size={28} />
          <span className="flex-1 font-black text-slate-900 dark:text-white truncate">{agent.name}</span>
        </div>
        <div className="px-3 pb-2">
          <Btn className="w-full" onClick={() => openChat(null)}><Plus size={16} />New chat</Btn>
        </div>
        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {chats === null ? <div className="p-3 text-slate-500 text-[14px]"><Loader2 size={16} className="animate-spin inline" /> Loading…</div>
            : !chats.length ? <div className="p-3 text-slate-500 text-[14px]">Your chats with {agent.name} show here. Only you can see them.</div>
              : chats.map((c) => (
                <div key={c.id} className={cx('group flex items-center rounded-md', chatId === c.id ? 'bg-brand-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-white/5 text-slate-800 dark:text-slate-200')}>
                  <button type="button" onClick={() => openChat(c.id)} className="flex-1 min-w-0 text-left px-2.5 h-9 truncate text-[14px] cursor-pointer">{c.title}</button>
                  <button type="button" onClick={() => remove(c)} aria-label={`Delete chat ${c.title}`}
                    className={cx('w-8 h-8 shrink-0 inline-flex items-center justify-center rounded-md opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer', chatId === c.id ? 'hover:bg-white/20' : 'hover:bg-slate-200 dark:hover:bg-white/10')}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
        </div>
      </div>

      {/* the conversation */}
      <div className="flex-1 min-w-0 flex flex-col bg-white dark:bg-slate-900">
        <div className="md:hidden flex items-center gap-2 p-3 border-b border-slate-200 dark:border-slate-700">
          <button type="button" className={iconBtn} onClick={onBack} aria-label="Back to all agents"><ArrowLeft size={18} /></button>
          <AgentLogo id={agent.id} size={26} />
          <span className="flex-1 font-black text-slate-900 dark:text-white">{agent.name}</span>
          <Btn onClick={() => openChat(null)}><Plus size={16} />New</Btn>
        </div>
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
            {loadingChat ? <div className="text-slate-500"><Loader2 size={16} className="animate-spin inline" /> Opening…</div>
              : !messages.length ? (
                <div className="text-center pt-16">
                  <div className="inline-block"><AgentLogo id={agent.id} size={56} /></div>
                  <h2 className="mt-3 text-[22px] font-black text-slate-900 dark:text-white">Ask {agent.name}</h2>
                  <p className="mt-1 text-slate-600 dark:text-slate-400 text-[15px]">Write, summarise, plan, or paste something in and ask about it.</p>
                  <p className="mt-1 text-slate-500 text-[13px] inline-flex items-center gap-1"><Lock size={12} />Only you can see this chat. What you send goes to {agent.maker} to get the answer.</p>
                </div>
              ) : messages.map((m) => (
                <div key={m.id} className="flex gap-3">
                  {m.role === 'user'
                    ? <span className="shrink-0 w-8 h-8 rounded-lg bg-brand-800 text-white inline-flex items-center justify-center"><MessageSquare size={15} /></span>
                    : <AgentLogo id={agent.id} size={32} />}
                  <div className="flex-1 min-w-0">
                    <div className="text-[14px] font-black text-slate-900 dark:text-white mb-0.5">{m.role === 'user' ? 'You' : agent.name}</div>
                    {m.status === 'PENDING'
                      ? <div className="text-slate-500 text-[15px] inline-flex items-center gap-2"><Loader2 size={15} className="animate-spin" />Thinking…</div>
                      : <div className={cx(m.status === 'ERROR' && 'text-red-600')}>{m.status === 'ERROR' ? <div className="text-[15px] text-red-600">{m.content}</div> : <MessageText text={m.content} />}</div>}
                  </div>
                </div>
              ))}
            <div ref={endRef} />
          </div>
        </div>
        <div className="border-t border-slate-200 dark:border-slate-700 p-3">
          <div className="max-w-3xl mx-auto flex items-end gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-2 focus-within:border-brand-600">
            <textarea ref={boxRef} rows={1} value={text} maxLength={20000}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
              placeholder={waiting ? `${agent.name} is answering…` : `Message ${agent.name}`}
              aria-label={`Message ${agent.name}`}
              className="flex-1 resize-none max-h-48 min-h-[36px] px-2 py-1.5 bg-transparent outline-none text-[15px] text-slate-900 dark:text-white"
              style={{ height: Math.min(192, 36 + (text.split('\n').length - 1) * 22) }} />
            <button type="button" onClick={send} disabled={!text.trim() || sending || waiting} aria-label="Send"
              className="w-9 h-9 shrink-0 rounded-lg bg-ok-600 hover:bg-ok-700 text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            </button>
          </div>
          <div className="max-w-3xl mx-auto mt-1 text-[12px] text-slate-500">Enter to send · Shift+Enter for a new line · AI can make mistakes, so check important facts.</div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Admin: install / settings */
function AgentSettings({ agent, onClose, onSaved }) {
  const toast = useToast();
  const [key, setKey] = useState('');
  const [url, setUrl] = useState(agent.base_url || 'http://127.0.0.1:11434');
  const [model, setModel] = useState(agent.model || '');
  const [roles, setRoles] = useState(agent.roles || [1, 2, 3, 4]);
  const [limit, setLimit] = useState(agent.daily_limit || 50);
  const [busy, setBusy] = useState(false);

  const save = async (patch) => {
    setBusy(true);
    const r = await api('saveAgent', { id: agent.id, model, roles, daily_limit: Number(limit), ...(agent.local ? { base_url: url.trim() } : key.trim() ? { api_key: key.trim() } : {}), ...patch });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message || 'Saved');
    onSaved();
  };
  const toggleRole = (n) => setRoles((rs) => (rs.includes(n) ? rs.filter((x) => x !== n) : [...rs, n]));

  return (
    <Modal title={agent.installed ? `${agent.name} settings` : `Install ${agent.name}`} onClose={onClose} wide
      footer={<>
        {agent.installed && <Btn danger disabled={busy} onClick={() => save({ installed: false })} className="mr-auto">Uninstall</Btn>}
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn primary disabled={busy || (!agent.local && !agent.key_set && !key.trim()) || (agent.local && !model.trim())} onClick={() => save({ installed: true })}>
          {busy && <Loader2 size={15} className="animate-spin" />}{agent.installed ? 'Save' : 'Install'}
        </Btn>
      </>}>
      <div className="space-y-4">
        <div className="flex gap-3 items-start">
          <AgentLogo id={agent.id} size={44} />
          <p className="text-[14px] text-slate-600 dark:text-slate-300">{agent.description}{agent.local ? '' : ` Made by ${agent.maker}.`}</p>
        </div>
        {agent.local ? (
          <>
            <div className="rounded-lg bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/30 p-3 text-[13.5px] text-green-900 dark:text-green-200">
              The model runs on your own server with Ollama: no API key, no cost per message, and what people type never leaves your server.
              Small models are quicker but less clever than Claude or ChatGPT; give the server at least 8 GB of memory.
            </div>
            <div>
              <label className={label} htmlFor="agent-url">Ollama address</label>
              <input id="agent-url" className={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://127.0.0.1:11434" spellCheck={false} />
              <p className="mt-1 text-[12.5px] text-slate-500">
                On the server: install Ollama (ollama.com/download), then run <code>ollama pull qwen2.5:3b</code>. Install checks that GBT Office can reach it.
              </p>
            </div>
          </>
        ) : (
          <>
          <div className="rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3 text-[13.5px] text-amber-900 dark:text-amber-200">
          What people type to {agent.name} is sent to {agent.maker} to get the answer, and {agent.maker} bills your company’s API account for it.
          Each person’s chats are private to them. Ask people not to paste passwords or bank details.
          </div>
          <div>
          <label className={label} htmlFor="agent-key">{agent.maker} API key</label>
          {agent.key_set && (
            <p className="text-[13px] text-slate-600 dark:text-slate-400 mb-1">
              Using a key ending {agent.key_tail} ({agent.key_source}). Leave this empty to keep it.
            </p>
          )}
          <input id="agent-key" type="password" autoComplete="off" spellCheck={false} className={input}
            placeholder={agent.key_set ? 'Paste a new key to replace it' : `Paste the key (starts with ${String(agent.key_hint || '').replace('…', '')})`}
            value={key} onChange={(e) => setKey(e.target.value)} />
          <p className="mt-1 text-[12.5px] text-slate-500">
            The key is checked with {agent.maker}, then kept encrypted on the server. It is never shown again.
            {agent.id === 'claude' ? ' Get one at console.anthropic.com → API keys.' : ' Get one at platform.openai.com → API keys.'}
          </p>
          </div>
          </>
        )}
        <div>
          <label className={label} htmlFor="agent-model">Model</label>
          {agent.models ? (
            <select id="agent-model" className={input} value={model} onChange={(e) => setModel(e.target.value)}>
              {agent.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          ) : (
            <input id="agent-model" className={input} value={model} onChange={(e) => setModel(e.target.value)} placeholder={agent.local ? 'qwen2.5:3b' : 'gpt-5'} spellCheck={false} />
          )}
        </div>
        <fieldset>
          <legend className={label}>Who can use it</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {ROLE_OPTIONS.map(([n, name]) => (
              <label key={n} className="inline-flex items-center gap-2 text-[14px] text-slate-800 dark:text-slate-200">
                <input type="checkbox" checked={roles.includes(n)} disabled={n === 1} onChange={() => toggleRole(n)} />{name}
              </label>
            ))}
          </div>
          <p className="mt-1 text-[12.5px] text-slate-500">Candidates never see agents.</p>
        </fieldset>
        <div>
          <label className={label} htmlFor="agent-limit">Messages each person may send a day</label>
          <input id="agent-limit" type="number" min={1} max={1000} className={cx(input, 'max-w-[140px]')} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </div>
        {agent.installed && agent.key_source === 'saved in AI Hub' && (
          <button type="button" className="text-[13px] text-red-600 hover:underline cursor-pointer" disabled={busy}
            onClick={() => window.confirm('Remove the saved key? The agent stops working until a key is added again.') && save({ remove_key: true, installed: agent.id === 'claude' })}>
            Remove the saved key
          </button>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ page */
export default function Agents() {
  const toast = useToast();
  const [section, setSection] = useState('agents');
  const [tab, setTab] = useState('installed');
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);       // agent being chatted with
  const [editing, setEditing] = useState(null); // agent in the settings dialog

  const load = useCallback(async () => {
    const r = await api('getAgents');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not load the agents'); setData({ agents: [], can_manage: false }); return; }
    setData(r.data);
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  if (open) return <div className="h-full flex flex-col"><AgentChat agent={open} onBack={() => { setOpen(null); load(); }} onUsed={load} /></div>;

  const agents = data?.agents || [];
  const admin = !!data?.can_manage;
  const match = (a) => !q.trim() || `${a.name} ${a.maker} ${a.description}`.toLowerCase().includes(q.trim().toLowerCase());
  const installed = agents.filter((a) => a.installed && match(a));
  const library = agents.filter(match);

  const nav = [
    { id: 'agents', label: 'AI assistants', icon: Bot },
    { id: 'workflows', label: 'Automations', icon: Workflow },
    { id: 'apps', label: 'Connections', icon: LayoutGrid },
  ];

  const AgentCard = ({ a }) => (
    <div className={cx(card, 'p-4 flex flex-col gap-3')}>
      <div className="flex items-start gap-3">
        <AgentLogo id={a.id} />
        <div className="flex-1 min-w-0">
          <div className="font-black text-slate-900 dark:text-white">{a.name}</div>
          <div className="text-[13px] text-slate-500">{a.maker}</div>
        </div>
        {a.installed && <span className="text-[12px] font-bold px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-500/15 text-green-800 dark:text-green-300">Installed</span>}
      </div>
      <p className="text-[14px] text-slate-600 dark:text-slate-300 flex-1">{a.description}</p>
      <div className="flex gap-2 flex-wrap">
        {a.usable && <Btn primary onClick={() => setOpen(a)}><MessageSquare size={15} />Chat</Btn>}
        {admin && <Btn onClick={() => setEditing(a)}>{a.installed ? <><Settings2 size={15} />Settings</> : <><Plus size={15} />Install</>}</Btn>}
        {!admin && !a.installed && <span className="text-[13px] text-slate-500">Ask your Admin to install it.</span>}
        {!admin && a.installed && !a.usable && <span className="text-[13px] text-slate-500">Not turned on for your role.</span>}
      </div>
    </div>
  );

  return (
    <div className="h-full flex flex-col md:flex-row bg-slate-50 dark:bg-slate-900">
      {/* sections */}
      <nav aria-label="AI Hub" className="md:w-56 shrink-0 md:border-r border-b md:border-b-0 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
        <h1 className="hidden md:block text-[18px] font-black text-slate-900 dark:text-white px-2 mb-2">AI Hub</h1>
        <div className="flex md:flex-col gap-1">
          {nav.map((n) => (
            <button key={n.id} type="button" onClick={() => setSection(n.id)} aria-current={section === n.id ? 'page' : undefined}
              className={cx('flex items-center gap-2 h-9 px-2.5 rounded-md text-[14.5px] cursor-pointer',
                section === n.id ? 'bg-brand-800 text-white font-bold' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5')}>
              <n.icon size={16} />{n.label}
            </button>
          ))}
        </div>
      </nav>

      <main className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-5xl mx-auto p-4 md:p-6">
          {section === 'agents' && (
            <>
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <h2 className="flex-1 text-[24px] font-black text-slate-900 dark:text-white">AI assistants</h2>
                <div className="relative w-full sm:w-64">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input className={cx(input, 'pl-9')} placeholder="Search assistants" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search assistants" />
                </div>
              </div>
              <div role="tablist" className="flex gap-5 border-b border-slate-200 dark:border-slate-700 mb-5">
                {[['installed', 'Ready to use'], ['library', 'Browse']].map(([id, name]) => (
                  <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
                    className={cx('pb-2 -mb-px text-[15px] font-bold border-b-2 cursor-pointer', tab === id ? 'border-brand-800 dark:border-white text-slate-900 dark:text-white' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200')}>
                    {name}
                  </button>
                ))}
              </div>
              {admin && data?.bot_agent && (
                <div className={cx(card, 'p-3 mb-4 flex flex-wrap items-center gap-3')}>
                  <BotFace size={32} />
                  <div className="flex-1 min-w-[200px]">
                    <div className="font-black text-slate-900 dark:text-white text-[15px]">GBT Bot</div>
                    <div className="text-[13px] text-slate-500">The assistant everyone can message. Choose which AI powers it.</div>
                  </div>
                  <select aria-label="AI that powers GBT Bot" className={cx(input, 'w-auto min-w-[220px]')} value={data.bot_agent}
                    onChange={async (e) => {
                      const v = e.target.value;
                      const r = await api('saveAgent', { id: 'gbtbot', bot_agent: v });
                      if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
                      toast.success('GBT Bot updated');
                      load();
                    }}>
                    <option value="auto">Automatic (best installed)</option>
                    {agents.map((a) => <option key={a.id} value={a.id} disabled={!a.installed}>{a.name}{a.installed ? '' : ' (not installed)'}</option>)}
                  </select>
                </div>
              )}
              {data === null ? <div className="text-slate-500"><Loader2 size={16} className="animate-spin inline" /> Loading…</div>
                : tab === 'installed' ? (
                  installed.length ? (
                    <>
                      {data.daily_limit > 0 && <p className="mb-3 text-[13px] text-slate-500">You have sent {data.used_today} of {data.daily_limit} messages today.</p>}
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{installed.map((a) => <AgentCard key={a.id} a={a} />)}</div>
                    </>
                  ) : (
                    <div className={cx(card, 'p-8 text-center')}>
                      <Bot size={36} className="mx-auto text-slate-400" />
                      <h3 className="mt-2 text-[18px] font-black text-slate-900 dark:text-white">No assistants added yet</h3>
                      <p className="mt-1 text-slate-600 dark:text-slate-400 text-[14.5px]">
                        {admin ? 'Add Claude or ChatGPT from Browse so your team can chat with them.' : 'Your Admin can install Claude or ChatGPT for the team.'}
                      </p>
                      <Btn className="mt-4" onClick={() => setTab('library')}>Browse assistants</Btn>
                    </div>
                  )
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {library.map((a) => <AgentCard key={a.id} a={a} />)}
                    {SOON_AGENTS.filter(match).map((a) => (
                      <div key={a.id} className={cx(card, 'p-4 flex flex-col gap-3 opacity-80')}>
                        <div className="flex items-start gap-3">
                          <SoonIcon icon={a.icon} bg={a.bg} />
                          <div className="flex-1 min-w-0"><div className="font-black text-slate-900 dark:text-white">{a.name}</div><div className="text-[13px] text-slate-500">{a.maker}</div></div>
                          <SoonTag />
                        </div>
                        <p className="text-[14px] text-slate-600 dark:text-slate-300">{a.description}</p>
                      </div>
                    ))}
                  </div>
                )}
            </>
          )}

          {section === 'workflows' && (
            <>
              <div className="flex items-center gap-3 mb-2">
                <h2 className="flex-1 text-[24px] font-black text-slate-900 dark:text-white">Automations</h2>
                <Btn disabled title="Coming next"><Plus size={15} />Create automation</Btn>
              </div>
              <p className="mb-5 text-slate-600 dark:text-slate-400 text-[14.5px]">Let GBT Office handle repeat jobs for you. Automations are coming next; these are the first ones planned.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {WORKFLOWS.map((w) => (
                  <div key={w.name} className={cx(card, 'p-4 flex gap-3')}>
                    <SoonIcon icon={w.icon} bg={w.bg} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2"><span className="flex-1 font-black text-slate-900 dark:text-white">{w.name}</span><SoonTag /></div>
                      <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-300">{w.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {section === 'apps' && (
            <>
              <h2 className="text-[24px] font-black text-slate-900 dark:text-white mb-2">Connections</h2>
              <p className="mb-5 text-slate-600 dark:text-slate-400 text-[14.5px]">Link GBT Office with other tools your team uses. Connections are coming next.</p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {APPS.map((a) => (
                  <div key={a.name} className={cx(card, 'p-4 flex gap-3')}>
                    <SoonIcon icon={a.icon} bg={a.bg} />
                    <div className="flex-1 min-w-0">
                      <div className="font-black text-slate-900 dark:text-white">{a.name}</div>
                      <p className="mt-0.5 text-[14px] text-slate-600 dark:text-slate-300">{a.text}</p>
                      <div className="mt-2"><SoonTag /></div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </main>

      {editing && <AgentSettings agent={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}
