import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';

// Register Android System Notification Channel
export async function setupNotificationChannel() {
    if (Capacitor.isNativePlatform()) {
        try {
            await LocalNotifications.createChannel({
                id: 'default',
                name: 'Trading Notifications',
                description: 'Realtime order executions and market alerts',
                importance: 5,
                visibility: 1,
                vibration: true,
            });
        } catch (e) {
            console.warn("Notification channel creation error:", e);
        }
    }
}

// Request System Notification Permissions
export async function requestNotificationPermission() {
    try {
        if (Capacitor.isNativePlatform()) {
            const status = await LocalNotifications.checkPermissions();
            if (status.display !== 'granted') {
                await LocalNotifications.requestPermissions();
            }
        } else if ("Notification" in window && Notification.permission === "default") {
            await Notification.requestPermission();
        }
    } catch (e) {
        console.warn("Request notification permission error:", e);
    }
}

/**
 * Display system notification (Capacitor Native, Electron IPC & Web fallback)
 * Matches Notifee / Firebase notification parameter structure
 * 
 * @param {Object} remoteMessage - { notification: { title, body }, data: {} }
 */
export async function onDisplayNotification(remoteMessage) {
    const title = remoteMessage?.notification?.title || remoteMessage?.title || 'SaudaPro Notification';
    const body = remoteMessage?.notification?.body || remoteMessage?.body || '';

    try {
        await setupNotificationChannel();

        if (Capacitor.isNativePlatform()) {
            await LocalNotifications.schedule({
                notifications: [
                    {
                        title,
                        body,
                        id: Math.floor(Math.random() * 1000000),
                        schedule: { at: new Date(Date.now() + 100) },
                        extra: remoteMessage?.data || null
                    }
                ]
            });
        } else if (window.electronAPI && typeof window.electronAPI.showNotification === 'function') {
            window.electronAPI.showNotification({ title, body });
        } else if ("Notification" in window && Notification.permission === "granted") {
            new Notification(title, {
                body,
                icon: '/icon.png',
                data: remoteMessage?.data || null
            });
        }
    } catch (e) {
        console.warn("Display notification error:", e);
    }
}
