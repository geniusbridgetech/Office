import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, Hourglass, UserPlus, FileText, Megaphone, Info, LifeBuoy, ShieldCheck } from 'lucide-react';
import { api } from '../../Screen/Office/officeCommon';
import SocketContext from '../../context/SocketContext';

const KIND_ICON = { early_end: Hourglass, candidate: UserPlus, document: FileText, announcement: Megaphone, ticket: LifeBuoy, bgc: ShieldCheck };

const ago = (iso) => {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/**
 * The bell in the top bar: every alert you got (early-end requests, assigned candidates, documents, announcements),
 * kept on the server so nothing is missed while you were away. The red count is what you haven't read.
 * The pop sound and the popup come from GlobalSocketListeners when an alert arrives.
 */
export default function NotificationBell({ className = 'w-8 h-8 rounded-md', size = 17 }) {
  const socket = useContext(SocketContext);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const box = useRef(null);

  const load = useCallback(async () => {
    const r = await api('getMyNotifications', { limit: 60 }).catch(() => null);
    if (r?.error === 'False' && r.data) {
      setItems(Array.isArray(r.data.items) ? r.data.items : []);
      setUnread(Number(r.data.unread) || 0);
    }
    setLoaded(true);
  }, []);

  useEffect(() => { load(); }, [load]);

  // A new alert: count it now, refresh the list; read elsewhere (another window or device): refresh
  useEffect(() => {
    if (!socket) return undefined;
    const onNew = (d) => {
      if (!d?.id) return; // only saved alerts belong in the bell
      setUnread((n) => n + 1);
      setItems((list) => [{ ...d, is_read: false }, ...list.filter((x) => x.id !== d.id)].slice(0, 60));
    };
    socket.on('office_notification', onNew);
    socket.on('notifications_read', load);
    socket.on('connect', load); // back online: catch up on what came while offline
    return () => {
      socket.off('office_notification', onNew);
      socket.off('notifications_read', load);
      socket.off('connect', load);
    };
  }, [socket, load]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const toggle = () => { setOpen((v) => !v); if (!open) load(); };

  const markAll = async () => {
    setItems((list) => list.map((x) => ({ ...x, is_read: true })));
    setUnread(0);
    await api('markNotificationsRead', {}).catch(() => null);
  };
  const clearAll = async () => {
    setItems([]); setUnread(0);
    await api('clearNotifications', {}).catch(() => null);
  };
  const openItem = async (n) => {
    if (!n.is_read) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      setUnread((c) => Math.max(0, c - 1));
      api('markNotificationsRead', { ids: [n.id] }).catch(() => null);
    }
    if (n.link) { setOpen(false); navigate(n.link); }
  };

  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  // something urgent (a request waiting on you) still unread: the bell shakes and the count pulses
  const urgentUnread = items.some((n) => n.type === 'urgent' && !n.is_read);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={toggle} aria-label={label} title="Notifications" aria-expanded={open} aria-haspopup="dialog"
        className={`relative flex items-center justify-center text-white/80 hover:bg-white/15 cursor-pointer ${className}`}>
        <Bell size={size} className={urgentUnread ? 'origin-top motion-safe:animate-bell-ring text-rose-300' : ''} />
        {unread > 0 && (
          <span className={`absolute -top-0.5 -right-0.5 ${urgentUnread ? 'motion-safe:animate-pulse' : ''} min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-4 text-center ring-2 ring-aub-side dark:ring-aub-darkSide`}>
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications"
          className="fixed left-3 right-3 top-16 lg:absolute lg:left-auto lg:right-0 lg:top-full lg:mt-2 lg:w-[380px] z-[70] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700">
            <h2 className="flex-1 text-[15px] font-bold">Notifications</h2>
            {unread > 0 && (
              <button type="button" onClick={markAll} className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[12px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <CheckCheck size={14} /> Mark all read
              </button>
            )}
            {items.length > 0 && (
              <button type="button" onClick={clearAll} title="Clear all" aria-label="Clear all notifications"
                className="w-7 h-7 flex items-center justify-center rounded-md text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <Trash2 size={14} />
              </button>
            )}
          </div>

          <ul className="max-h-[min(460px,70vh)] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {!items.length && (
              <li className="px-4 py-10 text-center text-[13px] text-slate-500">
                <Bell size={22} className="mx-auto mb-2 opacity-40" />
                {loaded ? "You're all caught up." : 'Loading…'}
              </li>
            )}
            {items.map((n) => {
              const Icon = KIND_ICON[n.kind] || Info;
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => openItem(n)}
                    className={`w-full text-left flex gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer ${n.is_read ? '' : 'bg-blue-50/70 dark:bg-blue-950/30'}`}>
                    <span className={`mt-0.5 w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${n.type === 'error' ? 'bg-rose-100 text-rose-600 dark:bg-rose-900/40' : n.type === 'warning' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40' : 'bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300'}`}>
                      <Icon size={15} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className={`block text-[13px] leading-snug ${n.is_read ? 'font-medium' : 'font-bold'}`}>{n.title}</span>
                      {n.message && <span className="block text-[12.5px] text-slate-600 dark:text-slate-300 leading-snug break-words line-clamp-3">{n.message}</span>}
                      <span className="block mt-0.5 text-[11px] text-slate-400">{ago(n.created_at)}</span>
                    </span>
                    {!n.is_read && <span className="mt-2 w-2 h-2 shrink-0 rounded-full bg-blue-500" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
