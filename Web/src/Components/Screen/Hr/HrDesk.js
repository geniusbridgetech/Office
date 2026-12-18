import { FestivalCardDecor } from '../../Utils/Festival/Festival';
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, UserCheck, CalendarOff, Wallet, BriefcaseBusiness, TrendingUp, TriangleAlert, FileText, Megaphone,
  ClipboardList, LogOut, Plus, RefreshCw, Loader2, Check, X, ChevronRight, ChevronLeft, CircleCheck, Circle, Trash2, Search, Bell,
  BellRing, ListChecks, FolderKanban, Mic,
} from 'lucide-react';
import SocketContext from '../../context/SocketContext';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { useChatNav } from '../../context/ChatNavContext';

/**
 * HR desk. HR, Admin and Managers get the ten HR jobs; everyone else gets their own Leave, Resignation and Notices.
 * Made for the phone first; on a computer the same cards sit in a centred column.
 * The server (Api/Route/Api/Hr) checks every permission; this screen only hides what can't be used.
 */
const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const mainBtn = 'h-12 px-5 rounded-xl bg-brand-800 hover:bg-[#32206b] text-white text-[15px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50';
const quietBtn = 'h-12 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 text-[15px] font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50';
const input = 'w-full h-12 px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[16px] text-slate-900 dark:text-white outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20';
const label = 'block text-[14px] font-bold text-slate-700 dark:text-slate-200 mb-1.5';
const muted = 'text-slate-500 dark:text-slate-400';

const TONES = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  red: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200',
  grey: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
};
const Pill = ({ tone = 'grey', children }) => <span className={`text-[12px] font-black px-2.5 py-0.5 rounded-full whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
const STATUS = {
  PENDING: ['amber', 'Waiting'], APPROVED: ['green', 'Approved'], REJECTED: ['red', 'Rejected'], CANCELLED: ['grey', 'Cancelled'],
  ACCEPTED: ['blue', 'Accepted'], WITHDRAWN: ['grey', 'Taken back'], COMPLETED: ['green', 'Exit complete'],
};
const StatusPill = ({ s }) => { const [tone, text] = STATUS[s] || ['grey', s]; return <Pill tone={tone}>{text}</Pill>; };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (s) => { const [y, m, d] = String(s || '').slice(0, 10).split('-').map(Number); return y ? `${d} ${MONTHS[m - 1]} ${y}` : ''; };
const range = (a, b) => (a === b || !b ? day(a) : `${day(a)} to ${day(b)}`);
const when = (s) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const money = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const shiftDay = (s, n) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

/** Loads one list from the server; `reload()` fetches it again. */
function useLoad(endpoint, params) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const key = JSON.stringify(params || {});
  const reload = useCallback(async () => {
    const r = await api(endpoint, JSON.parse(key));
    if (r?.error === 'False') { setData(r.data); setError(''); } else setError(r?.message || 'Could not load. Check your connection and try again.');
  }, [endpoint, key]);
  useEffect(() => { setData(null); reload(); }, [reload]);
  // Live reload: someone asked for leave, decided one, resigned, posted a notice … → this list loads again by itself.
  // Also when the app comes back to the front (a phone may have missed the live message while it slept).
  const socket = useContext(SocketContext);
  useEffect(() => {
    let timer = null;
    const soon = () => { clearTimeout(timer); timer = setTimeout(reload, 300); };
    const onShow = () => { if (document.visibilityState === 'visible') soon(); };
    socket?.on('hr_changed', soon);
    socket?.on('connect', soon);
    document.addEventListener('visibilitychange', onShow);
    return () => { clearTimeout(timer); socket?.off('hr_changed', soon); socket?.off('connect', soon); document.removeEventListener('visibilitychange', onShow); };
  }, [socket, reload]);
  return { data, error, reload };
}

/* ------------------------------------------------------------------ shared pieces */
function Hero({ title, text, onBack, action, children, compact }) {
  return (
    <section className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white shadow-lg shadow-brand-800/20 page-hero ${compact ? 'px-4 py-4 sm:px-5 sm:pt-5 sm:pb-3.5' : 'p-5 sm:px-5 sm:pt-5 sm:pb-3.5'}`}>
<FestivalCardDecor />
      <span className="absolute -right-14 -top-20 w-52 h-52 rounded-full bg-white/[0.08]" aria-hidden="true" />
      <span className="absolute right-24 -bottom-24 w-40 h-40 rounded-full bg-white/[0.08]" aria-hidden="true" />
      <div className="relative flex items-start gap-3">
        {onBack && <button type="button" onClick={onBack} aria-label="Back to HR" className="w-10 h-10 shrink-0 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"><ArrowLeft size={19} /></button>}
        <div className="min-w-0 flex-1">
          <h1 className={`${compact ? 'text-[22px] sm:text-[24px]' : 'text-[24px] sm:text-[28px]'} font-black leading-tight`}>{title}</h1>
          {text && <p className={`${compact ? 'text-[13.5px] mt-0.5' : 'text-[14px] mt-1'} text-white/75`}>{text}</p>}
        </div>
      </div>
      {children && <div className="relative mt-4">{children}</div>}
      {action && <div className="relative mt-4">{action}</div>}
    </section>
  );
}
const heroBtn = 'w-full sm:w-auto h-12 px-5 rounded-xl bg-white text-brand-800 text-[15px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer';
const HeroStats = ({ items }) => (
  <div className="grid grid-cols-3 gap-2.5">
    {items.map(([k, v]) => (
      <div key={k} className="rounded-2xl bg-white/10 px-3 py-2.5">
        <p className="text-[22px] font-black leading-none">{v}</p>
        <p className="text-[12px] text-white/75 mt-1.5 leading-tight">{k}</p>
      </div>
    ))}
  </div>
);

