import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Users as UsersIcon, X as XIcon } from 'lucide-react';
import {
  Check, CheckCheck, ChevronDown, Reply, Copy, Forward, Star, Pin, Pencil, Info, Trash2, Ban, FileText, Download, SmilePlus,
  MapPin, Radio, Phone, PhoneMissed, Video as VideoIcon, Eye, ExternalLink, MoreVertical, MessageSquareText,
} from 'lucide-react';
import Avatar from './Avatar';
import { greetingShower, festivalShower } from '../../../Utils/Festival/Festival';
import RichText from './RichText';
import { useCalls } from '../../../Calls/CallProvider';
import LocationMap from './LocationMap';
import ImageMenu from './ImageMenu';
import { timeOf, nameColor, QUICK_REACTIONS, EMOJI_SET } from './format';

import { fileUrl, useAttachment, saveAttachment } from './secureFile';

export { fileUrl };

function Ticks({ status }) {
  if (!status) return null;
  if (status === 'read') return <CheckCheck size={15} className="text-sky-500" aria-label="Read" />;
  if (status === 'delivered') return <CheckCheck size={15} className="text-slate-400" aria-label="Delivered" />;
  if (status === 'pending') return <span className="w-3 h-3 rounded-full border border-slate-400 border-t-transparent animate-spin" aria-label="Sending" />;
  return <Check size={15} className="text-slate-400" aria-label="Sent" />;
}


