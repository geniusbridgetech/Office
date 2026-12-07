import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Search, Loader2, UserCheck, UserMinus, UserPlus, History, Users as UsersIcon } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import { roleLabel, teamLabel } from '../../Utils/roles';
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

  return (
    <div className="pop fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/50" onMouseDown={onClose}>
      <div className="pop-panel w-full max-w-xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={`Assign ${cname} to recruiters`}>
        {/* Header */}
        <div className="pop-head flex items-start justify-between gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">Assign {cname}</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {info?.candidate?.stage ? <>Pipeline step: <b>{stageById(info.candidate.stage).label}</b> · </> : null}
              Pick one or more recruiters. They see {cname.split(' ')[0]} in "Assigned to me" and can chat with them.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer" aria-label="Close"><X size={16} /></button>
        </div>

        {/* Assigned now */}
        <div className="px-4 pt-3">
          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">Assigned now ({assignees.length})</div>
          {loading ? <div className="h-6" /> : assignees.length === 0 ? (
            <p className="text-xs text-slate-400">{info?.linked === false ? 'No application yet. Saving creates one in Sales / Pipeline.' : 'Nobody yet.'}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {assignees.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 text-[11px] font-semibold"
                  title={`Since ${when(a.assigned_on)}${a.assigned_by_name ? ` · by ${a.assigned_by_name}` : ''}`}>
                  {a.name || a.username}
                  <button type="button" onClick={() => { setTab('ASSIGN'); toggle(Number(a.id)); }} aria-label={`Remove ${a.name || a.username}`}
                    className={`p-0.5 rounded-full cursor-pointer ${checked.has(Number(a.id)) ? 'hover:bg-purple-200 dark:hover:bg-purple-800' : 'bg-rose-200 text-rose-700'}`}>
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 px-4 pt-3">
          {[{ id: 'ASSIGN', label: 'Choose recruiters', icon: UsersIcon }, { id: 'HISTORY', label: `History (${history.length})`, icon: History }].map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${tab === t.id ? 'bg-purple-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>
              <t.icon size={12} /> {t.label}
            </button>
          ))}
        </div>

        <div className="px-4 py-2 overflow-y-auto flex-1 min-h-[220px]">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400"><Loader2 size={16} className="animate-spin text-purple-600" /> Loading…</div>
          ) : tab === 'ASSIGN' ? (
            <>
              <div className="relative mb-2">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recruiters by name, username or department"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500" />
              </div>
              {shown.length === 0 ? <p className="py-10 text-center text-xs text-slate-400">No recruiters match.</p> : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {shown.map((u) => {
                    const on = checked.has(Number(u.id));
                    const was = initial.has(Number(u.id));
                    return (
                      <li key={u.id}>
                        <label className="flex items-center gap-2.5 py-2 cursor-pointer text-xs">
                          <input type="checkbox" className="accent-purple-600" checked={on} onChange={() => toggle(Number(u.id))} />
                          <span className="flex-1 min-w-0">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">{u.name || u.username}</span>
                            <span className="text-slate-400"> · @{u.username}</span>
                            <span className="block text-[11px] text-slate-400">{roleLabel(u.type)}{Number(u.type) === 4 ? ` · ${teamLabel(u.team)}` : ''}</span>
                          </span>
                          {on && !was && <span className="text-[10px] font-bold text-emerald-600">+ add</span>}
                          {!on && was && <span className="text-[10px] font-bold text-rose-600">remove</span>}
                          {on && was && <span className="text-[10px] text-slate-400">assigned</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : history.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">No assignments yet.</p>
          ) : (
            <ol className="relative border-l border-slate-200 dark:border-slate-700 ml-2 my-1">
              {history.map((h) => {
                const add = h.action === 'ASSIGNED';
                return (
                  <li key={h.id} className="ml-4 py-2">
                    <span className={`absolute -left-[9px] mt-0.5 flex items-center justify-center w-[18px] h-[18px] rounded-full ${add ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'}`}>
                      {add ? <UserPlus size={10} /> : <UserMinus size={10} />}
                    </span>
                    <div className="text-xs text-slate-700 dark:text-slate-200">
                      <b>{h.user_name || nameOf(h.user_id)}</b> {add ? 'assigned' : 'removed'}
                      {h.by_name && <span className="text-slate-500 dark:text-slate-400"> by {h.by_name}</span>}
                    </div>
                    <div className="text-[11px] text-slate-400">{when(h.created_at)}</div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-100 dark:border-slate-800">
          <span className="mr-auto text-[11px] text-slate-500">
            {checked.size} selected{added.length || removed.length ? ` · ${added.length} to add, ${removed.length} to remove` : ''}
          </span>
          <button type="button" onClick={onClose} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">Close</button>
          <button type="button" onClick={save} disabled={saving || loading || (!added.length && !removed.length)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md cursor-pointer disabled:opacity-50">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <UserCheck size={14} />} Save
          </button>
        </div>
      </div>
    </div>
  );
}