function Seg({ value, onChange, options }) {
  return (
    <div className="flex p-1 rounded-2xl bg-slate-100 dark:bg-white/10" role="tablist">
      {options.map(([id, text, n]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
          className={`flex-1 h-10 rounded-xl text-[14px] font-black whitespace-nowrap cursor-pointer flex items-center justify-center gap-1.5 ${value === id ? 'bg-brand-800 text-white shadow' : 'text-slate-600 dark:text-slate-300'}`}>
          {text}{n > 0 && <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11.5px] leading-5 ${value === id ? 'bg-[#f4c145] text-[#3b2a00]' : 'bg-brand-800 text-white'}`}>{n}</span>}
        </button>
      ))}
    </div>
  );
}

const Loading = () => <p className={`flex items-center justify-center gap-2 py-10 text-[15px] ${muted}`}><Loader2 size={16} className="animate-spin" /> Loading…</p>;
const Problem = ({ text, onRetry }) => (
  <div className={`${card} p-5 text-center`}>
    <p className="text-[15px] text-red-700 dark:text-red-300">{text}</p>
    <button type="button" onClick={onRetry} className={`${quietBtn} mt-3`}><RefreshCw size={16} /> Try again</button>
  </div>
);
function Empty({ icon: Icon, title, text, children }) {
  return (
    <div className={`${card} px-5 py-9 text-center`}>
      <span className="mx-auto w-14 h-14 rounded-2xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center"><Icon size={26} /></span>
      <p className="mt-3 text-[17px] font-black text-slate-900 dark:text-white">{title}</p>
      {text && <p className={`mt-1 text-[14px] ${muted}`}>{text}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
const Avatar = ({ name }) => <span className="w-10 h-10 shrink-0 rounded-xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center text-[13px] font-black">{initials(name)}</span>;

/** A form that slides up from the bottom on phones and sits in the centre on a computer. */
function Sheet({ title, onClose, children, footer }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/50" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-[480px] max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1e1c26] shadow-2xl">
        <div className="flex items-center gap-3 px-5 pt-5 pb-3 shrink-0">
          <h2 className="flex-1 text-[19px] font-black text-slate-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
        </div>
        <div className="px-5 pb-3 overflow-y-auto space-y-4">{children}</div>
        <div className="px-5 pt-3 flex gap-2.5 shrink-0" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 20px)' }}>{footer}</div>
      </div>
    </div>
  );
}

/** Runs one server call for a button: shows the result as a toast and says when it worked. */
function useAct(reload) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (endpoint, data, after) => {
    if (busy) return false;
    setBusy(true);
    const r = await api(endpoint, data);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'That did not work. Please try again.'); return false; }
    if (r.message && r.message !== 'OK') toast.success(r.message);
    if (after) after(r.data);
    reload();
    return true;
  };
  return { act, busy };
}

function DayPicker({ date, today, onChange }) {
  return (
    <div className={`${card} flex items-center p-1.5`}>
      <button type="button" onClick={() => onChange(shiftDay(date, -1))} aria-label="Day before" className="w-11 h-11 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><ChevronLeft size={20} /></button>
      <p className="flex-1 text-center text-[16px] font-black text-slate-900 dark:text-white">{date === today ? 'Today · ' : ''}{day(date)}</p>
      <button type="button" disabled={date >= today} onClick={() => onChange(shiftDay(date, 1))} aria-label="Day after" className="w-11 h-11 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer disabled:opacity-30"><ChevronRight size={20} /></button>
    </div>
  );
}
function MonthPicker({ ym, onChange }) {
  const now = new Date();
  const move = (n) => { const d = new Date(ym.year, ym.month - 1 + n, 1); onChange({ year: d.getFullYear(), month: d.getMonth() + 1 }); };
  const last = ym.year > now.getFullYear() || (ym.year === now.getFullYear() && ym.month >= now.getMonth() + 1);
  return (
    <div className={`${card} flex items-center p-1.5`}>
      <button type="button" onClick={() => move(-1)} aria-label="Month before" className="w-11 h-11 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><ChevronLeft size={20} /></button>
      <p className="flex-1 text-center text-[16px] font-black text-slate-900 dark:text-white">{MONTHS[ym.month - 1]} {ym.year}</p>
      <button type="button" disabled={last} onClick={() => move(1)} aria-label="Month after" className="w-11 h-11 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer disabled:opacity-30"><ChevronRight size={20} /></button>
    </div>
  );
}
const thisMonth = () => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1 }; };

/* ------------------------------------------------------------------ 2. leave */
function LeaveForm({ types, today, onClose, onDone }) {
  const [f, setF] = useState({ leave_type: 'Casual', date_from: today, date_to: today, reason: '' });
  const { act, busy } = useAct(onDone);
  const half = f.leave_type === 'Half day';
  return (
    <Sheet title="Ask for leave" onClose={onClose} footer={<>
      <button type="button" className={`${quietBtn} flex-1`} onClick={onClose}>Cancel</button>
      <button type="button" className={`${mainBtn} flex-1`} disabled={busy} onClick={async () => { if (await act('saveLeaveRequest', f)) onClose(); }}>{busy ? <Loader2 size={16} className="animate-spin" /> : null} Send request</button>
    </>}>
      <div>
        <span className={label}>Kind of leave</span>
        <div className="flex flex-wrap gap-2">
          {types.map((t) => <button key={t} type="button" onClick={() => setF({ ...f, leave_type: t })} aria-pressed={f.leave_type === t}
            className={`h-10 px-4 rounded-full text-[14px] font-bold whitespace-nowrap cursor-pointer ${f.leave_type === t ? 'bg-brand-800 text-white' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'}`}>{t}</button>)}
        </div>
      </div>
      <div className={`grid gap-3 ${half ? '' : 'grid-cols-2'}`}>
        <label className="min-w-0"><span className={label}>{half ? 'Day' : 'First day'}</span><input type="date" className={input} value={f.date_from} onChange={(e) => setF({ ...f, date_from: e.target.value, date_to: e.target.value > f.date_to ? e.target.value : f.date_to })} /></label>
        {!half && <label className="min-w-0"><span className={label}>Last day</span><input type="date" className={input} min={f.date_from} value={f.date_to} onChange={(e) => setF({ ...f, date_to: e.target.value })} /></label>}
      </div>
      <label className="block"><span className={label}>Reason</span><textarea rows={3} className={`${input} h-auto py-3`} placeholder="Why do you need this leave?" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
    </Sheet>
  );
}

function LeaveCard({ r, mine, canDecide, act, busy }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  return (
    <div className={`${card} p-4`}>
      <div className="flex items-start gap-3">
        {!mine && <Avatar name={r.user_name} />}
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-black text-slate-900 dark:text-white truncate">{mine ? `${r.leave_type} leave` : r.user_name}</p>
          <p className={`text-[14px] ${muted}`}>{mine ? '' : `${r.leave_type} · `}{range(r.date_from, r.date_to)} · {r.days} {r.days === 1 ? 'day' : 'days'}</p>
        </div>
        <StatusPill s={r.status} />
      </div>
      {r.reason && <p className="mt-3 text-[14.5px] text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-white/[0.05] rounded-xl px-3.5 py-2.5">{r.reason}</p>}
      {r.status !== 'PENDING' && r.decided_by_name && <p className={`mt-2 text-[13.5px] ${muted}`}>{r.status === 'APPROVED' ? 'Approved' : 'Decided'} by {r.decided_by_name}{r.decided_note ? `: ${r.decided_note}` : ''}</p>}
      {!mine && canDecide && r.status === 'PENDING' && !rejecting && (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button type="button" className={quietBtn} disabled={busy} onClick={() => setRejecting(true)}><X size={17} /> Reject</button>
          <button type="button" className={mainBtn} disabled={busy} onClick={() => act('decideLeaveRequest', { id: r.id, action: 'APPROVE' })}><Check size={17} /> Approve</button>
        </div>
      )}
      {rejecting && (
        <div className="mt-3 space-y-2.5">
          <input className={input} autoFocus placeholder="Why is it rejected?" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className={quietBtn} onClick={() => setRejecting(false)}>Back</button>
            <button type="button" className={`${mainBtn} !bg-red-600`} disabled={busy} onClick={() => act('decideLeaveRequest', { id: r.id, action: 'REJECT', note })}>Reject leave</button>
          </div>
        </div>
      )}
      {mine && ['PENDING', 'APPROVED'].includes(r.status) && <button type="button" className={`${quietBtn} w-full mt-3`} disabled={busy} onClick={() => act('cancelLeaveRequest', { id: r.id })}>Cancel this request</button>}
    </div>
  );
}

function Leave({ desk, home, onBack }) {
  const [tab, setTab] = useState(desk ? 'all' : 'mine');
  const [adding, setAdding] = useState(false);
  const { data, error, reload } = useLoad('getLeaveRequests', { scope: tab });
  const { act, busy } = useAct(() => { reload(); home.reload(); });
  const list = data?.requests || [];
  const waiting = list.filter((r) => r.status === 'PENDING').length;
  return (
    <>
      <Hero title={desk ? 'Leave management' : 'My leave'} text={desk ? 'Approve or reject leave. Approved leave goes to the Calendar.' : 'Ask for leave and see what HR decided.'} onBack={onBack}
        action={<button type="button" className={heroBtn} onClick={() => setAdding(true)}><Plus size={18} /> Ask for leave</button>} />
      {desk && <Seg value={tab} onChange={setTab} options={[['all', 'Requests', home.data?.summary?.leave_pending || 0], ['mine', 'My leave', 0]]} />}
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : list.length === 0
        ? <Empty icon={CalendarOff} title={tab === 'all' ? 'No leave requests yet' : 'You have not asked for leave'} text={tab === 'all' ? 'When someone asks for leave, it shows here.' : 'Press “Ask for leave” to send your first request.'} />
        : (
          <div className="space-y-3">
            {tab === 'all' && waiting > 0 && <p className="text-[15px] font-black text-slate-900 dark:text-white px-1">{waiting} waiting for a decision</p>}
            {list.map((r) => <LeaveCard key={r.id} r={r} mine={tab === 'mine'} canDecide={data.can_decide} act={act} busy={busy} />)}
          </div>
        )}
      {adding && <LeaveForm types={data?.leave_types || home.data?.leave_types || ['Casual', 'Sick']} today={data?.today || home.data?.today} onClose={() => setAdding(false)} onDone={() => { setTab('mine'); reload(); home.reload(); }} />}
    </>
  );
}

/* ------------------------------------------------------------------ 10. resignation and exit */
function ResignForm({ today, onClose, onDone }) {
  const [f, setF] = useState({ last_day: shiftDay(today, 30), reason: '' });
  const { act, busy } = useAct(onDone);
  return (
    <Sheet title="Resign" onClose={onClose} footer={<>
      <button type="button" className={`${quietBtn} flex-1`} onClick={onClose}>Cancel</button>
      <button type="button" className={`${mainBtn} flex-1`} disabled={busy} onClick={async () => { if (await act('saveResignation', f)) onClose(); }}>Send to HR</button>
    </>}>
      <p className={`text-[14.5px] ${muted}`}>HR gets your resignation and decides your last working day. You can take it back until HR closes your exit.</p>
      <label className="block"><span className={label}>Last working day you want</span><input type="date" className={input} min={today} value={f.last_day} onChange={(e) => setF({ ...f, last_day: e.target.value })} /></label>
      <label className="block"><span className={label}>Reason</span><textarea rows={4} className={`${input} h-auto py-3`} placeholder="Why are you leaving?" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
    </Sheet>
  );
}

function ExitCard({ r, mine, canDecide, steps, act, busy }) {
  const [mode, setMode] = useState(''); // '', accept, reject
  const [lastDay, setLastDay] = useState(r.last_day_asked);
  const [note, setNote] = useState('');
  const done = steps.filter((s) => r.checklist?.[s.id]).length;
  const tick = (id) => act('saveExitChecklist', { id: r.id, checklist: { ...r.checklist, [id]: !r.checklist?.[id] } });
  return (
    <div className={`${card} p-4`}>
      <div className="flex items-start gap-3">
        {!mine && <Avatar name={r.user_name} />}
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-black text-slate-900 dark:text-white truncate">{mine ? 'My resignation' : r.user_name}</p>
          <p className={`text-[14px] ${muted}`}>{r.last_day ? `Last working day ${day(r.last_day)}` : `Asked for ${day(r.last_day_asked)}`} · sent {when(r.date_created)}</p>
        </div>
        <StatusPill s={r.status} />
      </div>
      {r.reason && <p className="mt-3 text-[14.5px] text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-white/[0.05] rounded-xl px-3.5 py-2.5">{r.reason}</p>}
      {r.hr_note && <p className={`mt-2 text-[13.5px] ${muted}`}>HR{r.decided_by_name ? ` (${r.decided_by_name})` : ''}: {r.hr_note}</p>}

      {!mine && canDecide && r.status === 'PENDING' && !mode && (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button type="button" className={quietBtn} onClick={() => setMode('reject')}><X size={17} /> Reject</button>
          <button type="button" className={mainBtn} onClick={() => setMode('accept')}><Check size={17} /> Accept</button>
        </div>
      )}
      {mode && (
        <div className="mt-3 space-y-2.5">
          {mode === 'accept' && <label className="block"><span className={label}>Last working day</span><input type="date" className={input} value={lastDay} onChange={(e) => setLastDay(e.target.value)} /></label>}
          <input className={input} placeholder={mode === 'accept' ? 'Note for the person (optional)' : 'Why is it rejected?'} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className={quietBtn} onClick={() => setMode('')}>Back</button>
            <button type="button" className={`${mainBtn} ${mode === 'reject' ? '!bg-red-600' : ''}`} disabled={busy}
              onClick={async () => { if (await act('decideResignation', { id: r.id, action: mode === 'accept' ? 'ACCEPT' : 'REJECT', last_day: lastDay, note })) setMode(''); }}>{mode === 'accept' ? 'Accept resignation' : 'Reject resignation'}</button>
          </div>
        </div>
      )}

      {['ACCEPTED', 'COMPLETED'].includes(r.status) && (
        <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <p className="px-3.5 py-2.5 text-[14px] font-black text-slate-900 dark:text-white bg-slate-50 dark:bg-white/[0.05]">Exit checklist · {done} of {steps.length} done</p>
          {steps.map((s) => {
            const on = !!r.checklist?.[s.id];
            const canTick = !mine && canDecide && r.status === 'ACCEPTED';
            return (
              <button key={s.id} type="button" disabled={!canTick || busy} onClick={() => tick(s.id)} aria-pressed={on}
                className={`w-full flex items-center gap-3 px-3.5 min-h-[48px] py-2 border-t border-slate-100 dark:border-slate-700/60 text-left ${canTick ? 'cursor-pointer' : ''}`}>
                {on ? <CircleCheck size={22} className="text-emerald-600 shrink-0" /> : <Circle size={22} className="text-slate-300 dark:text-slate-600 shrink-0" />}
                <span className={`text-[15px] ${on ? 'text-slate-900 dark:text-white font-bold' : 'text-slate-600 dark:text-slate-300'}`}>{s.label}</span>
              </button>
            );
          })}
        </div>
      )}
      {!mine && canDecide && r.status === 'ACCEPTED' && (
        <>
          <button type="button" className={`${mainBtn} w-full mt-3`} disabled={busy || done < steps.length} onClick={() => act('saveExitChecklist', { id: r.id, checklist: r.checklist, close: true })}>Close the exit</button>
          <p className={`mt-2 text-[13px] ${muted}`}>{done < steps.length ? 'Tick every step to close the exit. ' : ''}Closing does not switch the login off; an Admin does that in Users.</p>
        </>
      )}
      {mine && ['PENDING', 'ACCEPTED'].includes(r.status) && <button type="button" className={`${quietBtn} w-full mt-3`} disabled={busy} onClick={() => act('withdrawResignation', { id: r.id })}>Take my resignation back</button>}
    </div>
  );
}

function Exit({ desk, home, onBack }) {
  const [tab, setTab] = useState(desk ? 'all' : 'mine');
  const [adding, setAdding] = useState(false);
  const { data, error, reload } = useLoad('getResignations', { scope: tab });
  const { act, busy } = useAct(() => { reload(); home.reload(); });
  const list = data?.resignations || [];
  const open = tab === 'mine' && list.some((r) => ['PENDING', 'ACCEPTED'].includes(r.status));
  return (
    <>
      <Hero title={desk ? 'Resignation and exit' : 'Resignation and exit'} onBack={onBack}
        text={tab === 'all' ? 'Accept a resignation, set the last working day and run the exit checklist.' : 'Resign here and follow your exit step by step.'}
        action={tab === 'mine' && !open && data ? <button type="button" className={heroBtn} onClick={() => setAdding(true)}><LogOut size={18} /> Resign</button> : null} />
      {desk && <Seg value={tab} onChange={setTab} options={[['all', 'Staff', (home.data?.summary?.resign_pending || 0)], ['mine', 'Mine', 0]]} />}
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : list.length === 0
        ? <Empty icon={LogOut} title={tab === 'all' ? 'No resignations' : 'You have not resigned'} text={tab === 'all' ? 'When someone resigns, it shows here with the exit checklist.' : 'If you decide to leave, press “Resign” and HR will take it from there.'} />
        : <div className="space-y-3">{list.map((r) => <ExitCard key={r.id} r={r} mine={tab === 'mine'} canDecide={data.can_decide} steps={data.exit_steps} act={act} busy={busy} />)}</div>}
      {adding && <ResignForm today={data?.today || home.data?.today} onClose={() => setAdding(false)} onDone={() => { reload(); home.reload(); }} />}
    </>
  );
}

/* ------------------------------------------------------------------ 6 and 8. warnings, notices, announcements */
const KIND = { WARNING: ['red', 'Warning'], NOTICE: ['blue', 'Notice'], ANNOUNCEMENT: ['green', 'Announcement'] };

function NoticeForm({ kinds, onClose, onDone }) {
  const [f, setF] = useState({ kind: kinds[0], title: '', body: '', user_ids: [] });
  const [q, setQ] = useState('');
  const people = useLoad('getHrPeople', {});
  const { act, busy } = useAct(onDone);
  const all = f.kind === 'ANNOUNCEMENT';
  const shown = (people.data?.people || []).filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id) => setF({ ...f, user_ids: f.user_ids.includes(id) ? f.user_ids.filter((x) => x !== id) : [...f.user_ids, id] });
  return (
    <Sheet title={all ? 'New announcement' : 'New warning or notice'} onClose={onClose} footer={<>
      <button type="button" className={`${quietBtn} flex-1`} onClick={onClose}>Cancel</button>
      <button type="button" className={`${mainBtn} flex-1`} disabled={busy} onClick={async () => { if (await act('saveNotice', f)) onClose(); }}>Send</button>
    </>}>
      {kinds.length > 1 && <Seg value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={kinds.map((k) => [k, KIND[k][1], 0])} />}
      <label className="block"><span className={label}>Title</span><input className={input} placeholder={f.kind === 'WARNING' ? 'For example: Late three days this week' : 'What is it about?'} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label className="block"><span className={label}>Message</span><textarea rows={4} className={`${input} h-auto py-3`} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
      {all ? <p className={`text-[14px] ${muted}`}>Goes to everyone on the staff.</p> : (
        <div>
          <span className={label}>Who is it for? {f.user_ids.length > 0 && <span className="text-brand-800 dark:text-brand-300">({f.user_ids.length} chosen)</span>}</span>
          <label className="relative block mb-2"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${input} pl-10`} placeholder="Find a person" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700">
            {!people.data ? <Loading /> : shown.map((p) => {
              const on = f.user_ids.includes(p.id);
              return (
                <button key={p.id} type="button" onClick={() => toggle(p.id)} aria-pressed={on} className="w-full flex items-center gap-3 px-3.5 min-h-[48px] border-b last:border-b-0 border-slate-100 dark:border-slate-700/60 text-left cursor-pointer">
                  {on ? <CircleCheck size={22} className="text-brand-800 dark:text-brand-300 shrink-0" /> : <Circle size={22} className="text-slate-300 dark:text-slate-600 shrink-0" />}
                  <span className="flex-1 min-w-0 truncate text-[15px] font-bold text-slate-900 dark:text-white">{p.name}</span>
                  <span className={`text-[13px] ${muted}`}>{p.role}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** `only`: 'ANNOUNCEMENT' for HR announcements, 'PERSONAL' for warnings and notices, '' for everything sent to me. */
function Notices({ desk, home, onBack, only }) {
  const [tab, setTab] = useState(desk ? 'all' : 'mine');
  const [adding, setAdding] = useState(false);
  const { data, error, reload } = useLoad('getNotices', { scope: tab });
  const { act, busy } = useAct(() => { reload(); home.reload(); });
  const announce = only === 'ANNOUNCEMENT';
  const list = (data?.notices || []).filter((n) => tab === 'mine' || !only || (announce ? n.kind === 'ANNOUNCEMENT' : n.kind !== 'ANNOUNCEMENT'));
  const title = !desk ? 'Notices' : announce ? 'HR announcements' : 'Warnings and notices';
  return (
    <>
      <Hero title={title} onBack={onBack}
        text={!desk || tab === 'mine' ? 'Warnings, notices and announcements sent to you.' : announce ? 'Tell everyone at once. Each person confirms they read it.' : 'Send a warning or a notice to one person or a few. They confirm they read it.'}
        action={desk ? <button type="button" className={heroBtn} onClick={() => setAdding(true)}><Plus size={18} /> {announce ? 'New announcement' : 'New warning or notice'}</button> : null} />
      {desk && <Seg value={tab} onChange={setTab} options={[['all', 'Sent', 0], ['mine', 'For me', home.data?.mine?.notices_unread || 0]]} />}
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : list.length === 0
        ? <Empty icon={announce ? Megaphone : Bell} title={tab === 'mine' ? 'Nothing for you' : announce ? 'No announcements yet' : 'No warnings or notices yet'} text={tab === 'mine' ? 'Warnings, notices and announcements for you show here.' : 'Press the button above to send the first one.'} />
        : (
          <div className="space-y-3">
            {list.map((n) => {
              const [tone, name] = KIND[n.kind] || KIND.NOTICE;
              const unread = tab === 'mine' && !n.read_at;
              return (
                <div key={n.id} className={`${card} p-4 ${unread ? 'ring-2 ring-brand-800/30' : ''}`}>
                  <div className="flex items-start gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-black text-slate-900 dark:text-white">{n.title}</p>
                      <p className={`text-[13.5px] ${muted}`}>{n.by ? `${n.by} · ` : ''}{when(n.date_created)}{tab === 'all' ? ` · to ${n.names || 'nobody'}${!n.for_all && n.people > 4 ? ` and ${n.people - 4} more` : ''}` : ''}</p>
                    </div>
                    <Pill tone={tone}>{name}</Pill>
                  </div>
                  <p className="mt-2.5 text-[15px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{n.body}</p>
                  {tab === 'all' && (
                    <div className="mt-3 flex items-center gap-3">
                      <Pill tone={n.seen >= n.people && n.people > 0 ? 'green' : 'amber'}>{n.seen} of {n.people} read it</Pill>
                      <button type="button" disabled={busy} onClick={() => act('deleteNotice', { id: n.id })} className={`ml-auto h-10 px-3 rounded-xl text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 ${muted}`}><Trash2 size={15} /> Remove</button>
                    </div>
                  )}
                  {tab === 'mine' && (unread
                    ? <button type="button" className={`${mainBtn} w-full mt-3`} disabled={busy} onClick={() => act('readNotice', { id: n.id })}><Check size={17} /> I have read this</button>
                    : <p className="mt-3 text-[13.5px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"><CircleCheck size={15} /> You read this on {when(n.read_at)}</p>)}
                </div>
              );
            })}
          </div>
        )}
      {adding && <NoticeForm kinds={announce ? ['ANNOUNCEMENT'] : ['WARNING', 'NOTICE']} onClose={() => setAdding(false)} onDone={() => { setTab('all'); reload(); home.reload(); }} />}
    </>
  );
}

/* ------------------------------------------------------------------ 1. attendance */
const ATT_TONE = { Present: 'green', Late: 'amber', 'Half Day': 'amber', 'On leave': 'blue', 'On Leave': 'blue', 'Not in': 'red', Absent: 'red' };
const hm = (mins) => (mins > 0 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m` : '');

function AttendanceView({ onBack }) {
  const [date, setDate] = useState('');
  const [show, setShow] = useState('all');
  const { data, error, reload } = useLoad('getHrAttendance', { date });
  const s = data?.summary;
  const groups = { all: () => true, in: (p) => ['Present', 'Late', 'Half Day'].includes(p.status), late: (p) => p.status === 'Late', out: (p) => !['Present', 'Late', 'Half Day'].includes(p.status) };
  const list = (data?.people || []).filter(groups[show]);
  return (
    <>
      <Hero title="Attendance" text="Who is in, who is late and who is not in." onBack={onBack}>
        {s && <HeroStats items={[['Present', `${s.present} of ${s.staff}`], ['Late', s.late], ['Not in', s.not_in + s.on_leave]]} />}
      </Hero>
      {data && <DayPicker date={data.date} today={data.today} onChange={setDate} />}
      <Seg value={show} onChange={setShow} options={[['all', 'All', 0], ['in', 'In', 0], ['late', 'Late', 0], ['out', 'Not in', 0]]} />
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : list.length === 0 ? <Empty icon={UserCheck} title="Nobody in this list" /> : (
        <div className={`${card} overflow-hidden`}>
          {list.map((p) => (
            <div key={p.id} className="flex items-center gap-3 px-4 py-3 border-t first:border-t-0 border-slate-100 dark:border-slate-700/60">
              <Avatar name={p.name} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-black text-slate-900 dark:text-white truncate">{p.name}</p>
                <p className={`text-[13.5px] ${muted} truncate`}>{p.punch_in ? `In ${p.punch_in}${p.punch_out ? ` · out ${p.punch_out}` : ''}${hm(p.work_mins) ? ` · ${hm(p.work_mins)}` : ''}` : p.leave_type ? `${p.leave_type} leave` : p.role}</p>
              </div>
              <Pill tone={ATT_TONE[p.status] || 'grey'}>{p.status}</Pill>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ 5. performance */
function Performance({ onBack }) {
  const [ym, setYm] = useState(thisMonth);
  const { data, error, reload } = useLoad('getHrPerformance', ym);
  return (
    <>
      <Hero title="Performance" text="One month per person: days, late days, hours, reports and warnings." onBack={onBack} />
      <MonthPicker ym={ym} onChange={setYm} />
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : (
        <div className="space-y-3">
          {data.people.map((p) => (
            <div key={p.id} className={`${card} p-4`}>
              <div className="flex items-center gap-3">
                <Avatar name={p.name} />
                <div className="min-w-0 flex-1"><p className="text-[15.5px] font-black text-slate-900 dark:text-white truncate">{p.name}</p><p className={`text-[13.5px] ${muted}`}>{p.role}</p></div>
                {p.score === null ? <Pill>No days yet</Pill> : <Pill tone={p.score >= 80 ? 'green' : p.score >= 55 ? 'amber' : 'red'}>Score {p.score}</Pill>}
              </div>
              {p.score !== null && <div className="mt-3 h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden"><div className={`h-full rounded-full ${p.score >= 80 ? 'bg-emerald-500' : p.score >= 55 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${Math.min(100, p.score)}%` }} /></div>}
              <div className="mt-3 grid grid-cols-5 gap-1.5 text-center">
                {[['Days', p.present], ['Late', p.late], ['Leave', p.leave], ['Reports', p.reports], ['Warnings', p.warnings]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-slate-50 dark:bg-white/[0.05] py-2"><p className="text-[16px] font-black text-slate-900 dark:text-white leading-none">{v}</p><p className={`text-[11.5px] mt-1 ${muted}`}>{k}</p></div>
                ))}
              </div>
              <p className={`mt-2 text-[13px] ${muted}`}>{p.hours} hours worked</p>
            </div>
          ))}
          <p className={`text-[13px] ${muted} px-1`}>The score is out of 100: being on time (50), sending a work report on each day worked (40) and no warnings (10).</p>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ 3. salary and payroll */
function Salary({ onBack }) {
  const [ym, setYm] = useState(thisMonth);
  const { data, error, reload } = useLoad('getHrSalaries', ym);
  return (
    <>
      <Hero title="Salary and payroll" text="Each person's salary on file and this month's pay slip." onBack={onBack}>
        {data && <HeroStats items={[['Monthly total', money(data.total_net)], ['People', data.people.length], ['No salary set', data.missing]]} />}
      </Hero>
      <MonthPicker ym={ym} onChange={setYm} />
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : (
        <div className="space-y-3">
          {data.people.map((p) => (
            <div key={p.id} className={`${card} p-4`}>
              <div className="flex items-center gap-3">
                <Avatar name={p.name} />
                <div className="min-w-0 flex-1"><p className="text-[15.5px] font-black text-slate-900 dark:text-white truncate">{p.name}</p><p className={`text-[13.5px] ${muted}`}>{p.role}</p></div>
                {p.slip_status ? <Pill tone={p.paid_on ? 'green' : 'blue'}>{p.paid_on ? `Paid ${when(p.paid_on)}` : `Slip ${String(p.slip_status).toLowerCase()}`}</Pill> : <Pill>No pay slip</Pill>}
              </div>
              {p.has_salary ? (
                <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                  {[['Gross', money(p.gross)], ['Deductions', money(p.deductions)], ['Net pay', money(p.net)]].map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-slate-50 dark:bg-white/[0.05] py-2"><p className="text-[15px] font-black text-slate-900 dark:text-white leading-none">{v}</p><p className={`text-[11.5px] mt-1 ${muted}`}>{k}</p></div>
                  ))}
                </div>
              ) : <p className="mt-3 text-[14px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 rounded-xl px-3.5 py-2.5">No salary is set for this person yet.</p>}
            </div>
          ))}
          <p className={`text-[13px] ${muted} px-1`}>To set or change a salary, open the person in Users on the computer. Pay slips are made by an Admin in Payroll.</p>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ 7. documents */
function Documents({ onBack }) {
  const { data, error, reload } = useLoad('getHrDocuments', {});
  const [open, setOpen] = useState(null);
  return (
    <>
      <Hero title="Employee documents" text="Which papers each person has added to their profile." onBack={onBack}>
        {data && <HeroStats items={[['People', data.people.length], ['All added', data.complete], ['Missing some', data.people.length - data.complete]]} />}
      </Hero>
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : (
        <div className={`${card} overflow-hidden`}>
          {data.people.map((p) => (
            <div key={p.id} className="border-t first:border-t-0 border-slate-100 dark:border-slate-700/60">
              <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id} className="w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer">
                <Avatar name={p.name} />
                <div className="min-w-0 flex-1"><p className="text-[15px] font-black text-slate-900 dark:text-white truncate">{p.name}</p><p className={`text-[13.5px] ${muted}`}>{p.role}{p.verified ? ' · verified' : ''}</p></div>
                <Pill tone={p.added === p.total ? 'green' : p.added === 0 ? 'red' : 'amber'}>{p.added} of {p.total}</Pill>
              </button>
              {open === p.id && (
                <div className="px-4 pb-3 grid grid-cols-1 gap-1.5">
                  {p.list.map((d) => <p key={d.label} className="flex items-center gap-2.5 text-[14.5px] text-slate-700 dark:text-slate-200">{d.added ? <CircleCheck size={18} className="text-emerald-600" /> : <Circle size={18} className="text-slate-300 dark:text-slate-600" />}{d.label}<span className={`ml-auto text-[13px] ${muted}`}>{d.added ? 'Added' : 'Missing'}</span></p>)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <p className={`text-[13px] ${muted} px-1`}>People add their papers in their own Profile. The pictures themselves open from Users on the computer.</p>
    </>
  );
}

/* ------------------------------------------------------------------ 9. daily HR report */
function Names({ title, tone, names, none }) {
  return (
    <div className={`${card} p-4`}>
      <div className="flex items-center gap-2"><p className="flex-1 text-[15.5px] font-black text-slate-900 dark:text-white">{title}</p><Pill tone={names.length ? tone : 'grey'}>{names.length}</Pill></div>
      <p className={`mt-1.5 text-[14.5px] ${names.length ? 'text-slate-700 dark:text-slate-200' : muted}`}>{names.length ? names.join(', ') : none}</p>
    </div>
  );
}
function DailyReport({ onBack }) {
  const [date, setDate] = useState('');
  const { data: d, error, reload } = useLoad('getHrDailyReport', { date });
  const toast = useToast();
  const textOf = () => [
    `HR report · ${day(d.date)}`,
    `Staff ${d.staff} · Present ${d.present.length + d.late.length} · Late ${d.late.length} · On leave ${d.on_leave.length} · Not in ${d.not_in.length}`,
    d.late.length ? `Late: ${d.late.join(', ')}` : '', d.on_leave.length ? `On leave: ${d.on_leave.join(', ')}` : '', d.not_in.length ? `Not in: ${d.not_in.join(', ')}` : '',
    `Leave asked today ${d.leave_asked.length} · still waiting ${d.leave_waiting}`, `Resignations today ${d.resigned.length} · exits open ${d.exits_open}`,
    `Warnings and notices sent ${d.notices.length}`, `Work reports sent ${d.reports_sent}${d.no_report.length ? ` · missing: ${d.no_report.join(', ')}` : ''}`, `New people joined ${d.joined}`,
  ].filter(Boolean).join('\n');
  const share = () => {
    const t = textOf();
    if (typeof navigator.share === 'function') return navigator.share({ title: 'HR report', text: t }).catch(() => { });
    return navigator.clipboard?.writeText(t).then(() => toast.success('Report copied')).catch(() => toast.error('Could not copy the report'));
  };
  return (
    <>
      <Hero title="Daily HR report" text="One day of HR work on one page." onBack={onBack}
        action={d ? <button type="button" className={heroBtn} onClick={share}><ClipboardList size={18} /> Share this report</button> : null}>
        {d && <HeroStats items={[['Present', `${d.present.length + d.late.length} of ${d.staff}`], ['Late', d.late.length], ['Not in', d.not_in.length + d.on_leave.length]]} />}
      </Hero>
      {d && <DayPicker date={d.date} today={d.today} onChange={setDate} />}
      {error ? <Problem text={error} onRetry={reload} /> : !d ? <Loading /> : (
        <div className="space-y-3">
          <Names title="Late" tone="amber" names={d.late} none="Nobody was late." />
          <Names title="On leave" tone="blue" names={d.on_leave} none="Nobody is on approved leave." />
          <Names title="Not in" tone="red" names={d.not_in} none="Everyone is in." />
          <Names title="Work report not sent" tone="amber" names={d.no_report} none="Every recruiter who is in sent a report." />
          <div className={`${card} overflow-hidden`}>
            {[['Leave asked today', d.leave_asked.length], ['Leave decided today', d.leave_decided.length], ['Leave still waiting', d.leave_waiting], ['Resignations today', d.resigned.length], ['Exits open', d.exits_open],
              ['Warnings and notices sent', d.notices.length], ['Work reports sent', d.reports_sent], ['New people joined', d.joined],
              ['Job cards in interview', d.hiring.INTERVIEW || 0], ['Job cards waiting approval', d.hiring.WAITING || 0]].map(([k, v]) => (
              <p key={k} className="flex items-center px-4 py-3 border-t first:border-t-0 border-slate-100 dark:border-slate-700/60 text-[15px] text-slate-700 dark:text-slate-200">{k}<b className="ml-auto text-[16px] font-black text-slate-900 dark:text-white">{v}</b></p>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ call someone */
const CALL_TONES = ['#5a3bbd', '#1D9E75', '#2563c9', '#e08a2b', '#c0397b', '#0e8a9a', '#7a5af0'];
const callTone = (id) => CALL_TONES[Math.abs(Number(id) || 0) % CALL_TONES.length];
/** A round avatar in the person's colour, with a green dot when the chat says they are online. */
const CallFace = ({ p, online, size = 'w-10 h-10 text-[13.5px]' }) => (
  <span className={`relative ${size} shrink-0 rounded-full text-white font-black flex items-center justify-center`} style={{ background: callTone(p.id) }}>
    {initials(p.name)}
    {online && <span className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#1e1c26]" title="Online" />}
  </span>
);

function CallView({ onBack }) {
  const { data, error, reload } = useLoad('getOfficeCalls', {});
  const socket = useContext(SocketContext);
  const presence = useChatNav()?.presence || {};
  const [picked, setPicked] = useState([]);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [msg, setMsg] = useState('');
  const { act, busy } = useAct(reload);
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('office_call_answer', reload);
    socket.on('office_call', reload);
    return () => { socket.off('office_call_answer', reload); socket.off('office_call', reload); };
  }, [socket, reload]);
  const message = msg.trim() || data?.messages?.[0] || '';
  const all = data?.people || [];
  // the role filter: every role with how many people have it, biggest first
  const roles = useMemo(() => {
    const n = {};
    all.forEach((p) => { const r = p.role || 'Staff'; n[r] = (n[r] || 0) + 1; });
    return Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [all]);
  const term = q.trim().toLowerCase();
  const people = all
    .filter((p) => (!role || (p.role || 'Staff') === role) && (!term || `${p.name} ${p.role}`.toLowerCase().includes(term)))
    .sort((a, b) => (presence[b.id] ? 1 : 0) - (presence[a.id] ? 1 : 0));
  const chosen = picked.map((id) => all.find((p) => p.id === id)).filter(Boolean);
  const toggle = (id) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const allShown = people.length > 0 && people.every((p) => picked.includes(p.id));
  const pickShown = () => setPicked((l) => (allShown ? l.filter((id) => !people.some((p) => p.id === id)) : [...new Set([...l, ...people.map((p) => p.id)])]));
  const callText = !chosen.length ? 'Pick someone to call'
    : chosen.length === 1 ? `Call ${chosen[0].name}`
      : chosen.length === 2 ? `Call ${chosen[0].name} and ${chosen[1].name}`
        : `Call ${chosen[0].name} and ${chosen.length - 1} others`;
  const call = async () => { if (await act('callSomeone', { user_ids: picked, message })) { setPicked([]); setMsg(''); } };
  const TONE = { COMING: 'green', LATER: 'amber', BUSY: 'red' };
  const callButton = (
    <button type="button" onClick={call} disabled={busy || !chosen.length}
      className={`w-full min-h-[56px] px-4 py-2 rounded-2xl flex items-center gap-3 text-left transition-colors ${chosen.length
        ? 'bg-brand-800 hover:bg-[#32206b] text-white shadow-lg shadow-brand-800/25 cursor-pointer'
        : 'bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400 cursor-not-allowed'} disabled:cursor-not-allowed`}>
      <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${chosen.length ? 'bg-white/15' : 'bg-white dark:bg-white/10'}`}>
        {busy ? <Loader2 size={19} className="animate-spin" /> : <BellRing size={19} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15.5px] font-black">{busy ? 'Calling…' : callText}</span>
        <span className={`block truncate text-[12.5px] ${chosen.length ? 'text-white/75' : ''}`}>“{message}”</span>
      </span>
      {chosen.length > 0 && <ChevronRight size={20} className="shrink-0 opacity-80" />}
    </button>
  );
  const chip = (on) => `h-9 px-3.5 rounded-full text-[13.5px] font-bold whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 border transition-colors ${on
    ? 'bg-brand-800 border-brand-800 text-white shadow-sm'
    : 'bg-white dark:bg-white/[0.04] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-brand-800/40 hover:bg-brand-800/[0.04]'}`;
  const step = (n, t, extra) => (
    <div className="flex items-center gap-2.5">
      <span className="w-6 h-6 shrink-0 rounded-full bg-brand-800 text-white text-[12.5px] font-black flex items-center justify-center">{n}</span>
      <p className="text-[15.5px] font-black text-slate-900 dark:text-white">{t}</p>
      {extra && <div className="ml-auto">{extra}</div>}
    </div>
  );
  return (
    <>
      <Hero compact title="Call someone" text="It pops up on their screen with a chime and is read out. They answer with one tap." onBack={onBack} />
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : (
        <>
          {data.waiting.map((c) => (
            <div key={c.id} className={`${card} p-4 ring-2 ring-[#f4c145]`}>
              <p className="text-[16px] font-black text-slate-900 dark:text-white">{c.from_name} is calling you</p>
              <p className="mt-1 text-[15px] text-slate-700 dark:text-slate-200">“{c.message}”</p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {Object.entries(data.answers).map(([k, v]) => <button key={k} type="button" disabled={busy} onClick={() => act('answerOfficeCall', { id: c.id, answer: k })} className={`${k === 'COMING' ? mainBtn : quietBtn} !px-2 !text-[14px]`}>{v}</button>)}
              </div>
            </div>
          ))}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
            {/* who: search, a role filter and a compact list of people */}
            <section className={`${card} p-4 sm:p-5 space-y-3.5`}>
              {step(1, 'Who should come?', (
                <button type="button" onClick={pickShown} disabled={!people.length}
                  className="text-[13.5px] font-bold text-brand-800 dark:text-brand-300 hover:underline cursor-pointer disabled:opacity-40 disabled:no-underline">
                  {allShown ? 'Clear these' : `Pick all ${people.length}`}
                </button>
              ))}
              <label className="relative block">
                <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input className={`${input} !h-11 pl-10 pr-10 !text-[15px]`} placeholder="Find a person or role" value={q} onChange={(e) => setQ(e.target.value)} />
                {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X size={16} /></button>}
              </label>
              {roles.length > 1 && (
                <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-0.5 [scrollbar-width:none]">
                  {[['', 'Everyone', all.length], ...roles.map(([r, n]) => [r, r, n])].map(([id, text, n]) => (
                    <button key={id || 'all'} type="button" aria-pressed={role === id} onClick={() => setRole(id)} className={chip(role === id)}>
                      {text}<span className={`text-[12px] font-black ${role === id ? 'text-white/75' : 'text-slate-400'}`}>{n}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="grid content-start grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-1.5">
                {people.map((p) => {
                  const on = picked.includes(p.id);
                  const online = !!presence[p.id];
                  return (
                    <button key={p.id} type="button" onClick={() => toggle(p.id)} aria-pressed={on}
                      className={`flex items-center gap-2.5 h-[50px] pl-2 pr-2.5 rounded-xl border text-left cursor-pointer transition-colors ${on
                        ? 'border-brand-800 bg-brand-800/[0.06] ring-1 ring-brand-800 dark:border-brand-300 dark:ring-brand-300 dark:bg-white/[0.06]'
                        : 'border-slate-200 dark:border-slate-700 hover:border-brand-800/40 hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                      <CallFace p={p} online={online} size="w-8 h-8 text-[12px]" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-bold leading-tight text-slate-900 dark:text-white">{p.name}</span>
                        <span className={`block truncate text-[12px] leading-tight ${muted}`}>{p.role}{online && <span className="text-emerald-600 dark:text-emerald-400"> · Online</span>}</span>
                      </span>
                      <span className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center transition-colors ${on ? 'bg-brand-800 text-white dark:bg-brand-300 dark:text-brand-900' : 'border-2 border-slate-300 dark:border-slate-600'}`}>
                        {on && <Check size={13} strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
                {people.length === 0 && <p className={`col-span-full px-4 py-6 text-center text-[14px] ${muted}`}>Nobody matches “{q || role}”.</p>}
              </div>
            </section>

            {/* message, who is chosen, and the Call button: stays in view on a computer, sticks to the bottom on a phone */}
            <section className={`${card} p-4 sm:p-5 space-y-3.5 lg:sticky lg:top-3`}>
              {step(2, 'Message')}
              <div className="flex flex-wrap gap-2">
                {data.messages.map((m) => (
                  <button key={m} type="button" onClick={() => setMsg(m)} aria-pressed={message === m} className={chip(message === m)}>
                    {message === m && <Check size={14} strokeWidth={3} />}{m}
                  </button>
                ))}
              </div>
              <div className="relative">
                <input className={`${input} !h-11 pr-14 !text-[15px]`} maxLength={200} placeholder="Or type your own message" value={msg} onChange={(e) => setMsg(e.target.value)} />
                <span className={`absolute right-3 top-1/2 -translate-y-1/2 text-[12px] ${muted}`}>{msg.length}/200</span>
              </div>

              <div className="pt-1">
                {step(3, chosen.length ? `Calling ${chosen.length} ${chosen.length === 1 ? 'person' : 'people'}` : 'Nobody chosen yet', chosen.length > 0 && (
                  <button type="button" onClick={() => setPicked([])} className="text-[13.5px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer">Clear</button>
                ))}
                {chosen.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 max-h-[112px] overflow-y-auto">
                    {chosen.map((p) => (
                      <span key={p.id} className="h-8 pl-1 pr-1 rounded-full bg-brand-800/[0.07] dark:bg-white/10 inline-flex items-center gap-1.5 text-[13px] font-bold text-slate-800 dark:text-slate-100">
                        <CallFace p={p} size="w-6 h-6 text-[10px]" />
                        <span className="max-w-[140px] truncate">{p.name}</span>
                        <button type="button" onClick={() => toggle(p.id)} aria-label={`Remove ${p.name}`} className="w-6 h-6 rounded-full flex items-center justify-center text-slate-500 hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"><X size={13} strokeWidth={2.5} /></button>
                      </span>
                    ))}
                  </div>
                ) : <p className={`mt-1.5 text-[13.5px] ${muted}`}>Tap people in the list to add them.</p>}
              </div>

              <div className="hidden lg:block pt-1">{callButton}</div>
            </section>
            {/* on a phone the Call button rides along the bottom of the screen, so it is always one tap away */}
            <div className="lg:hidden sticky bottom-2 z-20 rounded-2xl p-1.5 bg-white/90 dark:bg-[#1e1c26]/90 backdrop-blur shadow-[0_-4px_24px_rgba(0,0,0,0.08)]">{callButton}</div>
          </div>
          {data.sent.length > 0 && (
            <div className={`${card} overflow-hidden`}>
              <p className="px-4 pt-4 pb-2 text-[15.5px] font-black text-slate-900 dark:text-white">Calls you made today</p>
              {data.sent.map((c) => (
                <div key={c.id} className="flex items-center gap-3 px-4 py-3 border-t border-slate-100 dark:border-slate-700/60">
                  <Avatar name={c.to_name} />
                  <div className="min-w-0 flex-1"><p className="text-[15px] font-black text-slate-900 dark:text-white truncate">{c.to_name}</p><p className={`text-[13.5px] ${muted} truncate`}>“{c.message}”</p></div>
                  <Pill tone={TONE[c.answer] || 'grey'}>{c.answer_text || 'No answer yet'}</Pill>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ my checklist */
function ChecklistMine() {
  const { data, error, reload } = useLoad('getMyChecklist', {});
  const [local, setLocal] = useState({});
  const toast = useToast();
  const tick = async (i) => {
    const done = !(local[i.id] ?? i.done);
    setLocal((l) => ({ ...l, [i.id]: done }));
    const r = await api('tickChecklist', { id: i.id, done });
    if (r?.error !== 'False') { setLocal((l) => ({ ...l, [i.id]: !done })); toast.error(r?.message || 'Could not save. Try again.'); }
  };
  if (error) return <Problem text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const items = data.items.map((i) => ({ ...i, done: local[i.id] ?? i.done }));
  const done = items.filter((i) => i.done).length;
  if (!items.length) return <Empty icon={ListChecks} title="No checklist yet" text={data.can_setup ? 'Open “Set up” to add the daily items for each role.' : 'HR or your Manager has not added a daily checklist for your role yet.'} />;
  return (
    <>
      <div className={`${card} p-4`}>
        <div className="flex items-center gap-3">
          <p className="flex-1 text-[16px] font-black text-slate-900 dark:text-white">{done === items.length ? 'All done for today' : `${done} of ${items.length} done`}</p>
          <Pill tone={done === items.length ? 'green' : 'amber'}>{Math.round((done / items.length) * 100)}%</Pill>
        </div>
        <div className="mt-3 h-2 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden"><div className="h-full rounded-full bg-brand-800 dark:bg-brand-300 transition-all" style={{ width: `${(done / items.length) * 100}%` }} /></div>
        <p className={`mt-2 text-[13px] ${muted}`}>{day(data.day)} · {data.role} list · starts fresh every day</p>
      </div>
      <div className={`${card} overflow-hidden`}>
        {items.map((i) => (
          <button key={i.id} type="button" onClick={() => tick(i)} aria-pressed={i.done} className="w-full flex items-center gap-3 px-4 min-h-[56px] py-2.5 border-t first:border-t-0 border-slate-100 dark:border-slate-700/60 text-left cursor-pointer">
            {i.done ? <CircleCheck size={26} className="text-emerald-600 shrink-0" /> : <Circle size={26} className="text-slate-300 dark:text-slate-600 shrink-0" />}
            <span className={`text-[15.5px] ${i.done ? 'line-through text-slate-400 dark:text-slate-500' : 'font-bold text-slate-900 dark:text-white'}`}>{i.title}</span>
          </button>
        ))}
      </div>
    </>
  );
}
function ChecklistTeam() {
  const [date, setDate] = useState('');
  const [open, setOpen] = useState(null);
  const { data, error, reload } = useLoad('getChecklistTeam', { date });
  if (error) return <Problem text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      <DayPicker date={data.day} today={data.today} onChange={setDate} />
      {data.people.length === 0 ? <Empty icon={ListChecks} title="No checklist yet" text="Open “Set up” to add the daily items." /> : (
        <div className={`${card} overflow-hidden`}>
          <p className={`px-4 pt-3.5 pb-2 text-[14px] ${muted}`}>{data.finished} of {data.people.length} people finished their list</p>
          {data.people.map((p) => (
            <div key={p.id} className="border-t border-slate-100 dark:border-slate-700/60">
              <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id} className="w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer">
                <Avatar name={p.name} />
                <div className="min-w-0 flex-1"><p className="text-[15px] font-black text-slate-900 dark:text-white truncate">{p.name}</p><p className={`text-[13.5px] ${muted}`}>{p.role}</p></div>
                <Pill tone={p.done === p.total ? 'green' : p.done === 0 ? 'red' : 'amber'}>{p.done} of {p.total}</Pill>
              </button>
              {open === p.id && <div className="px-4 pb-3 space-y-1.5">{p.left.length === 0 ? <p className="text-[14.5px] text-emerald-700 dark:text-emerald-300">Everything is ticked.</p> : p.left.map((t) => <p key={t} className="flex items-start gap-2.5 text-[14.5px] text-slate-700 dark:text-slate-200"><Circle size={17} className="text-slate-300 dark:text-slate-600 mt-0.5 shrink-0" />{t}</p>)}</div>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
function ChecklistSetup() {
  const { data, error, reload } = useLoad('getChecklistSetup', {});
  const [f, setF] = useState({ title: '', for_role: 'Everyone' });
  const { act, busy } = useAct(reload);
  if (error) return <Problem text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      <div className={`${card} p-4 space-y-3`}>
        <p className="text-[15.5px] font-black text-slate-900 dark:text-white">Add an item</p>
        <input className={input} placeholder="For example: Send the Good morning message in the group" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <div className="flex flex-wrap gap-2">
          {data.roles.map((r) => <button key={r} type="button" onClick={() => setF({ ...f, for_role: r })} aria-pressed={f.for_role === r}
            className={`h-10 px-4 rounded-full text-[14px] font-bold whitespace-nowrap cursor-pointer ${f.for_role === r ? 'bg-brand-800 text-white' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'}`}>{r}</button>)}
        </div>
        <button type="button" className={`${mainBtn} w-full`} disabled={busy} onClick={async () => { if (await act('saveChecklistItem', f)) setF({ ...f, title: '' }); }}><Plus size={18} /> Add to the checklist</button>
      </div>
      {data.items.length === 0 ? <Empty icon={ListChecks} title="No items yet" text="Add the things each person must do every day." /> : (
        <div className={`${card} overflow-hidden`}>
          {data.items.map((i) => (
            <div key={i.id} className="flex items-center gap-3 px-4 py-3 border-t first:border-t-0 border-slate-100 dark:border-slate-700/60">
              <p className="flex-1 min-w-0 text-[15px] font-bold text-slate-900 dark:text-white">{i.title}</p>
              <Pill tone={i.for_role === 'Everyone' ? 'blue' : 'grey'}>{i.for_role}</Pill>
              <button type="button" disabled={busy} onClick={() => act('deleteChecklistItem', { id: i.id })} aria-label={`Remove ${i.title}`} className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 ${muted}`}><Trash2 size={17} /></button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
function ChecklistView({ desk, onBack }) {
  const [tab, setTab] = useState('mine');
  return (
    <>
      <Hero title="My checklist" text="The things to do every day. Tick each one when it is done." onBack={onBack} />
      {desk && <Seg value={tab} onChange={setTab} options={[['mine', 'My list', 0], ['team', 'Team', 0], ['setup', 'Set up', 0]]} />}
      {tab === 'team' ? <ChecklistTeam /> : tab === 'setup' ? <ChecklistSetup /> : <ChecklistMine />}
    </>
  );
}

/* ------------------------------------------------------------------ projects and tasks */
const TASK = { TODO: ['grey', 'To do'], DOING: ['blue', 'Doing'], DONE: ['green', 'Done'] };
const NEXT = { TODO: 'DOING', DOING: 'DONE', DONE: 'TODO' };
function TaskRow({ t, today, canChange, canDelete, act, busy, showProject }) {
  const late = t.status !== 'DONE' && t.due_date && t.due_date < today;
  const [tone, name] = TASK[t.status] || TASK.TODO;
  return (
    <div className="flex items-center gap-3 px-4 py-3 border-t first:border-t-0 border-slate-100 dark:border-slate-700/60">
      <button type="button" disabled={!canChange || busy} onClick={() => act('setTaskStatus', { id: t.id, status: t.status === 'DONE' ? 'TODO' : 'DONE' })} aria-label={t.status === 'DONE' ? 'Mark as not done' : 'Mark as done'} className="shrink-0 cursor-pointer disabled:cursor-default">
        {t.status === 'DONE' ? <CircleCheck size={26} className="text-emerald-600" /> : <Circle size={26} className="text-slate-300 dark:text-slate-600" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-[15px] ${t.status === 'DONE' ? 'line-through text-slate-400 dark:text-slate-500' : 'font-bold text-slate-900 dark:text-white'}`}>{t.title}</p>
        <p className={`text-[13.5px] ${late ? 'text-red-600 dark:text-red-300 font-bold' : muted}`}>{[showProject ? t.project : t.assignee_name || 'Nobody yet', t.due_date ? `${late ? 'late · ' : 'due '}${day(t.due_date)}` : ''].filter(Boolean).join(' · ')}</p>
      </div>
      <button type="button" disabled={!canChange || busy} onClick={() => act('setTaskStatus', { id: t.id, status: NEXT[t.status] })} title="Change status" className="cursor-pointer disabled:cursor-default"><Pill tone={tone}>{name}</Pill></button>
      {canDelete && <button type="button" disabled={busy} onClick={() => act('deleteProjectTask', { id: t.id })} aria-label="Delete task" className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 ${muted}`}><Trash2 size={16} /></button>}
    </div>
  );
}
function ProjectPage({ id, onClose, onChanged }) {
  const { data, error, reload } = useLoad('getProject', { id });
  const { act, busy } = useAct(() => { reload(); onChanged(); });
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ title: '', assignee_id: '', due_date: '' });
  if (error) return <><Hero title="Project" onBack={onClose} /><Problem text={error} onRetry={reload} /></>;
  if (!data) return <><Hero title="Project" onBack={onClose} /><Loading /></>;
  const p = data.project;
  const done = data.tasks.filter((t) => t.status === 'DONE').length;
  return (
    <>
      <Hero title={p.name} text={[p.details, p.due_date ? `Due ${day(p.due_date)}` : '', p.status === 'CLOSED' ? 'Closed' : ''].filter(Boolean).join(' · ') || `Made by ${p.by}`} onBack={onClose}
        action={data.can_manage ? <button type="button" className={heroBtn} onClick={() => setAdding(true)}><Plus size={18} /> Add a task</button> : null}>
        <HeroStats items={[['Tasks', data.tasks.length], ['Done', done], ['Left', data.tasks.length - done]]} />
      </Hero>
      {data.tasks.length === 0 ? <Empty icon={FolderKanban} title="No tasks yet" text={data.can_manage ? 'Press “Add a task” and give it to someone.' : ''} />
        : <div className={`${card} overflow-hidden`}>{data.tasks.map((t) => <TaskRow key={t.id} t={t} today={data.today} canChange={data.can_manage || t.assignee_id === data.me} canDelete={data.can_manage} act={act} busy={busy} />)}</div>}
      {data.can_manage && (
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" className={quietBtn} disabled={busy} onClick={() => act('saveProject', { ...p, status: p.status === 'CLOSED' ? 'OPEN' : 'CLOSED' })}>{p.status === 'CLOSED' ? 'Open again' : 'Close project'}</button>
          <button type="button" className={`${quietBtn} !text-red-700 dark:!text-red-300`} disabled={busy} onClick={async () => { if (window.confirm(`Delete “${p.name}” and all its tasks? This cannot be undone.`) && await act('deleteProject', { id: p.id })) onClose(); }}><Trash2 size={16} /> Delete</button>
        </div>
      )}
      {adding && (
        <Sheet title="Add a task" onClose={() => setAdding(false)} footer={<>
          <button type="button" className={`${quietBtn} flex-1`} onClick={() => setAdding(false)}>Cancel</button>
          <button type="button" className={`${mainBtn} flex-1`} disabled={busy} onClick={async () => { if (await act('saveProjectTask', { ...f, project_id: p.id })) { setAdding(false); setF({ title: '', assignee_id: '', due_date: '' }); } }}>Add task</button>
        </>}>
          <label className="block"><span className={label}>Task</span><input className={input} autoFocus placeholder="What has to be done?" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label className="block"><span className={label}>Who does it?</span>
            <select className={input} value={f.assignee_id} onChange={(e) => setF({ ...f, assignee_id: e.target.value })}>
              <option value="">Nobody yet</option>
              {data.people.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
            </select></label>
          <label className="block"><span className={label}>Due date (optional)</span><input type="date" className={input} value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></label>
        </Sheet>
      )}
    </>
  );
}
function ProjectsView({ onBack }) {
  const { data, error, reload } = useLoad('getProjects', {});
  const { act, busy } = useAct(reload);
  const [tab, setTab] = useState('tasks');
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: '', details: '', due_date: '' });
  if (openId) return <ProjectPage id={openId} onClose={() => setOpenId(null)} onChanged={reload} />;
  return (
    <>
      <Hero title="Projects and tasks" text="Your tasks, and the projects they belong to." onBack={onBack}
        action={data?.can_manage ? <button type="button" className={heroBtn} onClick={() => setAdding(true)}><Plus size={18} /> New project</button> : null} />
      <Seg value={tab} onChange={setTab} options={[['tasks', 'My tasks', data?.my_tasks?.length || 0], ['projects', 'Projects', 0]]} />
      {error ? <Problem text={error} onRetry={reload} /> : !data ? <Loading /> : tab === 'tasks'
        ? (data.my_tasks.length === 0 ? <Empty icon={CircleCheck} title="No open tasks" text="Tasks given to you show here. You can also ask the voice assistant: “what are my tasks?”" />
          : <div className={`${card} overflow-hidden`}>{data.my_tasks.map((t) => <TaskRow key={t.id} t={t} today={data.today} canChange act={act} busy={busy} showProject />)}</div>)
        : (data.projects.length === 0 ? <Empty icon={FolderKanban} title="No projects yet" text={data.can_manage ? 'Press “New project” to make the first one.' : 'Projects with a task for you show here.'} />
          : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {data.projects.map((p) => (
                <button key={p.id} type="button" onClick={() => setOpenId(p.id)} className={`${card} p-4 text-left cursor-pointer hover:border-brand-800/40`}>
                  <div className="flex items-start gap-2"><p className="flex-1 text-[16px] font-black text-slate-900 dark:text-white">{p.name}</p>{p.status === 'CLOSED' ? <Pill>Closed</Pill> : p.tasks > 0 && p.done === p.tasks ? <Pill tone="green">All done</Pill> : null}</div>
                  <p className={`text-[13.5px] ${muted}`}>{[p.due_date ? `Due ${day(p.due_date)}` : '', `${p.done} of ${p.tasks} tasks done`].filter(Boolean).join(' · ')}</p>
                  <div className="mt-3 h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden"><div className="h-full rounded-full bg-brand-800 dark:bg-brand-300" style={{ width: `${p.tasks ? (p.done / p.tasks) * 100 : 0}%` }} /></div>
                </button>
              ))}
            </div>
          ))}
      {adding && (
        <Sheet title="New project" onClose={() => setAdding(false)} footer={<>
          <button type="button" className={`${quietBtn} flex-1`} onClick={() => setAdding(false)}>Cancel</button>
          <button type="button" className={`${mainBtn} flex-1`} disabled={busy} onClick={async () => { await act('saveProject', f, (d) => { setAdding(false); setF({ name: '', details: '', due_date: '' }); setTab('projects'); setOpenId(d.id); }); }}>Make project</button>
        </>}>
          <label className="block"><span className={label}>Project name</span><input className={input} autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="block"><span className={label}>What is it about? (optional)</span><textarea rows={3} className={`${input} h-auto py-3`} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></label>
          <label className="block"><span className={label}>Due date (optional)</span><input type="date" className={input} value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></label>
        </Sheet>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ home */
function Tile({ icon: Icon, title, text, badge, tone = 'purple', onClick }) {
  const chip = { purple: 'bg-brand-800/[0.08] text-brand-800 dark:bg-white/10 dark:text-white', red: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-200' }[tone];
  return (
    <button type="button" onClick={onClick} className={`${card} relative p-4 text-left cursor-pointer active:scale-[0.98] transition-transform hover:border-brand-800/40 flex flex-col min-h-[124px]`}>
      <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${chip}`}><Icon size={22} /></span>
      {badge > 0 && <span className="absolute top-3.5 right-3.5 min-w-[24px] h-6 px-2 rounded-full bg-[#f4c145] text-[#3b2a00] text-[12.5px] font-black leading-6 text-center">{badge}</span>}
      <span className="mt-3 text-[15.5px] font-black text-slate-900 dark:text-white leading-tight">{title}</span>
      <span className={`mt-1 text-[13px] leading-snug ${muted}`}>{text}</span>
    </button>
  );
}

function Home({ home, go, navigate }) {
  const d = home.data;
  const name = (localStorage.getItem('name') || '').split(' ')[0];
  if (!d) return home.error ? <Problem text={home.error} onRetry={home.reload} /> : <Loading />;
  const m = d.mine;
  if (!d.desk) {
    return (
      <>
        <Hero title="Leave and exit" text={`${name ? `${name}, ask` : 'Ask'} for leave, read notices from HR, or resign.`}>
          <HeroStats items={[['Leave waiting', m.leave_pending], ['Leave coming up', m.leave_coming], ['Notices to read', m.notices_unread]]} />
        </Hero>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Tile icon={CalendarOff} title="Leave" text="Ask for leave and see the answer" badge={m.leave_pending} onClick={() => go('leave')} />
          <Tile icon={Bell} title="Notices" text="Warnings, notices and announcements" badge={m.notices_unread} onClick={() => go('notices')} />
          <Tile icon={LogOut} title="Resignation and exit" text={m.resignation === 'ACCEPTED' ? 'Your exit is in progress' : m.resignation === 'PENDING' ? 'Waiting for HR' : 'Resign and follow your exit'} tone="red" onClick={() => go('exit')} />
        </div>
      <p className="text-[15.5px] font-black text-slate-900 dark:text-white px-1 pt-1">Everyday tools</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Tile icon={BellRing} title="Call someone" text="Pops up on their screen" onClick={() => go('call')} />
        <Tile icon={ListChecks} title="My checklist" text="Today's list to tick off" onClick={() => go('checklist')} />
        <Tile icon={FolderKanban} title="Projects and tasks" text="Your tasks and projects" onClick={() => go('projects')} />
        <Tile icon={Mic} title="Voice assistant" text="Ask by voice, in Hindi or English" onClick={() => navigate('/Voice')} />
      </div>
      </>
    );
  }
  const s = d.summary;
  return (
    <>
      <Hero title="HR desk" text={`${day(d.today)} · ${s.staff} people on the staff`}>
        <HeroStats items={[['Present today', `${s.present} of ${s.staff}`], ['Leave to decide', s.leave_pending], ['Exits open', s.resign_pending + s.exits_open]]} />
      </Hero>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <Tile icon={UserCheck} title="Attendance" text={`${s.late} late · ${s.on_leave} on leave today`} onClick={() => go('attendance')} />
        <Tile icon={CalendarOff} title="Leave" text="Approve or reject leave" badge={s.leave_pending} onClick={() => go('leave')} />
        {d.sees_pay && <Tile icon={Wallet} title="Salary and payroll" text="Salary on file and pay slips" onClick={() => go('salary')} />}
        <Tile icon={BriefcaseBusiness} title="Recruitment" text="Job cards, interviews and new logins" onClick={() => navigate('/Hiring')} />
        <Tile icon={TrendingUp} title="Performance" text="Days, late days, reports, score" onClick={() => go('performance')} />
        <Tile icon={TriangleAlert} title="Warnings and notices" text={`${s.notices_month} sent this month`} badge={m.notices_unread} onClick={() => go('warnings')} />
        <Tile icon={FileText} title="Employee documents" text="Who has added which papers" onClick={() => go('documents')} />
        <Tile icon={Megaphone} title="HR announcements" text="Tell everyone at once" onClick={() => go('announcements')} />
        <Tile icon={ClipboardList} title="Daily HR report" text="The whole day on one page" onClick={() => go('report')} />
        <Tile icon={LogOut} title="Resignation and exit" text="Resignations and the exit checklist" badge={s.resign_pending} tone="red" onClick={() => go('exit')} />
      </div>
      <p className="text-[15.5px] font-black text-slate-900 dark:text-white px-1 pt-1">Everyday tools</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Tile icon={BellRing} title="Call someone" text="Pops up on their screen" onClick={() => go('call')} />
        <Tile icon={ListChecks} title="My checklist" text="Today's list to tick off" onClick={() => go('checklist')} />
        <Tile icon={FolderKanban} title="Projects and tasks" text="Your tasks and projects" onClick={() => go('projects')} />
        <Tile icon={Mic} title="Voice assistant" text="Ask by voice, in Hindi or English" onClick={() => navigate('/Voice')} />
      </div>
    </>
  );
}

export default function HrDesk() {
  const { view = '' } = useParams();
  const navigate = useNavigate();
  const home = useLoad('getHrHome', {});
  const desk = !!home.data?.desk;
  const go = (v) => navigate(v ? `/HR/${v}` : '/HR');
  const back = () => go('');
  const deskOnly = ['attendance', 'salary', 'performance', 'warnings', 'documents', 'announcements', 'report'];
  const page = useMemo(() => (view && home.data && !desk && deskOnly.includes(view) ? '' : view), [view, home.data, desk]); // eslint-disable-line react-hooks/exhaustive-deps
  const props = { desk, home, onBack: back };
  return (
    <div className="w-full max-w-[1180px] mx-auto space-y-4 pb-4">
      {!home.data && page ? (home.error ? <Problem text={home.error} onRetry={home.reload} /> : <Loading />)
        : page === 'leave' ? <Leave {...props} />
          : page === 'exit' ? <Exit {...props} />
            : page === 'notices' ? <Notices {...props} only="" />
              : page === 'warnings' ? <Notices {...props} only="PERSONAL" />
                : page === 'announcements' ? <Notices {...props} only="ANNOUNCEMENT" />
                  : page === 'attendance' ? <AttendanceView onBack={back} />
                    : page === 'performance' ? <Performance onBack={back} />
                      : page === 'salary' ? <Salary onBack={back} />
                        : page === 'documents' ? <Documents onBack={back} />
                          : page === 'report' ? <DailyReport onBack={back} />
                            : page === 'call' ? <CallView onBack={back} />
                              : page === 'checklist' ? <ChecklistView desk={desk} onBack={back} />
                                : page === 'projects' ? <ProjectsView onBack={back} />
                            : <Home home={home} go={go} navigate={navigate} />}
    </div>
  );
}
