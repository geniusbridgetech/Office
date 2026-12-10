import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, History, Loader2, Clock, LogIn, LogOut, Monitor, Smartphone, Globe, CheckCircle2, XCircle, Hourglass, Ban, MousePointer2 } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { officeTimeZone } from '../Attendance/serverClock';

/**
 * Users → History (clock icon on a person's row). Two separate tabs:
 *   - End my day: how many times the person asked to end the day early, and each request with what was decided
 *   - Sign-ins: each sign-in with its device, and when they signed out
 * Data: POST /getUserHistory (Api/Route/Api/User/History.js).
 */
const tz = () => { try { return officeTimeZone() || undefined; } catch { return undefined; } };
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: tz() }) : '');
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz() }) : '');
const fmtDay = (ymd) => (ymd ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const fmtMins = (m) => { const n = Math.max(0, Math.round(Number(m) || 0)); const h = Math.floor(n / 60); return h ? `${h}h ${n % 60}m` : `${n}m`; };
const hhmm12 = (s) => { const [h, m] = String(s || '').split(':').map(Number); if (Number.isNaN(h)) return s || ''; return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
const span = (a, b) => { if (!a || !b) return ''; return fmtMins((new Date(b) - new Date(a)) / 60000); };

const STATUS = {
  APPROVED: { label: 'Allowed', icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' },
  DECLINED: { label: 'Declined', icon: XCircle, tone: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800' },
  PENDING: { label: 'Waiting', icon: Hourglass, tone: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800' },
  CANCELLED: { label: 'Cancelled', icon: Ban, tone: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/5 dark:text-slate-300 dark:border-slate-700' },
};
const deviceIcon = (p) => (p === 'desktop' ? Monitor : String(p).startsWith('phone') ? Smartphone : Globe);

function Stat({ label, value, tone = 'text-slate-900 dark:text-white' }) {
  return (
    <div className="rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 px-3 py-2.5">
      <div className={`text-[20px] font-black leading-none ${tone}`}>{value}</div>
      <div className="mt-1 text-[11.5px] text-slate-500">{label}</div>
    </div>
  );
}

function EarlyTab({ early }) {
  const s = early.summary;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat label="Times asked" value={s.total} />
        <Stat label="Allowed" value={s.approved} tone="text-emerald-600 dark:text-emerald-400" />
        <Stat label="Declined" value={s.declined} tone="text-rose-600 dark:text-rose-400" />
        <Stat label="Waiting / cancelled" value={`${s.pending} / ${s.cancelled}`} tone="text-amber-600 dark:text-amber-300" />
      </div>
      {early.rows.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-slate-500">Never asked to end the day early.</p>
      ) : (
        <ul className="space-y-2">
          {early.rows.map((r) => {
            const st = STATUS[r.status] || STATUS.PENDING;
            const Icon = st.icon;
            return (
              <li key={r.id} className="rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[14px] font-black text-slate-900 dark:text-white">{fmtDay(r.date)}</span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${st.tone}`}><Icon size={12} />{st.label}</span>
                  {r.pending_mins != null && <span className="text-[12px] text-slate-500">{fmtMins(r.pending_mins)} of work left</span>}
                </div>
                {r.reason && <p className="mt-1.5 text-[13px] text-slate-700 dark:text-slate-200">“{r.reason}”</p>}
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-slate-500">
                  <span>Asked at {fmtTime(r.asked_at)}</span>
                  {r.decided_at && <span>{st.label} by {r.decided_by || 'someone'} at {fmtTime(r.decided_at)}</span>}
                  {r.ended_at && <span>Day ended at {hhmm12(r.ended_at)}</span>}
                </div>
                {r.note && <p className="mt-1 text-[12px] text-slate-500">Note: {r.note}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SessionsTab({ sessions }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Sign-ins" value={sessions.summary.total} />
        <Stat label="Still signed in" value={sessions.summary.signed_in_now} tone="text-emerald-600 dark:text-emerald-400" />
      </div>
      {sessions.rows.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-slate-500">No sign-ins recorded yet.</p>
      ) : (
        <>
        {/* Phones: one card per sign-in instead of a wide table */}
        <ul className="md:hidden space-y-2.5">
          {sessions.rows.map((s) => {
            const Dev = deviceIcon(s.platform);
            return (
              <li key={s.id} className="rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-black text-slate-900 dark:text-white">{fmtDate(s.signed_in)}</span>
                  <span className="text-[13px] font-bold text-slate-500 whitespace-nowrap">{s.signed_out ? span(s.signed_in, s.signed_out) : span(s.signed_in, s.last_active)}</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[14px] text-slate-800 dark:text-slate-100">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2"><LogIn size={15} className="text-emerald-600 shrink-0" />{fmtTime(s.signed_in)}</span>
                  {s.signed_out
                    ? <span className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 px-3 py-2"><LogOut size={15} className="text-rose-500 shrink-0" />{fmtTime(s.signed_out)}</span>
                    : <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2 font-bold text-emerald-700 dark:text-emerald-400"><span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />Signed in</span>}
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-[13px] text-slate-500"><Dev size={15} className="text-slate-400 mt-0.5 shrink-0" /><span className="min-w-0 break-words">{s.device}{s.ip ? ` · ${s.ip}` : ''}</span></p>
              </li>
            );
          })}
        </ul>
        <div className="hidden md:block rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="bg-slate-50 dark:bg-white/5 text-[11px] uppercase text-slate-500">
              <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Signed in</th><th className="px-3 py-2">Signed out</th><th className="px-3 py-2">Time</th><th className="px-3 py-2">Device</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sessions.rows.map((s) => {
                const Dev = deviceIcon(s.platform);
                return (
                  <tr key={s.id} className="text-slate-800 dark:text-slate-100">
                    <td className="px-3 py-2 whitespace-nowrap font-bold">{fmtDate(s.signed_in)}</td>
                    <td className="px-3 py-2 whitespace-nowrap"><span className="inline-flex items-center gap-1"><LogIn size={13} className="text-emerald-600" />{fmtTime(s.signed_in)}</span></td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {s.signed_out
                        ? <span className="inline-flex items-center gap-1"><LogOut size={13} className="text-rose-500" />{fmtTime(s.signed_out)}{fmtDate(s.signed_out) !== fmtDate(s.signed_in) && <span className="text-slate-400"> · {fmtDate(s.signed_out)}</span>}</span>
                        : <span className="text-emerald-700 dark:text-emerald-400 font-bold"><span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Signed in</span><span className="block font-normal text-[11.5px] text-slate-400">active {fmtTime(s.last_active)}</span></span>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-500">{s.signed_out ? span(s.signed_in, s.signed_out) : span(s.signed_in, s.last_active)}</td>
                    <td className="px-3 py-2 min-w-[150px]"><span className="flex items-start gap-1.5"><Dev size={13} className="text-slate-400 mt-0.5 shrink-0" /><span>{s.device}{s.ip && <span className="block text-[11.5px] text-slate-400">{s.ip}</span>}</span></span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
      <p className="text-[11.5px] text-slate-400">Sign-outs are recorded when the person presses Sign out or a device is signed out from Devices. Sign-ins from before this update may not show.</p>
    </div>
  );
}

/** Day-wise mouse activity: how long the person was active (mouse/keyboard) vs idle each day. Admins only. */
function ActivityTab({ activity }) {
  const s = activity.summary;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Days tracked" value={s.days} />
        <Stat label="Active time" value={fmtMins(s.active_mins)} tone="text-emerald-600 dark:text-emerald-400" />
        <Stat label="Idle time" value={fmtMins(s.idle_mins)} tone="text-slate-500" />
      </div>
      {activity.rows.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-slate-500">No mouse activity recorded yet.</p>
      ) : (
        <ul className="space-y-2">
          {activity.rows.map((r) => {
            const tot = r.active_mins + r.idle_mins;
            const pct = tot ? Math.round((r.active_mins / tot) * 100) : 0;
            return (
              <li key={r.day} className="rounded-xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 p-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[14px] font-black text-slate-900 dark:text-white">{fmtDay(r.day)}</span>
                  {(r.first_at || r.last_at) && <span className="text-[12px] text-slate-500">{fmtTime(r.first_at)} – {fmtTime(r.last_at)}</span>}
                </div>
                <div className="mt-2 h-2.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px]">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">Active {fmtMins(r.active_mins)}</span>
                  <span className="text-slate-500">Idle {fmtMins(r.idle_mins)}</span>
                  <span className="text-slate-400">{pct}% active</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[11.5px] text-slate-400">Active = mouse or keyboard used. Idle = PC left untouched. Only Admins can see this, and no mouse path is stored.</p>
    </div>
  );
}

export default function UserHistoryModal({ user, onClose }) {
  const [tab, setTab] = useState('early');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    api('getUserHistory', { user_id: user.id }).then((r) => {
      if (!alive) return;
      if (r?.error === 'False') setData(r.data); else setError(r?.message || 'Could not load the history.');
    }).catch(() => alive && setError('Could not load the history.'));
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => { alive = false; document.removeEventListener('keydown', esc); };
  }, [user.id, onClose]);

  const tabs = [
    ['early', Clock, 'End my day', data?.early.summary.total],
    ['sessions', LogIn, 'Sign-in & sign-out', data?.sessions.summary.total],
    ...(data?.activity ? [['activity', MousePointer2, 'Mouse activity', data.activity.summary.days]] : []),
  ];
  return createPortal(
    <div className="pop fixed inset-0 z-[900] flex justify-end bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={`History: ${user.name || user.username}`} className="pop-panel w-full max-w-2xl h-full bg-[#f8f8f8] dark:bg-[#16151c] shadow-2xl flex flex-col">
        <header className="pop-head flex items-center gap-3 px-5 py-4 bg-brand-800 text-white shrink-0">
          <span className="w-11 h-11 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0"><History size={21} /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[17px] font-black text-white truncate">History · {user.name || user.username}</h2>
            <p className="text-[12.5px] text-white/80">Early end-of-day requests and sign-in times</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"><X size={19} /></button>
        </header>
        <div role="tablist" aria-label="History" className="flex gap-1 px-3 sm:px-5 pt-3 bg-white dark:bg-[#1e1c26] border-b border-slate-200 dark:border-slate-700 shrink-0">
          {tabs.map(([k, Icon, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`pop-keep flex-1 sm:flex-none justify-center whitespace-nowrap inline-flex items-center gap-1.5 px-1 sm:px-3 pb-2.5 pt-1 -mb-px border-b-2 text-[13.5px] font-bold cursor-pointer ${tab === k ? 'border-brand-800 text-brand-800 dark:border-brand-300 dark:text-brand-200' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
              <Icon size={15} />{label}
              {n != null && <span className={`ml-0.5 min-w-[20px] px-1.5 rounded-full text-[11px] ${tab === k ? 'bg-brand-800 text-white' : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'}`}>{n}</span>}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto p-3 sm:p-5">
          {error ? <p role="alert" className="py-10 text-center text-[13px] font-bold text-rose-600">{error}</p>
            : !data ? <div className="py-16 flex justify-center text-slate-400"><Loader2 className="animate-spin" /></div>
              : tab === 'early' ? <EarlyTab early={data.early} />
                : tab === 'activity' && data.activity ? <ActivityTab activity={data.activity} />
                  : tab === 'sessions' ? <SessionsTab sessions={data.sessions} /> : <EarlyTab early={data.early} />}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
