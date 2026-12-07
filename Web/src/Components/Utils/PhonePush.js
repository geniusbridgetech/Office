import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import appConfig from '../config/appConfig';
import { api } from '../Screen/Office/officeCommon';

/**
 * Phone app push notifications (iPhone): asks once to allow notifications, sends this phone's device token to the
 * server, and opens the chat when a notification is tapped. The server pushes new chat messages through Apple,
 * so they show even when the app is closed.
 */
const TOKEN_KEY = 'pushToken';
const isIos = () => { try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'; } catch { return false; } };

/** Sign-out: stop this phone getting the person's notifications. Call BEFORE localStorage is cleared. */
export function forgetPhonePush() {
  if (!isIos()) return;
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
    if (!isIos()) return undefined;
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
          api('savePushToken', { token: value, platform: 'ios' }).catch(() => {});
        }));
        subs.push(await PushNotifications.addListener('registrationError', (e) => console.warn('push registration failed', e?.error)));
        subs.push(await PushNotifications.addListener('pushNotificationActionPerformed', (a) => openRoute(a?.notification?.data?.route)));
        if (cancelled) return;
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
