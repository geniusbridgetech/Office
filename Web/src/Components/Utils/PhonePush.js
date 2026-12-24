import { registerPlugin } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';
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
          // chat2: this app shows chat notifications itself, with the picture and a Reply box;
          // call: it rings full screen with Answer / Decline when a call comes in while it is closed
          api('savePushToken', { token: value, platform, caps: 'chat2,call' }).catch(() => {});
        }));
        // iPhone: calls ring full screen (Apple's call screen) through a separate VoIP token
        if (platform === 'ios') {
          const Voip = registerPlugin('VoipCalls');
          const saveVoip = (token) => { if (token) api('savePushToken', { token, platform: 'voip', caps: 'call' }).catch(() => {}); };
          subs.push(await Voip.addListener('token', ({ token }) => saveVoip(token)));
          Voip.token().then((r) => saveVoip(r?.token)).catch(() => {});
        }
        subs.push(await PushNotifications.addListener('registrationError', (e) => console.warn('push registration failed', e?.error)));
        subs.push(await PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
          const data = a?.notification?.data || {};
          if (data.call_id) {
            // a call notification: the call screen opens itself (CallProvider asks the server who is ringing);
            // Answer goes straight into the call
            const answer = a.actionId === 'GBT_ANSWER' || data.answer === '1';
            try { sessionStorage.setItem('gbtCallFromPush', JSON.stringify({ id: data.call_id, answer, at: Date.now() })); } catch { /* ignore */ }
            window.dispatchEvent(new Event('gbt-call-check'));
            return;
          }
          openRoute(data.route);
        }));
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
  return phonePlatform() === 'android' ? <BatteryAsk /> : null;
}

/**
 * Android: battery saver puts the app to sleep, and then calls and messages do not come while the screen is off.
 * Asks (at most every 3 days, until allowed) to let GBT Office run in the background.
 */
const BATTERY_KEY = 'batteryAskAt';
function BatteryAsk() {
  const [show, setShow] = useState(false);
  const [need, setNeed] = useState('battery'); // what is still off: 'battery' or 'fullScreen'
  useEffect(() => {
    const plugin = registerPlugin('GbtImage');
    const check = () => plugin.batteryFree().then((r) => {
      if (r?.free) { setShow(false); return; }
      setNeed(r?.battery === false ? 'battery' : 'fullScreen');
      const at = Number(localStorage.getItem(BATTERY_KEY) || 0);
      setShow(Date.now() - at > 3 * 86400000);
    }).catch(() => {});
    const t = setTimeout(check, 4000); // after the sign-in and notification questions
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis); // came back from Android's settings
    // Android's Allow box does not hide the page: look again when the app gets focus back, and after Allow is tapped
    window.addEventListener('focus', check);
    window.addEventListener('gbt-battery-check', check);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', check); window.removeEventListener('gbt-battery-check', check); };
  }, []);
  if (!show) return null;
  const later = () => { localStorage.setItem(BATTERY_KEY, String(Date.now())); setShow(false); };
  const allow = () => {
    registerPlugin('GbtImage').askBatteryFree({ what: need }).catch(() => {});
    [2000, 5000, 10000, 20000].forEach((ms) => setTimeout(() => window.dispatchEvent(new Event('gbt-battery-check')), ms));
  };
  return (
    <div role="dialog" aria-labelledby="battery-ask-title" className="fixed z-[70] left-3 right-3 rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700 p-4"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)' }}>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0"><BellRing size={20} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p id="battery-ask-title" className="text-[15px] font-black text-slate-900 dark:text-white">Get calls and messages when your phone sleeps</p>
          <p className="mt-1 text-[13px] leading-snug text-slate-600 dark:text-slate-300">{need === 'battery'
            ? 'Battery saver stops GBT Office in the background. Tap Allow, then choose Allow in the box Android shows.'
            : 'Calls ring full screen on a locked phone only when this is on. Tap Allow, then turn on the switch for GBT Office.'}</p>
        </div>
        <button type="button" onClick={later} className="p-1.5 -m-1 rounded-lg text-slate-400 cursor-pointer" aria-label="Close"><X size={18} /></button>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={later} className="flex-1 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[14px] font-bold whitespace-nowrap cursor-pointer">Later</button>
        <button type="button" onClick={allow} className="flex-1 h-11 rounded-xl bg-brand-600 text-white text-[14px] font-black whitespace-nowrap cursor-pointer">Allow</button>
      </div>
    </div>
  );
}
