import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import Backend from '../Backend/Backend';
import SocketContext from './SocketContext';
import { playSound } from '../Sound/SoundManager';
import { chatNotifyWanted, desktopNotifyAllowed, notifyBody, vipGetsThrough, getPrefs } from '../Utils/Prefs/prefs';
import { isPhoneApp } from '../Utils/platform';
import { onDisplayNotification } from '../Utils/NotificationService/NotificationService';
import { startE2E, refreshE2E, keysChanged, deviceEvent, openConversations, openPreview, isSealed, sealFor } from '../Utils/e2e';
import { useToast } from './ToastContext';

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
  const toast = useToast();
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
    const call = (endpoint, data) => backendRef.current.call(endpoint, data);
    const [res] = await Promise.all([call('getChatConversations', {}), startE2E(call, myId())]);
    setLoaded(true);
    if (res?.error !== 'False') return;
    const list = await openConversations(res.data || []); // encrypted chats: the preview line is opened on this device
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

  const [popups, setPopups] = useState([]); // in-app new-message pop-ups (top right)
  const [replying, setReplying] = useState(null);  // the pop-up whose Reply box is open: { key, text, busy }
  const replyingRef = useRef(null);
  replyingRef.current = replying;

  /** Answer a chat from a notification or pop-up, without opening it. Locked like any message in an encrypted chat. */
  const sendReply = useCallback(async (convId, text) => {
    const t = String(text || '').trim();
    if (!t || !convId) return false;
    try {
      if (!backendRef.current) backendRef.current = await new Backend().init();
      const call = (e, d) => backendRef.current.call(e, d);
      await startE2E(call, myId());
      const sealed = await sealFor(convId, t);
      const res = await call('sendChatMessage', { conversation_id: Number(convId), message: sealed, message_type: 'text', temp_id: `r${Date.now()}` });
      if (res?.error !== 'False') throw new Error(res?.message || 'Reply not sent');
      call('markChatRead', { conversation_id: Number(convId) }).catch(() => { });
      setConversations((prev) => prev.map((c) => (String(c.id) === String(convId) ? { ...c, unread_count: 0 } : c)));
      return true;
    } catch (e) {
      toast.error(e.message || 'Reply not sent');
      return false;
    }
  }, [toast]);
  const sendReplyRef = useRef(sendReply);
  sendReplyRef.current = sendReply;
  // Mac desktop app: the Reply box inside the system notification
  useEffect(() => window.electronAPI?.onNotificationReply?.(async ({ route, text } = {}) => {
    const id = parseInt(/[?&]c=(\d+)/.exec(String(route || ''))?.[1] || '', 10);
    if (id && await sendReplyRef.current(id, text)) toast.success('Reply sent');
  }), []);
  const convsRef = useRef([]);
  convsRef.current = conversations;

  /** New message alert (computer: system notification; the Chat screen plays its own sound). Not for my own
   *  messages, muted chats, announcements (they come as office notifications), or the chat I am looking at. */
  const notifyChat = useCallback((u) => {
    const conv = convsRef.current.find((c) => String(c.id) === String(u.conversation_id));
    if (Number(conv?.is_muted) === 1 || (u.conversation_type || conv?.type) === 'broadcast') return;
    const focused = document.visibilityState === 'visible' && document.hasFocus();
    const lookingAtIt = focused && onChatRef.current && String(u.conversation_id) === String(activeRef.current);
    if (lookingAtIt) return;
    // Your notification preferences: paused / outside working hours / mentions only / nothing
    if (!chatNotifyWanted(u, conv)) return;
    if (!onChatRef.current) { try { playSound('message', { bypassQuiet: vipGetsThrough(u.sender_id) }); } catch { /* sound off */ } }
    // Phone in the background: Apple's (iPhone) or Google's (Android) push shows the message. Phone with the app
    // open: the pop-up inside the app below (the push is not shown while the app is open).
    if (isPhoneApp() && !focused) return;
    const direct = (u.conversation_type || conv?.type) === 'direct';
    const title = direct ? (u.sender_name || 'New message') : (conv?.display_title || conv?.title || conv?.name || u.conversation_name || 'New message');
    const text = String(u.last_message || (u.message_type && u.message_type !== 'text' ? `Sent a ${u.message_type}` : 'New message'));
    const body = notifyBody(direct ? text : `${u.sender_name || 'Someone'}: ${text}`);
    const route = `/GBTConnect?c=${parseInt(u.conversation_id, 10)}`;
    // App in front: a pop-up inside the app (like Slack). App behind other windows: the system notification.
    if (focused) {
      const key = `${u.conversation_id}-${u.message_id || Date.now()}`;
      setPopups((prev) => [{ key, convId: u.conversation_id, title, body, initial: (u.sender_name || title || '?').trim().charAt(0).toUpperCase() },
        ...prev.filter((p) => String(p.convId) !== String(u.conversation_id))].slice(0, 3));
      // goes away after 7 s, unless a reply is being typed in it
      const drop = () => { if (replyingRef.current?.key === key) { setTimeout(drop, 3000); return; } setPopups((prev) => prev.filter((p) => p.key !== key)); };
      setTimeout(drop, 7000);
      return;
    }
    if (!desktopNotifyAllowed(u.sender_id)) return;
    if (isPhoneApp()) { onDisplayNotification({ notification: { title, body }, data: { route } }, { route }); return; }
    try {
      if (window.electronAPI?.showNotification) window.electronAPI.showNotification({ title, body, route, silent: true, reply: true });
      else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const n = new Notification(title, { body, tag: `conv-${u.conversation_id}`, icon: '/icon.png' });
        n.onclick = () => { window.focus(); window.dispatchEvent(new CustomEvent('gbt_notification_open', { detail: route })); n.close(); };
      }
    } catch { /* notifications blocked */ }
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const onUpdated = async (sealedUpdate) => {
      const u = isSealed(sealedUpdate.last_message) ? { ...sealedUpdate, last_message: await openPreview(sealedUpdate.conversation_id, sealedUpdate.last_message) } : sealedUpdate;
      const viewing = onChatRef.current && String(u.conversation_id) === String(activeRef.current) && document.visibilityState === 'visible' && document.hasFocus();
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
      if (!mine) { clearTimeout(onUpdated.t); onUpdated.t = setTimeout(() => checkRef.current(), 1500); notifyChat(u); }
    };
    const onPresence = (d) => setPresence((p) => ({ ...p, [d.user_id]: !!d.online }));
    // Back online (the computer slept, the network dropped, the app was asleep in the background): messages sent
    // meanwhile never arrived live, so compare unread counts and alert for those chats now
    let connectedBefore = socket.connected;
    const onReconnect = async () => {
      if (!connectedBefore) { connectedBefore = true; return; } // the first connection: nothing was missed
      if (!backendRef.current) return;
      const before = new Map(convsRef.current.map((c) => [String(c.id), Number(c.unread_count) || 0]));
      const res = await backendRef.current.call('getChatConversations', {}).catch(() => null);
      if (res?.error !== 'False') return;
      const list = await openConversations(res.data || []);
      setConversations(list);
      list.filter((c) => (Number(c.unread_count) || 0) > (before.get(String(c.id)) ?? 0) && Number(c.last_message_sender_id) !== myId())
        .slice(0, 3)
        .forEach((c) => notifyChat({
          conversation_id: c.id, conversation_type: c.type, sender_id: c.last_message_sender_id, sender_name: c.last_message_sender,
          last_message: c.last_message, message_id: `missed-${c.id}-${c.unread_count}`, conversation_name: c.title || c.name,
        }));
      checkRef.current();
    };
    // someone made a key pair, or handed over a chat's key: load the keys again (and hand over the ones I hold)
    const onKeys = (p) => keysChanged(p);
    // one of my devices asks for my key, or was answered
    const onDevice = () => deviceEvent();
    const onMembers = () => { load(); refreshE2E(); };
    // someone waits for the key of an encrypted Doc or Sheet that this device can open: hand it over
    const onFileKey = (p) => { if (p?.id) import('../Screen/Office/officeCommon').then((m) => m.handOfficeKeys(p.id)).catch(() => { }); };
    const events = { office_key_wanted: onFileKey, chat_conversation_updated: onUpdated, presence_update: onPresence, chat_participants_updated: onMembers, chat_group_invited: onMembers, connect: onReconnect, e2e_changed: onKeys, e2e_device: onDevice };
    Object.entries(events).forEach(([e, fn]) => socket.on(e, fn));
    return () => Object.entries(events).forEach(([e, fn]) => socket.off(e, fn));
  }, [socket, load, notifyChat]);

  useEffect(() => {
    const onActive = (e) => {
      const id = e.detail?.id ?? null;
      setActiveId(id);
      if (id != null && getPrefs().startAt !== 'newestUnread') setConversations((prev) => prev.map((c) => (String(c.id) === String(id) ? { ...c, unread_count: 0 } : c)));
    };
    const onRefresh = () => load();
    // a chat's key reached this device: previews that could not be opened can be now
    const onKeysHere = () => { if (convsRef.current.some((c) => c.last_message === 'Encrypted message')) load(); };
    window.addEventListener('gbt_e2e', onKeysHere);
    const onRead = (e) => {
      const id = e.detail?.id;
      setConversations((prev) => prev.map((c) => (id == null || String(c.id) === String(id) ? { ...c, unread_count: 0 } : c)));
    };
    window.addEventListener('gbt_chat_active', onActive);
    window.addEventListener('gbt_chat_refresh', onRefresh);
    window.addEventListener('gbt_chat_read', onRead);
    return () => {
      window.removeEventListener('gbt_chat_active', onActive); window.removeEventListener('gbt_chat_refresh', onRefresh); window.removeEventListener('gbt_e2e', onKeysHere);
      window.removeEventListener('gbt_chat_read', onRead);
    };
  }, [load]);

  const open = useCallback((id) => {
    setActiveId(id);
    if (onChatRef.current) window.dispatchEvent(new CustomEvent('gbt_chat_open', { detail: { id } }));
    else navigate('/GBTConnect', { state: { openChat: id } });
  }, [navigate]);

  // Clicking a chat notification opens that chat (desktop app: sent by the main process; browser: window event)
  useEffect(() => {
    const go = (route) => {
      const id = parseInt(/[?&]c=(\d+)/.exec(String(route || ''))?.[1] || '', 10);
      const r = String(route || '');
      if (id) open(id);
      else if (/^\/(?!GBTConnect|Chat)[A-Za-z]/.test(r)) navigate(r); // other alerts open their own page (e.g. /Attendance)
      else navigate('/GBTConnect');
    };
    const onWin = (e) => go(e.detail);
    window.addEventListener('gbt_notification_open', onWin);
    const off = window.electronAPI?.onNotificationOpen?.(go);
    return () => { window.removeEventListener('gbt_notification_open', onWin); if (typeof off === 'function') off(); };
  }, [open, navigate]);

  const startNew = useCallback((mode = 'direct') => {
    if (onChatRef.current) window.dispatchEvent(new CustomEvent('gbt_chat_new', { detail: { mode } }));
    else navigate('/GBTConnect', { state: { newChat: mode } });
  }, [navigate]);

  // Shift+Esc (or Preferences → Opening chats): mark every chat read
  const [confirmAll, setConfirmAll] = useState(false);
  const markAllRead = useCallback(async () => {
    setConfirmAll(false);
    const unread = convsRef.current.filter((c) => Number(c.unread_count) > 0);
    if (!unread.length) return 0;
    if (!backendRef.current) backendRef.current = await new Backend().init();
    await Promise.all(unread.map((c) => backendRef.current.call('markChatRead', { conversation_id: c.id }).catch(() => null)));
    window.dispatchEvent(new CustomEvent('gbt_chat_read', { detail: { id: null } }));
    return unread.length;
  }, []);
  const askMarkAll = useCallback(() => {
    if (!convsRef.current.some((c) => Number(c.unread_count) > 0)) return;
    if (getPrefs().confirmMarkAll) setConfirmAll(true); else markAllRead();
  }, [markAllRead]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || !e.shiftKey || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      askMarkAll();
    };
    const onAsk = () => askMarkAll();
    window.addEventListener('keydown', onKey);
    window.addEventListener('gbt_mark_all_read', onAsk);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('gbt_mark_all_read', onAsk); };
  }, [askMarkAll]);

  // Starred chats (personal): shown at the top of the sidebar. Changes show at once, then save.
  const toggleStar = useCallback(async (id) => {
    const cur = convsRef.current.find((c) => String(c.id) === String(id));
    const next = Number(cur?.is_starred) === 1 ? 0 : 1;
    const set = (v) => setConversations((prev) => prev.map((c) => (String(c.id) === String(id) ? { ...c, is_starred: v } : c)));
    set(next);
    if (!backendRef.current) backendRef.current = await new Backend().init();
    const res = await backendRef.current.call('starChatConversation', { conversation_id: id, is_starred: next }).catch(() => null);
    if (res?.error !== 'False') set(next ? 0 : 1);
    return res?.error === 'False' ? next : null;
  }, []);
  useEffect(() => {
    if (!socket) return undefined;
    const onStar = (d) => setConversations((prev) => prev.map((c) => (String(c.id) === String(d?.conversation_id) ? { ...c, is_starred: Number(d.is_starred) ? 1 : 0 } : c)));
    socket.on('chat_starred_changed', onStar);
    return () => { socket.off('chat_starred_changed', onStar); };
  }, [socket]);

  const value = useMemo(() => {
    const starred = conversations.filter((c) => Number(c.is_starred) === 1);
    const isStarred = (id) => conversations.some((c) => String(c.id) === String(id) && Number(c.is_starred) === 1);
    const channels = conversations.filter((c) => c.type !== 'direct');
    const directs = conversations.filter((c) => c.type === 'direct');
    const unreadTotal = conversations.reduce((n, c) => n + (Number(c.is_muted) === 1 ? 0 : Number(c.unread_count) || 0), 0);
    const unreadDirect = directs.reduce((n, c) => n + (Number(c.unread_count) || 0), 0);
    return { conversations, channels, directs, starred, isStarred, toggleStar, presence, activeId: onChat ? activeId : null, loaded, open, startNew, unreadTotal, unreadDirect, reload: load, markAllRead: askMarkAll };
  }, [conversations, presence, activeId, onChat, loaded, open, startNew, load, askMarkAll, toggleStar]);

  return (
    <ChatNavContext.Provider value={value}>
      {children}
      {confirmAll && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4" role="presentation"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setConfirmAll(false); } }}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setConfirmAll(false)} aria-hidden="true" />
          <div role="alertdialog" aria-modal="true" aria-labelledby="markall-title" aria-describedby="markall-text"
            className="relative w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-2xl p-5">
            <h2 id="markall-title" className="text-lg font-black">Mark everything as read?</h2>
            <p id="markall-text" className="mt-1 text-[15px] text-slate-600 dark:text-slate-400">
              Every chat and channel with unread messages will be marked read. You can turn this question off in Preferences → Opening chats.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmAll(false)} className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">Cancel</button>
              {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
              <button type="button" autoFocus onClick={markAllRead} className="h-10 px-4 rounded-lg bg-ok-600 hover:bg-ok-700 text-white font-bold cursor-pointer">Mark all read</button>
            </div>
          </div>
        </div>
      )}
      {popups.length > 0 && (
        <div className="fixed top-14 right-4 z-[99998] w-[340px] max-w-[calc(100vw-2rem)] space-y-2 pointer-events-none" aria-live="polite">
          {popups.map((p) => {
            const close = () => { setPopups((prev) => prev.filter((x) => x.key !== p.key)); if (replying?.key === p.key) setReplying(null); };
            const r = replying?.key === p.key ? replying : null;
            const send = async () => {
              if (!r?.text.trim() || r.busy) return;
              setReplying({ ...r, busy: true });
              if (await sendReply(p.convId, r.text)) { toast.success('Reply sent'); setReplying(null); setPopups((prev) => prev.filter((x) => x.key !== p.key)); }
              else setReplying((cur) => (cur?.key === p.key ? { ...cur, busy: false } : cur));
            };
            return (
              <div key={p.key} className="pointer-events-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl animate-fade-in">
                <div role="button" tabIndex={0}
                  onClick={() => { close(); open(p.convId); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { close(); open(p.convId); } }}
                  className="flex items-start gap-3 p-3 cursor-pointer rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800">
                  <span className="shrink-0 w-9 h-9 rounded-lg bg-brand-800 text-white font-black text-[15px] inline-flex items-center justify-center">{p.initial}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-bold text-slate-900 dark:text-white truncate">{p.title}</span>
                    <span className="block text-[13px] text-slate-600 dark:text-slate-300 line-clamp-2 break-words">{p.body}</span>
                  </span>
                  <button type="button" aria-label="Close"
                    onClick={(e) => { e.stopPropagation(); close(); }}
                    className="shrink-0 -mr-1 -mt-1 w-7 h-7 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center justify-center text-lg leading-none">×</button>
                </div>
                {!r ? (
                  <div className="px-3 pb-2.5 -mt-1 flex justify-end">
                    <button type="button" onClick={() => setReplying({ key: p.key, text: '', busy: false })}
                      className="h-7 px-3 rounded-md text-[12.5px] font-bold text-brand-800 dark:text-brand-200 hover:bg-brand-50 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer">Reply</button>
                  </div>
                ) : (
                  <form className="px-3 pb-3 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
                    {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
                    <input autoFocus value={r.text} maxLength={4000} aria-label={`Reply to ${p.title}`} placeholder="Reply…"
                      onChange={(e) => setReplying({ ...r, text: e.target.value })}
                      onKeyDown={(e) => { if (e.key === 'Escape') setReplying(null); }}
                      className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[13.5px] text-slate-900 dark:text-white outline-none focus:border-brand-600" />
                    <button type="submit" disabled={!r.text.trim() || r.busy}
                      className="h-9 px-3 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-50">{r.busy ? 'Sending…' : 'Send'}</button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ChatNavContext.Provider>
  );
}
