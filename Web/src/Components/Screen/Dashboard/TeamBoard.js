import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ClipboardList, Pencil, Plus, Trash2, Clock, UserPlus, Maximize2, Minimize2, ChevronUp, ChevronDown, Check, X, GripVertical, History, Undo2, ChevronLeft, ChevronRight, Move } from 'lucide-react';
import SocketContext from '../../context/SocketContext';
import { api, cx, Modal } from '../Office/officeCommon';

/**
 * Team board on Home: the office whiteboard in the app.
 * One list per recruiter: the candidates they work with, each with a role and a time.
 * Everyone on the pipeline staff sees it. A recruiter edits their own list; a Manager or Admin edits every list.
 */
const field = 'h-10 w-full px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20';
const blank = () => ({ name: '', role: '', time: '' });

function EditList({ who, rows, people, onClose, onSaved }) {
  const [person, setPerson] = useState(who?.user_id || '');
  const [list, setList] = useState(() => (rows.length ? rows.map((r) => ({ name: r.name, role: r.role, time: r.time })) : [blank(), blank(), blank()]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (i, k, v) => setList((l) => l.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  const save = async () => {
    if (!person) { setError('Choose whose list this is.'); return; }
    setBusy(true); setError('');
    const r = await api('saveTeamBoardList', { user_id: person, rows: list });
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Could not save the list'); return; }
    onSaved(r.data.lists);
  };
  return (
    <Modal wide title={who ? `${who.name}'s list` : 'Add a person to the board'} onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-xl text-[14px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 whitespace-nowrap cursor-pointer">Cancel</button>
          <button type="button" onClick={save} disabled={busy} className="h-10 px-5 rounded-xl text-[14px] font-black text-white bg-brand-800 hover:bg-[#2f1d65] disabled:opacity-50 whitespace-nowrap cursor-pointer">{busy ? 'Saving…' : 'Save list'}</button>
        </>
      )}>
      <div className="space-y-3">
        {!who && (
          <label className="block">
            <span className="block mb-1 text-[13px] font-bold text-slate-700 dark:text-slate-200">Whose list</span>
            <select value={person} onChange={(e) => setPerson(e.target.value)} className={field}>
              <option value="">Choose a person</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <div className="hidden sm:grid grid-cols-[1.3fr_1fr_0.8fr_40px] gap-2 text-[12px] font-bold uppercase tracking-wide text-slate-500">
          <span>Candidate name</span><span>Role</span><span>Time</span><span />
        </div>
        {list.map((r, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <div key={i} className="grid grid-cols-1 sm:grid-cols-[1.3fr_1fr_0.8fr_40px] gap-2 items-center pb-3 sm:pb-0 border-b sm:border-0 border-slate-200 dark:border-slate-700">
            <input value={r.name} onChange={(e) => set(i, 'name', e.target.value)} maxLength={80} placeholder="Candidate name" aria-label={`Candidate name, line ${i + 1}`} className={field} />
            <input value={r.role} onChange={(e) => set(i, 'role', e.target.value)} maxLength={60} placeholder="Role, e.g. DevOps" aria-label={`Role, line ${i + 1}`} className={field} />
            <input value={r.time} onChange={(e) => set(i, 'time', e.target.value)} maxLength={40} placeholder="Time, e.g. 10:30 CST" aria-label={`Time, line ${i + 1}`} className={field} />
            <button type="button" onClick={() => setList((l) => l.filter((_, n) => n !== i))} aria-label={`Remove line ${i + 1}`} title="Remove this line"
              className="h-10 w-10 rounded-lg flex items-center justify-center text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"><Trash2 size={16} /></button>
          </div>
        ))}
        <button type="button" onClick={() => setList((l) => (l.length >= 40 ? l : [...l, blank()]))}
          className="h-10 px-4 rounded-xl text-[14px] font-bold text-brand-800 dark:text-violet-200 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
          <Plus size={16} /> Add a line
        </button>
        <p className="text-[12.5px] text-slate-500">Lines without a name are not saved. Save an empty list to clear it. Recruiters always keep their place on the board.</p>
        {error && <p className="text-[13.5px] text-rose-700 dark:text-rose-400" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

/**
 * One candidate line on the board. Where I may edit the list: double-click (or the pencil) edits it in place,
 * the arrows (or dragging the grip) move it, the bin deletes it (a second click confirms).
 */
function BoardRow({ r, i, count, editable, onSave, onMove, onDelete, drag, startEditing = false, onCancel }) {
  const [editing, setEditing] = useState(startEditing);
  const [v, setV] = useState({ name: r.name, role: r.role, time: r.time });
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!editing) setV({ name: r.name, role: r.role, time: r.time }); }, [r, editing]);
  useEffect(() => { if (!sure) return undefined; const t = setTimeout(() => setSure(false), 3000); return () => clearTimeout(t); }, [sure]);
  const cancel = () => { setEditing(false); onCancel?.(); };
  const done = () => { if (!v.name.trim()) return; setEditing(false); if (v.name !== r.name || v.role !== r.role || v.time !== r.time) onSave(v); };
  const key = (e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } if (e.key === 'Escape') { e.preventDefault(); cancel(); } };
  const small = 'h-8 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px] text-slate-900 dark:text-white outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20 min-w-0';
  const iconBtn = 'w-7 h-7 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-30 disabled:cursor-default';
  if (editing) {
    return (
      <li className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-t border-slate-100 dark:border-slate-700/60 bg-violet-50/60 dark:bg-violet-950/30">
        <input autoFocus onFocus={(e) => e.target.select()} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} onKeyDown={key} maxLength={80} placeholder="Name" aria-label="Candidate name" className={cx(small, 'flex-[1.3] basis-24')} />
        <input value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} onKeyDown={key} maxLength={60} placeholder="Role" aria-label="Role" className={cx(small, 'flex-1 basis-20')} />
        <input value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} onKeyDown={key} maxLength={40} placeholder="Time" aria-label="Time" className={cx(small, 'flex-[0.8] basis-16')} />
        <button type="button" onClick={done} disabled={!v.name.trim()} aria-label="Save" title="Save (Enter)" className={cx(iconBtn, 'bg-brand-800 text-white hover:bg-[#2f1d65]')}><Check size={15} /></button>
        <button type="button" onClick={cancel} aria-label="Cancel" title="Cancel (Esc)" className={cx(iconBtn, 'text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10')}><X size={15} /></button>
      </li>
    );
  }
  return (
    <li draggable={editable} onDragStart={editable ? (e) => drag.start(e, i) : undefined} onDragOver={editable ? (e) => drag.over(e, i) : undefined}
      onDrop={editable ? (e) => drag.drop(e, i) : undefined} onDragEnd={editable ? drag.end : undefined}
      onDoubleClick={editable ? () => setEditing(true) : undefined} title={editable ? 'Double-click to edit' : undefined}
      className={cx('group relative flex items-center gap-2 px-3 py-1.5 border-t border-slate-100 dark:border-slate-700/60 text-[13.5px]',
        editable && 'cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5', drag.target === i && 'shadow-[inset_0_2px_0_0_#4c1d95]', drag.from === i && 'opacity-40')}>
      {editable && <GripVertical size={14} aria-hidden="true" className="-ml-1.5 shrink-0 text-slate-300 dark:text-slate-600 cursor-grab hidden sm:block" />}
      <span className="flex-1 min-w-0 truncate"><b className="text-slate-900 dark:text-white">{r.name}</b>{r.role && <span className="text-slate-500 dark:text-slate-400"> · {r.role}</span>}</span>
      {r.time && <span className={cx('shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 text-[12px] font-bold whitespace-nowrap', editable && 'sm:group-hover:hidden')}><Clock size={11} aria-hidden="true" />{r.time}</span>}
      {editable && (
        <span className={cx('shrink-0 items-center gap-0.5', sure ? 'flex' : 'flex sm:hidden sm:group-hover:flex sm:group-focus-within:flex')} onDoubleClick={(e) => e.stopPropagation()}>
          {sure ? (
            <button type="button" onClick={onDelete} className="h-7 px-2.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-black whitespace-nowrap cursor-pointer">Delete</button>
          ) : (
            <>
              <button type="button" onClick={() => onMove(-1)} disabled={i === 0} aria-label={`Move ${r.name} up`} title="Move up" className={cx(iconBtn, 'text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10')}><ChevronUp size={15} /></button>
              <button type="button" onClick={() => onMove(1)} disabled={i === count - 1} aria-label={`Move ${r.name} down`} title="Move down" className={cx(iconBtn, 'text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10')}><ChevronDown size={15} /></button>
              <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${r.name}`} title="Edit" className={cx(iconBtn, 'text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10')}><Pencil size={13} /></button>
              <button type="button" onClick={() => setSure(true)} aria-label={`Delete ${r.name}`} title="Delete" className={cx(iconBtn, 'text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40')}><Trash2 size={14} /></button>
            </>
          )}
        </span>
      )}
    </li>
  );
}

const ACTION = {
  ADDED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  EDITED: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
  MOVED: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  DELETED: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
};
const LABEL = { ADDED: 'Added', EDITED: 'Edited', MOVED: 'Moved', DELETED: 'Deleted' };
/** Who changed the board, what and when: newest first, grouped by day. */
function BoardHistory({ onClose, canUndo, onBoard }) {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('getTeamBoardHistory', { limit: 300 }).then((r) => setItems(r?.error === 'False' ? r.data.items : [])), []);
  useEffect(() => { load(); }, [load]);
  const undo = async (h) => {
    setBusy(h.id); setError('');
    const r = await api('undoTeamBoardChange', { id: h.id });
    setBusy(null);
    if (r?.error !== 'False') { setError(r?.message || 'Could not undo that change.'); return; }
    onBoard(r.data.lists);
    load();
  };
  const day = (d) => { const x = new Date(d); const t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1); return x.toDateString() === t.toDateString() ? 'Today' : x.toDateString() === y.toDateString() ? 'Yesterday' : x.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
  const shown = (items || []).filter((h) => !q.trim() || `${h.by_name} ${h.list_of} ${h.detail}`.toLowerCase().includes(q.trim().toLowerCase()));
  let last = '';
  return (
    <Modal wide title="Team board history" onClose={onClose}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by person, candidate or list" aria-label="Search the history" className={field} />
      {error && <p className="mt-2 text-[13.5px] text-rose-700 dark:text-rose-400" role="alert">{error}</p>}
      <div className="mt-3 max-h-[60vh] overflow-y-auto -mx-1 px-1">
        {!items ? <p className="py-6 text-center text-[14px] text-slate-500">Loading…</p>
          : !shown.length ? <p className="py-6 text-center text-[14px] text-slate-500">{items.length ? 'Nothing matches.' : 'No changes yet. Every add, edit, move and delete shows here.'}</p>
            : shown.map((h) => {
              const d = day(h.at); const head = d !== last; last = d;
              return (
                <React.Fragment key={h.id}>
                  {head && <p className="pt-3 pb-1.5 text-[12px] font-black uppercase tracking-wide text-slate-500">{d}</p>}
                  <div className="flex items-start gap-3 py-2 border-b border-slate-100 dark:border-slate-700/60">
                    <span className={cx('mt-0.5 shrink-0 h-6 px-2 rounded-full text-[11.5px] font-black inline-flex items-center', ACTION[h.action] || ACTION.EDITED)}>{LABEL[h.action] || h.action}</span>
                    <div className="flex-1 min-w-0">
                      <p className={cx('text-[14px] break-words', Number(h.undone) ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-white')}>{h.detail}</p>
                      <p className="text-[12.5px] text-slate-500">
                        <b className="font-bold text-slate-700 dark:text-slate-300">{h.by_name}</b> · {Number(h.owner_id) === Number(h.actor_id) ? 'own list' : `${h.list_of}'s list`} · {new Date(h.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                      </p>
                    </div>
                    {Number(h.undone) ? <span className="shrink-0 mt-0.5 h-7 px-2.5 rounded-lg text-[12px] font-bold text-slate-500 bg-slate-100 dark:bg-white/10 inline-flex items-center whitespace-nowrap">Undone</span>
                      : canUndo && Number(h.can_undo) ? (
                        <button type="button" onClick={() => undo(h)} disabled={busy === h.id} title="Take this change back"
                          className="shrink-0 mt-0.5 h-7 px-2.5 rounded-lg text-[12.5px] font-black text-brand-800 dark:text-violet-200 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50">
                          <Undo2 size={13} /> {busy === h.id ? 'Undoing…' : 'Undo'}
                        </button>
                      ) : null}
                  </div>
                </React.Fragment>
              );
            })}
      </div>
    </Modal>
  );
}

