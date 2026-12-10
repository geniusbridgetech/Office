import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ClipboardList, Pencil, Plus, Trash2, Clock, UserPlus, Maximize2, Minimize2 } from 'lucide-react';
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
        {b.can_all && (
          <button type="button" onClick={() => setEdit({ who: null })} className={cx(btn, 'bg-white text-brand-800 hover:bg-violet-50')}>
            <UserPlus size={15} /> Add person
          </button>
        )}
        {(page || full) && (
          <button type="button" onClick={toggleFull} className={cx(btn, 'bg-white/15 text-white hover:bg-white/25')} aria-pressed={full}>
            {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />} {full ? 'Exit full screen' : 'Full screen'}
          </button>
        )}
      </header>
      {!lists.length ? (
        <p className="px-5 py-5 text-[14px] text-slate-500">{b.can_own ? 'Nothing on the board yet. Add your candidates, their role and the time.' : 'Nothing on the board yet.'}</p>
      ) : (
        <div className={cx('p-3 sm:p-4 columns-1 sm:columns-2 gap-4', full ? 'lg:columns-3 2xl:columns-4' : 'xl:columns-3')}>
          {lists.map((l) => (
            <div key={l.user_id} className="break-inside-avoid mb-4 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2 bg-violet-50 dark:bg-violet-950/40">
                <span className="w-7 h-7 rounded-lg bg-brand-800 text-white text-[12px] font-black flex items-center justify-center shrink-0" aria-hidden="true">{String(l.name || '?').trim().charAt(0).toUpperCase()}</span>
                <h3 className="flex-1 min-w-0 text-[14.5px] font-black text-brand-800 dark:text-violet-200 truncate">{l.name}</h3>
                <span className="text-[12px] font-bold text-slate-500 whitespace-nowrap">{l.rows.length}</span>
                {canEdit(l) && (
                  <button type="button" onClick={() => setEdit({ who: l })} aria-label={`Edit ${l.name}'s list`} title="Edit this list"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/50 cursor-pointer"><Pencil size={14} /></button>
                )}
              </div>
              <ul>
                {!l.rows.length && <li className="px-3 py-2 border-t border-slate-100 dark:border-slate-700/60 text-[13px] text-slate-500">No candidates yet.</li>}
                {l.rows.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 px-3 py-1.5 border-t border-slate-100 dark:border-slate-700/60 text-[13.5px]">
                    <span className="flex-1 min-w-0 truncate"><b className="text-slate-900 dark:text-white">{r.name}</b>{r.role && <span className="text-slate-500 dark:text-slate-400"> · {r.role}</span>}</span>
                    {r.time && <span className="shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 text-[12px] font-bold whitespace-nowrap"><Clock size={11} aria-hidden="true" />{r.time}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {edit && (
        <EditList who={edit.who} rows={edit.who?.rows || []} people={(b.people || []).filter((p) => !onBoard.has(Number(p.id)))}
          onClose={() => setEdit(null)} onSaved={(next) => { setB((x) => ({ ...x, lists: next })); setEdit(null); }} />
      )}
    </section>
  );
}
