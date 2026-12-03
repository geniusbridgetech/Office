import React, { useEffect, useContext, useState, useCallback, useRef } from 'react';
import SocketContext from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import { X, Bell, BellRing } from 'lucide-react';
import { onDisplayNotification } from '../NotificationService/NotificationService';
import { playSound } from '../../Sound/SoundManager';
import { api } from '../../Screen/Office/officeCommon';

// Urgent alerts (a request waiting on an Admin or Manager): pop every few seconds at first, then now and then, until seen
const FAST_EVERY = 3000, FAST_FOR = 2 * 60 * 1000, SLOW_EVERY = 30000;
const isUrgent = (d) => d?.type === 'urgent';
const openRoute = (route) => { if (route) window.dispatchEvent(new CustomEvent('gbt_notification_open', { detail: route })); };

export default function GlobalSocketListeners() {
    const socket = useContext(SocketContext);
    const { themeName } = useTheme();
    const [activeAlert, setActiveAlert] = useState(null);
    const [urgent, setUrgent] = useState([]); // urgent alerts not yet seen, newest first
    const startedAt = useRef(0);

    const userType = Number(localStorage.getItem("userType") || 0);
    const userId = localStorage.getItem("id");
    const username = localStorage.getItem("username");

    // Auto-dismiss the normal popup after 6 seconds (urgent ones stay)
    useEffect(() => {
        if (!activeAlert) return;
        const timer = setTimeout(() => setActiveAlert(null), 6000);
        return () => clearTimeout(timer);
    }, [activeAlert]);

    // The alarm: repeat the pop and keep the app window flashing while anything urgent is unseen
    const ringing = urgent.length > 0;
    useEffect(() => {
        if (!ringing) { window.electronAPI?.requestAttention?.(false); return undefined; }
        startedAt.current = Date.now();
        const ring = () => {
            playSound('notify', { force: true, volume: 1 });
            window.electronAPI?.requestAttention?.(true);
        };
        ring();
        let t;
        const next = () => {
            const fast = Date.now() - startedAt.current < FAST_FOR;
            t = setTimeout(() => { ring(); next(); }, fast ? FAST_EVERY : SLOW_EVERY);
        };
        next();
        return () => clearTimeout(t);
    }, [ringing]);

    /** Seen: stop the alarm and mark them read (the bell updates). Optionally open the page. */
    const acknowledge = useCallback((open) => {
        setUrgent((list) => {
            const ids = list.map((x) => x.id).filter(Boolean);
            if (ids.length) api('markNotificationsRead', { ids }).catch(() => null);
            if (open && list[0]?.link) openRoute(list[0].link);
            return [];
        });
    }, []);

    // Early-end requests: once nobody is waiting any more (someone allowed, declined, or it was cancelled), stop ringing
    const recheckEarlyEnd = useCallback(async () => {
        const r = await api('getEarlyEndRequests', { status: 'PENDING' }).catch(() => null);
        if (r?.error !== 'False') return;
        const pending = Array.isArray(r.data) ? r.data.length : 0;
        if (!pending) setUrgent((list) => list.filter((x) => x.kind !== 'early_end'));
    }, []);

    // Back online or just opened: anything urgent from the last 12 hours that is still unread and still waiting rings again
    const catchUp = useCallback(async () => {
        if (![1, 3].includes(userType)) return;
        const r = await api('getMyNotifications', { limit: 30 }).catch(() => null);
        const cutoff = Date.now() - 12 * 3600 * 1000;
        const missed = (r?.data?.items || []).filter((n) => isUrgent(n) && !n.is_read && new Date(n.created_at).getTime() > cutoff);
        if (!missed.length) return;
        const p = await api('getEarlyEndRequests', { status: 'PENDING' }).catch(() => null);
        if (p?.error === 'False' && !(p.data || []).length) return; // already decided
        setUrgent((list) => [...list, ...missed.filter((m) => !list.some((x) => x.id === m.id))]);
    }, [userType]);

    useEffect(() => { catchUp(); }, [catchUp]);

    // --- Core Socket Listener for Office Notifications ---
    useEffect(() => {
        if (!socket) return;

        const handleOfficeNotification = (data) => {
            if (!data) return;

            // Target check: if targeted to specific user and doesn't match
            if (data.targetUserId && String(data.targetUserId) !== String(userId)) {
                return;
            }
            if (data.targetUserType && Number(data.targetUserType) !== userType) {
                return;
            }

            const alertTitle = data.title || "Office Announcement";
            const alertBody = data.message || data.body || "You have a new update.";
            const urgentOne = isUrgent(data);

            if (urgentOne) {
                // the alarm effect plays the sound
                setUrgent((list) => [{ ...data, title: alertTitle, message: alertBody }, ...list.filter((x) => !data.id || x.id !== data.id)]);
            } else {
                try {
                    playSound('notify');
                } catch (e) {}
                setActiveAlert({
                    title: alertTitle,
                    body: alertBody,
                    type: data.type || "info",
                    sender: data.sender || "System",
                    link: data.link,
                    timestamp: new Date().toLocaleTimeString()
                });
            }

            // Native notification if available (urgent: stays until clicked)
            onDisplayNotification({
                notification: {
                    title: alertTitle,
                    body: alertBody
                },
                data
            }, { urgent: urgentOne, route: data.link });
        };

        const onEarlyEnd = (d) => { if (d?.status && d.status !== 'PENDING') recheckEarlyEnd(); };
        // read on another window or device: stop ringing here too
        const onRead = (d) => {
            if (d?.cleared || !(d?.ids || []).length) setUrgent([]);
            else setUrgent((list) => list.filter((x) => !d.ids.includes(x.id)));
        };

        socket.on("office_notification", handleOfficeNotification);
        socket.on("system_announcement", handleOfficeNotification);
        socket.on("early_end_changed", onEarlyEnd);
        socket.on("notifications_read", onRead);
        socket.on("connect", catchUp);
        if (username) {
            socket.on(`user_notify_${username}`, handleOfficeNotification);
        }

        return () => {
            socket.off("office_notification", handleOfficeNotification);
            socket.off("system_announcement", handleOfficeNotification);
            socket.off("early_end_changed", onEarlyEnd);
            socket.off("notifications_read", onRead);
            socket.off("connect", catchUp);
            if (username) {
                socket.off(`user_notify_${username}`, handleOfficeNotification);
            }
        };
    }, [socket, userType, userId, username, recheckEarlyEnd, catchUp]);

    const isAppDark = themeName === 'dark';

    return (
        <>
            {ringing && (
                <div className="fixed inset-x-0 top-3 z-[100000] flex justify-center px-3 pointer-events-none">
                    <div role="alertdialog" aria-live="assertive" aria-label="Urgent alert"
                        className="pointer-events-auto w-full max-w-md rounded-2xl border-2 border-rose-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xl shadow-rose-500/30 overflow-hidden animate-fade-in">
                        <div className="h-1.5 w-full bg-rose-500 motion-safe:animate-pulse" />
                        <div className="p-4 flex gap-3">
                            <span className="w-11 h-11 shrink-0 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-600 flex items-center justify-center">
                                <BellRing size={22} className="motion-safe:animate-bell-ring" />
                            </span>
                            <div className="flex-1 min-w-0">
                                <p className="text-[11px] font-black uppercase tracking-wider text-rose-600">Needs your answer</p>
                                <p className="text-[15px] font-bold leading-snug">{urgent[0].title}</p>
                                <p className="text-[13px] text-slate-700 dark:text-slate-300 break-words">{urgent[0].message}</p>
                                {urgent.length > 1 && <p className="mt-1 text-[12px] font-semibold text-rose-600">+{urgent.length - 1} more waiting</p>}
                                <div className="mt-3 flex gap-2">
                                    <button type="button" onClick={() => acknowledge(true)}
                                        className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[13px] font-bold cursor-pointer">Open</button>
                                    <button type="button" onClick={() => acknowledge(false)}
                                        className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-[13px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">Got it</button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {activeAlert && (
                <div className="fixed top-4 right-4 z-[99999] max-w-sm w-full animate-fade-in pointer-events-auto select-none">
                    <div className={`relative overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-2xl transition-all duration-300 ${
                        isAppDark
                            ? 'bg-[#0f172a]/95 border-slate-700/80 text-white '
                            : 'bg-white border-slate-200 text-slate-900 shadow-xl'
                    }`}>
                        {/* Top Accent Gradient Line */}
                        <div className="h-1.5 w-full bg-blue-500 " />

                        <div className={`p-3.5 space-y-2 ${activeAlert.link ? 'cursor-pointer' : ''}`}
                            onClick={() => { if (activeAlert.link) { openRoute(activeAlert.link); setActiveAlert(null); } }}>
                            <div className="flex items-center justify-between gap-2 border-b border-slate-700/20 pb-2">
                                <div className="flex items-center gap-2">
                                    <span className="p-1 rounded-lg bg-blue-500/10 text-blue-400">
                                        <Bell size={14} />
                                    </span>
                                    <span className="text-xs font-bold uppercase tracking-wider text-blue-500">
                                        {activeAlert.title}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-mono text-slate-400 opacity-80">
                                        {activeAlert.timestamp}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); setActiveAlert(null); }}
                                        className="p-1 rounded-lg hover:bg-slate-500/20 text-slate-400 hover:text-white transition-colors cursor-pointer"
                                        aria-label="Close notification"
                                    >
                                        <X size={14} />
                                    </button>
                                </div>
                            </div>

                            <div className="text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                                {activeAlert.body}
                            </div>

                            {activeAlert.sender && (
                                <div className="text-[10px] font-semibold text-slate-400 pt-1 flex items-center gap-1">
                                    <span>From:</span>
                                    <span className="font-bold text-slate-500 dark:text-slate-400">{activeAlert.sender}</span>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
