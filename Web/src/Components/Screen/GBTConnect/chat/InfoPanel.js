import React from 'react';
import { X, UserPlus, UserMinus, Mail, Phone, Star, FileText } from 'lucide-react';
import Avatar from './Avatar';
import { convTitle } from './ChatList';
import { fileUrl, useAttachment, saveAttachment, isLockedFile } from './secureFile';

/** A photo in the grid (a photo of an encrypted chat is opened on this device first). */
function MediaThumb({ m, onOpenImage }) {
  const att = useAttachment(m);
  return (
    <button type="button" onClick={() => att.url && onOpenImage(att.url)} className="aspect-square cursor-zoom-in">
      {att.url
        ? <img src={att.url} alt={m.attachment_name || 'Photo'} loading="lazy" className="w-full h-full object-cover rounded" />
        : <span className="block w-full h-full rounded bg-slate-200 dark:bg-slate-700" />}
    </button>
  );
}
import { lastSeenText, previewText, listTime } from './format';
import { roleLabel, teamLabel } from '../../../Utils/roles';

/** Right-side details: contact or group info, shared media/files, starred messages, members. */
export default function InfoPanel({
  conversation: c, messages, presence, starredIds, currentUserId, canManageMembers, onClose, onAddMembers, onRemoveMember,
  onOpenImage, onJump, onMessageUser,
}) {
  const other = c.other_user;
  const p = other ? presence[other.id] : null;
  const media = messages.filter((m) => m.message_type === 'image' && m.attachment_url && !Number(m.is_deleted));
  const files = messages.filter((m) => m.message_type === 'file' && m.attachment_url && !Number(m.is_deleted));
  const starred = messages.filter((m) => starredIds.has(m.id) && !Number(m.is_deleted));
  const members = c.participants || [];

  return (
    <aside className="flex flex-col h-full min-h-0 bg-slate-50 dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800">
      <header className="flex items-center gap-3 px-4 h-14 shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <button type="button" onClick={onClose} className="p-1.5 rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close info">
          <X size={18} />
        </button>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{c.type === 'direct' ? 'Contact info' : c.type === 'group' ? 'Group info' : 'Channel info'}</h2>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-2">
        <section className="bg-white dark:bg-slate-900 px-6 py-6 text-center">
          <div className="flex justify-center"><Avatar name={convTitle(c)} type={c.type} size="xl" /></div>
          <h3 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{convTitle(c)}</h3>
          {c.type === 'direct' && other ? (
            <>
              <p className="text-sm text-slate-500">{roleLabel(other.type)}{Number(other.type) === 4 && other.team ? ` · ${teamLabel(other.team)}` : ''}</p>
              <p className="text-xs text-slate-500 mt-1">{lastSeenText(p?.online ?? other.online, p?.last_seen_at ?? other.last_seen_at)}</p>
            </>
          ) : (
            <p className="text-sm text-slate-500">{c.type === 'broadcast' ? 'Company announcements' : `Group · ${members.length} members`}</p>
          )}
          {c.description && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{c.description}</p>}
        </section>

        {c.type === 'direct' && other && (other.email || other.mobile) && (
          <section className="bg-white dark:bg-slate-900 px-5 py-3 space-y-2 text-sm">
            {other.email && <a href={`mailto:${other.email}`} className="flex items-center gap-3 text-slate-700 dark:text-slate-200 hover:underline"><Mail size={16} className="text-slate-400" />{other.email}</a>}
            {other.mobile && <a href={`tel:${other.mobile}`} className="flex items-center gap-3 text-slate-700 dark:text-slate-200 hover:underline"><Phone size={16} className="text-slate-400" />{other.mobile}</a>}
          </section>
        )}

        <section className="bg-white dark:bg-slate-900 px-5 py-3">
          <h4 className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Media and files <span className="text-slate-400">{media.length + files.length}</span></h4>
          {media.length === 0 && files.length === 0 && <p className="text-sm text-slate-500">No photos or files in the loaded messages.</p>}
          {media.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5">
              {media.slice(-9).reverse().map((m) => (
                <MediaThumb key={m.id} m={m} onOpenImage={onOpenImage} />
              ))}
            </div>
          )}
          {files.length > 0 && (
            <ul className="mt-2 space-y-1">
              {files.slice(-6).reverse().map((m) => (
                <li key={m.id}>
                  <a href={isLockedFile(m.attachment_url) ? '#' : fileUrl(m.attachment_url)} onClick={isLockedFile(m.attachment_url) ? (e) => { e.preventDefault(); saveAttachment(m).catch(() => { }); } : undefined} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 hover:underline">
                    <FileText size={15} className="text-slate-400 shrink-0" /><span className="truncate">{m.attachment_name}</span>
                    <span className="ml-auto text-xs text-slate-500 shrink-0">{m.attachment_size}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 px-5 py-3">
          <h4 className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 mb-2"><Star size={14} /> Starred messages <span className="text-slate-400">{starred.length}</span></h4>
          {starred.length === 0 ? <p className="text-sm text-slate-500">Star a message to find it here.</p> : (
            <ul className="space-y-1">
              {starred.slice(-10).reverse().map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => onJump(m.id)} className="w-full text-left rounded-md px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <span className="block text-xs text-slate-500">{m.sender_name} · {listTime(m.date_created)}</span>
                    <span className="block text-sm text-slate-800 dark:text-slate-200 truncate">{previewText(m)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {c.type === 'group' && (
          <section className="bg-white dark:bg-slate-900 py-3">
            <div className="flex items-center justify-between px-5 mb-1">
              <h4 className="text-sm font-medium text-slate-700 dark:text-slate-300">{members.length} members</h4>
            </div>
            {canManageMembers && (
              <button type="button" onClick={onAddMembers} className="w-full flex items-center gap-3 px-5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <span className="w-10 h-10 rounded-full bg-brand-600 text-white flex items-center justify-center"><UserPlus size={18} /></span>
                <span className="text-sm font-medium text-slate-900 dark:text-white">Add members</span>
              </button>
            )}
            <ul>
              {members.map((mbr) => {
                const me = Number(mbr.user_id) === Number(currentUserId);
                const pr = presence[mbr.user_id];
                return (
                  <li key={mbr.user_id} className="flex items-center gap-3 px-5 py-2 group">
                    <Avatar name={mbr.name || mbr.username} online={pr?.online} />
                    <button type="button" disabled={me} onClick={() => onMessageUser(Number(mbr.user_id))} className="min-w-0 flex-1 text-left cursor-pointer disabled:cursor-default">
                      <span className="block text-sm font-medium text-slate-900 dark:text-white truncate">{me ? 'You' : (mbr.name || mbr.username)}</span>
                      <span className="block text-xs text-slate-500">{roleLabel(mbr.user_type)}</span>
                    </button>
                    {mbr.role === 'admin' && <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">Group admin</span>}
                    {canManageMembers && !me && (
                      <button type="button" onClick={() => onRemoveMember(Number(mbr.user_id), mbr.name || mbr.username)}
                        className="p-1.5 rounded-full text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                        aria-label={`Remove ${mbr.name || mbr.username}`}>
                        <UserMinus size={16} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </aside>
  );
}
