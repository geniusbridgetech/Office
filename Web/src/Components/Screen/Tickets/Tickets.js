import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  LifeBuoy, Plus, Search, RefreshCw, Loader2, X, Send, ArrowRightLeft, CheckCircle2, RotateCcw, Lock, UserCheck, MessageSquare, ArrowLeft, Hourglass, Laptop, Headset,
} from 'lucide-react';
import { api, cx, Modal } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { useKeepUnsaved, useResumeUnsaved, UnsavedNote } from '../../Utils/keepUnsaved';
import SocketContext from '../../context/SocketContext';

/**
 * Tickets (help desk): anyone on the staff opens a ticket, the Support department works it,
 * and Support can pass it to IT (a software update, a server or database job...). IT can send it back.
 */
const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const input = 'keep-size w-full px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none placeholder:text-slate-400 focus:border-brand-800';
const btn = 'h-11 px-4 rounded-xl text-[14.5px] font-black whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed';
const primary = 'bg-brand-800 hover:bg-[#2f1d66] text-white';
const plain = 'border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5';
const pill = 'text-[12px] font-black px-2.5 py-0.5 rounded-full whitespace-nowrap';

const VIEW_LABEL = { mine: 'My tickets', support: 'Support', it: 'IT', all: 'All tickets' };
const CATEGORY = { LOGIN: 'Login or account', APP: 'Problem in the app', SOFTWARE_UPDATE: 'Software update', HARDWARE: 'Computer or device', NETWORK: 'Internet or network', EMAIL: 'Email', OTHER: 'Something else' };
const PRIORITY = { LOW: 'Low', NORMAL: 'Normal', HIGH: 'High', URGENT: 'Urgent' };
const PRIORITY_TONE = {
  LOW: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300', NORMAL: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
  HIGH: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300', URGENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
};
const STATUS_TONE = {
  OPEN: 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300', IN_PROGRESS: 'bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
  WAITING: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300', RESOLVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  CLOSED: 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300',
};
const STATUS_LABEL = { OPEN: 'Open', IN_PROGRESS: 'In progress', WAITING: 'Waiting for reply', RESOLVED: 'Resolved', CLOSED: 'Closed', REOPENED: 'Opened again' };
const FILTERS = [['OPEN_ONES', 'Open'], ['RESOLVED', 'Resolved'], ['CLOSED', 'Closed'], ['ALL', 'All']];
const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return d.toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};
const DeptPill = ({ dept }) => (
  <span className={cx(pill, 'inline-flex items-center gap-1', dept === 'IT' ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300')}>
    {dept === 'IT' ? <Laptop size={12} aria-hidden="true" /> : <Headset size={12} aria-hidden="true" />}With {dept === 'IT' ? 'IT' : 'Support'}
  </span>
);

/* ---------------------------------------------------------------- new ticket */
function NewTicket({ onClose, onDone }) {
  const toast = useToast();
  const [f, setF] = useState({ subject: '', description: '', category: 'APP', priority: 'NORMAL' });
  const keep = useKeepUnsaved({ id: 'ticket-new', label: 'Ticket', path: '/Tickets', value: f, setValue: setF, summary: f.subject, ignore: ['category', 'priority'] });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.subject.trim().length < 4) { toast.error('Write a short subject'); return; }
    if (f.description.trim().length < 10) { toast.error('Describe the problem in a few words'); return; }
    setBusy(true);
    const r = await api('createTicket', f);
    setBusy(false);
    if (r?.error === 'False') { toast.success(r.message || 'Ticket opened'); keep.clear(); onDone(r.data?.id); } else toast.error(r?.message || 'Could not open the ticket');
  };
  const label = 'block mb-1 text-[13.5px] font-bold text-slate-600 dark:text-slate-300';
  return (
    <Modal title="Open a ticket" onClose={onClose} wide
      footer={(
        <>
          <button type="button" onClick={onClose} className={cx(btn, plain)}>Cancel</button>
          <button type="button" onClick={save} disabled={busy} className={cx(btn, primary)}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}Open ticket</button>
        </>
      )}>
      <div className="space-y-3">
        <UnsavedNote keep={keep} what="ticket" />
        <label className="block"><span className={label}>Subject</span>
          <input autoFocus value={f.subject} maxLength={200} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="Example: Mail is not opening" className={cx(input, 'h-11')} /></label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block"><span className={label}>What is it about?</span>
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className={cx(input, 'h-11')}>
              {Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className="block"><span className={label}>How urgent?</span>
            <select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} className={cx(input, 'h-11')}>
              {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
        </div>
        <label className="block"><span className={label}>Describe the problem</span>
          <textarea value={f.description} rows={6} maxLength={5000} onChange={(e) => setF({ ...f, description: e.target.value })}
            placeholder="What happened, what you were doing, and any error message you saw." className={cx(input, 'py-2.5 resize-y min-h-[130px]')} /></label>
        <p className="text-[13px] text-slate-500 dark:text-slate-400">The ticket goes to the Support team. They may pass it to IT if it needs IT work.</p>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- one ticket */
const EVENT_TEXT = (e) => {
  if (e.kind === 'created') return 'opened the ticket';
  if (e.kind === 'take') return 'took the ticket';
  if (e.kind === 'assign') return `gave the ticket to ${e.text || 'someone'}`;
  if (e.kind === 'status') return `set the status to ${STATUS_LABEL[e.text] || e.text}`;
  if (e.kind === 'priority') return `set the priority to ${PRIORITY[e.text] || e.text}`;
  if (e.kind === 'pass_it') return 'passed the ticket to IT';
  if (e.kind === 'pass_support') return 'sent the ticket back to Support';
  return '';
};

function TicketView({ id, onClose, onChanged, tick }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState('');
  const [pass, setPass] = useState(null); // 'pass_it' | 'pass_support'
  const [passNote, setPassNote] = useState('');
  const end = useRef(null);
  const load = useCallback(async () => {
    const r = await api('getTicket', { id });
    if (r?.error === 'False') { setD(r.data); setErr(''); } else setErr(r?.message || 'Could not load the ticket');
  }, [id]);
  useEffect(() => { setD(null); load(); }, [load]);
  useEffect(() => { if (tick) load(); }, [tick, load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [d?.events?.length]);

  const act = async (action, extra = {}, done) => {
    setBusy(action);
    const r = await api('updateTicket', { id, action, ...extra });
    setBusy('');
    if (r?.error === 'False') { done?.(); await load(); onChanged(); } else toast.error(r?.message || 'Could not save');
  };
  const reply = () => { if (!note.trim()) return; act('comment', { note, internal }, () => { setNote(''); setInternal(false); }); };

  if (!d) return <div className={cx(card, 'p-6 text-[14px] text-slate-500 flex items-center gap-2')}>{err || <><Loader2 size={15} className="animate-spin" /> Loading the ticket…</>}</div>;
  const t = d.ticket;
  const open = !['RESOLVED', 'CLOSED'].includes(t.status);
  const other = t.dept === 'IT' ? 'pass_support' : 'pass_it';
  const otherName = t.dept === 'IT' ? 'Support' : 'IT';
  return (
    <section className={cx(card, 'flex flex-col min-h-0 h-full overflow-hidden')} aria-label={`Ticket ${t.no}`}>
      <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-700/60">
        <div className="flex items-start gap-2">
          <button type="button" onClick={onClose} aria-label="Back to the list" className="lg:hidden w-9 h-9 -ml-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer text-slate-700 dark:text-slate-200 shrink-0"><ArrowLeft size={18} /></button>
          <div className="flex-1 min-w-0">
            <p className="text-[12.5px] font-black tracking-wide text-brand-800 dark:text-purple-300">{t.no} · {CATEGORY[t.category] || t.category}</p>
            <h2 className="text-[18px] leading-snug font-black text-slate-900 dark:text-white break-words">{t.subject}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="hidden lg:flex w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 items-center justify-center cursor-pointer text-slate-500 shrink-0"><X size={18} /></button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className={cx(pill, STATUS_TONE[t.status])}>{t.status_label}</span>
          <span className={cx(pill, PRIORITY_TONE[t.priority])}>{PRIORITY[t.priority]} priority</span>
          <DeptPill dept={t.dept} />
          <span className="text-[12.5px] text-slate-500 dark:text-slate-400">By {t.created_name} · {when(t.created_at)}{t.assigned_name ? ` · working on it: ${t.assigned_name}` : ' · nobody took it yet'}</span>
        </div>

        {/* what I may do with this ticket */}
        <div className="mt-3 flex flex-wrap gap-2">
          {t.can_work && open && <button type="button" disabled={!!busy} onClick={() => act('take')} className={cx(btn, 'h-10', plain)}><UserCheck size={15} />Take it</button>}
          {t.can_work && open && t.status !== 'WAITING' && <button type="button" disabled={!!busy} onClick={() => act('status', { status: 'WAITING' })} className={cx(btn, 'h-10', plain)}><Hourglass size={15} />Ask for reply</button>}
          {t.can_work && open && <button type="button" disabled={!!busy} onClick={() => act('status', { status: 'RESOLVED' })} className={cx(btn, 'h-10 bg-emerald-600 hover:bg-emerald-700 text-white')}><CheckCircle2 size={15} />Mark resolved</button>}
          {t.can_work && open && <button type="button" disabled={!!busy} onClick={() => { setPass(other); setPassNote(''); }} className={cx(btn, 'h-10 bg-indigo-600 hover:bg-indigo-700 text-white')}><ArrowRightLeft size={15} />Pass to {otherName}</button>}
          {(t.can_work || t.mine) && t.status !== 'CLOSED' && <button type="button" disabled={!!busy} onClick={() => act('close')} className={cx(btn, 'h-10', plain)}><Lock size={15} />Close ticket</button>}
          {(t.can_work || t.mine) && !open && <button type="button" disabled={!!busy} onClick={() => act('reopen')} className={cx(btn, 'h-10', plain)}><RotateCcw size={15} />Open again</button>}
        </div>
        {t.can_work && open && d.people?.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13.5px] text-slate-600 dark:text-slate-300">
            <label htmlFor="tk-assign" className="font-bold">Give to</label>
            <select id="tk-assign" value={t.assigned_to || ''} onChange={(e) => e.target.value && act('assign', { user_id: Number(e.target.value) })} className={cx(input, 'h-9 w-auto min-w-[170px] text-[14px]')}>
              <option value="">Nobody yet</option>
              {d.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <label htmlFor="tk-prio" className="font-bold ml-1">Priority</label>
            <select id="tk-prio" value={t.priority} onChange={(e) => act('priority', { priority: e.target.value })} className={cx(input, 'h-9 w-auto text-[14px]')}>
              {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-3">
        <div className="rounded-xl bg-slate-50 dark:bg-white/5 px-4 py-3">
          <p className="text-[12.5px] font-bold text-slate-500 dark:text-slate-400">The problem</p>
          <p className="mt-1 text-[15px] text-slate-900 dark:text-white whitespace-pre-wrap break-words">{t.description}</p>
        </div>
        {d.events.filter((e) => e.kind !== 'created').map((e) => {
          const talk = e.kind === 'comment' || e.kind === 'pass_it' || e.kind === 'pass_support';
          if (!talk) return <p key={e.id} className="text-center text-[12.5px] text-slate-500 dark:text-slate-400"><b className="text-slate-700 dark:text-slate-200">{e.name}</b> {EVENT_TEXT(e)} · {when(e.created_at)}</p>;
          const passed = e.kind !== 'comment';
          return (
            <div key={e.id} className={cx('flex', e.mine ? 'justify-end' : 'justify-start')}>
              <div className={cx('max-w-[88%] rounded-2xl px-4 py-2.5', passed ? 'bg-indigo-50 dark:bg-indigo-950/40 ring-1 ring-indigo-200 dark:ring-indigo-800' : e.internal ? 'bg-amber-50 dark:bg-amber-950/30 ring-1 ring-amber-200 dark:ring-amber-800' : e.mine ? 'bg-brand-800 text-white' : 'bg-slate-100 dark:bg-white/10')}>
                <p className={cx('text-[12.5px] font-black', e.mine && !passed && !e.internal ? 'text-white/80' : 'text-slate-600 dark:text-slate-300')}>
                  {e.name}{passed ? ` ${EVENT_TEXT(e)}` : ''}{e.internal ? ' · internal note (the person who opened the ticket does not see it)' : ''} · {when(e.created_at)}
                </p>
                <p className={cx('mt-0.5 text-[15px] whitespace-pre-wrap break-words', e.mine && !passed && !e.internal ? 'text-white' : 'text-slate-900 dark:text-white')}>{e.text}</p>
              </div>
            </div>
          );
        })}
        <span ref={end} />
      </div>

      <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-slate-700/60">
        <div className="flex items-end gap-2">
          <textarea value={note} rows={2} maxLength={5000} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) reply(); }}
            placeholder={t.status === 'CLOSED' ? 'Write a reply (the ticket stays closed)…' : 'Write a reply…'} aria-label="Reply" className={cx(input, 'py-2.5 resize-none')} />
          <button type="button" onClick={reply} disabled={!note.trim() || !!busy} className={cx(btn, primary, 'h-[58px]')}>{busy === 'comment' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}Send</button>
        </div>
        {d.agent && (
          <label className="mt-2 inline-flex items-center gap-2 text-[13.5px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} className="w-4 h-4 accent-brand-800" />
            Internal note (only Support, IT and managers see it)
          </label>
        )}
      </div>

      {pass && (
        <Modal title={`Pass ${t.no} to ${otherName}`} onClose={() => setPass(null)}
          footer={(
            <>
              <button type="button" onClick={() => setPass(null)} className={cx(btn, plain)}>Cancel</button>
              <button type="button" disabled={passNote.trim().length < 5 || !!busy} onClick={() => act(pass, { note: passNote }, () => setPass(null))} className={cx(btn, 'bg-indigo-600 hover:bg-indigo-700 text-white')}><ArrowRightLeft size={15} />Pass to {otherName}</button>
            </>
          )}>
          <label className="block">
            <span className="block mb-1 text-[13.5px] font-bold text-slate-600 dark:text-slate-300">{pass === 'pass_it' ? 'What should IT do?' : 'What should Support know?'}</span>
            <textarea autoFocus value={passNote} rows={5} maxLength={5000} onChange={(e) => setPassNote(e.target.value)}
              placeholder={pass === 'pass_it' ? 'Example: Update the mail software on this computer, version is old.' : 'Example: Software is updated. Please confirm with the person and close.'} className={cx(input, 'py-2.5 resize-y')} />
          </label>
          <p className="mt-2 text-[13px] text-slate-500 dark:text-slate-400">Everyone in {otherName} gets a notification. The ticket leaves the {t.dept_label} list until it is passed back.</p>
        </Modal>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- page */
export default function Tickets() {
  const socket = useContext(SocketContext);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [view, setView] = useState('');
  const [status, setStatus] = useState('OPEN_ONES');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);
  useResumeUnsaved('ticket-new', () => setAdding(true));
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const ask = useRef({});
  ask.current = { view, status, q };

  const load = useCallback(async () => {
    setBusy(true);
    const r = await api('getTickets', ask.current);
    setBusy(false);
    if (r?.error === 'False') { setData(r.data); setErr(''); setView((v) => v || r.data.view); } else setErr(r?.message || 'Could not load the tickets');
  }, []);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, view, status, q]);
  useEffect(() => {
    const again = () => { load(); setTick((n) => n + 1); };
    const focus = () => document.visibilityState === 'visible' && again();
    socket?.on?.('tickets_changed', again);
    document.addEventListener('visibilitychange', focus);
    return () => { socket?.off?.('tickets_changed', again); document.removeEventListener('visibilitychange', focus); };
  }, [socket, load]);

  const items = data?.items || [];
  const views = data?.views || ['mine'];
  return (
    <div className="w-full max-w-[1280px] mx-auto space-y-4">
      <section className="relative overflow-hidden page-hero rounded-3xl sm:rounded-2xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-5 sm:px-5 py-6 sm:pt-5 sm:pb-3.5 shadow-lg shadow-brand-800/20">
<FestivalCardDecor />
        <span aria-hidden="true" className="pointer-events-none absolute -top-28 -right-14 w-[260px] h-[260px] rounded-full bg-white/[0.08]" />
        <div className="relative flex items-center gap-4">
          <span className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><LifeBuoy size={26} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h1 className="text-[26px] leading-tight font-black">Tickets</h1>
            <p className="text-[14.5px] text-white/80">Tell Support about a problem. They fix it, or pass it to IT.</p>
          </div>
          <button type="button" onClick={() => setAdding(true)} className="h-12 px-5 rounded-xl bg-white text-brand-800 text-[15px] font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:bg-white/90"><Plus size={18} />New ticket</button>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Ticket lists">
          {views.map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => { setView(v); setOpenId(null); }}
              className={cx('h-10 px-4 rounded-xl text-[14.5px] font-black whitespace-nowrap cursor-pointer inline-flex items-center gap-2', view === v ? 'bg-brand-800 text-white' : 'bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200')}>
              {VIEW_LABEL[v]}<span className={cx('min-w-[22px] h-[22px] px-1.5 rounded-full text-[12px] flex items-center justify-center', view === v ? 'bg-white/20' : 'bg-slate-100 dark:bg-white/10')}>{data?.counts?.[v] ?? 0}</span>
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <div className="relative w-full sm:w-[240px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tickets" aria-label="Search tickets" className={cx(input, 'h-10 pl-9')} />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Show" className={cx(input, 'h-10 w-auto font-bold')}>
          {FILTERS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button type="button" onClick={load} aria-label="Refresh" className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"><RefreshCw size={16} className={busy ? 'animate-spin' : ''} /></button>
      </div>

      <div className={cx('grid gap-4 items-start', openId ? 'lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]' : '')}>
        <section className={cx(card, 'overflow-hidden', openId && 'hidden lg:block')} aria-label={VIEW_LABEL[view] || 'Tickets'}>
          {!data && <p className="p-5 text-[14px] text-slate-500 flex items-center gap-2">{err || <><Loader2 size={15} className="animate-spin" /> Loading tickets…</>}</p>}
          {data && !items.length && (
            <div className="px-5 py-12 text-center">
              <LifeBuoy size={34} className="mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-3 text-[15px] font-bold text-slate-700 dark:text-slate-200">No tickets here</p>
              <p className="mt-1 text-[13.5px] text-slate-500">{view === 'mine' ? 'Press "New ticket" when you need help.' : 'Nothing is waiting in this list.'}</p>
            </div>
          )}
          {items.map((t) => (
            <button key={t.id} type="button" onClick={() => setOpenId(t.id)} aria-current={openId === t.id ? 'true' : undefined}
              className={cx('w-full text-left px-4 sm:px-5 py-3 border-t first:border-t-0 border-slate-100 dark:border-slate-700/60 cursor-pointer border-l-[3px]', openId === t.id ? 'bg-brand-800/[0.06] border-l-brand-800 dark:bg-white/10' : 'border-l-transparent hover:bg-slate-50 dark:hover:bg-white/5')}>
              <span className="flex items-center gap-2">
                <span className="text-[12.5px] font-black text-brand-800 dark:text-purple-300 shrink-0">{t.no}</span>
                <b className="flex-1 min-w-0 text-[15px] text-slate-900 dark:text-white truncate">{t.subject}</b>
                <span className={cx(pill, STATUS_TONE[t.status], 'shrink-0')}>{t.status_label}</span>
              </span>
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className={cx(pill, PRIORITY_TONE[t.priority])}>{PRIORITY[t.priority]}</span>
                <DeptPill dept={t.dept} />
                <span className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate">{t.created_name}{t.assigned_name ? ` → ${t.assigned_name}` : ''} · {when(t.updated_at)}</span>
                {t.comments > 0 && <span className="ml-auto inline-flex items-center gap-1 text-[12.5px] font-bold text-slate-500"><MessageSquare size={13} aria-hidden="true" />{t.comments}</span>}
              </span>
            </button>
          ))}
        </section>
        {openId && <div className="lg:sticky lg:top-2 h-[calc(100vh-150px)] min-h-[420px]"><TicketView id={openId} tick={tick} onClose={() => setOpenId(null)} onChanged={load} /></div>}
      </div>

      {adding && <NewTicket onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); setView('mine'); setStatus('OPEN_ONES'); if (id) setOpenId(id); load(); }} />}
    </div>
  );
}
