import React, { useRef, useEffect, useLayoutEffect, useState, useMemo } from 'react';
import { ArrowLeft, Search, Info, Pin, ChevronDown, X, ChevronUp, Loader2, Upload, Phone, Video, CalendarPlus } from 'lucide-react';
import { useCalls } from '../../../Calls/CallProvider';
import Avatar from './Avatar';
import MessageBubble from './MessageBubble';
import Composer from './Composer';
import { IconButton, convTitle } from './ChatList';
import { dayKey, dayLabel, lastSeenText, previewText } from './format';

/** Right pane: header, pinned banner, message list and composer for one conversation. */
export default function ConversationPane({
  conversation: c, messages, hasMore, loadingOlder, onLoadOlder, currentUserId, currentUserType, presence, typingNames,
  firstUnreadId, statusOf, starredIds, onBack, onShowInfo, actions, composerProps, isMobile,
}) {
  const scrollRef = useRef(null);
  const atBottomRef = useRef(true);
  const prevHeightRef = useRef(0);
  const prevCountRef = useRef(0);
  const [newBelow, setNewBelow] = useState(0);
  const [showDown, setShowDown] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matchIdx, setMatchIdx] = useState(0);
  const [highlightId, setHighlightId] = useState(null);
  const [dragging, setDragging] = useState(false);

  const isGroupLike = c.type !== 'direct';
  const other = c.other_user;
  const p = other ? presence[other.id] : null;
  const online = p?.online ?? other?.online;
  const lastSeen = p?.last_seen_at ?? other?.last_seen_at;
  const pinned = messages.filter((m) => Number(m.is_pinned) === 1 && !Number(m.is_deleted));
  const isBroadcast = c.type === 'broadcast';
  const calls = useCalls();
  const inThisCall = calls?.call?.conversation_id && String(calls.call.conversation_id) === String(c.id);

  const subtitle = typingNames.length
    ? (c.type === 'direct' ? 'typing…' : `${typingNames.join(', ')} ${typingNames.length > 1 ? 'are' : 'is'} typing…`)
    : c.type === 'direct'
      ? lastSeenText(online, lastSeen)
      : (c.participants || []).map((x) => (Number(x.user_id) === Number(currentUserId) ? 'You' : (x.name || x.username))).slice(0, 8).join(', ')
      || `${c.participant_count || 0} members`;

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return messages.filter((m) => !Number(m.is_deleted) && String(m.message || m.attachment_name || '').toLowerCase().includes(q)).map((m) => m.id);
  }, [messages, query]);

  const jumpTo = (id) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return false;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightId(id);
    setTimeout(() => setHighlightId((h) => (h === id ? null : h)), 1800);
    return true;
  };

  useEffect(() => {
    if (matches.length) jumpTo(matches[Math.min(matchIdx, matches.length - 1)]);
  }, [matchIdx, matches]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll handling: first load → unread divider or bottom; older page → keep position; new message → follow if at bottom
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const prevCount = prevCountRef.current;
    if (!prevCount) {
      const unreadEl = firstUnreadId ? document.getElementById('unread-divider') : null;
      if (unreadEl) unreadEl.scrollIntoView({ block: 'center' });
      else el.scrollTop = el.scrollHeight;
    } else if (el.dataset.loadingOlder === '1' && messages.length > prevCount) {
      // Older page was prepended: keep the same messages in view
      el.scrollTop = el.scrollHeight - prevHeightRef.current + el.scrollTop;
      el.dataset.loadingOlder = '0';
    } else if (messages.length > prevCount) {
      const last = messages[messages.length - 1];
      if (atBottomRef.current || Number(last?.sender_id) === Number(currentUserId)) {
        el.scrollTop = el.scrollHeight;
      } else {
        setNewBelow((n) => n + (messages.length - prevCount));
      }
    }
    prevCountRef.current = messages.length;
    prevHeightRef.current = el.scrollHeight;
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { prevCountRef.current = 0; setNewBelow(0); setSearchOpen(false); setQuery(''); }, [c.id]);
  useEffect(() => { if (!loadingOlder && scrollRef.current) scrollRef.current.dataset.loadingOlder = '0'; }, [loadingOlder]);

  const onScroll = () => {
    const el = scrollRef.current;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    atBottomRef.current = nearBottom;
    setShowDown(!nearBottom);
    if (nearBottom) setNewBelow(0);
    if (el.scrollTop < 60 && hasMore && !loadingOlder) {
      el.dataset.loadingOlder = '1';
      prevHeightRef.current = el.scrollHeight;
      onLoadOlder();
    }
  };

  const scrollDown = () => {
    const el = scrollRef.current;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setNewBelow(0);
  };

  const canSend = !isBroadcast || Number(currentUserType) === 1;

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && canSend) composerProps.onDropFile(file);
  };

  // Group rows: date separators, unread divider, sender runs
  const rows = [];
  let lastDay = null;
  messages.forEach((m, i) => {
    const day = dayKey(m.date_created);
    if (day !== lastDay) {
      rows.push({ kind: 'day', key: `d-${day}-${m.id}`, label: dayLabel(m.date_created) });
      lastDay = day;
    }
    if (firstUnreadId && m.id === firstUnreadId) {
      const count = messages.filter((x) => x.id >= firstUnreadId && Number(x.sender_id) !== Number(currentUserId) && x.message_type !== 'system').length;
      if (count) rows.push({ kind: 'unread', key: 'unread', label: `${count} unread message${count > 1 ? 's' : ''}` });
    }
    const prev = messages[i - 1];
    const newRun = !prev || prev.sender_id !== m.sender_id || prev.message_type === 'system' || dayKey(prev.date_created) !== day
      || new Date(m.date_created) - new Date(prev.date_created) > 5 * 60000;
    rows.push({ kind: 'msg', key: m.id || m.temp_id, m, showName: newRun });
  });

  return (
    <section
      className="relative flex flex-col h-full min-h-0 bg-white dark:bg-slate-900"
      onDragOver={(e) => { if (canSend && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
      aria-label={`Conversation with ${convTitle(c)}`}
    >
      {/* Header */}
      <header className="flex items-center gap-2 px-2 sm:px-4 h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {isMobile && <IconButton label="Back to chats" onClick={onBack}><ArrowLeft size={20} /></IconButton>}
        <button type="button" onClick={onShowInfo} className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer">
          <Avatar name={convTitle(c)} type={c.type} online={c.type === 'direct' && online} />
          <span className="min-w-0">
            <span className="block font-medium text-slate-900 dark:text-white truncate">{convTitle(c)}</span>
            <span className={`block text-xs truncate ${typingNames.length ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>{subtitle}</span>
          </span>
        </button>
        {!isBroadcast && calls && (
          <>
            <IconButton label={inThisCall ? 'Open the call' : 'Video call'} onClick={() => (inThisCall ? calls.setMinimized(false) : calls.startCall(c, 'video'))}><Video size={20} /></IconButton>
            <IconButton label={inThisCall ? 'Open the call' : 'Voice call'} onClick={() => (inThisCall ? calls.setMinimized(false) : calls.startCall(c, 'audio'))}><Phone size={18} /></IconButton>
            {!isMobile && <IconButton label="Start a meeting and send the link here" onClick={() => actions.startMeeting?.()}><CalendarPlus size={18} /></IconButton>}
          </>
        )}
        <IconButton label="Search in chat" active={searchOpen} onClick={() => setSearchOpen((v) => !v)}><Search size={19} /></IconButton>
        <IconButton label="Chat info" onClick={onShowInfo}><Info size={19} /></IconButton>
      </header>

      {searchOpen && (
        <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <input autoFocus type="search" value={query} onChange={(e) => { setQuery(e.target.value); setMatchIdx(0); }}
            placeholder="Search messages" aria-label="Search messages"
            className="flex-1 px-3 py-1.5 text-sm rounded-md bg-slate-100 dark:bg-slate-800 outline-none text-slate-900 dark:text-slate-100" />
          <span className="text-xs text-slate-500 tabular-nums w-14 text-center">{query ? `${matches.length ? Math.min(matchIdx, matches.length - 1) + 1 : 0}/${matches.length}` : ''}</span>
          <IconButton label="Previous match" onClick={() => setMatchIdx((i) => Math.max(0, i - 1))}><ChevronUp size={18} /></IconButton>
          <IconButton label="Next match" onClick={() => setMatchIdx((i) => Math.min(matches.length - 1, i + 1))}><ChevronDown size={18} /></IconButton>
          <IconButton label="Close search" onClick={() => { setSearchOpen(false); setQuery(''); }}><X size={18} /></IconButton>
        </div>
      )}

      {pinned.length > 0 && (
        <button type="button" onClick={() => jumpTo(pinned[pinned.length - 1].id)}
          className="flex items-center gap-2 px-4 py-2 text-left border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
          <Pin size={15} className="text-slate-500 shrink-0" aria-hidden="true" />
          <span className="min-w-0 text-sm text-slate-700 dark:text-slate-200 truncate">
            <span className="font-medium">{pinned[pinned.length - 1].sender_name}: </span>{previewText(pinned[pinned.length - 1])}
          </span>
          {pinned.length > 1 && <span className="ml-auto text-xs text-slate-500 shrink-0">{pinned.length} pinned</span>}
        </button>
      )}

      {/* Messages */}
      <div ref={scrollRef} onScroll={onScroll}
        onLoadCapture={() => { if (atBottomRef.current && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }}
        className="flex-1 min-h-0 overflow-y-auto pt-3 pb-6 bg-white dark:bg-[#1a1d21]" role="log" aria-live="polite">
        {hasMore && (
          <div className="flex justify-center py-2">
            <button type="button" onClick={() => { scrollRef.current.dataset.loadingOlder = '1'; prevHeightRef.current = scrollRef.current.scrollHeight; onLoadOlder(); }}
              className="text-xs px-3 py-1 rounded-full bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 shadow-sm cursor-pointer flex items-center gap-1.5">
              {loadingOlder && <Loader2 size={12} className="animate-spin" />} Load older messages
            </button>
          </div>
        )}
        {messages.length === 0 && (
          <p className="text-center text-sm text-slate-500 mt-10">No messages yet. Say hello!</p>
        )}
        {rows.map((r) => {
          if (r.kind === 'day') {
            return (
              <div key={r.key} className="relative flex justify-center my-4 sticky top-1 z-10">
                <span className="absolute left-0 right-0 top-1/2 border-t border-slate-200 dark:border-slate-700" aria-hidden="true" />
                <span className="relative px-4 h-7 flex items-center rounded-full text-[13px] font-bold text-slate-800 dark:text-slate-200 bg-white dark:bg-[#1a1d21] border border-slate-200 dark:border-slate-700">{r.label}</span>
              </div>
            );
          }
          if (r.kind === 'unread') {
            return (
              <div key={r.key} id="unread-divider" className="relative my-3 mx-5 flex justify-end">
                <span className="absolute left-0 right-0 top-1/2 border-t border-red-500" aria-hidden="true" />
                <span className="relative pl-2 bg-white dark:bg-[#1a1d21] text-xs font-bold text-red-600 dark:text-red-400">New · {r.label}</span>
              </div>
            );
          }
          const m = r.m;
          const mine = Number(m.sender_id) === Number(currentUserId);
          const isAdmin = Number(currentUserType) === 1;
          return (
            <MessageBubble
              key={r.key}
              message={m}
              mine={mine}
              showName={r.showName}
              isGroupLike={isGroupLike}
              status={mine ? statusOf(m) : null}
              isPinned={Number(m.is_pinned) === 1}
              isStarred={starredIds.has(m.id)}
              highlighted={highlightId === m.id}
              currentUserId={currentUserId}
              canEdit={mine && (m.message_type === 'text' || m.message_type === 'broadcast') && !m.temp_id}
              canPin={!isBroadcast || isAdmin}
              onReply={actions.reply}
              onReact={actions.react}
              onCopy={actions.copy}
              onForward={actions.forward}
              onStar={actions.star}
              onPin={actions.pin}
              onEdit={actions.edit}
              onInfo={actions.info}
              onDelete={actions.remove}
              onJump={(id) => { if (!jumpTo(id)) actions.notLoaded(); }}
              onOpenImage={actions.openImage}
              onOpenPdf={actions.openPdf}
              onStopLive={actions.stopLive}
              conversation={c}
            />
          );
        })}
      </div>

      {(showDown || newBelow > 0) && (
        <button type="button" onClick={scrollDown} aria-label="Scroll to latest"
          className="absolute right-4 bottom-24 w-10 h-10 rounded-full bg-white dark:bg-slate-800 shadow-md text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer">
          <ChevronDown size={20} />
          {newBelow > 0 && (
            <span className="absolute -top-1.5 -right-1 min-w-5 h-5 px-1 rounded-full bg-brand-600 text-white text-[11px] font-semibold flex items-center justify-center">{newBelow}</span>
          )}
        </button>
      )}

      {dragging && (
        <div className="absolute inset-0 z-20 bg-white/85 dark:bg-slate-900/85 border-2 border-dashed border-brand-400 m-2 rounded-lg flex flex-col items-center justify-center pointer-events-none">
          <Upload size={32} className="text-brand-600 mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Drop to send</p>
        </div>
      )}

      <Composer
        {...composerProps}
        currentUserId={currentUserId}
        disabled={!canSend}
        disabledReason="Only Admins can send messages in announcements"
      />
    </section>
  );
}
