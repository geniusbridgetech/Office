import React, { useMemo, useState } from 'react';
import { Paperclip, DollarSign, CheckCircle2, Briefcase, MoreHorizontal, Plus, GripVertical, ChevronsLeft, ChevronsRight } from 'lucide-react';
import Backend from '../../Backend/Backend';
import { useToast } from '../../context/ToastContext';
import { getCurrentUserTeam } from '../../Utils/roles';
import { STAGES, FLOW, stageChecklist, formatMoney } from './pipelineConfig';

/**
 * Trello-style board for the candidate pipeline: one column per step, one card per candidate.
 * Drag a card to another column to move the candidate (the server checks every move: the step's department,
 * the checklist for the next step, and that only Admin / HR / Managers can send back, drop or reopen).
 */
const TONE = {
  SALES: '#579dff', COMPLIANCE: '#f5cd47', RESUME: '#4bce97', MARKETING: '#9f8fef', PLACED: '#f87168', COMPLETED: '#94c748', DROPPED: '#8c9bab',
};
const initials = (s) => String(s || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const AV = ['#ae2e24', '#5e4db2', '#0055cc', '#216e4e', '#a54800', '#943d73'];
const avColor = (s) => AV[[...String(s)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % AV.length];

function Card({ c, dragging, onOpen, onDragStart, onDragEnd, canDrag }) {
  const checks = stageChecklist(c);
  const ready = checks.length > 0 && checks.every((x) => x.ok);
  const people = String(c.assigned_name || '').split(',').map((s) => s.trim()).filter(Boolean);
  return (
    <li>
      <button type="button" draggable={canDrag} onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onOpen}
        aria-label={`${c.name}, ${c.job_role || 'no role'}. Open details`}
        className={`group w-full text-left rounded-lg bg-[#22272b] hover:bg-[#2c333a] text-[#dee4ea] px-3 py-2.5 shadow-[0_1px_1px_rgba(0,0,0,.4)] outline-none focus-visible:ring-2 focus-visible:ring-[#85b8ff] cursor-pointer ${dragging ? 'opacity-40' : ''}`}>
        <span className="flex items-start gap-2">
          {ready && <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#4bce97]" aria-label="Ready for the next step" />}
          <span className="flex-1 min-w-0 text-[15px] font-semibold leading-snug break-words">{c.name}</span>
          {canDrag && <GripVertical size={15} className="mt-0.5 shrink-0 text-[#8c9bab] opacity-0 group-hover:opacity-100" aria-hidden="true" />}
        </span>
        {(c.job_role || c.visa) && <span className="mt-1 block text-[13px] text-[#9fadbc] truncate">{[c.job_role, c.visa].filter(Boolean).join(' · ')}</span>}
        {c.placement_client && ['PLACED', 'COMPLETED'].includes(c.stage) && (
          <span className="mt-1 flex items-center gap-1 text-[13px] text-[#9fadbc] truncate"><Briefcase size={13} aria-hidden="true" /> {c.placement_client}</span>
        )}
        <span className="mt-2 flex items-center gap-3 text-[12px] text-[#9fadbc]">
          {Number(c.has_resume) ? <span className="inline-flex items-center gap-1" title={c.resume_name || 'Resume uploaded'}><Paperclip size={13} aria-hidden="true" /> Resume</span> : null}
          {Number(c.deal_amount) > 0 && (
            <span className={`inline-flex items-center gap-0.5 ${Number(c.upfront_paid) >= Number(c.deal_amount) ? 'text-[#4bce97]' : ''}`} title="Fee paid / agreed">
              <DollarSign size={13} aria-hidden="true" />{formatMoney(c.upfront_paid, c.currency).replace(/^\$/, '')} / {formatMoney(c.deal_amount, c.currency).replace(/^\$/, '')}
            </span>
          )}
          <span className="flex-1" />
          <span className="flex -space-x-1.5">
            {people.slice(0, 3).map((p) => (
              <span key={p} title={p} className="w-6 h-6 rounded-full ring-2 ring-[#22272b] text-white text-[10px] font-bold flex items-center justify-center" style={{ background: avColor(p) }}>{initials(p)}</span>
            ))}
            {c.recruiter_name && !people.includes(c.recruiter_name) && (
              <span title={`Recruiter: ${c.recruiter_name}`} className="w-6 h-6 rounded-full ring-2 ring-[#22272b] text-white text-[10px] font-bold flex items-center justify-center" style={{ background: avColor(c.recruiter_name) }}>{initials(c.recruiter_name)}</span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

export default function PipelineBoard({ candidates, setCandidates, isManagement, canCreate, onOpen, onAdd, onChanged, onDropAsk }) {
  const toast = useToast();
  const team = getCurrentUserTeam();
  const [dragId, setDragId] = useState(null);
  const [overCol, setOverCol] = useState(null);
  const [collapsed, setCollapsed] = useState(() => { try { return JSON.parse(localStorage.getItem('pipelineBoardCollapsed') || '["DROPPED"]'); } catch { return ['DROPPED']; } });
  const toggleCol = (id) => setCollapsed((cur) => {
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    try { localStorage.setItem('pipelineBoardCollapsed', JSON.stringify(next)); } catch { /* not saved */ }
    return next;
  });

  const columns = useMemo(() => STAGES.map((s) => ({ ...s, cards: candidates.filter((c) => c.stage === s.id) })), [candidates]);
  // Staff may only move cards at their own department's step (the server checks the same)
  const canDrag = (c) => isManagement || (c.stage === 'MARKETING' ? !!c.is_my_recruit || Number(c.recruiter_id) === Number(localStorage.getItem('id')) : STAGES.find((s) => s.id === c.stage)?.team === team);

  const move = async (c, to, note) => {
    if (!c || c.stage === to) return;
    const from = c.stage;
    const back = FLOW.indexOf(to) >= 0 && FLOW.indexOf(to) < FLOW.indexOf(from);
    if (!isManagement && (to === 'DROPPED' || back || from === 'COMPLETED' || from === 'DROPPED')) {
      toast.error('Only Managers, HR and Admin can drop, reopen or send a candidate back.');
      return;
    }
    if (to === 'DROPPED' && !note) { onDropAsk(c, (reason) => move(c, 'DROPPED', reason)); return; }
    setCandidates((list) => list.map((x) => (x.id === c.id ? { ...x, stage: to } : x))); // show it at once
    const backend = await new Backend().init();
    const res = await backend.call('movePipelineCandidate', { id: c.id, to_stage: to, note });
    if (res?.error !== 'False') {
      setCandidates((list) => list.map((x) => (x.id === c.id ? { ...x, stage: from } : x))); // put it back
      toast.error(res?.message || 'Could not move the candidate');
      return;
    }
    toast.success(`${c.name} moved to ${STAGES.find((s) => s.id === to)?.label || to}`);
    onChanged();
  };

  const onDrop = (to) => (e) => {
    e.preventDefault();
    const id = Number(e.dataTransfer.getData('text/plain') || dragId);
    setOverCol(null); setDragId(null);
    move(candidates.find((x) => x.id === id), to);
  };

  return (
    <div className="rounded-xl p-3 sm:p-4 bg-[linear-gradient(135deg,#3b0f4a_0%,#6b1f6e_45%,#b0306f_100%)]">
      <div className="flex gap-3 overflow-x-auto pb-2 items-start" role="list" aria-label="Pipeline board">
        {columns.map((col) => {
          const isCollapsed = collapsed.includes(col.id);
          if (isCollapsed) {
            return (
              <button key={col.id} type="button" role="listitem" onClick={() => toggleCol(col.id)} onDragOver={(e) => { e.preventDefault(); setOverCol(col.id); }} onDragLeave={() => setOverCol(null)} onDrop={onDrop(col.id)}
                className={`shrink-0 w-11 rounded-xl bg-[#101204]/85 text-[#dee4ea] py-3 flex flex-col items-center gap-3 cursor-pointer ${overCol === col.id ? 'ring-2 ring-[#85b8ff]' : ''}`} aria-label={`Show ${col.label} (${col.cards.length})`}>
                <ChevronsRight size={16} aria-hidden="true" />
                <span className="text-[14px] font-semibold [writing-mode:vertical-rl]">{col.label}</span>
                <span className="text-[12px] text-[#9fadbc]">{col.cards.length}</span>
              </button>
            );
          }
          return (
            <section key={col.id} role="listitem" aria-label={`${col.label}, ${col.cards.length} candidates`}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOverCol(col.id); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOverCol(null); }}
              onDrop={onDrop(col.id)}
              className={`shrink-0 w-[272px] max-h-[calc(100vh-260px)] flex flex-col rounded-xl bg-[#101204]/90 ${overCol === col.id && dragId ? 'ring-2 ring-[#85b8ff]' : ''}`}>
              <header className="flex items-center gap-2 px-3 pt-3 pb-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: TONE[col.id] }} aria-hidden="true" />
                <h2 className="flex-1 text-[15px] font-semibold text-[#dee4ea]">{col.label}</h2>
                <span className="text-[13px] text-[#9fadbc] tabular-nums">{col.cards.length}</span>
                <button type="button" onClick={() => toggleCol(col.id)} className="w-7 h-7 rounded-md text-[#9fadbc] hover:bg-white/10 flex items-center justify-center cursor-pointer" aria-label={`Fold the ${col.label} column`}>
                  {col.id === 'DROPPED' || col.id === 'COMPLETED' ? <ChevronsLeft size={15} /> : <MoreHorizontal size={16} />}
                </button>
              </header>
              <ol className="flex-1 overflow-y-auto px-2 pb-2 space-y-2 min-h-[8px]">
                {col.cards.map((c) => (
                  <Card key={c.id} c={c} dragging={dragId === c.id} canDrag={canDrag(c)} onOpen={() => onOpen(c.id)}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(c.id)); e.dataTransfer.effectAllowed = 'move'; setDragId(c.id); }}
                    onDragEnd={() => { setDragId(null); setOverCol(null); }} />
                ))}
                {!col.cards.length && <li className="text-[13px] text-[#8c9bab] px-1 py-2">{dragId ? 'Drop here' : 'No candidates'}</li>}
              </ol>
              {col.id === 'SALES' && canCreate && (
                <button type="button" onClick={onAdd} className="m-2 mt-0 flex items-center gap-2 rounded-lg px-2 py-2 text-[14px] text-[#9fadbc] hover:bg-white/10 hover:text-[#dee4ea] cursor-pointer">
                  <Plus size={16} aria-hidden="true" /> Add a candidate
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
