import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, Check, CheckCheck, Download } from 'lucide-react';
import Avatar from './Avatar';
import { convTitle } from './ChatList';
import { lastSeenText, previewText, timeOf, listTime } from './format';
import { teamLabel, roleLabel } from '../../../Utils/roles';

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className={`relative w-full ${wide ? 'max-w-lg' : 'max-w-md'} max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shadow-xl`}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 shrink-0">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

const Btn = ({ primary, danger, ...p }) => (
  <button type="button" {...p}
    className={`px-3.5 py-2 text-sm font-medium rounded-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${primary
      ? 'bg-brand-600 hover:bg-brand-700 text-white'
      : danger ? 'text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40'
        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'}`} />
);

function PeoplePicker({ users, selected, onToggle, multi, currentUserId, presence }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => users
    .filter((u) => Number(u.id) !== Number(currentUserId))
    .filter((u) => `${u.name} ${u.username} ${u.department || ''}`.toLowerCase().includes(q.toLowerCase())), [users, q, currentUserId]);
  return (
    <>
      {/* above the list while it scrolls (the avatars are positioned, so they need a lower layer than this) */}
      <div className="px-4 py-3 sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" aria-label="Search people"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-slate-100 dark:bg-slate-800 outline-none text-slate-900 dark:text-slate-100" />
        </div>
      </div>
      <ul className="pb-2">
        {list.map((u) => {
          const on = selected.includes(Number(u.id));
          const pr = presence[u.id];
          return (
            <li key={u.id}>
              <button type="button" onClick={() => onToggle(Number(u.id))}
                className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer" aria-pressed={on}>
                <Avatar name={u.name || u.username} online={pr?.online ?? u.online} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900 dark:text-white truncate">{u.name || u.username}</span>
                  <span className="block text-xs text-slate-500 truncate">
                    {roleLabel(u.type)}{Number(u.type) === 4 && u.team ? ` · ${teamLabel(u.team)}` : ''} · {lastSeenText(pr?.online ?? u.online, pr?.last_seen_at ?? u.last_seen_at)}
                  </span>
                </span>
                {multi && (
                  <span className={`w-5 h-5 rounded-full border flex items-center justify-center ${on ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                    {on && <Check size={13} />}
                  </span>
                )}
              </button>
            </li>
          );
        })}
        {list.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">No people found.</li>}
      </ul>
    </>
  );
}

/** New direct chat, new group, or new announcement channel. */
export function NewChatDialog({ mode, users, currentUserId, presence, onClose, onStartDirect, onCreateGroup }) {
  const [selected, setSelected] = useState([]);
  const [title, setTitle] = useState('');
  const [step, setStep] = useState(1);
  if (mode === 'direct') {
    return (
      <Modal title="New chat" onClose={onClose}>
        <PeoplePicker users={users} selected={[]} onToggle={(id) => onStartDirect(id)} currentUserId={currentUserId} presence={presence} />
      </Modal>
    );
  }
  const isBroadcast = mode === 'broadcast';
  return (
    <Modal
      title={isBroadcast ? 'New announcement channel' : step === 1 ? 'Add group members' : 'New group'}
      onClose={onClose}
      footer={step === 1 && !isBroadcast
        ? <><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={!selected.length} onClick={() => setStep(2)}>Next ({selected.length})</Btn></>
        : <><Btn onClick={() => (isBroadcast ? onClose() : setStep(1))}>{isBroadcast ? 'Cancel' : 'Back'}</Btn>
          <Btn primary disabled={!title.trim()} onClick={() => onCreateGroup({ title: title.trim(), participant_ids: selected, broadcast: isBroadcast })}>Create</Btn></>}
    >
      {step === 1 && !isBroadcast ? (
        <PeoplePicker multi users={users} selected={selected} currentUserId={currentUserId} presence={presence}
          onToggle={(id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))} />
      ) : (
        <div className="p-5 space-y-3">
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{isBroadcast ? 'Channel name' : 'Group name'}</span>
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-brand-500" />
          </label>
          {isBroadcast
            ? <p className="text-sm text-slate-500">Everyone in the company can read announcements. Only Admins can post.</p>
            : <p className="text-sm text-slate-500">{selected.length} member{selected.length === 1 ? '' : 's'} plus you.</p>}
        </div>
      )}
    </Modal>
  );
}

/** Add people to an existing group. */
export function AddMembersDialog({ users, existingIds, currentUserId, presence, onClose, onAdd }) {
  const [selected, setSelected] = useState([]);
  const candidates = users.filter((u) => !existingIds.includes(Number(u.id)));
  return (
    <Modal title="Add members" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={!selected.length} onClick={() => onAdd(selected)}>Add {selected.length || ''}</Btn></>}>
      <PeoplePicker multi users={candidates} selected={selected} currentUserId={currentUserId} presence={presence}
        onToggle={(id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))} />
    </Modal>
  );
}

/** Forward a message to one or more chats. */
export function ForwardDialog({ message, conversations, onClose, onForward }) {
  const [selected, setSelected] = useState([]);
  const [q, setQ] = useState('');
  const list = conversations.filter((c) => c.type !== 'broadcast' && convTitle(c).toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Forward message to" onClose={onClose}
      footer={<><Btn onClick={onClose}>Cancel</Btn><Btn primary disabled={!selected.length} onClick={() => onForward(selected)}>Forward{selected.length ? ` (${selected.length})` : ''}</Btn></>}>
      <div className="px-4 pt-3">
        <p className="text-sm text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md px-3 py-2 truncate">{previewText(message)}</p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats" aria-label="Search chats"
          className="mt-3 w-full px-3 py-2 text-sm rounded-lg bg-slate-100 dark:bg-slate-800 outline-none text-slate-900 dark:text-slate-100" />
      </div>
      <ul className="py-2">
        {list.map((c) => {
          const on = selected.includes(c.id);
          return (
            <li key={c.id}>
              <button type="button" onClick={() => setSelected((s) => (on ? s.filter((x) => x !== c.id) : [...s, c.id]))}
                className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer" aria-pressed={on}>
                <Avatar name={convTitle(c)} type={c.type} size="sm" />
                <span className="flex-1 text-sm text-slate-900 dark:text-white truncate">{convTitle(c)}</span>
                <span className={`w-5 h-5 rounded-full border flex items-center justify-center ${on ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                  {on && <Check size={13} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/** Who has read a message (from read_state) and when. */
export function MessageInfoDialog({ message, readState, currentUserId, onClose }) {
  const others = readState.filter((r) => Number(r.user_id) !== Number(currentUserId));
  const read = others.filter((r) => Number(r.last_read_message_id) >= Number(message.id));
  const notRead = others.filter((r) => Number(r.last_read_message_id) < Number(message.id));
  return (
    <Modal title="Message info" onClose={onClose}>
      <div className="p-5 space-y-4">
        <div className="rounded-lg bg-brand-50 dark:bg-brand-950/60 px-3 py-2">
          <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">{previewText(message)}</p>
          <p className="text-xs text-slate-500 mt-1">Sent {listTime(message.date_created)} at {timeOf(message.date_created)}</p>
        </div>
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white mb-2"><CheckCheck size={16} className="text-sky-500" /> Read by {read.length}</h3>
          {read.length === 0 ? <p className="text-sm text-slate-500">Nobody yet.</p> : (
            <ul className="space-y-2">
              {read.map((r) => (
                <li key={r.user_id} className="flex items-center gap-3 text-sm">
                  <Avatar name={r.name || r.username} size="sm" />
                  <span className="flex-1 text-slate-800 dark:text-slate-200">{r.name || r.username}</span>
                  <span className="text-xs text-slate-500">{r.last_read_at ? `${listTime(r.last_read_at)} ${timeOf(r.last_read_at)}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {notRead.length > 0 && (
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white mb-2"><Check size={16} className="text-slate-400" /> Not read yet {notRead.length}</h3>
            <ul className="space-y-2">
              {notRead.map((r) => (
                <li key={r.user_id} className="flex items-center gap-3 text-sm">
                  <Avatar name={r.name || r.username} size="sm" />
                  <span className="text-slate-700 dark:text-slate-300">{r.name || r.username}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function DeleteDialog({ message, canDeleteForAll, onClose, onDeleteForMe, onDeleteForAll }) {
  return (
    <Modal title="Delete message?" onClose={onClose}
      footer={<>
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn danger onClick={onDeleteForMe}>Delete for me</Btn>
        {canDeleteForAll && <Btn danger onClick={onDeleteForAll}>Delete for everyone</Btn>}
      </>}>
      <p className="px-5 py-4 text-sm text-slate-600 dark:text-slate-300 truncate">{previewText(message)}</p>
    </Modal>
  );
}

export function Lightbox({ url, onClose }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[80] bg-slate-950/90 flex flex-col" role="dialog" aria-modal="true" aria-label="Image">
      <div className="flex justify-end gap-2 p-3">
        <a href={url} download target="_blank" rel="noreferrer" className="p-2 rounded-full text-white hover:bg-white/10" aria-label="Download"><Download size={20} /></a>
        <button type="button" onClick={onClose} className="p-2 rounded-full text-white hover:bg-white/10 cursor-pointer" aria-label="Close"><X size={20} /></button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-4" onClick={onClose}>
        <img src={url} alt="" className="max-w-full max-h-full object-contain" onClick={(e) => e.stopPropagation()} />
      </div>
    </div>,
    document.body
  );
}
