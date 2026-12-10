import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import appConfig from '../config/appConfig';
import { api } from '../Screen/Office/officeCommon';

/**
 * Phone app push notifications (iPhone and Android): asks once to allow notifications, sends this phone's device token to the
 * server, and opens the chat when a notification is tapped. The server pushes new chat messages through Apple
 * (iPhone) or Google (Android),
 * so they show even when the app is closed.
 */
const TOKEN_KEY = 'pushToken';
const phonePlatform = () => { try { return Capacitor.isNativePlatform() ? Capacitor.getPlatform() : ''; } catch { return ''; } };
const isPhone = () => ['ios', 'android'].includes(phonePlatform());

/** Sign-out: stop this phone getting the person's notifications. Call BEFORE localStorage is cleared. */
export function forgetPhonePush() {
  if (!isPhone()) return;
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  const headers = {
    token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '',
    EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json', accept: 'application/json',
  };
  try {
    fetch(`${appConfig.API_BASE_URL}/removePushToken`, { method: 'POST', headers, body: JSON.stringify({ data: { token } }), keepalive: true }).catch(() => {});
  } catch { /* offline */ }
}

export default function PhonePush() {
  const navigate = useNavigate();
  // set up once: `navigate` is a new function on every page change, and re-registering each time is wasted work
  const navRef = useRef(navigate);
  navRef.current = navigate;
  useEffect(() => {
    if (!isPhone()) return undefined;
    const platform = phonePlatform();
    let cancelled = false;
    const subs = [];
    const openRoute = (route) => {
      const id = parseInt(/[?&]c=(\d+)/.exec(String(route || ''))?.[1] || '', 10);
      if (id) navRef.current('/GBTConnect', { state: { openChat: id } });
    };
    (async () => {
      try {
        subs.push(await PushNotifications.addListener('registration', ({ value }) => {
          if (!value) return;
          try { localStorage.setItem(TOKEN_KEY, value); } catch { /* ignore */ }
          api('savePushToken', { token: value, platform }).catch(() => {});
        }));
        subs.push(await PushNotifications.addListener('registrationError', (e) => console.warn('push registration failed', e?.error)));
        subs.push(await PushNotifications.addListener('pushNotificationActionPerformed', (a) => openRoute(a?.notification?.data?.route)));
        if (cancelled) return;
        // Android: the sound and pop-up level of each kind (the server sends chat to "messages", the rest to "alerts")
        if (platform === 'android') {
          // chat plays GBT's own chime (res/raw/gbt_chime.wav). A channel's sound cannot change once made, hence a new id.
          await PushNotifications.createChannel({ id: 'gbt_messages', name: 'Messages', description: 'New chat messages', importance: 5, visibility: 1, sound: 'gbt_chime', vibration: true }).catch(() => {});
          await PushNotifications.deleteChannel({ id: 'messages' }).catch(() => {});
          await PushNotifications.createChannel({ id: 'alerts', name: 'Alerts', description: 'Office notifications and calls', importance: 5, visibility: 1, sound: 'default', vibration: true }).catch(() => {});
        }
        let perm = await PushNotifications.checkPermissions();
        if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
        if (perm.receive === 'granted' && !cancelled) await PushNotifications.register();
      } catch (e) {
        console.warn('push setup failed', e);
      }
    })();
    return () => { cancelled = true; subs.forEach((s) => { try { s.remove(); } catch { /* ignore */ } }); };
  }, []);
  return null;
}
