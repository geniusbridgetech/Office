import { FestivalCardDecor } from '../../../Utils/Festival/Festival';
import React, { useRef, useEffect, useLayoutEffect, useState, useMemo } from 'react';
import { BellRing, ArrowLeft, Search, Info, Eye, EyeOff, Volume2, VolumeX, Pin, ChevronDown, X, ChevronUp, Loader2, Upload, Phone, Video, CalendarPlus, Hash, Megaphone, MessageSquare, Paperclip, FileText, Image as ImageIcon, Star } from 'lucide-react';
import { useChatNav } from '../../../context/ChatNavContext';
import ThreadPanel from './ThreadPanel';
import { isChatSoundOn, setChatSoundOn, playSound } from '../../../Sound/SoundManager';
import { useCalls } from '../../../Calls/CallProvider';
import Avatar from './Avatar';
import SecureLock from './SecureChatBar';
import MessageBubble from './MessageBubble';
import Composer from './Composer';
import { IconButton, convTitle } from './ChatList';
import { dayKey, dayNum, dayLabel, lastSeenText, previewText, listTime } from './format';
import DayPill from './JumpToDate';
import { getPrefs, usePrefs, isHiddenPerson } from '../../../Utils/Prefs/prefs';

/** Right pane: header, pinned banner, message list and composer for one conversation. */
export default function ConversationPane({
  conversation: c, messages, hasMore, loadingOlder, onLoadOlder, onLoadBackTo, currentUserId, currentUserType, showDeleted, onToggleDeleted, onStaffNotifications, presence, typingNames,
  firstUnreadId, statusOf, starredIds, onBack, onShowInfo, actions, composerProps, isMobile,
}) {
  const scrollRef = useRef(null);
  usePrefs(); // times and layout follow Preferences; re-draw when they change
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
  const [tab, setTab] = useState('messages');
  const [threadId, setThreadId] = useState(null);

  const isGroupLike = c.type !== 'direct';
  const other = c.other_user;
  const p = other ? presence[other.id] : null;
  const online = p?.online ?? other?.online;
  const lastSeen = p?.last_seen_at ?? other?.last_seen_at;
  const pinned = messages.filter((m) => Number(m.is_pinned) === 1 && !Number(m.is_deleted));
  const isBroadcast = c.type === 'broadcast';
  const chatNav = useChatNav();
  const starredHere = !!chatNav?.isStarred?.(c.id);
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
      // Preferences → Mark as read: start where you left off (the unread line) or at the newest message
      const unreadEl = firstUnreadId && !['newest', 'newestUnread'].includes(getPrefs().startAt) ? document.getElementById('unread-divider') : null;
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
  // Ctrl/⌘+F (Preferences → Advanced): search this chat
  useEffect(() => {
    const onFind = (e) => { e.preventDefault(); setTab('messages'); setSearchOpen(true); setTimeout(() => document.querySelector('input[aria-label="Search messages"]')?.focus(), 0); };
    window.addEventListener('gbt_find', onFind);
    return () => window.removeEventListener('gbt_find', onFind);
  }, []);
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

  // "Jump to…" on a date line: Most recent, Last week, Last month, The very beginning, or a day on the calendar.
  // Older messages are loaded first when that day is not here yet; the chat then opens at the first message of that
  // day (or the next day that has one).
  const shownRef = useRef([]);
  const [jumping, setJumping] = useState(false);
  const jumpToDay = async (target) => {
    const sc = scrollRef.current;
    if (!sc) return;
    if (target === 'recent') { scrollDown(); return; }
    setJumping(true);
    sc.dataset.loadingOlder = '1';
    prevHeightRef.current = sc.scrollHeight;
    try { await onLoadBackTo?.(target); } finally { setJumping(false); }
    setTimeout(() => {
      const list = shownRef.current;
      const first = target ? list.find((m) => m.id && dayNum(m.date_created) >= target) : list.find((m) => m.id);
      const el = first && document.getElementById(`msg-${first.id}`);
      if (!el) { scrollDown(); return; }
      sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 56;   // under the date line
      setHighlightId(first.id);
      setTimeout(() => setHighlightId((h) => (h === first.id ? null : h)), 1800);
    }, 80);
  };

  const canSend = !isBroadcast || Number(currentUserType) === 1;

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const dropped = [...(e.dataTransfer?.files || [])];
    if (dropped.length && canSend) composerProps.onDropFile(dropped.length === 1 ? dropped[0] : dropped);
  };

  // Threads: a reply to a message that is loaded here lives in that message's thread, not in the channel
  const { threads, channelMessages } = useMemo(() => {
    const loaded = new Set(messages.map((m) => m.id).filter(Boolean));
    const t = {};
    const channel = [];
    messages.forEach((m) => {
      const pid = m.reply_to?.id;
      if (pid && loaded.has(pid)) {
        const e = t[pid] || (t[pid] = { count: 0, names: [], last: null, replies: [] });
        e.count += 1;
        e.replies.push(m);
        e.last = m.date_created;
        if (m.sender_name && !e.names.includes(m.sender_name)) e.names.push(m.sender_name);
      } else channel.push(m);
    });
    return { threads: t, channelMessages: channel };
  }, [messages]);
  const threadParent = threadId ? messages.find((m) => m.id === threadId) : null;
  useEffect(() => { setThreadId(null); setTab('messages'); }, [c.id]);
  // People who can be @mentioned here (everyone in the chat except you), plus @channel / @here in channels
  const mentionPeople = useMemo(() => {
    const list = (c.participants || []).map((x) => ({ id: x.user_id ?? x.id, name: x.name || x.username, username: x.username }));
    if (c.other_user && !list.some((x) => Number(x.id) === Number(c.other_user.id))) list.push({ id: c.other_user.id, name: c.other_user.name || c.other_user.username, username: c.other_user.username });
    const people = list.filter((x) => x.name && Number(x.id) !== Number(currentUserId));
    return c.type === 'direct' ? people : [...people, { id: 'channel', name: 'channel', hint: 'Notify everyone in this channel' }, { id: 'here', name: 'here', hint: 'Notify everyone who is online' }];
  }, [c, currentUserId]);
  const mentionNames = useMemo(() => (c.participants || []).flatMap((x) => [x.name, x.username]).concat(c.other_user ? [c.other_user.name, c.other_user.username] : []).filter(Boolean), [c]);
  const files = useMemo(() => messages.filter((m) => m.attachment_url && !Number(m.is_deleted)).slice().reverse(), [messages]);

  // Group rows: date separators, unread divider, sender runs
  shownRef.current = channelMessages.filter((m) => !isHiddenPerson(m.sender_id));
  const rows = [];
  let lastDay = null;
  channelMessages.forEach((m, i) => {
    if (isHiddenPerson(m.sender_id)) return; // Preferences → Privacy: people you've hidden
    const day = dayKey(m.date_created);
    if (day !== lastDay) {
      rows.push({ kind: 'day', key: `d-${day}-${m.id}`, day, label: dayLabel(m.date_created) });
      lastDay = day;
    }
    if (firstUnreadId && m.id === firstUnreadId) {
      const count = messages.filter((x) => x.id >= firstUnreadId && Number(x.sender_id) !== Number(currentUserId) && x.message_type !== 'system').length;
      if (count) rows.push({ kind: 'unread', key: 'unread', label: `${count} unread message${count > 1 ? 's' : ''}` });
    }
    const prev = channelMessages[i - 1];
    const newRun = !prev || prev.sender_id !== m.sender_id || prev.message_type === 'system' || dayKey(prev.date_created) !== day
      || new Date(m.date_created) - new Date(prev.date_created) > 5 * 60000;
    rows.push({ kind: 'msg', key: m.id || m.temp_id, m, showName: newRun });
  });

  // rows grouped by day, so each date label is sticky inside its own day only
  const sections = [];
  rows.forEach((r) => {
    if (r.kind === 'day' || !sections.length) sections.push({ key: `s-${r.day || r.key}`, rows: [] });   // keyed by the day, so loading older messages of that day keeps its messages mounted
    sections[sections.length - 1].rows.push(r);
  });

  const isAdmin = Number(currentUserType) === 1;
  const bubbleProps = (m) => {
    const mine = Number(m.sender_id) === Number(currentUserId);
    return {
      isGroupLike, currentUserId, conversation: c, mentionNames,
      // Senders edit their own text messages; Admins can edit anyone's (it is then marked "edited by …")
      // a message can be edited once the server has saved it (it has an id; sent messages keep their temp_id too)
      canEdit: (mine || isAdmin) && (m.message_type === 'text' || m.message_type === 'broadcast') && !!m.id && !m.is_deleted,
      canSeeDeleted: isAdmin && !!showDeleted,
      canPin: !isBroadcast || isAdmin,
      onReply: actions.reply, onReact: actions.react, onCopy: actions.copy, onForward: actions.forward, onStar: actions.star,
      onPin: actions.pin, onEdit: actions.edit, onInfo: actions.info, onDelete: actions.remove,
      onJump: (id) => { setTab('messages'); if (!jumpTo(id)) actions.notLoaded(); },
      onOpenImage: actions.openImage, onOpenPdf: actions.openPdf, onStopLive: actions.stopLive,
    };
  };
  const members = c.participants || [];
  const plainTitle = convTitle(c).replace(/^[^\p{L}\p{N}]+/u, '');
  const TitleIcon = c.type === 'broadcast' ? Megaphone : Hash;
  const tabs = [
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'pinned', label: `Pinned${pinned.length ? ` ${pinned.length}` : ''}`, icon: Pin },
    { id: 'files', label: 'Files', icon: Paperclip },
  ];

  const phoneBtn = 'w-10 h-10 rounded-xl bg-white/10 active:bg-white/20 text-white flex items-center justify-center shrink-0';
  return (
    <div className="relative flex h-full min-h-0">
    <section
      className="relative flex-1 min-w-0 flex flex-col h-full min-h-0 bg-white dark:bg-[#16151c]"
      onDragOver={(e) => { if (canSend && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
      aria-label={`Conversation with ${convTitle(c)}`}
    >
      {/* Header: name, members, calls, search; tabs underneath */}
      {/* phones: purple bar with the full name, who is here, calls; views and search underneath */}
      <header className="sm:hidden shrink-0 relative overflow-hidden rounded-b-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-3 pt-2.5 pb-3 shadow-lg shadow-brand-800/20">
<FestivalCardDecor bigIcon="right-3 -bottom-4" iconSize={86} />
        <span aria-hidden="true" className="pointer-events-none absolute -top-14 -right-10 w-40 h-40 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-2">
          <button type="button" onClick={onBack} aria-label="Back to chats" className={phoneBtn}><ArrowLeft size={20} /></button>
          <button type="button" onClick={onShowInfo} aria-label="Details" className="flex-1 min-w-0 flex items-center gap-2.5 text-left">
            <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0 overflow-hidden">
              {c.type === 'direct' ? <Avatar name={convTitle(c)} size="sm" square online={online} /> : <TitleIcon size={18} strokeWidth={2.4} aria-hidden="true" />}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 min-w-0"><span className="text-[16px] leading-tight font-black truncate">{c.type === 'direct' ? convTitle(c) : plainTitle}</span><SecureLock conversationId={c.id} className="text-white/70" /></span>
              <span className={`block text-[12px] truncate ${typingNames.length ? 'text-emerald-300 font-bold' : 'text-white/75'}`}>{subtitle || 'Tap for details'}</span>
            </span>
          </button>
          {!isBroadcast && calls && (
            <>
              <button type="button" onClick={() => (inThisCall ? calls.setMinimized(false) : calls.startCall(c, 'audio'))} aria-label={inThisCall ? 'Open the call' : 'Voice call'}
                className={inThisCall ? phoneBtn.replace('bg-white/10', 'bg-emerald-500') : phoneBtn}><Phone size={18} /></button>
              <button type="button" onClick={() => (inThisCall ? calls.setMinimized(false) : calls.startCall(c, 'video'))} aria-label={inThisCall ? 'Open the call' : 'Video call'} className={phoneBtn}><Video size={18} /></button>
            </>
          )}
        </div>
        <div className="relative mt-2.5 flex items-center gap-2">
          <div className="flex-1 min-w-0 flex p-1 rounded-xl bg-white/10" role="tablist" aria-label="Chat views">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`flex-1 min-w-0 h-8 rounded-lg text-[13px] font-bold whitespace-nowrap truncate ${tab === t.id ? 'bg-white text-brand-800' : 'text-white/85'}`}>{t.label}</button>
            ))}
          </div>
          {onToggleDeleted && (
            <button type="button" onClick={onToggleDeleted} aria-pressed={!!showDeleted} aria-label={showDeleted ? 'Hide deleted messages' : 'Show deleted messages (Admins only)'} className={showDeleted ? phoneBtn.replace('bg-white/10', 'bg-white/30') : phoneBtn}>{showDeleted ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          )}
          <button type="button" onClick={() => setSearchOpen((v) => !v)} aria-pressed={searchOpen} aria-label="Search in chat" className={searchOpen ? phoneBtn.replace('bg-white/10', 'bg-white/30') : phoneBtn}><Search size={18} /></button>
        </div>
      </header>

      <header className="hidden sm:block shrink-0 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-[#16151c]">
        <div className="flex items-center gap-2 px-2 sm:px-4 h-[49px]">
          {isMobile && <IconButton label="Back to chats" onClick={onBack}><ArrowLeft size={20} /></IconButton>}
          <button type="button" onClick={onShowInfo} className="flex items-center gap-2 min-w-0 px-1.5 -ml-1.5 h-8 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-left cursor-pointer" title="Details">
            {c.type === 'direct'
              ? <Avatar name={convTitle(c)} size="xs" square online={online} />
              : <TitleIcon size={18} strokeWidth={2.4} className="text-slate-800 dark:text-slate-100 shrink-0" aria-hidden="true" />}
            <span className="font-black text-[18px] text-slate-900 dark:text-white truncate">{c.type === 'direct' ? convTitle(c) : plainTitle}</span>
            <SecureLock conversationId={c.id} className="text-slate-400 dark:text-slate-500" />
            <ChevronDown size={16} className="text-slate-500 shrink-0" aria-hidden="true" />
          </button>
          {chatNav?.toggleStar && c.type !== 'broadcast' && (
            <button type="button" onClick={() => chatNav.toggleStar(c.id)} aria-pressed={starredHere}
              aria-label={starredHere ? 'Unstar this chat' : 'Star this chat (shows it at the top of the sidebar)'} title={starredHere ? 'Unstar' : 'Star'}
              className={`shrink-0 w-8 h-8 -ml-1 flex items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${starredHere ? 'text-amber-500' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'}`}>
              <Star size={17} className={starredHere ? 'fill-current' : ''} />
            </button>
          )}
          <span className={`hidden md:block min-w-0 flex-1 truncate text-[13px] ${typingNames.length ? 'text-ok-600 dark:text-ok-500 font-bold' : 'text-slate-500'}`}>{subtitle}</span>
          <span className="md:hidden flex-1" />
          {isGroupLike && members.length > 0 && (
            <button type="button" onClick={onShowInfo} title="Members" aria-label={`${members.length} members`}
              className="hidden sm:flex items-center gap-1.5 h-8 pl-1 pr-2 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <span className="flex -space-x-1.5">
                {members.slice(0, 3).map((x) => <span key={x.user_id} className="ring-2 ring-white dark:ring-[#16151c] rounded-md"><Avatar name={x.name || x.username} size="xs" square /></span>)}
              </span>
              <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">{members.length}</span>
            </button>
          )}
          {!isBroadcast && calls && (
            <div className="shrink-0 flex items-center rounded-lg border border-slate-300 dark:border-slate-600 h-8 overflow-hidden">
              <button type="button" onClick={() => (inThisCall ? calls.setMinimized(false) : calls.startCall(c, 'audio'))} aria-label={inThisCall ? 'Open the call' : 'Voice call'} title={inThisCall ? 'Open the call' : 'Voice call'}
                className={`h-full px-2.5 flex items-center gap-1.5 text-[13px] font-bold cursor-pointer ${inThisCall ? 'bg-ok-600 text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                <Phone size={15} aria-hidden="true" /> <span className="hidden xl:inline">{inThisCall ? 'In call' : 'Call'}</span>
              </button>
              <span className="w-px h-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
              <button type="button" onClick={() => (inThisCall ? calls.setMinimized(false) : calls.startCall(c, 'video'))} aria-label={inThisCall ? 'Open the call' : 'Video call'} title="Video call"
                className="h-full px-2.5 flex items-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <Video size={16} aria-hidden="true" />
              </button>
              {!isMobile && (
                <>
                  <span className="w-px h-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
                  <button type="button" onClick={() => actions.startMeeting?.()} aria-label="Start a meeting and send the link here" title="Start a meeting and send the link here"
                    className="h-full px-2.5 flex items-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <CalendarPlus size={15} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          )}
          {onStaffNotifications && (
            <IconButton label="People's notifications (Admins only)" onClick={onStaffNotifications}><BellRing size={18} /></IconButton>
          )}
          {onToggleDeleted && (
            <IconButton label={showDeleted ? 'Hide deleted messages' : 'Show deleted messages (Admins only)'} active={showDeleted} onClick={onToggleDeleted}>
              {showDeleted ? <EyeOff size={18} /> : <Eye size={18} />}
            </IconButton>
          )}
          <ChatSoundButton />
          <IconButton label="Search in chat" active={searchOpen} onClick={() => setSearchOpen((v) => !v)}><Search size={18} /></IconButton>
          <IconButton label="Details" onClick={onShowInfo}><Info size={18} /></IconButton>
        </div>
        <div className="flex items-end gap-1 px-3 sm:px-4 -mb-px" role="tablist" aria-label="Chat views">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-2 h-9 text-[13px] border-b-2 cursor-pointer ${tab === t.id ? 'border-brand-700 text-slate-900 dark:text-white font-bold dark:border-brand-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
              <t.icon size={14} aria-hidden="true" /> {t.label}
            </button>
          ))}
        </div>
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

      {tab === 'messages' && pinned.length > 0 && (
        <button type="button" onClick={() => jumpTo(pinned[pinned.length - 1].id)}
          className="flex items-center gap-2 px-4 py-2 text-left border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
          <Pin size={15} className="text-slate-500 shrink-0" aria-hidden="true" />
          <span className="min-w-0 text-sm text-slate-700 dark:text-slate-200 truncate">
            <span className="font-medium">{pinned[pinned.length - 1].sender_name}: </span>{previewText(pinned[pinned.length - 1])}
          </span>
          {pinned.length > 1 && <span className="ml-auto text-xs text-slate-500 shrink-0">{pinned.length} pinned</span>}
        </button>
      )}

      {tab !== 'messages' && (
        <div className="flex-1 min-h-0 overflow-y-auto py-3">
          {(tab === 'pinned' ? pinned.slice().reverse() : files).length === 0 && (
            <p className="text-center text-sm text-slate-500 mt-12">{tab === 'pinned' ? 'Nothing pinned yet. Pin important messages from their ⋮ menu.' : 'No files shared in this chat yet.'}</p>
          )}
          {(tab === 'pinned' ? pinned.slice().reverse() : files).map((m) => {
            const Icon = m.message_type === 'image' || m.message_type === 'video' ? ImageIcon : FileText;
            return (
              <button key={m.id} type="button" onClick={() => { setTab('messages'); setTimeout(() => jumpTo(m.id), 60); }}
                className="w-full flex items-center gap-3 px-5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer">
                {tab === 'files'
                  ? <span className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0"><Icon size={18} className="text-slate-600 dark:text-slate-300" aria-hidden="true" /></span>
                  : <Avatar name={m.sender_name} userId={m.sender_id} size="sm" square />}
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold text-slate-900 dark:text-white truncate">{tab === 'files' ? (m.attachment_name || 'File') : m.sender_name}</span>
                  <span className="block text-[13px] text-slate-500 truncate">{tab === 'files' ? `${m.sender_name} · ${m.attachment_size || ''}` : previewText(m)}</span>
                </span>
                <span className="text-xs text-slate-500 shrink-0">{listTime(m.date_created)}</span>
              </button>
            );
          })}
        </div>
      )}

      {jumping && (
        <div className="relative z-20 h-0">
          <div role="status" className="absolute left-1/2 -translate-x-1/2 top-3 h-8 px-3.5 inline-flex items-center gap-2 rounded-full bg-slate-900/90 dark:bg-white/90 text-white dark:text-slate-900 text-[12.5px] font-bold shadow-lg">
            <Loader2 size={13} className="animate-spin" /> Finding that day…
          </div>
        </div>
      )}
      {/* Messages */}
      <div ref={scrollRef} onScroll={onScroll} hidden={tab !== 'messages'}
        onLoadCapture={() => { if (atBottomRef.current && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }}
        className="flex-1 min-h-0 overflow-y-auto pt-3 pb-6 bg-white dark:bg-[#16151c]" role="log" aria-live="polite">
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
        {/* one block per day: its date label sticks to the top only while that day's messages are on screen, and the next
            day's label pushes it away (all the labels in one list stuck at the same spot and piled on top of each other) */}
        {sections.map((sec) => (
          <div key={sec.key}>
          {sec.rows.map((r) => {
          if (r.kind === 'day') {
            return (
              <div key={r.key} className="relative flex justify-center my-4 sticky top-1 z-10">
                <span className="absolute left-0 right-0 top-1/2 border-t border-slate-200 dark:border-slate-700" aria-hidden="true" />
                <DayPill label={r.label} onJump={jumpToDay} />
              </div>
            );
          }
          if (r.kind === 'unread') {
            return (
              <div key={r.key} id="unread-divider" className="relative my-3 mx-5 flex justify-end">
                <span className="absolute left-0 right-0 top-1/2 border-t border-red-500" aria-hidden="true" />
                <span className="relative pl-2 bg-white dark:bg-[#16151c] text-xs font-bold text-red-600 dark:text-red-400">New · {r.label}</span>
              </div>
            );
          }
          const m = r.m;
          const mine = Number(m.sender_id) === Number(currentUserId);
          return (
            <MessageBubble
              key={r.key}
              {...bubbleProps(m)}
              message={m}
              mine={mine}
              showName={r.showName}
              status={mine ? statusOf(m) : null}
              isPinned={Number(m.is_pinned) === 1}
              isStarred={starredIds.has(m.id)}
              highlighted={highlightId === m.id}
              thread={threads[m.id]}
              onOpenThread={m.id && !Number(m.is_deleted) && m.message_type !== 'call' ? (x) => setThreadId(x.id) : undefined}
            />
          );
          })}
          </div>
        ))}
      </div>

      {tab === 'messages' && (showDown || newBelow > 0) && (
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
        key={c.id}
        {...composerProps}
        mentionPeople={mentionPeople}
        currentUserId={currentUserId}
        disabled={!canSend}
        disabledReason="Only Admins can send messages in announcements"
      />
    </section>
    {threadParent && (
      <ThreadPanel
        conversation={c}
        parent={threadParent}
        replies={threads[threadParent.id]?.replies || []}
        currentUserId={currentUserId}
        statusOf={statusOf}
        starredIds={starredIds}
        bubbleProps={bubbleProps}
        canSend={canSend}
        isMobile={isMobile}
        onClose={() => setThreadId(null)}
        onSend={(parent, p) => actions.sendThread(parent, p)}
        onError={actions.onError}
      />
    )}
    </div>
  );
}

/** Speaker at the top of a chat: turns new-message sounds off (or back on) for every chat on this device. */
function ChatSoundButton() {
  const [on, setOn] = useState(isChatSoundOn);
  useEffect(() => {
    const sync = (e) => setOn(!!e.detail);
    const fromOtherTab = (e) => { if (!e.key || e.key === 'chatSound') setOn(isChatSoundOn()); };
    window.addEventListener('gbt_chat_sound', sync);
    window.addEventListener('storage', fromOtherTab);
    return () => { window.removeEventListener('gbt_chat_sound', sync); window.removeEventListener('storage', fromOtherTab); };
  }, []);
  const toggle = () => {
    const next = !on;
    setChatSoundOn(next);
    if (next) playSound('message', { force: true }); // a short sample so you hear it is back on
  };
  return (
    <IconButton label={on ? 'Mute message sounds' : 'Message sounds are off. Turn them on'} active={!on} onClick={toggle}>
      {on ? <Volume2 size={18} /> : <VolumeX size={18} />}
    </IconButton>
  );
}
