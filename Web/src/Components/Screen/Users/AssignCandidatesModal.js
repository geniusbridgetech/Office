import React, { useState, useEffect, useMemo } from 'react';
import { X, Search, Loader2, UserCheck } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Backend from '../../Backend/Backend';
import { stageById, ACTIVE_STAGES } from '../Pipeline/pipelineConfig';

/*
 * Users screen → "Assign candidates": pick the pipeline candidates this staff member works on.
 * Same server rule as the Pipeline screen (/assignCandidates): only Admin, HR and Managers can assign,
 * and only to active HR, Managers and Users.
 */
export default function AssignCandidatesModal({ user, onClose, onSaved }) {
  const toast = useToast();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [show, setShow] = useState('ACTIVE'); // ACTIVE | MINE | FREE | ALL
  const [checked, setChecked] = useState(new Set());
  const [initial, setInitial] = useState(new Set());

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const backend = await new Backend().init();
        const res = await backend.getPipeline({});
        if (!alive) return;
        if (res?.error === 'False') {
          const rows = res.data?.candidates || [];
          setList(rows);
          const mine = new Set(rows.filter((c) => (c.assignee_ids || []).map(Number).includes(Number(user.id))).map((c) => c.id));
          setInitial(mine);
          setChecked(new Set(mine));
        } else {
          toast.error(res?.message || 'Could not load candidates.');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return list.filter((c) => {
      if (show === 'ACTIVE' && !ACTIVE_STAGES.includes(c.stage)) return false;
      if (show === 'MINE' && !checked.has(c.id)) return false;
      if (show === 'FREE' && (c.assignee_ids || []).length) return false;
      if (!t) return true;
      return [c.name, c.email, c.phone, c.job_role, c.skills].some((v) => String(v || '').toLowerCase().includes(t));
    });
  }, [list, q, show, checked]);

  const added = [...checked].filter((id) => !initial.has(id));
  const removed = [...initial].filter((id) => !checked.has(id));
  const toggle = (id) => setChecked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const who = user.name || user.username;

  const save = async () => {
    setSaving(true);
    try {
      const backend = await new Backend().init();
      if (added.length) {
        const r = await backend.assignCandidates({ ids: added, user_id: user.id, mode: 'add' });
        if (r?.error !== 'False') { toast.error(r?.message || 'Could not assign the candidates.'); return; }
      }
      if (removed.length) {
        const r = await backend.assignCandidates({ ids: removed, user_id: user.id, mode: 'remove' });
        if (r?.error !== 'False') { toast.error(r?.message || 'Could not remove the candidates.'); return; }
      }
      toast.success(`${who}: ${added.length} assigned${removed.length ? `, ${removed.length} removed` : ''}`);
      onSaved && onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const filters = [
    { id: 'ACTIVE', label: 'In progress' },
    { id: 'FREE', label: 'Not assigned' },
    { id: 'MINE', label: `Assigned to ${who.split(' ')[0]}` },
    { id: 'ALL', label: 'All' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50" onMouseDown={onClose}>
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={`Assign candidates to ${who}`}>
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Assign candidates to {who}</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Ticked candidates show in {who.split(' ')[0]}'s "Assigned to me" list. Untick to remove.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer" aria-label="Close"><X size={16} /></button>
        </div>

        <div className="px-4 pt-3 space-y-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone, role or skill"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500" />
          </div>
          <div className="flex gap-1.5 overflow-x-auto">
            {filters.map((f) => (
              <button key={f.id} type="button" onClick={() => setShow(f.id)}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${show === f.id ? 'bg-purple-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 py-2 overflow-y-auto flex-1 min-h-[200px]">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400"><Loader2 size={16} className="animate-spin text-purple-600" /> Loading candidates…</div>
          ) : shown.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">No candidates match.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {shown.map((c) => {
                const others = (c.assignee_ids || []).filter((id) => Number(id) !== Number(user.id)).length;
                return (
                  <li key={c.id}>
                    <label className="flex items-center gap-2.5 py-2 cursor-pointer text-xs">
                      <input type="checkbox" className="accent-purple-600" checked={checked.has(c.id)} onChange={() => toggle(c.id)} />
                      <span className="flex-1 min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">{c.name}</span>
                        <span className="text-slate-400"> · {c.job_role || 'No role'}</span>
                        <span className="block text-[11px] text-slate-400 truncate">{[c.email, c.phone].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="shrink-0 flex flex-col items-end gap-0.5">
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">{stageById(c.stage).label}</span>
                        {others > 0 && <span className="text-[10px] text-slate-500 dark:text-slate-400 max-w-[160px] truncate" title={c.assigned_name}>With: {c.assigned_name}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-100 dark:border-slate-800">
          <span className="mr-auto text-[11px] text-slate-500">{checked.size} assigned{added.length || removed.length ? ` · ${added.length} to add, ${removed.length} to remove` : ''}</span>
          <button type="button" onClick={onClose} className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">Cancel</button>
          <button type="button" onClick={save} disabled={saving || (!added.length && !removed.length)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md cursor-pointer disabled:opacity-50">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <UserCheck size={14} />} Save
          </button>
        </div>
      </div>
    </div>
  );
}