/** `page`: the board on its own page (the Team board screen): a Full screen button, and a note when it is empty. */
export default function TeamBoard({ page = false }) {
  const socket = useContext(SocketContext);
  const box = useRef(null);
  const [full, setFull] = useState(false);
  // Full screen: the board alone on the whole screen (for the office TV). The system's full screen where it exists
  // (Esc leaves it); on a phone, where it does not, the board covers the app instead.
  useEffect(() => {
    const on = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFull = async () => {
    if (full) { setFull(false); if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { /* already left */ } } return; }
    setFull(true);
    try { await box.current?.requestFullscreen?.(); } catch { /* the board covers the app instead */ }
  };
  const [b, setB] = useState(null);
  const [edit, setEdit] = useState(null);   // { who: list | null }
  const [dragging, setDragging] = useState(null); // { owner, from, target }
  const [history, setHistory] = useState(false);
  const [adding, setAdding] = useState(null);     // the list a new line is being typed into
  const [arrange, setArrange] = useState(false);  // long-press a card: move whole cards around
  const [cardDrag, setCardDrag] = useState(null); // { from, over }
  const press = useRef(null);
  const [clearing, setClearing] = useState(null); // the list whose Delete was pressed once
  // a change straight on the board: show it at once, then save the whole list (the server sends the saved board back)
  const [undoBar, setUndoBar] = useState(null); // { text, ids } after a delete, for a few seconds
  useEffect(() => { if (!undoBar) return undefined; const t = setTimeout(() => setUndoBar(null), 8000); return () => clearTimeout(t); }, [undoBar]);
  const saveRows = async (owner, rows, deleted = '') => {
    setB((x) => ({ ...x, lists: (x.lists || []).map((l) => (Number(l.user_id) === Number(owner) ? { ...l, rows } : l)) }));
    const r = await api('saveTeamBoardList', { user_id: owner, rows: rows.map(({ name, role, time }) => ({ name, role, time })) });
    if (r?.error === 'False') {
      setB((x) => ({ ...x, lists: r.data.lists }));
      if (deleted && r.data.history?.length) setUndoBar({ text: deleted, ids: r.data.history });
    } else load();
  };
  const undoLast = async () => {
    const bar = undoBar; setUndoBar(null);
    let last = null;
    for (const id of [...bar.ids].reverse()) last = await api('undoTeamBoardChange', { id });
    if (last?.error === 'False') setB((x) => ({ ...x, lists: last.data.lists })); else load();
  };
  const dragFor = (l) => ({
    from: dragging?.owner === l.user_id ? dragging.from : null,
    target: dragging?.owner === l.user_id ? dragging.target : null,
    start: (e, i) => { e.dataTransfer.effectAllowed = 'move'; setDragging({ owner: l.user_id, from: i, target: null }); },
    over: (e, i) => { if (dragging?.owner !== l.user_id) return; e.preventDefault(); if (dragging.target !== i) setDragging((d) => ({ ...d, target: i })); },
    drop: (e, i) => {
      e.preventDefault();
      if (dragging?.owner !== l.user_id || dragging.from === i) { setDragging(null); return; }
      const rows = [...l.rows]; const [it] = rows.splice(dragging.from, 1); rows.splice(i, 0, it);
      setDragging(null); saveRows(l.user_id, rows);
    },
    end: () => setDragging(null),
  });
  const load = useCallback(async () => {
    const r = await api('getTeamBoard', {});
    if (r?.error === 'False') setB(r.data);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!socket) return undefined;
    const again = () => load();
    socket.on('team_board_changed', again);
    return () => socket.off('team_board_changed', again);
  }, [socket, load]);

  // the cards' order: saved for written lists (a recruiter's own empty card always stays last)
  const moveCards = async (from, to) => {
    const all = [...(b.lists || [])];
    if (to < 0 || to >= all.length || from === to) return;
    const [it] = all.splice(from, 1); all.splice(to, 0, it);
    setB((x) => ({ ...x, lists: all }));
    const r = await api('moveTeamBoardLists', { order: all.filter((l) => l.rows.length).map((l) => l.user_id) });
    if (r?.error === 'False') setB((x) => ({ ...x, lists: r.data.lists })); else load();
  };
  const holdStart = (e) => {
    if (!b?.can_all || arrange || e.button > 0 || e.target.closest('button')) return;
    clearTimeout(press.current);
    press.current = setTimeout(() => { setArrange(true); setAdding(null); if (navigator.vibrate) navigator.vibrate(30); }, 500);
  };
  const holdStop = () => clearTimeout(press.current);

  if (!b || b.hidden) return page && b?.hidden ? <p className="text-[14px] text-slate-500">The team board is not for your department.</p> : null;
  const lists = b.lists || [];
  const mine = lists.find((l) => Number(l.user_id) === Number(b.my_id));
  const canEdit = (l) => b.can_all || (b.can_own && Number(l.user_id) === Number(b.my_id));
  if (!lists.length && !b.can_own && !page) return null;   // nothing written yet and I cannot write: no empty box on Home
  const onBoard = new Set(lists.map((l) => Number(l.user_id)));
  const btn = 'h-9 px-3.5 rounded-xl text-[13.5px] font-black inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer';

  return (
    <section ref={box} aria-label="Team board"
      className={cx('bg-white dark:bg-[#1e1c26]', full ? 'fixed inset-0 z-[900] overflow-y-auto' : 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden')}>
      <header className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-3 bg-gradient-to-r from-brand-800 to-brand-plum text-white">
        <ClipboardList size={19} aria-hidden="true" />
        <h2 className="flex-1 min-w-0 text-[16px] font-black truncate">Team board</h2>
        {b.can_own && !b.can_all && (
          <button type="button" onClick={() => setEdit({ who: mine || { user_id: b.my_id, name: 'My', rows: [] } })} className={cx(btn, 'bg-white text-brand-800 hover:bg-violet-50')}>
            <Pencil size={14} /> {mine?.rows?.length ? 'Edit my list' : 'Add my list'}
          </button>
        )}
        {arrange ? (
          <button type="button" onClick={() => { setArrange(false); setCardDrag(null); }} className={cx(btn, 'bg-[#f4c145] text-brand-900 hover:bg-[#f7cd63]')}>
            <Check size={15} /> Done
          </button>
        ) : b.can_all && (
          <button type="button" onClick={() => setEdit({ who: null })} className={cx(btn, 'bg-white text-brand-800 hover:bg-violet-50')}>
            <UserPlus size={15} /> Add list
          </button>
        )}
        <button type="button" onClick={() => setHistory(true)} className={cx(btn, 'bg-white/15 text-white hover:bg-white/25')} title="Who added, edited, moved or deleted what, and when">
          <History size={15} /> History
        </button>
        {(page || full) && (
          <button type="button" onClick={toggleFull} className={cx(btn, 'bg-white/15 text-white hover:bg-white/25')} aria-pressed={full}>
            {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />} {full ? 'Exit full screen' : 'Full screen'}
          </button>
        )}
      </header>
      {arrange && (
        <p className="flex items-center gap-2 px-4 sm:px-5 py-2 text-[13px] font-bold text-brand-800 dark:text-violet-200 bg-violet-50 dark:bg-violet-950/40 border-b border-violet-100 dark:border-violet-900/50">
          <Move size={15} aria-hidden="true" /> Drag a card to its new place, or use the arrows. Press Done when finished.
        </p>
      )}
      {!lists.length ? (
        <p className="px-5 py-5 text-[14px] text-slate-500">{b.can_own ? 'Nothing on the board yet. Add your candidates, their role and the time.' : 'Nothing on the board yet.'}</p>
      ) : (
        <div className={cx('p-3 sm:p-4 grid items-start grid-cols-1 sm:grid-cols-2 gap-4', full ? 'lg:grid-cols-3 2xl:grid-cols-4' : 'xl:grid-cols-3')}>
          {lists.map((l, li) => (
            <div key={l.user_id}
              draggable={arrange}
              onDragStart={arrange ? (e) => { e.dataTransfer.effectAllowed = 'move'; setCardDrag({ from: li, over: li }); } : undefined}
              onDragOver={arrange ? (e) => { e.preventDefault(); if (cardDrag && cardDrag.over !== li) setCardDrag({ ...cardDrag, over: li }); } : undefined}
              onDrop={arrange ? (e) => { e.preventDefault(); if (cardDrag) moveCards(cardDrag.from, li); setCardDrag(null); } : undefined}
              onDragEnd={arrange ? () => setCardDrag(null) : undefined}
              className={cx('rounded-xl border overflow-hidden transition-all',
                arrange ? 'cursor-grab active:cursor-grabbing border-brand-300 dark:border-violet-700 shadow-md ring-2 ring-violet-200 dark:ring-violet-900/60' : 'border-slate-200 dark:border-slate-700',
                cardDrag?.from === li && 'opacity-40', cardDrag && cardDrag.over === li && cardDrag.from !== li && 'ring-4 ring-brand-800 dark:ring-violet-300')}>
              <div onPointerDown={holdStart} onPointerUp={holdStop} onPointerLeave={holdStop} onPointerCancel={holdStop} onContextMenu={(e) => { if (press.current && b.can_all) e.preventDefault(); }}
                title={b.can_all && !arrange ? 'Press and hold to move the cards' : undefined}
                className="flex items-center gap-2 px-3 py-2 bg-violet-50 dark:bg-violet-950/40 select-none">
                {arrange && <GripVertical size={16} className="text-brand-800 dark:text-violet-200 shrink-0" aria-hidden="true" />}
                <span className="w-7 h-7 rounded-lg bg-brand-800 text-white text-[12px] font-black flex items-center justify-center shrink-0" aria-hidden="true">{String(l.name || '?').trim().charAt(0).toUpperCase()}</span>
                <h3 className="flex-1 min-w-0 text-[14.5px] font-black text-brand-800 dark:text-violet-200 truncate">{l.name}</h3>
                <span className="text-[12px] font-bold text-slate-500 whitespace-nowrap">{l.rows.length}</span>
                {arrange && (<>
                  <button type="button" onClick={() => moveCards(li, li - 1)} disabled={li === 0} aria-label={`Move ${l.name}'s card earlier`} title="Move earlier"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/50 cursor-pointer disabled:opacity-30 disabled:cursor-default"><ChevronLeft size={16} /></button>
                  <button type="button" onClick={() => moveCards(li, li + 1)} disabled={li === lists.length - 1} aria-label={`Move ${l.name}'s card later`} title="Move later"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/50 cursor-pointer disabled:opacity-30 disabled:cursor-default"><ChevronRight size={16} /></button>
                </>)}
                {!arrange && canEdit(l) && (
                  <button type="button" onClick={() => setEdit({ who: l })} aria-label={`Edit ${l.name}'s list`} title="Edit this list"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/50 cursor-pointer"><Pencil size={14} /></button>
                )}
                {!arrange && canEdit(l) && l.rows.length > 0 && (clearing === l.user_id ? (
                  <button type="button" onClick={() => { setClearing(null); saveRows(l.user_id, [], `Deleted ${l.name}'s list`); }} onBlur={() => setClearing(null)} autoFocus
                    className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-black whitespace-nowrap cursor-pointer">Delete list</button>
                ) : (
                  <button type="button" onClick={() => setClearing(l.user_id)} aria-label={`Delete ${l.name}'s whole list`} title="Delete the whole list"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"><Trash2 size={14} /></button>
                ))}
              </div>
              <ul className={arrange ? 'pointer-events-none' : undefined}>
                {!l.rows.length && adding !== l.user_id && <li className="px-3 py-2 border-t border-slate-100 dark:border-slate-700/60 text-[13px] text-slate-500">No candidates yet.</li>}
                {l.rows.map((r, i) => (
                  <BoardRow key={r.id ?? `${i}-${r.name}`} r={r} i={i} count={l.rows.length} editable={canEdit(l) && !arrange} drag={dragFor(l)}
                    onSave={(v) => saveRows(l.user_id, l.rows.map((x, n) => (n === i ? { ...x, ...v } : x)))}
                    onMove={(d) => { const rows = [...l.rows]; [rows[i], rows[i + d]] = [rows[i + d], rows[i]]; saveRows(l.user_id, rows); }}
                    onDelete={() => saveRows(l.user_id, l.rows.filter((_, n) => n !== i), `Deleted ${r.name}`)} />
                ))}
                {adding === l.user_id && (
                  <BoardRow r={{ name: '', role: '', time: '' }} i={l.rows.length} count={l.rows.length + 1} editable startEditing drag={{}}
                    onSave={(v) => { setAdding(null); saveRows(l.user_id, [...l.rows, v]); }} onCancel={() => setAdding(null)} onMove={() => {}} onDelete={() => {}} />
                )}
                {canEdit(l) && !arrange && adding !== l.user_id && (
                  <li className="border-t border-slate-100 dark:border-slate-700/60">
                    <button type="button" onClick={() => setAdding(l.user_id)} className="w-full h-8 px-3 text-left text-[12.5px] font-bold text-brand-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/30 inline-flex items-center gap-1.5 cursor-pointer">
                      <Plus size={14} /> Add line
                    </button>
                  </li>
                )}
              </ul>
            </div>
          ))}
        </div>
      )}
      {history && <BoardHistory onClose={() => setHistory(false)} canUndo={!!b.can_all} onBoard={(lists) => setB((x) => ({ ...x, lists }))} />}
      {undoBar && (
        <div role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[950] flex items-center gap-3 pl-4 pr-2 py-2 rounded-xl bg-slate-900 text-white shadow-2xl text-[14px]">
          <span className="truncate max-w-[60vw]">{undoBar.text}</span>
          <button type="button" onClick={undoLast} className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 font-black inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"><Undo2 size={14} /> Undo</button>
          <button type="button" onClick={() => setUndoBar(null)} aria-label="Close" className="w-8 h-8 rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer"><X size={15} /></button>
        </div>
      )}
      {edit && (
        <EditList who={edit.who} rows={edit.who?.rows || []} people={(b.people || []).filter((p) => !onBoard.has(Number(p.id)))}
          onClose={() => setEdit(null)} onSaved={(next) => { setB((x) => ({ ...x, lists: next })); setEdit(null); }} />
      )}
    </section>
  );
}
