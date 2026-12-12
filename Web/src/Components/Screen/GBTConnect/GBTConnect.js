import React, { useState, useEffect, useRef, useContext, useMemo, useCallback } from 'react';
import { MessagesSquare, Lock, BellRing } from 'lucide-react';
import Backend from '../../Backend/Backend';
import SocketContext from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { playSound } from '../../Sound/SoundManager';
import { chatNotifyWanted, getPrefs, vipGetsThrough } from '../../Utils/Prefs/prefs';
import { chatStorage } from './utils/chatStorage';
import ChatList, { convTitle } from './chat/ChatList';
import ConversationPane from './chat/ConversationPane';
import InfoPanel from './chat/InfoPanel';
import StaffNotifications from './chat/StaffNotifications';
import { NewChatDialog, AddMembersDialog, ForwardDialog, MessageInfoDialog, DeleteDialog, Lightbox } from './chat/Dialogs';
import { fileToDataUrl, dayNum, IMAGE_EXT, AUDIO_EXT, VIDEO_EXT } from './chat/format';
import { startLiveLocation, stopLiveLocation, isSharing } from './utils/liveLocation';
import { useNavigate, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { startE2E, refreshE2E, sealFor, sealFile, willSeal, bytesToBase64, openMessage, openMessages, openConversations, openPreview, isSealed, mentionIds } from '../../Utils/e2e';
import { attachmentUrl, isLockedFile } from './chat/secureFile';

const useIsMobile = () => {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
  useEffect(() => {
    const on = () => setM(window.innerWidth < 768);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return m;
};

// Large screens show the chat list in the workspace sidebar instead of inside this page
const useWideSidebar = () => {
  const [w, setW] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1024);
  useEffect(() => {
    const on = () => setW(window.innerWidth >= 1024);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
};

const currentUser = () => {
  let u = {};
  try { u = JSON.parse(localStorage.getItem('userdata') || '{}') || {}; } catch (e) { /* ignore */ }
  return {
    id: parseInt(localStorage.getItem('id') || u.id || '0', 10),
    name: u.name || localStorage.getItem('username') || 'Me',
    type: parseInt(localStorage.getItem('userType') || u.type || '4', 10),
  };
};

/** GBTConnect — company messenger (direct chats, groups, announcements). */
/** You are looking at the app: visible AND the window in front. (A minimized desktop app can still count as "visible"
 *  because it keeps running in the background, so focus decides; new messages then sound and stay unread.) */
const inFront = () => document.visibilityState === 'visible' && document.hasFocus();

export default function GBTConnect() {
  const socket = useContext(SocketContext);
  const toast = useToast();
  const isMobile = useIsMobile();
  const sidebarHasList = useWideSidebar();
  const location = useLocation();
  const me = useMemo(currentUser, []);
  const backendRef = useRef(null);
  const api = useCallback(async (endpoint, data) => {
    if (!backendRef.current) backendRef.current = await new Backend().init();
    return backendRef.current.call(endpoint, data);
  }, []);

  const [conversations, setConversations] = useState([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [readState, setReadState] = useState([]);
  const [firstUnreadId, setFirstUnreadId] = useState(null);
  const [announce, setAnnounce] = useState(''); // screen-reader text for a new message
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [presence, setPresence] = useState({});
  const [typing, setTyping] = useState({}); // { convId: { userId: name } }
  const [directory, setDirectory] = useState([]);
  const [showInfo, setShowInfo] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const replyToState = replyTo;
  const [editing, setEditing] = useState(null);
  const [pendingFile, setPendingFile] = useState(null);
  const [dialog, setDialog] = useState(null); // { kind, ... }
  const [staffBell, setStaffBell] = useState(false); // Admin: other people's notifications
  const [lightbox, setLightbox] = useState(null);
  const [pdf, setPdf] = useState(null); // { url, name }
  const navigate = useNavigate();
  const [deletedForMe, setDeletedForMe] = useState(() => chatStorage.getDeletedForMeIds());
  // Deleted messages disappear for everyone. Admins can show them again with the eye button (remembered per device).
  const isAdmin = Number(me.type) === 1;
  const [showDeleted, setShowDeleted] = useState(() => {
    try { return isAdmin && localStorage.getItem('gbt_chat_show_deleted') === '1'; } catch (e) { return false; }
  });
  const toggleShowDeleted = useCallback(() => {
    setShowDeleted((v) => {
      try { localStorage.setItem('gbt_chat_show_deleted', v ? '0' : '1'); } catch (e) { /* storage unavailable */ }
      return !v;
    });
  }, []);

  const activeIdRef = useRef(null);
  activeIdRef.current = activeId;
  const typingTimers = useRef({});
  const lastTypingEmit = useRef(0);

  const canCreateGroup = [1, 2, 3].includes(me.type);
  const active = conversations.find((c) => String(c.id) === String(activeId));

  // ---------- Loading ----------
  const loadConversations = useCallback(async () => {
    const [res] = await Promise.all([api('getChatConversations'), startE2E(api, me.id)]);
    setLoadingConvs(false);
    if (res?.error !== 'False') return [];
    const list = await openConversations(res.data || []);
    setConversations(list);
    window.dispatchEvent(new Event('gbt_chat_refresh'));
    setPresence((p) => {
      const next = { ...p };
      list.forEach((c) => {
        if (c.other_user?.id && !next[c.other_user.id]) next[c.other_user.id] = { online: c.other_user.online, last_seen_at: c.other_user.last_seen_at };
      });
      return next;
    });
    return list;
  }, [api, me.id]);

  const loadDirectory = useCallback(async () => {
    const res = await api('getChatUsers');
    if (res?.error === 'False') {
      setDirectory(res.data || []);
      setPresence((p) => {
        const next = { ...p };
        (res.data || []).forEach((u) => { next[u.id] = { online: u.online, last_seen_at: u.last_seen_at, ...(next[u.id] || {}) }; });
        return next;
      });
    }
  }, [api]);

  useEffect(() => {
    const wanted = location.state?.openChat;
    const startMode = location.state?.newChat;
    if (wanted || startMode) navigate('.', { replace: true, state: null });
    loadConversations().then((list) => {
      if (wanted && list.some((c) => String(c.id) === String(wanted))) openConversation(wanted, list);
      else if (!isMobile && list.length && !activeIdRef.current) openConversation(list[0].id, list);
      if (startMode) setDialog({ kind: 'new', mode: startMode === 'broadcast' ? 'direct' : startMode });
    });
    loadDirectory();
  }, [loadConversations, loadDirectory]); // eslint-disable-line react-hooks/exhaustive-deps

  const openConversation = useCallback(async (id, list = conversations) => {
    setActiveId(id);
    setReplyTo(null);
    setEditing(null);
    setPendingFile(null);
    setMessages([]);
    setHasMore(false);
    const conv = list.find((c) => String(c.id) === String(id));
    const lastRead = Number(conv?.last_read_message_id || 0);
    const keepUnread = getPrefs().startAt === 'newestUnread';
    const res = await api('getChatMessages', { conversation_id: id, ...(keepUnread ? { keep_unread: 1 } : {}) });
    if (String(activeIdRef.current) !== String(id)) return;
    if (res?.error !== 'False') {
      toast.error(res?.message || 'Could not load messages');
      return;
    }
    await startE2E(api, me.id);
    const msgs = await openMessages(res.data || []);
    if (String(activeIdRef.current) !== String(id)) return;
    const firstUnread = Number(conv?.unread_count) > 0
      ? msgs.find((m) => m.id > lastRead && Number(m.sender_id) !== me.id && m.message_type !== 'system')?.id
      : null;
    setFirstUnreadId(firstUnread || null);
    setMessages(msgs);
    setHasMore(!!res.has_more);
    setReadState(res.read_state || []);
    if (!keepUnread) setConversations((prev) => prev.map((c) => (String(c.id) === String(id) ? { ...c, unread_count: 0 } : c)));
  }, [api, conversations, me.id, toast]);

  /** Mark the open chat read now (Esc in the message box; needed when "leave unseen messages unread" is on). */
  const markActiveRead = useCallback(() => {
    const id = activeIdRef.current;
    if (!id) return;
    api('markChatRead', { conversation_id: id });
    setConversations((prev) => prev.map((c) => (String(c.id) === String(id) ? { ...c, unread_count: 0 } : c)));
    window.dispatchEvent(new CustomEvent('gbt_chat_read', { detail: { id } }));
  }, [api]);

  // Secure chat: a key reached this device (backup code entered, a member handed one over) → open what was locked
  const messagesRef = useRef([]);
  messagesRef.current = messages;
  const conversationsRef = useRef([]);
  conversationsRef.current = conversations;
  useEffect(() => {
    let t;
    const on = () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        if (conversationsRef.current.some((c) => c.last_message === 'Encrypted message')) loadConversations();
        const id = activeIdRef.current;
        if (!id || !messagesRef.current.some((m) => m.e2e === 'locked')) return;
        const res = await api('getChatMessages', { conversation_id: id, limit: Math.min(200, Math.max(50, messagesRef.current.length)), keep_unread: 1 });
        if (res?.error !== 'False' || String(activeIdRef.current) !== String(id)) return;
        const fresh = new Map((await openMessages(res.data || [])).map((m) => [m.id, m]));
        setMessages((prev) => prev.map((m) => (m.e2e === 'locked' && fresh.has(m.id) && fresh.get(m.id).e2e !== 'locked' ? fresh.get(m.id) : m)));
      }, 400);
    };
    window.addEventListener('gbt_e2e', on);
    return () => { clearTimeout(t); window.removeEventListener('gbt_e2e', on); };
  }, [api, loadConversations]);
  // A new chat or a new member: the chats' keys may have changed
  useEffect(() => { if (activeId) refreshE2E(); }, [activeId]);

  // The workspace sidebar highlights the open chat and clears its unread count
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('gbt_chat_active', { detail: { id: activeId } }));
  }, [activeId]);
  useEffect(() => () => window.dispatchEvent(new CustomEvent('gbt_chat_active', { detail: { id: null } })), []);
  const openRef = useRef(null);
  useEffect(() => {
    const onOpen = (e) => { setShowInfo(false); openRef.current?.(e.detail?.id); };
    const onNewChat = (e) => setDialog({ kind: 'new', mode: e.detail?.mode === 'group' ? 'group' : 'direct' });
    window.addEventListener('gbt_chat_open', onOpen);
    window.addEventListener('gbt_chat_new', onNewChat);
    return () => { window.removeEventListener('gbt_chat_open', onOpen); window.removeEventListener('gbt_chat_new', onNewChat); };
  }, []);

  // Catch up: messages sent while this app slept (phone in the background, computer asleep, window hidden, network
  // dropped) never arrived live. Fetch the newest ones for the open chat and the chat list again.
  const catchingUp = useRef(0);
  const catchUp = useCallback(async () => {
    if (Date.now() - catchingUp.current < 1500) return;
    catchingUp.current = Date.now();
    loadConversations();
    const id = activeIdRef.current;
    if (!id) return;
    const res = await api('getChatMessages', { conversation_id: id, limit: 50, keep_unread: 1 });
    if (res?.error !== 'False' || String(activeIdRef.current) !== String(id)) return;
    const fresh = await openMessages(res.data || []);
    if (String(activeIdRef.current) !== String(id)) return;
    setMessages((prev) => {
      const byId = new Map(fresh.map((m) => [m.id, m]));
      const kept = prev.filter((m) => !m.temp_id || !fresh.some((f) => f.temp_id && f.temp_id === m.temp_id)).map((m) => byId.get(m.id) || m);
      const have = new Set(kept.map((m) => m.id));
      const added = fresh.filter((m) => !have.has(m.id));
      if (!added.length && kept.every((m, i) => m === prev[i]) && kept.length === prev.length) return prev;
      return [...kept, ...added].sort((a, b) => (a.id && b.id ? a.id - b.id : 0));
    });
    if (inFront() && getPrefs().startAt !== 'newestUnread') {
      api('markChatRead', { conversation_id: id });
      setConversations((prev) => prev.map((c) => (String(c.id) === String(id) ? { ...c, unread_count: 0 } : c)));
    }
  }, [api, loadConversations]); // eslint-disable-line react-hooks/exhaustive-deps
  const catchUpRef = useRef(catchUp);
  catchUpRef.current = catchUp;
  useEffect(() => {
    const onBack = () => { if (document.visibilityState === 'visible') catchUpRef.current(); };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    window.addEventListener('online', onBack);
    return () => { document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack); window.removeEventListener('online', onBack); };
  }, []);
  // back online after a drop: catch up (the first connection loads everything anyway)
  useEffect(() => {
    if (!socket) return undefined;
    let before = socket.connected;
    const on = () => { if (before) catchUpRef.current(); before = true; };
    socket.on('connect', on);
    return () => socket.off('connect', on);
  }, [socket]);
  // a phone notification tapped while this screen is already open: open that chat (or catch up if it is open)
  const firstKey = useRef(true);
  useEffect(() => {
    if (firstKey.current) { firstKey.current = false; return; } // on opening, the loading step above handles it
    const wanted = location.state?.openChat;
    if (!wanted) return;
    navigate('.', { replace: true, state: null });
    if (String(wanted) === String(activeIdRef.current)) catchUpRef.current();
    else openRef.current?.(wanted);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Join the active conversation's live room (and again after reconnects)
  useEffect(() => {
    if (!socket || !activeId) return undefined;
    const join = () => socket.emit('chat_join_room', { conversation_id: activeId });
    join();
    socket.on('connect', join);
    return () => {
      socket.off('connect', join);
      socket.emit('chat_leave_room', { conversation_id: activeId });
    };
  }, [socket, activeId]);

  const loadOlder = useCallback(async () => {
    if (!activeId || loadingOlder || !hasMore || !messages.length) return;
    setLoadingOlder(true);
    const res = await api('getChatMessages', { conversation_id: activeId, before_id: messages.find((m) => m.id)?.id });
    setLoadingOlder(false);
    if (res?.error === 'False') {
      const older = await openMessages(res.data || []);
      setMessages((prev) => [...older, ...prev]);
      setHasMore(!!res.has_more);
    }
  }, [activeId, loadingOlder, hasMore, messages, api]);

  // "Jump to…" on a date: load older pages until the chat reaches that day (a dayNum; 0 = the very beginning).
  // At most 40 pages of 200 messages, so a very long chat cannot hang the app.
  const loadBackTo = useCallback(async (target) => {
    if (!activeId) return;
    let all = messages;
    let more = hasMore;
    const convId = activeId;
    const reached = () => { const first = all.find((m) => m.id && m.date_created); return first && target && dayNum(first.date_created) < target; };
    if (!more || reached()) return;
    setLoadingOlder(true);
    try {
      for (let page = 0; page < 40 && more && !reached(); page += 1) {
        const res = await api('getChatMessages', { conversation_id: convId, before_id: all.find((m) => m.id)?.id, limit: 200 });
        if (res?.error !== 'False' || activeIdRef.current !== convId) break;
        all = [...(await openMessages(res.data || [])), ...all];
        more = !!res.has_more;
      }
    } finally {
      setLoadingOlder(false);
    }
    if (activeIdRef.current !== convId) return;
    setMessages(all);
    setHasMore(more);
  }, [activeId, messages, hasMore, api]);

  // ---------- Read receipts ----------
  const markReadIfVisible = useCallback((convId, messageId) => {
    if (!inFront() || String(convId) !== String(activeIdRef.current)) return;
    if (getPrefs().startAt === 'newestUnread') return; // stays unread until you mark it (Esc)
    api('markChatRead', { conversation_id: convId, message_id: messageId });
  }, [api]);

  useEffect(() => {
    const onVisible = () => {
      if (inFront() && activeIdRef.current && getPrefs().startAt !== 'newestUnread') {
        api('markChatRead', { conversation_id: activeIdRef.current });
        setConversations((prev) => prev.map((c) => (String(c.id) === String(activeIdRef.current) ? { ...c, unread_count: 0 } : c)));
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); };
  }, [api]);

  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().catch(() => { });
  }, []);

  // My live locations that are still running (e.g. after a page reload) keep updating
  useEffect(() => {
    messages.forEach((m) => {
      if (m.message_type !== 'live_location' || Number(m.sender_id) !== me.id || !m.id || isSharing(m.id)) return;
      try { const l = JSON.parse(m.message); if (!l.stopped && new Date(l.live_until) > new Date()) startLiveLocation(socket, m.id, l.live_until); } catch (e) { /* ignore */ }
    });
  }, [messages, socket, me.id]);

  // ---------- Live events ----------
  useEffect(() => {
    if (!socket) return undefined;
    const isActive = (id) => String(id) === String(activeIdRef.current);

    // Encrypted chats: what arrives is locked text; it is opened here, so the rest of the screen works with plain text
    const plainPreview = async (d) => (isSealed(d.last_message) ? { ...d, last_message: await openPreview(d.conversation_id, d.last_message) } : d);
    const onNew = async (sealedMsg) => {
      if (!isActive(sealedMsg.conversation_id)) return;
      const msg = await openMessage(sealedMsg);
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        if (msg.temp_id && prev.some((m) => m.temp_id === msg.temp_id)) return prev.map((m) => (m.temp_id === msg.temp_id ? msg : m));
        return [...prev, msg];
      });
      if (Number(msg.sender_id) !== me.id) {
        // Preferences → Accessibility: screen readers read new messages in the open chat
        if (getPrefs().readNewMessages && msg.message_type !== 'system') {
          const text = msg.message_type === 'text' || !msg.message_type ? String(msg.message || '') : `sent a ${msg.message_type}`;
          setAnnounce(`${msg.sender_name || 'Someone'}: ${text.slice(0, 300)}`);
        }
        markReadIfVisible(msg.conversation_id, msg.id);
        clearTyping(msg.conversation_id, msg.sender_id);
      }
    };

    const onConvUpdated = async (sealedUpdate) => {
      const u = await plainPreview(sealedUpdate);
      const mineMsg = Number(u.sender_id) === me.id;
      const viewing = isActive(u.conversation_id) && inFront();
      let known = false;
      setConversations((prev) => {
        known = prev.some((c) => String(c.id) === String(u.conversation_id));
        const next = prev.map((c) => (String(c.id) !== String(u.conversation_id) ? c : {
          ...c,
          last_message: u.last_message,
          last_message_time: u.last_message_time,
          last_message_sender: u.sender_name,
          last_message_sender_id: u.sender_id,
          last_message_id: u.message_id,
          unread_count: mineMsg || viewing ? 0 : Number(c.unread_count || 0) + 1,
        }));
        return next.sort((a, b) => new Date(b.last_message_time || b.date_created) - new Date(a.last_message_time || a.date_created));
      });
      setTimeout(() => { if (!known) loadConversations(); }, 0);
      if (!mineMsg && !viewing) {
        const conv = conversations.find((c) => String(c.id) === String(u.conversation_id));
        if (Number(conv?.is_muted) !== 1 && chatNotifyWanted(u, conv)) {
          playSound('message', { bypassQuiet: vipGetsThrough(u.sender_id) }); // the system notification comes from ChatNavContext (works on every screen)
        }
      }
    };

    const onRead = (r) => {
      if (isActive(r.conversation_id)) {
        setReadState((prev) => {
          const found = prev.some((x) => String(x.user_id) === String(r.user_id));
          const row = { user_id: r.user_id, last_read_message_id: r.last_read_message_id, last_read_at: r.at };
          return found
            ? prev.map((x) => (String(x.user_id) === String(r.user_id) ? { ...x, ...row, last_read_message_id: Math.max(Number(x.last_read_message_id || 0), r.last_read_message_id) } : x))
            : [...prev, row];
        });
      }
      if (Number(r.user_id) !== me.id) {
        setConversations((prev) => prev.map((c) => (String(c.id) === String(r.conversation_id) && c.type === 'direct'
          ? { ...c, other_last_read_message_id: Math.max(Number(c.other_last_read_message_id || 0), r.last_read_message_id) } : c)));
      }
    };

    const patch = (id, fields) => setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...fields } : m)));
    const onReaction = (d) => isActive(d.conversation_id) && patch(d.message_id, { reactions: d.reactions });
    const onEdited = async (d) => {
      if (!isActive(d.conversation_id)) return;
      const m = await openMessage({ conversation_id: d.conversation_id, message: d.message });
      patch(d.message_id, { message: m.message, ...(m.e2e ? { e2e: m.e2e } : {}), is_edited: 1, edited_by_name: d.edited_by_name || null });
    };
    const onDeleted = async (sealedDelete) => {
      const d = await plainPreview(sealedDelete);
      // The chat list preview moves back to the newest message that is still there
      if (d.last_message !== undefined) {
        setConversations((prev) => prev.map((c) => (String(c.id) === String(d.conversation_id)
          ? { ...c, last_message: d.last_message, last_message_sender: d.last_message_sender ?? c.last_message_sender, last_message_time: d.last_message_time || c.last_message_time } : c)));
      }
      if (!isActive(d.conversation_id)) return;
      // Admins keep the content (shown only with the eye on); everyone else loses it
      patch(d.message_id, isAdmin ? { is_deleted: 1, reactions: [] } : { is_deleted: 1, message: '', attachment_url: null, reply_to: null, reactions: [] });
    };
    const onPinned = (d) => isActive(d.conversation_id) && patch(d.message_id, { is_pinned: d.is_pinned ? 1 : 0 });
    const onLive = (d) => isActive(d.conversation_id) && patch(d.message_id, { message: JSON.stringify(d.location) });

    const onTyping = (d) => {
      if (Number(d.user_id) === me.id) return;
      setTyping((t) => ({ ...t, [d.conversation_id]: { ...(t[d.conversation_id] || {}), [d.user_id]: d.name || d.username } }));
      const key = `${d.conversation_id}:${d.user_id}`;
      clearTimeout(typingTimers.current[key]);
      typingTimers.current[key] = setTimeout(() => clearTyping(d.conversation_id, d.user_id), 5000);
    };
    const onStopTyping = (d) => clearTyping(d.conversation_id, d.user_id);
    const onPresence = (d) => setPresence((p) => ({ ...p, [d.user_id]: { online: d.online, last_seen_at: d.last_seen_at || p[d.user_id]?.last_seen_at } }));
    const onMembers = () => loadConversations();

    const events = {
      chat_new_message: onNew, chat_conversation_updated: onConvUpdated, chat_read: onRead, chat_message_reaction: onReaction,
      chat_message_edited: onEdited, chat_message_deleted: onDeleted, chat_message_pinned: onPinned, chat_user_typing: onTyping,
      chat_user_stop_typing: onStopTyping, presence_update: onPresence, chat_participants_updated: onMembers, chat_group_invited: onMembers,
      chat_live_location: onLive,
    };
    Object.entries(events).forEach(([e, fn]) => socket.on(e, fn));
    return () => Object.entries(events).forEach(([e, fn]) => socket.off(e, fn));
  }, [socket, me.id, conversations, loadConversations, markReadIfVisible]); // eslint-disable-line react-hooks/exhaustive-deps

  function clearTyping(convId, userId) {
    setTyping((t) => {
      if (!t[convId]?.[userId]) return t;
      const c = { ...t[convId] };
      delete c[userId];
      return { ...t, [convId]: c };
    });
  }

  const emitTyping = () => {
    if (!socket || !activeId) return;
    const now = Date.now();
    if (now - lastTypingEmit.current < 2000) return;
    lastTypingEmit.current = now;
    socket.emit('chat_typing', { conversation_id: activeId });
  };

  // ---------- Sending ----------
  const uploadFile = async (file, convId) => {
    // An encrypted chat: the file and its name are locked here; the server stores them without knowing what they are
    // (it is told only the kind of file, by its ending).
    const locked = await sealFile(convId, await file.arrayBuffer(), file.name);
    if (locked) {
      const ext = (String(file.name).match(/\.[A-Za-z0-9]+$/) || [''])[0];
      const res = await api('uploadChatAttachment', { base64: bytesToBase64(locked.bytes), filename: `file${ext}`, sealed: 1 });
      if (res?.error !== 'False') throw new Error(res?.message || 'Upload failed');
      return { ...res.data, name: locked.name };
    }
    const base64 = await fileToDataUrl(file);
    const res = await api('uploadChatAttachment', { base64, filename: file.name });
    if (res?.error !== 'False') throw new Error(res?.message || 'Upload failed');
    return res.data;
  };

  /** A message's file, ready to send to another chat: used as it is when neither chat is encrypted; otherwise it is
   *  opened here and uploaded again the way the other chat needs it (locked with that chat's key, or plain). */
  const fileForChat = async (m, convId) => {
    if (!m.attachment_url) return { url: null, name: null, size: null };
    if (!isLockedFile(m.attachment_url) && !(await willSeal(convId))) return { url: m.attachment_url, name: m.attachment_name, size: m.attachment_size };
    const blob = await (await fetch(await attachmentUrl(m))).blob();
    const up = await uploadFile(new File([blob], m.attachment_name || 'file', { type: blob.type }), convId);
    return { url: up.url, name: up.name, size: m.attachment_size || up.size };
  };

  const send = async ({ text, file, voice, replyOverride }) => {
    if (!active) return false;
    const replyTo = replyOverride || replyToState; // thread replies quote the thread's first message
    const temp_id = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const type = file ? (voice || AUDIO_EXT.test(file.name) ? 'audio' : IMAGE_EXT.test(file.name) ? 'image' : VIDEO_EXT.test(file.name) ? 'video' : 'file') : 'text';
    const optimistic = {
      temp_id, id: undefined, conversation_id: active.id, sender_id: me.id, sender_name: me.name, message: text, message_type: type,
      attachment_url: file && (type === 'image' || type === 'video') ? URL.createObjectURL(file) : null, attachment_name: file?.name, reactions: [],
      reply_to: replyTo ? { id: replyTo.id, sender_id: replyTo.sender_id, sender_name: replyTo.sender_name, message: replyTo.message, message_type: replyTo.message_type, attachment_name: replyTo.attachment_name } : null,
      date_created: new Date().toISOString(), pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    const replyId = replyTo?.id || null;
    if (!replyOverride) setReplyTo(null);
    try {
      const sealed = await sealFor(active.id, text); // locked text in an encrypted chat, the text itself in any other
      let att = null;
      if (file) att = await uploadFile(file, active.id);
      const res = await api('sendChatMessage', {
        conversation_id: active.id, message: sealed, message_type: type, temp_id, reply_to_id: replyId,
        attachment_url: att?.url || null, attachment_name: att?.name || null, attachment_size: att?.size || null,
        // a GIF: the chat list and phone alerts say "GIF", not "Photo" (an encrypted chat's file name is locked)
        ...(type === 'image' && (file?.type === 'image/gif' || /\.gif$/i.test(file?.name || '')) ? { is_gif: true } : {}),
        ...(isSealed(sealed) ? { mention_ids: mentionIds(text, active.participants) } : {}),
      });
      if (res?.error !== 'False') throw new Error(res?.message || 'Message not sent');
      const sent = await openMessage(res.data);
      setMessages((prev) => {
        const already = prev.some((m) => m.id === sent.id);
        return already ? prev.filter((m) => m.temp_id !== temp_id || m.id) : prev.map((m) => (m.temp_id === temp_id ? sent : m));
      });
      return true;
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.temp_id !== temp_id));
      toast.error(err.message || 'Message not sent');
      return false;
    }
  };

  const sendLocation = async ({ lat, lng, accuracy, live, minutes }) => {
    if (!active) return false;
    const res = await api('sendChatMessage', {
      conversation_id: active.id, message_type: live ? 'live_location' : 'location',
      message: JSON.stringify({ lat, lng, accuracy, minutes }), temp_id: `tmp_${Date.now()}`,
    });
    if (res?.error !== 'False') { toast.error(res?.message || 'Location not sent'); return false; }
    setMessages((prev) => (prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]));
    if (live) {
      try { startLiveLocation(socket, res.data.id, JSON.parse(res.data.message).live_until); } catch (e) { /* ignore */ }
      toast.success('Sharing your live location');
    }
    return true;
  };

  const startMeetingHere = async () => {
    if (!active) return;
    const res = await api('createMeeting', { conversation_id: active.id, title: `${convTitle(active)} meeting` });
    if (res?.error !== 'False') return toast.error(res?.message || 'Could not start a meeting');
    navigate(`/Meet/${res.data.code}`);
  };

  const saveEdit = async (text) => {
    const m = editing;
    setEditing(null);
    if (!m || text === m.message) return;
    const byOther = Number(m.sender_id) !== Number(me.id);
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, message: text, is_edited: 1, edited_by_name: byOther ? me.name : null } : x)));
    let res;
    try {
      // a message that was sent locked stays locked; one from before encryption stays as it was
      res = await api('editChatMessage', { message_id: m.id, message: m.e2e ? await sealFor(m.conversation_id || activeId, text) : text });
    } catch (err) { res = { message: err.message }; }
    if (res?.error !== 'False') {
      setMessages((prev) => prev.map((x) => (x.id === m.id ? m : x)));
      toast.error(res?.message || 'Could not edit message');
    }
  };

  // ---------- Message actions ----------
  const statusOf = useCallback((m) => {
    if (!m.id || m.pending) return 'pending';
    if (active?.type === 'broadcast') return null;
    const others = readState.filter((r) => Number(r.user_id) !== me.id);
    if (others.length && others.every((r) => Number(r.last_read_message_id) >= Number(m.id))) return 'read';
    const othersIds = active?.type === 'direct' && active.other_user ? [active.other_user.id] : (active?.participants || []).map((p) => p.user_id).filter((id) => Number(id) !== me.id);
    const delivered = othersIds.some((id) => presence[id]?.online || (presence[id]?.last_seen_at && new Date(presence[id].last_seen_at) > new Date(m.date_created)));
    return delivered ? 'delivered' : 'sent';
  }, [readState, active, presence, me.id]);

  const starredIds = useMemo(() => new Set(messages.filter((m) => Number(m.is_starred) === 1).map((m) => m.id)), [messages]);

  const actions = {
    reply: (m) => { setEditing(null); setReplyTo(m); },
    sendThread: (parent, payload) => send({ ...payload, replyOverride: parent }),
    onError: (msg) => toast.error(msg),
    react: async (m, emoji) => {
      const res = await api('reactChatMessage', { message_id: m.id, emoji });
      if (res?.error === 'False') setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, reactions: res.data.reactions } : x)));
      else toast.error(res?.message || 'Could not react');
    },
    copy: async (m) => {
      try { await navigator.clipboard.writeText(m.message || ''); toast.success('Copied'); } catch (e) { toast.error('Could not copy'); }
    },
    forward: (m) => setDialog({ kind: 'forward', message: m }),
    star: async (m) => {
      const next = Number(m.is_starred) !== 1;
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, is_starred: next ? 1 : 0 } : x)));
      const res = await api('starChatMessage', { message_id: m.id, is_starred: next });
      if (res?.error !== 'False') setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, is_starred: next ? 0 : 1 } : x)));
    },
    pin: async (m) => {
      const next = Number(m.is_pinned) !== 1;
      const res = await api('pinChatMessage', { message_id: m.id, is_pinned: next });
      if (res?.error === 'False') setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, is_pinned: next ? 1 : 0 } : x)));
      else toast.error(res?.message || 'Could not pin');
    },
    edit: (m) => { setReplyTo(null); setEditing(m); },
    info: (m) => setDialog({ kind: 'info', message: m }),
    // Preferences → Advanced: with "Ask before removing a message I just sent" off, your own message from the last
    // 2 minutes is removed for everyone straight away
    remove: (m) => {
      const fresh = Number(m.sender_id) === me.id && Date.now() - new Date(m.date_created).getTime() < 2 * 60000;
      if (fresh && !getPrefs().confirmUnsend) deleteMessage(true, m);
      else setDialog({ kind: 'delete', message: m });
    },
    openPdf: (url, name) => setPdf({ url, name }),
    stopLive: (m) => { stopLiveLocation(socket, m.id); toast.info('Stopped sharing your live location'); },
    startMeeting: () => startMeetingHere(),
    openImage: (url) => setLightbox(url),
    notLoaded: () => toast.info('That message is further back — scroll up to load older messages'),
  };

  const forwardTo = async (ids) => {
    const m = dialog.message;
    setDialog(null);
    let ok = 0;
    for (const id of ids) {
      if (m.e2e === 'locked') break; // nothing readable to forward
      let body = m.message || '';
      let file;
      try { body = await sealFor(id, body); file = await fileForChat(m, id); } catch (e) { continue; }
      const res = await api('sendChatMessage', {
        conversation_id: id, message: body, message_type: m.message_type === 'broadcast' ? 'text' : m.message_type,
        attachment_url: file.url, attachment_name: file.name, attachment_size: file.size,
        ...(m.message_type === 'image' && /\.gif$/i.test(m.attachment_name || '') ? { is_gif: true } : {}),
      });
      if (res?.error === 'False') ok++;
    }
    toast[ok === ids.length ? 'success' : 'error'](ok === ids.length ? `Forwarded to ${ok} chat${ok > 1 ? 's' : ''}` : `Forwarded to ${ok} of ${ids.length}`);
  };

  const deleteMessage = async (forAll, direct) => {
    const m = direct || dialog.message;
    setDialog(null);
    if (!forAll) {
      chatStorage.addDeletedForMe(m.id);
      setDeletedForMe(chatStorage.getDeletedForMeIds());
      return;
    }
    const res = await api('deleteChatMessage', { message_id: m.id });
    if (res?.error === 'False') {
      setMessages((prev) => prev.map((x) => (x.id !== m.id ? x
        : isAdmin ? { ...x, is_deleted: 1, reactions: [] }
          : { ...x, is_deleted: 1, message: '', attachment_url: null, reply_to: null, reactions: [] })));
      if (res.data && res.data.last_message !== undefined) {
        res.data.last_message = await openPreview(m.conversation_id || activeId, res.data.last_message);
        setConversations((prev) => prev.map((c) => (String(c.id) === String(m.conversation_id || activeId)
          ? { ...c, last_message: res.data.last_message, last_message_sender: res.data.last_message_sender ?? c.last_message_sender, last_message_time: res.data.last_message_time || c.last_message_time } : c)));
      }
    }
    else toast.error(res?.message || 'Could not delete');
  };

  // ---------- Conversations ----------
  const startDirect = async (userId) => {
    setDialog(null);
    const existing = conversations.find((c) => c.type === 'direct' && Number(c.other_user?.id) === Number(userId));
    if (existing) return openConversation(existing.id);
    const res = await api('createDirectChat', { target_user_id: userId });
    if (res?.error !== 'False') return toast.error(res?.message || 'Could not start chat');
    const list = await loadConversations();
    return openConversation(res.data.id, list);
  };

  const createGroup = async ({ title, participant_ids }) => {
    setDialog(null);
    const res = await api('createGroupChat', { title, participant_ids });
    if (res?.error !== 'False') return toast.error(res?.message || 'Could not create group');
    toast.success(`Group "${title}" created`);
    const list = await loadConversations();
    return openConversation(res.data.id, list);
  };

  const updateMembers = async (payload, msg) => {
    const res = await api('updateGroupParticipants', { conversation_id: active.id, ...payload });
    if (res?.error === 'False') {
      toast.success(msg);
      loadConversations();
    } else toast.error(res?.message || 'Could not update members');
  };

  const openAnnouncements = () => {
    const b = conversations.find((c) => c.type === 'broadcast');
    if (b) openConversation(b.id);
  };

  // ---------- Derived ----------
  const visibleConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === 'unread' && !(Number(c.unread_count) > 0)) return false;
      if (['direct', 'group', 'broadcast'].includes(filter) && c.type !== filter) return false;
      if (!q) return true;
      return convTitle(c).toLowerCase().includes(q) || String(c.last_message || '').toLowerCase().includes(q);
    });
  }, [conversations, filter, search]);

  const typingByConv = useMemo(() => {
    const out = {};
    Object.entries(typing).forEach(([cid, users]) => {
      const names = Object.values(users || {});
      if (names.length) out[cid] = names[0];
    });
    return out;
  }, [typing]);

  const shownMessages = useMemo(() => messages.filter((m) => (!m.id || !deletedForMe.has(m.id)) && (!Number(m.is_deleted) || (isAdmin && showDeleted))), [messages, deletedForMe, isAdmin, showDeleted]);
  const canManageMembers = active?.type === 'group' && ([1, 2, 3].includes(me.type) || Number(active.created_by) === me.id);
  const totalUnread = conversations.reduce((n, c) => n + (Number(c.unread_count) || 0), 0);

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = totalUnread ? `(${totalUnread}) ${base}` : base;
    return () => { document.title = document.title.replace(/^\(\d+\)\s*/, ''); };
  }, [totalUnread]);

  openRef.current = (id) => {
    if (id == null) return;
    if (String(id) !== String(activeIdRef.current)) openConversation(id);
    else catchUpRef.current();   // a notification for the chat already open: show what came in
  };

  // ---------- Layout ----------
  const showList = !sidebarHasList && (!isMobile || !activeId);
  const showConversation = !!active && (!isMobile || !showInfo);
  const infoOpen = showInfo && active;

  return (
    <div className="flex flex-1 h-full min-h-0 w-full overflow-hidden bg-white dark:bg-[#16151c]">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announce}</div>
      {showList && (
        <div className={`${isMobile ? 'w-full' : 'w-[340px] lg:w-[380px] shrink-0 border-r border-slate-200 dark:border-slate-800'} h-full min-h-0`}>
          <ChatList
            conversations={visibleConversations}
            activeId={activeId}
            onOpen={(id) => { setShowInfo(false); openConversation(id); }}
            filter={filter}
            onFilter={setFilter}
            search={search}
            onSearch={setSearch}
            typingByConv={typingByConv}
            presence={presence}
            currentUserId={me.id}
            loading={loadingConvs}
            canCreateGroup={canCreateGroup}
            canBroadcast={me.type === 1 && conversations.some((c) => c.type === 'broadcast')}
            onNewChat={() => setDialog({ kind: 'new', mode: 'direct' })}
            onNewGroup={() => setDialog({ kind: 'new', mode: 'group' })}
            onNewBroadcast={openAnnouncements}
            onStaffNotifications={isAdmin ? () => setStaffBell(true) : undefined}
          />
        </div>
      )}

      {!isMobile && !active && (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-white dark:bg-[#16151c]">
          <MessagesSquare size={44} className="text-slate-300 dark:text-slate-700" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-slate-800 dark:text-slate-100">GBTConnect</h2>
          <p className="mt-1 text-sm text-slate-500 max-w-sm">Choose a channel or direct message on the left, or start a new one with a colleague.</p>
          <p className="mt-6 flex items-center gap-1.5 text-xs text-slate-400"><Lock size={12} aria-hidden="true" /> Only members of a chat can read its messages</p>
          {isAdmin && (
            <button type="button" onClick={() => setStaffBell(true)}
              className="mt-6 h-11 px-4 rounded-xl bg-brand-800 hover:bg-[#2f1d66] text-white text-[14.5px] font-black inline-flex items-center gap-2 whitespace-nowrap cursor-pointer">
              <BellRing size={17} aria-hidden="true" /> People's notifications
            </button>
          )}
        </div>
      )}

      {showConversation && (
        <div className="flex-1 min-w-0 h-full min-h-0 flex flex-col">
          <div className="flex-1 min-h-0">
          <ConversationPane
            conversation={active}
            messages={shownMessages}
            hasMore={hasMore}
            loadingOlder={loadingOlder}
            onLoadOlder={loadOlder}
            onLoadBackTo={loadBackTo}
            currentUserId={me.id}
            currentUserType={me.type}
            showDeleted={showDeleted}
            onToggleDeleted={isAdmin ? toggleShowDeleted : undefined}
            onStaffNotifications={isAdmin ? () => setStaffBell(true) : undefined}
            presence={presence}
            typingNames={getPrefs().showTyping ? Object.values(typing[active.id] || {}) : []}
            firstUnreadId={firstUnreadId}
            statusOf={statusOf}
            starredIds={starredIds}
            isMobile={isMobile}
            onBack={() => { setActiveId(null); setShowInfo(false); }}
            onShowInfo={() => setShowInfo((v) => !v)}
            actions={actions}
            composerProps={{
              placeholder: active.type === 'direct' ? `Message ${convTitle(active)}` : `Message #${convTitle(active).replace(/^[^\p{L}\p{N}]+/u, '')}`,
              replyTo, editing, pendingFile, setPendingFile,
              onCancelReply: () => setReplyTo(null),
              onCancelEdit: () => setEditing(null),
              onMarkRead: markActiveRead,
              onEditLast: () => {
                const mine = [...shownMessages].reverse().find((m) => Number(m.sender_id) === me.id && (m.message_type || 'text') === 'text' && !Number(m.is_deleted));
                if (mine) { setReplyTo(null); setEditing(mine); return true; }
                return false;
              },
              onSend: send,
              onSendLocation: sendLocation,
              onSaveEdit: saveEdit,
              onTyping: emitTyping,
              onError: (msg) => toast.error(msg),
              onDropFile: (f) => setPendingFile(f),
            }}
          />
          </div>
        </div>
      )}

      {infoOpen && (
        <div className={`${isMobile ? 'w-full' : 'w-[340px] shrink-0'} h-full min-h-0`}>
          <InfoPanel
            conversation={active}
            messages={shownMessages}
            presence={presence}
            starredIds={starredIds}
            currentUserId={me.id}
            canManageMembers={canManageMembers}
            onClose={() => setShowInfo(false)}
            onAddMembers={() => setDialog({ kind: 'addMembers' })}
            onRemoveMember={(id, name) => window.confirm(`Remove ${name} from this group?`) && updateMembers({ remove_user_ids: [id] }, `${name} removed`)}
            onOpenImage={setLightbox}
            onJump={(id) => { if (isMobile) setShowInfo(false); setTimeout(() => document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); }}
            onMessageUser={startDirect}
          />
        </div>
      )}

      {dialog?.kind === 'new' && (
        <NewChatDialog mode={dialog.mode} users={directory} currentUserId={me.id} presence={presence}
          onClose={() => setDialog(null)} onStartDirect={startDirect} onCreateGroup={createGroup} />
      )}
      {dialog?.kind === 'addMembers' && active && (
        <AddMembersDialog users={directory} existingIds={(active.participants || []).map((p) => Number(p.user_id))} currentUserId={me.id} presence={presence}
          onClose={() => setDialog(null)}
          onAdd={(ids) => { setDialog(null); updateMembers({ add_user_ids: ids }, `${ids.length} member${ids.length > 1 ? 's' : ''} added`); }} />
      )}
      {dialog?.kind === 'forward' && (
        <ForwardDialog message={dialog.message} conversations={conversations} onClose={() => setDialog(null)} onForward={forwardTo} />
      )}
      {dialog?.kind === 'info' && (
        <MessageInfoDialog message={dialog.message} readState={readState} currentUserId={me.id} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDialog
          message={dialog.message}
          canDeleteForAll={Number(dialog.message.sender_id) === me.id || me.type === 1}
          onClose={() => setDialog(null)}
          onDeleteForMe={() => deleteMessage(false)}
          onDeleteForAll={() => deleteMessage(true)}
        />
      )}
      {lightbox && <Lightbox url={lightbox} onClose={() => setLightbox(null)} />}
      {staffBell && isAdmin && <StaffNotifications onClose={() => setStaffBell(false)} />}
      {pdf && createPortal(
        <div className="fixed inset-0 z-[70] flex flex-col bg-slate-900/95" role="dialog" aria-modal="true" aria-label={pdf.name || 'PDF'}>
          <div className="flex items-center gap-3 px-4 h-12 text-white shrink-0">
            <p className="flex-1 min-w-0 truncate font-medium">{pdf.name || 'Document'}</p>
            <a href={pdf.url} target="_blank" rel="noreferrer" download={pdf.name || true} className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-sm">Download</a>
            <button type="button" onClick={() => setPdf(null)} className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-sm cursor-pointer">Close</button>
          </div>
          <iframe title={pdf.name || 'PDF'} src={pdf.url} className="flex-1 w-full bg-white border-0" />
        </div>,
        document.body,
      )}
    </div>
  );
}
