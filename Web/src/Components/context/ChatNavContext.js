import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Backend from '../Backend/Backend';
import SocketContext from './SocketContext';

/**
 * Chats for the workspace sidebar (channels and direct messages, unread counts, who is online).
 * GBTConnect still owns the open conversation; the two talk through window events:
 *   gbt_chat_open {id}      sidebar → GBTConnect: open this chat
 *   gbt_chat_new {mode}     sidebar → GBTConnect: start a new direct chat / group / announcement
 *   gbt_chat_active {id}    GBTConnect → sidebar: this chat is open (and read)
 */
const ChatNavContext = createContext(null);

export const useChatNav = () => useContext(ChatNavContext);

const myId = () => parseInt(localStorage.getItem('id') || '0', 10);

export function ChatNavProvider({ children }) {
  const socket = useContext(SocketContext);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [conversations, setConversations] = useState([]);
  const [presence, setPresence] = useState({});
  const [activeId, setActiveId] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const backendRef = useRef(null);
  const activeRef = useRef(null);
  activeRef.current = activeId;
  const onChat = pathname.toLowerCase().startsWith('/gbtconnect');
  const onChatRef = useRef(onChat);
  onChatRef.current = onChat;

  const load = useCallback(async () => {
    if (!backendRef.current) backendRef.current = await new Backend().init();
    const res = await backendRef.current.call('getChatConversations', {});
    setLoaded(true);
    if (res?.error !== 'False') return;
    const list = res.data || [];
    setConversations(list);
    setPresence((p) => {
      const next = { ...p };
      list.forEach((c) => { if (c.other_user?.id && next[c.other_user.id] === undefined) next[c.other_user.id] = !!c.other_user.online; });
      return next;
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  // Activity badge on the rail: activity newer than the last visit to the Activity page
  const checkActivity = useCallback(async () => {
    if (pathname.startsWith('/Activity')) return;
    if (!backendRef.current) backendRef.current = await new Backend().init();
    const res = await backendRef.current.call('getChatActivity', {});
    if (res?.error !== 'False') return;
    const seen = Number(localStorage.getItem('activitySeenAt') || 0);
    const n = (res.data || []).filter((it) => it.kind !== 'reaction' ? (it.unread && new Date(it.date).getTime() > seen) : new Date(it.date).getTime() > seen).length;
    window.dispatchEvent(new CustomEvent('gbt_activity_unread', { detail: n }));
  }, [pathname]);
  const checkRef = useRef(checkActivity);
  checkRef.current = checkActivity;
  useEffect(() => { checkRef.current(); }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const onUpdated = (u) => {
      const viewing = onChatRef.current && String(u.conversation_id) === String(activeRef.current) && document.visibilityState === 'visible';
      const mine = Number(u.sender_id) === myId();
      let known = false;
      setConversations((prev) => {
        known = prev.some((c) => String(c.id) === String(u.conversation_id));
        return prev.map((c) => (String(c.id) !== String(u.conversation_id) ? c : {
          ...c,
          last_message: u.last_message,
          last_message_time: u.last_message_time,
          last_message_sender: u.sender_name,
          unread_count: mine || viewing ? 0 : Number(c.unread_count || 0) + 1,
        })).sort((a, b) => new Date(b.last_message_time || b.date_created) - new Date(a.last_message_time || a.date_created));
      });
      setTimeout(() => { if (!known) load(); }, 0);
      if (!mine) { clearTimeout(onUpdated.t); onUpdated.t = setTimeout(() => checkRef.current(), 1500); }
    };
    const onPresence = (d) => setPresence((p) => ({ ...p, [d.user_id]: !!d.online }));
    const events = { chat_conversation_updated: onUpdated, presence_update: onPresence, chat_participants_updated: load, chat_group_invited: load };
    Object.entries(events).forEach(([e, fn]) => socket.on(e, fn));
    return () => Object.entries(events).forEach(([e, fn]) => socket.off(e, fn));
  }, [socket, load]);

  useEffect(() => {
    const onActive = (e) => {
      const id = e.detail?.id ?? null;
      setActiveId(id);
      if (id != null) setConversations((prev) => prev.map((c) => (String(c.id) === String(id) ? { ...c, unread_count: 0 } : c)));
    };
    const onRefresh = () => load();
    window.addEventListener('gbt_chat_active', onActive);
    window.addEventListener('gbt_chat_refresh', onRefresh);
    return () => { window.removeEventListener('gbt_chat_active', onActive); window.removeEventListener('gbt_chat_refresh', onRefresh); };
  }, [load]);

  const open = useCallback((id) => {
    setActiveId(id);
    if (onChatRef.current) window.dispatchEvent(new CustomEvent('gbt_chat_open', { detail: { id } }));
    else navigate('/GBTConnect', { state: { openChat: id } });
  }, [navigate]);

  const startNew = useCallback((mode = 'direct') => {
    if (onChatRef.current) window.dispatchEvent(new CustomEvent('gbt_chat_new', { detail: { mode } }));
    else navigate('/GBTConnect', { state: { newChat: mode } });
  }, [navigate]);

  const value = useMemo(() => {
    const channels = conversations.filter((c) => c.type !== 'direct');
    const directs = conversations.filter((c) => c.type === 'direct');
    const unreadTotal = conversations.reduce((n, c) => n + (Number(c.is_muted) === 1 ? 0 : Number(c.unread_count) || 0), 0);
    const unreadDirect = directs.reduce((n, c) => n + (Number(c.unread_count) || 0), 0);
    return { conversations, channels, directs, presence, activeId: onChat ? activeId : null, loaded, open, startNew, unreadTotal, unreadDirect, reload: load };
  }, [conversations, presence, activeId, onChat, loaded, open, startNew, load]);

  return <ChatNavContext.Provider value={value}>{children}</ChatNavContext.Provider>;
}
