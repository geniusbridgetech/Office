import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BriefcaseBusiness, Loader2, X } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { getCurrentUserType, getCurrentUserTeam } from '../../Utils/roles';

/**
 * Who may move a candidate to Placement (the PLACED pipeline step): Admin and Sub Admin (type 1), Managers (type 3)
 * and the Sales team (type 4, team SALES). The server checks the same in /moveToPlacement.
 */
export const canMoveToPlacement = () => {
  const t = getCurrentUserType();
  return t === 1 || t === 3 || (t === 4 && getCurrentUserTeam() === 'SALES');
};
/** Steps from which a candidate can still go to Placement. */
export const placeableStage = (stage) => !['PLACED', 'COMPLETED', 'DROPPED'].includes(String(stage || '').toUpperCase());

/**
 * "Move to Placement": the candidate finished and got a job offer. Asks to confirm and takes an optional note
 * (the offer, the client...). `target` is { candidate_user_id } from the Users screen or { sale_id } from the Sales page.
 * A full-screen sheet on phones, a small centred window on bigger screens; Esc and a click outside close it.
 */
export default function MoveToPlacementModal({ name, target, onClose, onMoved }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const downInside = useRef(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const move = async () => {
    setBusy(true); setError('');
    const r = await api('moveToPlacement', { ...target, note: note.trim() }).catch(() => null);
    setBusy(false);
    if (r?.error === 'False') {
      toast.success(r.message || `${name} moved to Placement`);
      if (onMoved) onMoved(r.data);
      onClose();
    } else {
      setError(r?.message || 'Could not move the candidate to Placement. Please try again.');
    }
  };

  return createPortal(
    <div className="pop fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
      onMouseDown={(e) => { downInside.current = e.target !== e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && !downInside.current && !busy) onClose(); downInside.current = false; }}>
      <div role="dialog" aria-modal="true" aria-labelledby="move-placement-title"
        className="pop-panel w-full max-w-[460px] bg-white dark:bg-[#1e1c26] rounded-3xl shadow-2xl overflow-hidden text-left">
        <div className="flex items-start gap-3 p-5 pb-3">
          <span className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0"><BriefcaseBusiness size={22} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0">
            <h2 id="move-placement-title" className="text-[18px] font-black text-slate-900 dark:text-white leading-tight">Move to Placement?</h2>
            <p className="mt-1 text-[13.5px] text-slate-500 leading-snug"><b className="text-slate-800 dark:text-slate-100">{name}</b> finished and has a job offer. They will show in the Placement tab, and the move is saved in their history.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"><X size={18} /></button>
        </div>
        <div className="px-5 pb-5 space-y-3">
          <label className="block">
            <span className="text-[12.5px] font-bold text-slate-600 dark:text-slate-300">Note (optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} autoFocus
              placeholder="For example: offer from the client, role, start date"
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[14px] text-slate-800 dark:text-slate-100 outline-none focus:border-brand-600 resize-none" />
          </label>
          {error && <p role="alert" className="px-3 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-[13px] font-bold text-rose-700 dark:text-rose-300">{error}</p>}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} disabled={busy} className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">Cancel</button>
            <button type="button" onClick={move} disabled={busy}
              className="h-10 px-5 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[14px] font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-60">
              {busy && <Loader2 size={15} className="animate-spin" />}Move to Placement
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
