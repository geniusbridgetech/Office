import React, { useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, X } from 'lucide-react';
import SocketContext from '../context/SocketContext';
import { onDisplayNotification, requestNotificationPermission } from './NotificationService/NotificationService';
import { rememberThreadBox } from '../Screen/Office/Mail/mailAs';

/**
 * New mail, on every screen: a card in the corner of the app (press it to open the mail) and a notification
 * from the computer itself (Windows / Mac desktop app, or the browser when it is allowed).
 * Mail that came to a company address given to me (info@…) says which address it came to.
 */
export default function MailAlerts() {
  const socket = useContext(SocketContext);
  const navigate = useNavigate();
  const [cards, setCards] = useState([]);
  const timers = useRef({});
  const seen = useRef(new Map());

  useEffect(() => { requestNotificationPermission(); }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const drop = (id) => { clearTimeout(timers.current[id]); delete timers.current[id]; setCards((c) => c.filter((x) => x.id !== id)); };
    const onNew = (p) => {
      if (!p?.thread_key) return;
      // the same mail can reach me twice (my own address and a company address): one alert per mailbox
      const key = `${p.thread_key}|${p.mailbox || ''}`;
      const now = Date.now();
      if (now - (seen.current.get(key) || 0) < 3000) return;
      seen.current.set(key, now);
      rememberThreadBox(p.thread_key, p.shared ? p.mailbox : '');
      const from = p.from_name || 'Someone';
      const subject = p.subject || '(no subject)';
      const route = `/Mail/inbox/${p.thread_key}`;
      const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
      setCards((c) => [{ id, from, subject, route, mailbox: p.shared ? p.mailbox : '' }, ...c].slice(0, 4));
      timers.current[id] = setTimeout(() => drop(id), 9000);
      onDisplayNotification(
        { notification: { title: p.shared ? `New email to ${p.mailbox}` : `New email from ${from}`, body: p.shared ? `${from}: ${subject}` : subject } },
        { route },
      );
    };
    socket.on('mail_new', onNew);
    const all = timers.current;
    return () => { socket.off('mail_new', onNew); Object.values(all).forEach(clearTimeout); };
  }, [socket]);

  const close = (id) => { clearTimeout(timers.current[id]); delete timers.current[id]; setCards((c) => c.filter((x) => x.id !== id)); };
  if (!cards.length) return null;
  return (
    <div className="fixed z-[2000] right-3 sm:right-5 bottom-20 lg:bottom-5 w-[min(360px,calc(100vw-24px))] space-y-2" aria-live="polite">
      {cards.map((c) => (
        <div key={c.id} role="status" className="flex items-stretch rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
          <button type="button" onClick={() => { close(c.id); navigate(c.route); }} className="flex-1 min-w-0 flex items-center gap-3 p-3 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
            <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-brand-800 to-brand-plum text-white flex items-center justify-center shrink-0"><Mail size={20} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-[12px] font-black uppercase tracking-wide text-brand-800 dark:text-brand-200 truncate">{c.mailbox ? `New email to ${c.mailbox}` : 'New email'}</span>
              <span className="block text-[14.5px] font-black text-slate-900 dark:text-white truncate">{c.from}</span>
              <span className="block text-[13px] text-slate-600 dark:text-slate-300 truncate">{c.subject}</span>
            </span>
          </button>
          <button type="button" onClick={() => close(c.id)} aria-label="Close" className="w-10 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer shrink-0"><X size={17} /></button>
        </div>
      ))}
    </div>
  );
}
