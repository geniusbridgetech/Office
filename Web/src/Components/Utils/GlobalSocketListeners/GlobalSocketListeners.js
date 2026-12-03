import React, { useEffect, useContext, useState } from 'react';
import SocketContext from '../../context/SocketContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { X, Bell, Info, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { onDisplayNotification } from '../NotificationService/NotificationService';
import { playSound } from '../../Sound/SoundManager';

export default function GlobalSocketListeners() {
    const socket = useContext(SocketContext);
    const { themeName } = useTheme();
    const toast = useToast();
    const [activeAlert, setActiveAlert] = useState(null);

    const userType = Number(localStorage.getItem("userType") || 0);
    const userId = localStorage.getItem("id");
    const username = localStorage.getItem("username");

    // Auto-dismiss alert after 6 seconds
    useEffect(() => {
        if (!activeAlert) return;
        const timer = setTimeout(() => setActiveAlert(null), 6000);
        return () => clearTimeout(timer);
    }, [activeAlert]);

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
            const alertType = data.type || "info";

            try {
                // pop — requests waiting on you (ending the day early) sound even while alerts are snoozed
                playSound('notify', { bypassQuiet: data.kind === 'early_end' });
            } catch (e) {}

            setActiveAlert({
                title: alertTitle,
                body: alertBody,
                type: alertType,
                sender: data.sender || "System",
                timestamp: new Date().toLocaleTimeString()
            });

            // Native notification if available
            onDisplayNotification({
                notification: {
                    title: alertTitle,
                    body: alertBody
                },
                data
            });
        };

        socket.on("office_notification", handleOfficeNotification);
        socket.on("system_announcement", handleOfficeNotification);
        if (username) {
            socket.on(`user_notify_${username}`, handleOfficeNotification);
        }

        return () => {
            socket.off("office_notification", handleOfficeNotification);
            socket.off("system_announcement", handleOfficeNotification);
            if (username) {
                socket.off(`user_notify_${username}`, handleOfficeNotification);
            }
        };
    }, [socket, userType, userId, username]);

    if (!activeAlert) return null;

    const { title, body, type, sender, timestamp } = activeAlert;
    const isAppDark = themeName === 'dark';

    return (
        <div className="fixed top-4 right-4 z-[99999] max-w-sm w-full animate-fade-in pointer-events-auto select-none">
            <div className={`relative overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-2xl transition-all duration-300 ${
                isAppDark
                    ? 'bg-[#0f172a]/95 border-slate-700/80 text-white '
                    : 'bg-white border-slate-200 text-slate-900 shadow-xl'
            }`}>
                {/* Top Accent Gradient Line */}
                <div className="h-1.5 w-full bg-blue-500 " />

                <div className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-700/20 pb-2">
                        <div className="flex items-center gap-2">
                            <span className="p-1 rounded-lg bg-blue-500/10 text-blue-400">
                                <Bell size={14} />
                            </span>
                            <span className="text-xs font-bold uppercase tracking-wider text-blue-500">
                                {title}
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] font-mono text-slate-400 opacity-80">
                                {timestamp}
                            </span>
                            <button
                                type="button"
                                onClick={() => setActiveAlert(null)}
                                className="p-1 rounded-lg hover:bg-slate-500/20 text-slate-400 hover:text-white transition-colors cursor-pointer"
                                aria-label="Close notification"
                            >
                                <X size={14} />
                            </button>
                        </div>
                    </div>

                    <div className="text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                        {body}
                    </div>

                    {sender && (
                        <div className="text-[10px] font-semibold text-slate-400 pt-1 flex items-center gap-1">
                            <span>From:</span>
                            <span className="font-bold text-slate-500 dark:text-slate-400">{sender}</span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}