import React, { useCallback, useContext, useEffect, useState } from 'react';
import { Hourglass, Check, X, Loader2 } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import SocketContext from '../../context/SocketContext';
import { roleLabel } from '../../Utils/roles';

const fmtDur = (mins) => {
  const m = Math.max(0, Math.round(Number(mins) || 0));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
const when = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');

/**
 * Admins and Managers: people asking to end their day before their work time is done.
 * "Allow" ends that person's day now; "Decline" keeps it running. Shows nothing when nobody is waiting.
 */
export default function EarlyEndRequests({ onDecided }) {
  const toast = useToast();
  const socket = useContext(SocketContext);
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(null);
  const [declining, setDeclining] = useState(null); // id whose decline note is open
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const r = await api('getEarlyEndRequests', { status: 'PENDING' }).catch(() => null);
    if (r?.error === 'False') setList(Array.isArray(r.data) ? r.data : []);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('early_end_changed', load);
    return () => { socket.off('early_end_changed', load); };
  }, [socket, load]);

  const decide = async (q, approve) => {
    setBusy(q.id);
    const r = await api('decideEarlyEnd', { id: q.id, approve, note: approve ? '' : note.trim() }).catch(() => null);
    setBusy(null);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save.'); load(); return; }
    toast.success(approve ? `${q.user_name}'s day is ended` : 'Declined');
    setDeclining(null); setNote('');
    load();
    onDecided && onDecided();
  };

  if (!list.length) return null;
  return (
    <section aria-label="Requests to end the day early" className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 overflow-hidden">
      <h2 className="px-4 pt-3 pb-2 flex items-center gap-2 text-[15px] font-bold text-amber-900 dark:text-amber-200">
        <Hourglass size={16} /> {list.length === 1 ? '1 person asks' : `${list.length} people ask`} to end the day early
      </h2>
      <ul className="divide-y divide-amber-200 dark:divide-amber-900/60">
        {list.map((q) => (
          <li key={q.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-[14px] text-slate-900 dark:text-white">
                <b>{q.user_name}</b> <span className="text-[12px] text-slate-500">({roleLabel(q.user_type)})</span>
                <span className="text-slate-600 dark:text-slate-300"> · {fmtDur(q.pending_mins)} of work left · asked {when(q.created_at)}</span>
              </p>
              <p className="text-[13px] text-slate-700 dark:text-slate-300 break-words">“{q.reason}”</p>
              {declining === q.id && (
                <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Reason for declining (optional)"
                  aria-label="Reason for declining"
                  className="mt-1.5 w-full sm:max-w-md h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px]" />
              )}
            </div>
            <div className="flex gap-2 shrink-0">
              {declining === q.id ? (
                <>
                  <button type="button" disabled={busy === q.id} onClick={() => decide(q, false)}
                    className="h-9 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[13px] font-bold cursor-pointer disabled:opacity-50">Decline</button>
                  <button type="button" onClick={() => { setDeclining(null); setNote(''); }}
                    className="h-9 px-3 rounded-lg text-[13px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 cursor-pointer">Back</button>
                </>
              ) : (
                <>
                  <button type="button" disabled={busy === q.id} onClick={() => decide(q, true)}
                    title="Ends their day now"
                    className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                    {busy === q.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Allow and end day
                  </button>
                  <button type="button" disabled={busy === q.id} onClick={() => { setDeclining(q.id); setNote(''); }}
                    className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <X size={14} /> Decline
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