/** "You, Rahul and Priya" for one reaction's people (your own name becomes "You", first). */
const whoText = (r, me) => {
  const names = (r.users || []).map((n, i) => (Number((r.user_ids || [])[i]) === Number(me) ? 'You' : n));
  names.sort((a, b) => (a === 'You' ? -1 : b === 'You' ? 1 : 0));
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

/** Who reacted to a message: every person with the emoji they chose, with a tab per emoji. */
function ReactionList({ reactions, currentUserId, onClose }) {
  const [tab, setTab] = useState('all');
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const total = reactions.reduce((n, r) => n + (r.count || 0), 0);
  const people = reactions
    .filter((r) => tab === 'all' || r.emoji === tab)
    .flatMap((r) => (r.users || []).map((name, i) => ({ name, id: (r.user_ids || [])[i], emoji: r.emoji })));
  const tabCls = (on) => `px-2.5 h-8 rounded-full text-sm font-bold cursor-pointer whitespace-nowrap ${on
    ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'}`;
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/40" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Reactions" className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="flex items-center justify-between px-4 h-12 border-b border-slate-200 dark:border-slate-700">
          <h2 className="text-[15px] font-black text-slate-900 dark:text-white">Reactions · {total}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><XIcon size={16} /></button>
        </div>
        <div className="flex gap-1.5 px-4 py-2.5 overflow-x-auto">
          <button type="button" className={tabCls(tab === 'all')} onClick={() => setTab('all')}>All {total}</button>
          {reactions.map((r) => <button key={r.emoji} type="button" className={tabCls(tab === r.emoji)} onClick={() => setTab(r.emoji)}>{r.emoji} {r.count}</button>)}
        </div>
        <ul className="max-h-[50vh] overflow-y-auto px-2 pb-2">
          {people.map((p, i) => (
            <li key={`${p.id}-${p.emoji}-${i}`} className="flex items-center gap-2.5 px-2 h-11 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800">
              <Avatar name={p.name} userId={p.id} size="sm" />
              <span className="flex-1 min-w-0 truncate text-sm font-bold text-slate-900 dark:text-white">{p.name}{Number(p.id) === Number(currentUserId) ? ' (you)' : ''}</span>
              <span className="text-lg">{p.emoji}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}

/** One message row (bubble + reactions + actions menu). */
// chats already opened (when) and messages that already set off a shower, so history never rains again
const SHOWER = { opened: {}, done: new Set() };

export default function MessageBubble({
  message: m, mine, showName, status, isGroupLike, isPinned, isStarred, highlighted, currentUserId,
  canEdit, canSeeDeleted, canDeleteForAll, canPin, onReply, onReact, onCopy, onForward, onStar, onPin, onEdit, onInfo, onDelete, onJump, onOpenImage,
  onOpenPdf, onStopLive, conversation, thread, onOpenThread, mentionNames = [], compact = false,
}) {
  const calls = useCalls();
  const [menu, setMenu] = useState(false);
  const [imgMenu, setImgMenu] = useState(null); // { x, y } where the image options open
  // The file to show. In an encrypted chat it is fetched and opened on this device: photos and voice messages by
  // themselves, videos and documents when asked for (they can be large).
  const att = useAttachment(m, m.message_type === 'image' || m.message_type === 'audio');
  const [picker, setPicker] = useState(false);
  const [who, setWho] = useState(false);   // the list of who reacted is open
  const [placement, setPlacement] = useState({ pickerDown: false, menuStyle: {} });
  const ref = useRef(null);
  const bubbleRef = useRef(null);

  // "Merry Christmas", "Happy Diwali", "Happy birthday"… arriving while the chat is open: a shower of pictures
  useEffect(() => {
    if (m.message_type && m.message_type !== 'text') return;
    const look = greetingShower(m.message);
    if (!look) return;
    const conv = String(conversation?.id ?? m.conversation_id ?? '');
    const now = Date.now();
    if (!SHOWER.opened[conv]) SHOWER.opened[conv] = now;
    // messages drawn when the chat opens are history: only ones that arrive afterwards (or that I send) celebrate
    const key = `${conv}:${String(m.message).slice(0, 80)}:${m.sender_id ?? ''}:${Math.floor(now / 60000)}`;   // the same greeting while it gets its real id
    if (now - SHOWER.opened[conv] < 2500 || SHOWER.done.has(m.id) || SHOWER.done.has(key)) return;
    SHOWER.done.add(m.id); SHOWER.done.add(key);
    festivalShower(look);
  }, [m.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Menus are positioned against the window (fixed) wherever they fit, so they are never clipped
  const MENU_W = 192;
  const MENU_H = 340;
  const measure = (at) => {
    const box = (bubbleRef.current || ref.current)?.getBoundingClientRect();
    const area = ref.current?.closest('[role="log"]')?.getBoundingClientRect();
    if (!box) return;
    // Right-click / two-finger tap: open right where you clicked (kept on screen)
    if (at) {
      const top = at.y + MENU_H + 8 <= window.innerHeight ? at.y : Math.max(8, at.y - MENU_H);
      const left = Math.min(Math.max(8, at.x), window.innerWidth - MENU_W - 8);
      setPlacement({ pickerDown: area ? box.top - area.top < 70 : false, menuStyle: { position: 'fixed', top, left, width: MENU_W } });
      return;
    }
    const below = window.innerHeight - box.bottom;
    const top = below >= MENU_H + 8 ? box.bottom + 4 : Math.max(8, Math.min(box.top - MENU_H - 4, window.innerHeight - MENU_H - 8));
    const left = Math.min(Math.max(8, box.right - MENU_W), window.innerWidth - MENU_W - 8);
    setPlacement({ pickerDown: area ? box.top - area.top < 70 : false, menuStyle: { position: 'fixed', top, left, width: MENU_W } });
  };
  const openMenu = (at) => { measure(at && Number.isFinite(at.x) ? at : undefined); setPicker(false); setImgMenu(null); setMenu(true); };
  const openImgMenu = (at) => { setMenu(false); setPicker(false); setImgMenu(at); };
  const openPicker = () => { measure(); setMenu(false); setImgMenu(null); setPicker(true); };

  useEffect(() => {
    if (!menu && !picker) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) { setMenu(false); setPicker(false); } };
    const esc = (e) => { if (e.key === 'Escape') { setMenu(false); setPicker(false); } };
    const log = ref.current?.closest('[role="log"]');
    const onScroll = () => setMenu(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    log?.addEventListener('scroll', onScroll);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
      log?.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [menu, picker]);

  // The image options stay where they opened: scrolling the messages closes them
  useEffect(() => {
    if (!imgMenu) return undefined;
    const log = ref.current?.closest('[role="log"]');
    const close = () => setImgMenu(null);
    log?.addEventListener('scroll', close);
    window.addEventListener('resize', close);
    return () => { log?.removeEventListener('scroll', close); window.removeEventListener('resize', close); };
  }, [imgMenu]);

  if (m.message_type === 'call') {
    let info = {};
    try { info = JSON.parse(m.message || '{}'); } catch (e) { /* ignore */ }
    const missed = info.status === 'missed';
    const Icon = missed ? PhoneMissed : info.kind === 'video' ? VideoIcon : Phone;
    const dur = info.seconds ? `${Math.floor(info.seconds / 60)}:${String(info.seconds % 60).padStart(2, '0')}` : '';
    return (
      <div className="flex px-5 pl-16 my-1.5">
        <span className={`inline-flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-lg text-[13px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 ${missed ? 'text-red-600 dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>
          <Icon size={14} aria-hidden="true" />
          {missed ? `Missed ${info.kind === 'video' ? 'video' : 'voice'} call` : `${info.kind === 'video' ? 'Video' : 'Voice'} call${dur ? ` · ${dur}` : ''}${info.people > 2 ? ` · ${info.people} people` : ''}`}
          <span className="text-slate-400">{timeOf(m.date_created)}</span>
          {calls && conversation && conversation.type !== 'broadcast' && (
            <button type="button" onClick={() => calls.startCall(conversation, info.kind === 'video' ? 'video' : 'audio')} className="ml-1 px-2 py-0.5 rounded-md bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300 font-medium cursor-pointer">Call back</button>
          )}
        </span>
      </div>
    );
  }

  if (m.message_type === 'system') {
    return (
      <div className="flex justify-center my-2">
        <span className="px-3 py-1 text-[13px] italic text-slate-500 dark:text-slate-400 max-w-[85%] text-center">{m.message}</span>
      </div>
    );
  }

  const deleted = Number(m.is_deleted) === 1;
  const myReaction = (m.reactions || []).find((r) => (r.user_ids || []).map(Number).includes(Number(currentUserId)))?.emoji;
  const isImage = m.message_type === 'image' && m.attachment_url;
  const isAudio = m.message_type === 'audio' && m.attachment_url;
  const isFile = m.message_type === 'file' && m.attachment_url;
  const isVideo = m.message_type === 'video' && m.attachment_url;
  const isPdf = isFile && /\.pdf$/i.test(m.attachment_name || m.attachment_url || '');
  const isLoc = m.message_type === 'location' || m.message_type === 'live_location';
  let loc = null;
  if (isLoc) { try { loc = JSON.parse(m.message || '{}'); } catch (e) { loc = null; } }
  const liveActive = m.message_type === 'live_location' && loc && !loc.stopped && new Date(loc.live_until) > new Date();
  const caption = !isLoc && m.message && !/^Sent attachment:/.test(m.message) ? m.message : '';

  const run = (fn) => () => { setMenu(false); fn?.(m); };
  const items = deleted ? [] : [
    onOpenThread ? { label: 'Reply in thread', icon: MessageSquareText, on: () => { setMenu(false); onOpenThread(m); } } : null,
    onOpenThread ? null : { label: 'Reply', icon: Reply, on: run(onReply) },
    { label: 'React', icon: SmilePlus, on: openPicker },
    caption || m.message_type === 'text' ? { label: 'Copy', icon: Copy, on: run(onCopy) } : null,
    { label: 'Forward', icon: Forward, on: run(onForward) },
    { label: isStarred ? 'Unstar' : 'Star', icon: Star, on: run(onStar) },
    canPin ? { label: isPinned ? 'Unpin' : 'Pin', icon: Pin, on: run(onPin) } : null,
    canEdit ? { label: 'Edit', icon: Pencil, on: run(onEdit) } : null,
    mine ? { label: 'Message info', icon: Info, on: run(onInfo) } : null,
    { label: 'Delete', icon: Trash2, on: run(onDelete), danger: true },
  ].filter(Boolean);

  const when = new Date(m.date_created);
  const fullTime = Number.isNaN(when.getTime()) ? '' : when.toLocaleString();
  const meta = (
    <>
      {isStarred && <Star size={11} className="fill-current text-amber-500" aria-label="Starred" />}
      {isPinned && <Pin size={11} className="text-slate-500" aria-label="Pinned" />}
      {mine && !deleted && <Ticks status={status} />}
    </>
  );

  return (
    <div
      id={`msg-${m.id}`}
      ref={ref}
      className={`msg-row group relative flex gap-2 ${compact ? 'px-4' : 'px-5'} ${showName ? 'mt-2 pt-1.5' : ''} pb-0.5 hover:bg-slate-50 dark:hover:bg-white/[0.04] ${menu || picker ? 'bg-slate-50 dark:bg-white/[0.04]' : ''} ${highlighted ? 'bg-amber-50 dark:bg-amber-900/20' : ''}`}
      onContextMenu={(e) => { if (!deleted) { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY }); } }}
    >
      {/* Avatar on the first message of a run; the time on hover for the rest */}
      <div className="msg-gutter w-9 shrink-0 flex justify-center">
        {showName
          ? <span className="mt-0.5"><Avatar name={m.sender_name || (mine ? 'You' : '?')} userId={m.sender_id} size="sm" square /></span>
          : <span className="pt-1 text-[11px] text-slate-500 opacity-0 group-hover:opacity-100 select-none" title={fullTime}>{timeOf(m.date_created)}</span>}
      </div>

      <div ref={bubbleRef} className="relative min-w-0 flex-1">
        {showName && (
          <div className="flex items-baseline gap-2 leading-tight">
            <span className="font-black text-[15px] text-slate-900 dark:text-white truncate">{m.sender_name || (mine ? 'You' : 'Unknown')}</span>
            <span className="text-xs text-slate-500 shrink-0" title={fullTime}>{timeOf(m.date_created)}</span>
            <span className="flex items-center gap-1 self-center">{meta}</span>
          </div>
        )}
          {m.reply_to && !deleted && !compact && (!m.reply_to.is_deleted || canSeeDeleted) && (
            <button
              type="button"
              onClick={() => onJump?.(m.reply_to.id)}
              className="block max-w-lg text-left mb-1 border-l-4 border-slate-300 dark:border-slate-600 pl-3 py-0.5 text-[13px] cursor-pointer hover:border-brand-500"
            >
              <span className={`block font-semibold ${nameColor(m.reply_to.sender_name)}`}>
                {Number(m.reply_to.sender_id) === Number(currentUserId) ? 'You' : m.reply_to.sender_name}
              </span>
              <span className="block text-slate-600 dark:text-slate-300 truncate">
                {m.reply_to.is_deleted && !m.reply_to.message && !m.reply_to.attachment_name ? 'Deleted message'
                  : m.reply_to.message_type === 'image' ? (/\.gif$/i.test(m.reply_to.attachment_name || '') ? 'GIF' : 'Photo')
                    : m.reply_to.message_type === 'audio' ? 'Voice message'
                      : m.reply_to.message_type === 'file' ? (m.reply_to.attachment_name || 'File')
                        : m.reply_to.message}
              </span>
            </button>
          )}

          {deleted ? (
            // Only Admins with the eye turned on ever see a deleted message
            <div className="mt-0.5 max-w-xl px-3 py-2 rounded-lg border border-dashed border-red-300 dark:border-red-900 bg-red-50/60 dark:bg-red-950/30">
              <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-red-700 dark:text-red-400 mb-0.5">
                <Ban size={12} aria-hidden="true" /> Deleted message · only Admins can see this
              </p>
              {m.message && m.message_type !== 'call' && <p className="text-[15px] whitespace-pre-wrap break-words text-slate-900 dark:text-slate-100">{m.message}</p>}
              {m.attachment_url && <a href={att.locked ? '#' : fileUrl(m.attachment_url)} onClick={att.locked ? (e) => { e.preventDefault(); saveAttachment(m).catch(() => { }); } : undefined} target="_blank" rel="noreferrer" className="text-[14px] text-[#2563c9] dark:text-[#0891b2] hover:underline break-all">{m.attachment_name || 'Attachment'}</a>}
              {!m.message && !m.attachment_url && <p className="text-[14px] text-slate-500">(empty)</p>}
            </div>
          ) : (
            <>
              {isImage && (
                <div className="relative inline-block my-1 group/img">
                  <button type="button" onClick={() => att.url && onOpenImage?.(att.url)}
                    onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); openImgMenu({ x: e.clientX, y: e.clientY }); }}
                    className="block cursor-zoom-in">
                    {att.url
                      ? <img src={att.url} alt={m.attachment_name || 'Photo'} loading="lazy"
                        className="rounded-md max-h-72 max-w-full sm:max-w-sm object-cover bg-slate-200 dark:bg-slate-700" />
                      : <span className="flex items-center justify-center w-56 h-40 rounded-md bg-slate-200 dark:bg-slate-700 text-sm text-slate-600 dark:text-slate-300">{att.failed ? 'Photo could not be opened' : 'Opening photo…'}</span>}
                  </button>
                  {/* the picture's options: Download, Share, Copy, Save, Open in, Details, Delete (right-click works too) */}
                  <button type="button" data-img-menu={m.id} aria-label="Image options" title="More actions" aria-haspopup="menu" aria-expanded={!!imgMenu}
                    onClick={(e) => { e.stopPropagation(); if (imgMenu) { setImgMenu(null); return; } const r = e.currentTarget.getBoundingClientRect(); openImgMenu({ x: r.left, y: r.bottom + 4 }); }}
                    className={`absolute top-1.5 right-1.5 w-8 h-8 flex items-center justify-center rounded-md bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-200 shadow border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-white focus-visible:opacity-100 ${imgMenu ? 'opacity-100' : 'opacity-0 group-hover/img:opacity-100'}`}>
                    <MoreVertical size={16} />
                  </button>
                  {imgMenu && (
                    <ImageMenu at={imgMenu} message={m} url={att.url} isSaved={isStarred}
                      onClose={() => setImgMenu(null)} onShare={onForward} onSave={onStar} onDelete={onDelete} onOpenViewer={onOpenImage} />
                  )}
                </div>
              )}
              {isAudio && (
                att.url
                  ? <audio controls preload="metadata" src={att.url} className="h-10 w-60 max-w-full my-0.5" aria-label="Voice message" />
                  : <p className="my-0.5 text-sm text-slate-500">{att.failed ? 'Voice message could not be opened' : 'Opening voice message…'}</p>
              )}
              {isVideo && (
                att.url
                  ? <video controls preload="metadata" playsInline src={att.url} className="block my-1 rounded-lg max-h-80 max-w-full sm:max-w-sm bg-black" aria-label={m.attachment_name || 'Video'} />
                  : (
                    <button type="button" onClick={att.load} disabled={att.loading}
                      className="flex items-center justify-center gap-2 my-1 w-64 max-w-full h-36 rounded-lg bg-slate-900 text-white text-sm font-medium cursor-pointer disabled:opacity-70 whitespace-nowrap">
                      <VideoIcon size={18} aria-hidden="true" /> {att.loading ? 'Opening video…' : att.failed ? 'Could not open. Try again' : `Play video${m.attachment_size ? ` (${m.attachment_size})` : ''}`}
                    </button>
                  )
              )}
              {isFile && (
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 my-1 max-w-sm">
                  <span className={`shrink-0 w-10 h-10 rounded-md flex items-center justify-center text-[10px] font-bold text-white ${/\.pdf$/i.test(m.attachment_name || '') ? 'bg-red-600' : /\.(xlsx?|csv|ods)$/i.test(m.attachment_name || '') ? 'bg-emerald-600' : /\.(docx?|odt|rtf)$/i.test(m.attachment_name || '') ? 'bg-sky-600' : /\.(pptx?|odp)$/i.test(m.attachment_name || '') ? 'bg-orange-600' : 'bg-slate-500'}`}>
                    {(String(m.attachment_name || '').split('.').pop() || 'FILE').slice(0, 4).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium truncate">{m.attachment_name || 'File'}</span>
                    <span className="block text-xs text-slate-500">{m.attachment_size || ''}</span>
                  </span>
                  {isPdf && onOpenPdf && (
                    <button type="button" onClick={async () => { const u = await att.load(); if (u) onOpenPdf(u, m.attachment_name); }} className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer" aria-label="View PDF" title="View">
                      <Eye size={18} />
                    </button>
                  )}
                  <a href={att.locked ? '#' : fileUrl(m.attachment_url)} onClick={att.locked ? (e) => { e.preventDefault(); saveAttachment(m).catch(() => { }); } : undefined} target="_blank" rel="noreferrer" download={m.attachment_name || true} className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/10" aria-label="Download" title="Download">
                    <Download size={18} />
                  </a>
                </div>
              )}
              {isLoc && loc && (
                <div className="my-1 w-[280px] max-w-full rounded-lg border border-slate-200 dark:border-slate-700 p-1.5">
                  <a href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`} target="_blank" rel="noreferrer noopener" className="relative block rounded-md overflow-hidden" aria-label="Open in Google Maps">
                    <LocationMap lat={loc.lat} lng={loc.lng} live={liveActive} />
                    {m.message_type === 'live_location' && (
                      <span className={`absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${liveActive ? 'bg-emerald-600 text-white' : 'bg-slate-700/80 text-white'}`}>
                        <Radio size={11} aria-hidden="true" /> {liveActive ? 'Live' : 'Live ended'}
                      </span>
                    )}
                  </a>
                  <div className="flex items-center gap-2 pt-1.5">
                    <MapPin size={16} className="text-emerald-600 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{m.message_type === 'live_location' ? (liveActive ? `Live until ${new Date(loc.live_until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Live location ended') : (loc.label || 'Location')}</p>
                      <p className="text-xs text-slate-500">{m.message_type === 'live_location' && loc.updated_at ? `Updated ${timeOf(loc.updated_at)}` : `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`}{loc.accuracy ? ` · ±${loc.accuracy} m` : ''}</p>
                    </div>
                    <a href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`} target="_blank" rel="noreferrer noopener" className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-black/10 dark:hover:bg-white/10" aria-label="Open in Google Maps" title="Open in Maps">
                      <ExternalLink size={16} />
                    </a>
                  </div>
                  {mine && liveActive && onStopLive && (
                    <button type="button" onClick={() => onStopLive(m)} className="mt-1.5 w-full py-1.5 rounded-md text-sm font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 cursor-pointer">Stop sharing</button>
                  )}
                </div>
              )}
              {(m.message_type === 'text' || m.message_type === 'broadcast' || caption) && (
                <p className="text-[15px] whitespace-pre-wrap break-words leading-[1.47] text-slate-900 dark:text-slate-100">
                  <RichText text={m.message_type === 'text' || m.message_type === 'broadcast' ? m.message : caption} mentionNames={mentionNames} />
                  {Number(m.is_edited) === 1 && <span className="text-xs text-slate-500 ml-1">{m.edited_by_name ? `(edited by ${m.edited_by_name})` : '(edited)'}</span>}
                </p>
              )}
            </>
          )}

        {!showName && <span className="absolute right-0 top-1 flex items-center gap-1">{meta}</span>}

        {thread && thread.count > 0 && onOpenThread && (
          <button type="button" onClick={() => onOpenThread(m)}
            className="group/thread mt-1 -ml-1 flex items-center gap-2 pl-1 pr-3 py-1 rounded-md border border-transparent hover:border-slate-200 hover:bg-white dark:hover:bg-slate-800 dark:hover:border-slate-700 cursor-pointer max-w-md">
            <span className="flex -space-x-1">
              {thread.names.slice(0, 4).map((n) => <span key={n} className="ring-2 ring-white dark:ring-[#16151c] rounded-md"><Avatar name={n} size="xs" square /></span>)}
            </span>
            <span className="text-[13px] font-bold text-[#2563c9] dark:text-[#0891b2] group-hover/thread:underline">{thread.count} {thread.count === 1 ? 'reply' : 'replies'}</span>
            <span className="text-xs text-slate-500 group-hover/thread:hidden">Last reply {timeOf(thread.last)}</span>
            <span className="text-xs text-slate-500 hidden group-hover/thread:inline">View thread</span>
          </button>
        )}

        {(m.reactions || []).length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {m.reactions.map((r) => (
              <span key={r.emoji} className="relative group/react inline-flex">
                <button type="button" onClick={() => onReact?.(m, r.emoji)} onContextMenu={(e) => { e.preventDefault(); setWho(true); }}
                  aria-label={`${r.emoji} ${r.count}: ${(r.users || []).join(', ')}`}
                  className={`flex items-center gap-1 px-2 h-6 rounded-full text-xs border cursor-pointer ${r.emoji === myReaction
                    ? 'bg-sky-50 border-sky-500 text-sky-800 dark:bg-sky-950 dark:border-sky-500 dark:text-sky-200'
                    : 'bg-slate-100 border-transparent hover:border-slate-400 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}>
                  <span>{r.emoji}</span>
                  <span className="tabular-nums font-bold">{r.count}</span>
                </button>
                {/* who reacted with this one, shown at once on hover (the names were only in a slow browser tooltip) */}
                <span role="tooltip" className="pointer-events-none absolute left-0 bottom-full mb-1.5 z-30 hidden group-hover/react:block w-max max-w-[240px] rounded-lg px-2.5 py-1.5 text-xs leading-snug bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-lg">
                  <span className="text-base mr-1">{r.emoji}</span>
                  <span className="font-bold">{whoText(r, currentUserId)}</span>
                </span>
              </span>
            ))}
            <button type="button" onClick={() => setWho(true)} title="See who reacted" aria-label="See who reacted"
              className="flex items-center px-2 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer">
              <UsersIcon size={14} />
            </button>
            {!deleted && (
              <button type="button" onClick={openPicker} aria-label="Add reaction"
                className="flex items-center px-2 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 cursor-pointer">
                <SmilePlus size={14} />
              </button>
            )}
          </div>
        )}
        {who && <ReactionList reactions={m.reactions || []} currentUserId={currentUserId} onClose={() => setWho(false)} />}
      </div>

      {/* Hover toolbar */}
      {!deleted && (
        <div className={`absolute -top-4 right-4 z-20 flex items-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-sm p-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 ${menu || picker ? 'opacity-100' : ''}`}>
          {QUICK_REACTIONS.slice(0, 3).map((e) => (
            <button key={e} type="button" onClick={() => onReact?.(m, e)} aria-label={`React ${e}`}
              className="hidden sm:flex w-8 h-8 items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">{e}</button>
          ))}
          <button type="button" onClick={() => (picker ? setPicker(false) : openPicker())} aria-label="React" title="Add reaction"
            className="w-8 h-8 flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
            <SmilePlus size={16} />
          </button>
          {onOpenThread ? (
            <button type="button" onClick={() => onOpenThread(m)} aria-label="Reply in thread" title="Reply in thread"
              className="w-8 h-8 flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
              <MessageSquareText size={16} />
            </button>
          ) : (
            <button type="button" onClick={run(onReply)} aria-label="Reply" title="Reply"
              className="w-8 h-8 flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
              <Reply size={16} />
            </button>
          )}
          <button type="button" onClick={() => (menu ? setMenu(false) : openMenu())} aria-label="Message options" title="More actions"
            className="w-8 h-8 flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
            <MoreVertical size={16} />
          </button>
        </div>
      )}

        {picker && (
          <div className={`absolute z-30 ${placement.pickerDown ? 'top-8' : '-top-12'} right-4 bg-white dark:bg-slate-800 rounded-full shadow-lg border border-slate-200 dark:border-slate-700 px-2 py-1 flex items-center gap-1`}>
            {QUICK_REACTIONS.map((e) => (
              <button key={e} type="button" onClick={() => { setPicker(false); onReact?.(m, e); }}
                className={`w-8 h-8 rounded-full text-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer ${e === myReaction ? 'bg-brand-50 dark:bg-brand-950' : ''}`}
                aria-label={`React ${e}`}>
                {e}
              </button>
            ))}
            <details className="relative">
              <summary className="list-none w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer" aria-label="More emojis">+</summary>
              <div className={`absolute right-0 top-10 w-64 grid grid-cols-8 gap-0.5 p-2 bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700`}>
                {EMOJI_SET.map((e) => (
                  <button key={e} type="button" onClick={() => { setPicker(false); onReact?.(m, e); }} className="w-7 h-7 rounded hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">{e}</button>
                ))}
              </div>
            </details>
          </div>
        )}

        {menu && items.length > 0 && (
          <div role="menu" style={placement.menuStyle} className={`z-50 py-1 bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700`}>
            {items.map((it) => (
              <button key={it.label} type="button" role="menuitem" onClick={it.on}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer ${it.danger ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-200'}`}>
                <it.icon size={16} aria-hidden="true" /> {it.label}
              </button>
            ))}
          </div>
        )}
    </div>
  );
}
