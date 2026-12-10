import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Search, Loader2, UserCheck, UserMinus, UserPlus, History, Users as UsersIcon, Check } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import { teamLabel } from '../../Utils/roles';
import { stageById } from '../Pipeline/pipelineConfig';

/*
 * Users screen → Candidate row → "Assign": choose one or many recruiters
 * to work with this candidate. Shows who is assigned now and every assign / remove with who did it.
 * The server checks the rules (/getCandidateAssignment, /setCandidateAssignees: Admin, HR and Managers only).
 */
const when = (v) => {
  if (!v) return '';
  const d = new Date(String(v).replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export default function CandidateAssignModal({ candidate, staff, onClose, onSaved }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(new Set());
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('ASSIGN'); // ASSIGN | HISTORY

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.getCandidateAssignment({ candidate_user_id: candidate.id });
      if (res?.error === 'False') {
        setInfo(res.data);
        setChecked(new Set((res.data.assignees || []).map((a) => Number(a.id))));
      } else {
        toast.error(res?.message || 'Could not load this candidate.');
      }
    } finally {
      setLoading(false);
    }
  }, [candidate.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const people = useMemo(() => (staff || [])
    .filter((u) => Number(u.type) === 4 && Number(u.status) === 1) // recruiters only (no HR or managers)
    .sort((a, b) => String(a.name || a.username).localeCompare(String(b.name || b.username))), [staff]);
  const shown = people.filter((u) => !q.trim() || `${u.name} ${u.username} ${teamLabel(u.team)}`.toLowerCase().includes(q.trim().toLowerCase()));
  const initial = useMemo(() => new Set((info?.assignees || []).map((a) => Number(a.id))), [info]);
  const added = [...checked].filter((id) => !initial.has(id));
  const removed = [...initial].filter((id) => !checked.has(id));
  const toggle = (id) => setChecked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const nameOf = (id) => { const u = people.find((p) => Number(p.id) === Number(id)) || (info?.assignees || []).find((a) => Number(a.id) === Number(id)); return u ? (u.name || u.username) : `#${id}`; };
  const cname = candidate.name || candidate.username;

  const save = async () => {
    setSaving(true);
    try {
      const backend = await new Backend().init();
      const res = await backend.setCandidateAssignees({ candidate_user_id: candidate.id, user_ids: [...checked] });
      if (res?.error === 'False') {
        toast.success(res.message || 'Saved');
        setInfo((i) => ({ ...(i || {}), linked: true, assignees: res.data.assignees || [], history: res.data.history || [] }));
        setChecked(new Set((res.data.assignees || []).map((a) => Number(a.id))));
        onSaved && onSaved();
        setTab('HISTORY');
      } else {
        toast.error(res?.message || 'Could not save.');
      }
    } finally {
      setSaving(false);
    }
  };

  const assignees = info?.assignees || [];
  const history = info?.history || [];

  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const TONES = ['#5a3bbd', '#1D9E75', '#2563c9', '#e08a2b', '#c0397b', '#0e8a9a', '#7a5af0'];
  const toneOf = (id) => TONES[Number(id) % TONES.length];
  const Avatar = ({ id, name, size = 34 }) => (
    <span className="shrink-0 rounded-full text-white font-black flex items-center justify-center" style={{ width: size, height: size, background: toneOf(id), fontSize: size * 0.36 }}>{initials(name)}</span>
  );
  // assigned people first, then by name
  const ordered = [...shown].sort((x, y) => (initial.has(Number(y.id)) - initial.has(Number(x.id))));
  const changed = added.length + removed.length;

  return (
    <div className="pop fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="pop-panel w-full max-w-[760px] max-h-[88vh] flex flex-col bg-white dark:bg-[#1e1c26] rounded-2xl shadow-2xl overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={`Assign ${cname} to recruiters`}>
        {/* Header: who is being assigned */}
        <div className="bg-brand-800 text-white px-5 pt-4 pb-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0"><UserCheck size={22} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-black leading-tight truncate">Assign recruiters</h2>
              <p className="text-[13px] text-white/80 truncate">
                {cname}{info?.candidate?.stage ? <> · <span className="font-bold text-white">{stageById(info.candidate.stage).label}</span></> : null}
              </p>
            </div>
            <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0" aria-label="Close"><X size={16} /></button>
          </div>
          {/* tabs */}
          <div className="mt-4 inline-flex p-1 rounded-xl bg-white/10">
            {[{ id: 'ASSIGN', label: 'Choose', icon: UsersIcon }, { id: 'HISTORY', label: `History${history.length ? ` · ${history.length}` : ''}`, icon: History }].map((t) => (
              <button key={t.id} type="button" onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-[12.5px] font-bold whitespace-nowrap cursor-pointer ${tab === t.id ? 'bg-white text-brand-800' : 'text-white/85 hover:bg-white/10'}`}>
                <t.icon size={14} /> {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Assigned now */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Assigned now · {assignees.length}</div>
          {loading ? <div className="h-8" /> : assignees.length === 0 ? (
            <p className="text-[13px] text-slate-500">{info?.linked === false ? 'No application yet. Saving creates one in Sales / Pipeline.' : 'Nobody is assigned yet. Pick recruiters below.'}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {assignees.map((a) => {
                const off = !checked.has(Number(a.id));
                return (
                  <span key={a.id} className={`inline-flex items-center gap-2 pl-1 pr-1.5 py-1 rounded-full border text-[12.5px] font-bold ${off ? 'border-rose-200 bg-rose-50 text-rose-700 line-through dark:bg-rose-950/40 dark:border-rose-900' : 'border-brand-200 bg-brand-50 text-brand-800 dark:bg-white/5 dark:border-white/10 dark:text-white'}`}
                    title={`Since ${when(a.assigned_on)}${a.assigned_by_name ? ` · by ${a.assigned_by_name}` : ''}`}>
                    <Avatar id={a.id} name={a.name || a.username} size={24} />
                    {a.name || a.username}
                    <button type="button" onClick={() => { setTab('ASSIGN'); toggle(Number(a.id)); }} aria-label={off ? `Keep ${a.name || a.username}` : `Remove ${a.name || a.username}`}
                      className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-black/10 cursor-pointer"><X size={12} /></button>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3 overflow-y-auto flex-1 min-h-[240px]">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-slate-500"><Loader2 size={16} className="animate-spin text-brand-700" /> Loading…</div>
          ) : tab === 'ASSIGN' ? (
            <>
              <div className="relative mb-3">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recruiters"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-slate-700 text-[13.5px] text-slate-900 dark:text-white outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20" />
              </div>
              {ordered.length === 0 ? <p className="py-10 text-center text-[13px] text-slate-500">No recruiters match.</p> : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ordered.map((u) => {
                    const id = Number(u.id);
                    const on = checked.has(id);
                    const was = initial.has(id);
                    const team = Number(u.type) === 4 && u.team ? teamLabel(u.team) : '';
                    return (
                      <li key={u.id}>
                        <button type="button" onClick={() => toggle(id)} aria-pressed={on}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border text-left cursor-pointer transition-colors ${on ? 'border-brand-600 bg-brand-50 dark:bg-white/5' : 'border-slate-200 dark:border-slate-700 hover:border-brand-300 hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                          <Avatar id={u.id} name={u.name || u.username} />
                          <span className="flex-1 min-w-0">
                            <span className="block text-[14px] font-bold text-slate-900 dark:text-white truncate">{u.name || u.username}</span>
                            <span className="block text-[12px] text-slate-500 truncate">@{u.username}{team ? ` · ${team}` : ''}</span>
                          </span>
                          {on && !was && <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 whitespace-nowrap">New</span>}
                          {!on && was && <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 whitespace-nowrap">Removing</span>}
                          <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${on ? 'bg-brand-800 border-brand-800 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                            {on && <Check size={14} strokeWidth={3} />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : history.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-slate-500">No assignments yet.</p>
          ) : (
            <ol className="relative border-l-2 border-slate-100 dark:border-slate-800 ml-3 my-1">
              {history.map((h) => {
                const add = h.action === 'ASSIGNED';
                return (
                  <li key={h.id} className="ml-5 py-2.5">
                    <span className={`absolute -left-[13px] mt-0.5 flex items-center justify-center w-6 h-6 rounded-full ${add ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>
                      {add ? <UserPlus size={12} /> : <UserMinus size={12} />}
                    </span>
                    <div className="text-[13.5px] text-slate-800 dark:text-slate-100">
                      <b>{h.user_name || nameOf(h.user_id)}</b> {add ? 'assigned' : 'removed'}
                      {h.by_name && <span className="text-slate-500 dark:text-slate-400"> by {h.by_name}</span>}
                    </div>
                    <div className="text-[12px] text-slate-500">{when(h.created_at)}</div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-white/[0.02]">
          <span className="mr-auto text-[12.5px] text-slate-600 dark:text-slate-300">
            <b>{checked.size}</b> selected{changed ? <> · <span className="text-emerald-700 font-bold">{added.length} new</span>, <span className="text-rose-700 font-bold">{removed.length} removed</span></> : ''}
          </span>
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">Close</button>
          <button type="button" onClick={save} disabled={saving || loading || !changed}
            className="h-10 flex items-center gap-1.5 px-5 rounded-xl bg-brand-800 hover:bg-brand-700 text-white text-[13px] font-bold shadow-md cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <UserCheck size={15} />} Save
          </button>
        </div>
      </div>
    </div>
  );
}
