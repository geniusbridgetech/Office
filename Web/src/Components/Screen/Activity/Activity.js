import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AtSign, MessageSquareText, SmilePlus, PhoneMissed, RefreshCw, Bell, Loader2 } from 'lucide-react';
import { startE2E, openPreview, isSealed } from '../../Utils/e2e';
import Backend from '../../Backend/Backend';
import SocketContext from '../../context/SocketContext';
import { useChatNav } from '../../context/ChatNavContext';
import Avatar from '../GBTConnect/chat/Avatar';
import { listTime } from '../GBTConnect/chat/format';
import { usePrefs } from '../../Utils/Prefs/prefs';

const KINDS = {
  mention: { label: 'Mentions', icon: AtSign, verb: 'mentioned you' },
  reply: { label: 'Threads', icon: MessageSquareText, verb: 'replied to you' },
  reaction: { label: 'Reactions', icon: SmilePlus, verb: 'reacted to your message' },
  missed_call: { label: 'Missed calls', icon: PhoneMissed, verb: 'called you' },
};
const SEEN_KEY = 'activitySeenAt';

/** Activity: @mentions, thread replies, reactions to your messages and missed calls from the last 30 days. */
export default function Activity() {
  const socket = useContext(SocketContext);
  const chat = useChatNav();
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const prefs = usePrefs();
  const [error, setError] = useState('');
  const backendRef = useRef(null);
  const seenAt = useRef(Number(localStorage.getItem(SEEN_KEY) || 0));

  const load = useCallback(async () => {
    if (!backendRef.current) backendRef.current = await new Backend().init();
    const res = await backendRef.current.call('getChatActivity', {});
    if (res?.error !== 'False') { setError(res?.message || 'Could not load activity'); setItems([]); return; }
    setError('');
    // encrypted chats: the text is opened on this device
    const call = (endpoint, data) => backendRef.current.call(endpoint, data);
    await startE2E(call, parseInt(localStorage.getItem('id') || '0', 10));
    setItems(await Promise.all((res.data || []).map(async (it) => (isSealed(it.text) || isSealed(it.attachment_name) ? {
      ...it,
      text: isSealed(it.text) ? (await openPreview(it.conversation_id, it.text)).slice(0, 300) : it.text,
      attachment_name: isSealed(it.attachment_name) ? await openPreview(it.conversation_id, it.attachment_name) : it.attachment_name,
    } : it))));
  }, []);
  // Preferences → Alerts → What to show in Activity
  const allowed = useCallback((it) => (it.kind !== 'reaction' || prefs.activityReactions) && (it.kind !== 'missed_call' || prefs.activityCalls),
    [prefs.activityReactions, prefs.activityCalls]);

  useEffect(() => { load(); }, [load]);
  // New messages may be new activity
  useEffect(() => {
    if (!socket) return undefined;
    let t;
    const on = () => { clearTimeout(t); t = setTimeout(load, 1200); };
    socket.on('chat_conversation_updated', on);
    socket.on('chat_message_reaction', on);
    return () => { clearTimeout(t); socket.off('chat_conversation_updated', on); socket.off('chat_message_reaction', on); };
  }, [socket, load]);
  // Opening this page counts as seeing everything up to now (clears the rail badge)
  useEffect(() => {
    if (!items) return;
    try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('gbt_activity_unread', { detail: 0 }));
  }, [items]);

  const isNew = (it) => it.unread || new Date(it.date).getTime() > seenAt.current;
  const shown = useMemo(() => (items || []).filter((it) => allowed(it) && (filter === 'all' || it.kind === filter) && (!unreadOnly || isNew(it))), [items, filter, unreadOnly, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => (items || []).filter(allowed).reduce((acc, it) => ({ ...acc, [it.kind]: (acc[it.kind] || 0) + 1 }), {}), [items, allowed]);
  const convName = (id, fallback) => {
    const c = chat?.conversations.find((x) => String(x.id) === String(id));
    const t = c ? (c.display_title || c.title || c.other_user?.name) : fallback;
    if (!t) return 'a chat';
    return c?.type === 'direct' ? 'direct message' : `#${String(t).replace(/^[^\p{L}\p{N}]+/u, '')}`;
  };

  return (
    <div className="max-w-3xl w-full mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <h1 className="text-[28px] font-black text-slate-900 dark:text-white flex-1">Activity</h1>
        <label className="flex items-center gap-2 text-[15px] text-slate-700 dark:text-slate-300 cursor-pointer select-none">
          <span>Unread only</span>
          <button type="button" role="switch" aria-checked={unreadOnly} onClick={() => setUnreadOnly((v) => !v)}
            className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer ${unreadOnly ? 'bg-ok-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
            <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${unreadOnly ? 'left-[18px]' : 'left-0.5'}`} />
          </button>
        </label>
        <button type="button" onClick={() => { setItems(null); load(); }} aria-label="Refresh" title="Refresh"
          className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-600 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
          <RefreshCw size={16} />
        </button>
      </div>

      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-700 mb-2 overflow-x-auto" role="tablist" aria-label="Kinds of activity">
        {[['all', 'All'], ...Object.entries(KINDS).filter(([k]) => allowed({ kind: k })).map(([k, v]) => [k, v.label])].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
            className={`shrink-0 px-3 h-10 text-[15px] border-b-2 -mb-px cursor-pointer ${filter === k ? 'border-brand-700 dark:border-brand-300 font-bold text-slate-900 dark:text-white' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
            {l}{k !== 'all' && counts[k] ? <span className="ml-1.5 text-xs text-slate-500">{counts[k]}</span> : null}
          </button>
        ))}
      </div>

      {items === null && <p className="flex items-center justify-center gap-2 py-16 text-slate-500"><Loader2 size={18} className="animate-spin" /> Loading activity…</p>}
      {error && <p className="py-4 text-red-600 dark:text-red-400">{error}</p>}
      {items && shown.length === 0 && !error && (
        <div className="py-16 text-center">
          <span className="mx-auto w-14 h-14 rounded-2xl bg-brand-50 dark:bg-brand-950 flex items-center justify-center"><Bell size={26} className="text-brand-700 dark:text-brand-300" aria-hidden="true" /></span>
          <p className="mt-4 text-[17px] font-black text-slate-900 dark:text-white">{unreadOnly ? 'You’re all caught up' : 'Nothing here yet'}</p>
          <p className="mt-1 text-[15px] text-slate-500">Mentions, thread replies, reactions to your messages and missed calls show up here.</p>
        </div>
      )}

      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {shown.map((it) => {
          const K = KINDS[it.kind] || KINDS.mention;
          const who = it.kind === 'reaction' ? it.actor_name : it.sender_name;
          const fresh = isNew(it);
          return (
            <li key={`${it.kind}-${it.message_id}-${it.emoji || ''}-${it.date}`}>
              <button type="button" onClick={() => chat?.open(it.conversation_id)}
                className={`w-full flex gap-3 px-3 py-3 rounded-lg text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.04] ${fresh ? 'bg-[#0891b2]/[0.06]' : ''}`}>
                <span className="relative shrink-0">
                  <Avatar name={who || '?'} size="md" square />
                  <span className={`absolute -right-1.5 -bottom-1.5 w-6 h-6 rounded-full border-2 border-white dark:border-[#16151c] flex items-center justify-center ${it.kind === 'missed_call' ? 'bg-red-600' : it.kind === 'reaction' ? 'bg-amber-500' : 'bg-brand-700'} text-white`}>
                    {it.kind === 'reaction' ? <span className="text-[12px] leading-none">{it.emoji}</span> : <K.icon size={12} aria-hidden="true" />}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="flex-1 min-w-0 text-[13px] text-slate-500 truncate">
                      {K.label.replace(/s$/, '')} in <span className="font-bold text-slate-700 dark:text-slate-300">{convName(it.conversation_id, it.conversation_title)}</span>
                    </span>
                    <span className="text-xs text-slate-500 shrink-0">{listTime(it.date)}</span>
                    {fresh && <span className="w-2 h-2 rounded-full bg-[#0891b2] shrink-0" aria-label="new" />}
                  </span>
                  <span className="block text-[15px] text-slate-900 dark:text-slate-100">
                    <span className="font-black">{who}</span> {it.kind === 'missed_call' ? `tried to ${it.call_kind === 'video' ? 'video' : ''} call you`.replace('  ', ' ') : K.verb}
                  </span>
                  {it.text && <span className="block mt-0.5 text-[15px] text-slate-600 dark:text-slate-400 line-clamp-2 break-words">{it.text}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
