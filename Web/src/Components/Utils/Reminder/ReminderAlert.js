import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlarmClock, Check, Clock } from 'lucide-react';
import { api } from '../../Screen/Office/officeCommon';
import { loopSound } from '../../Sound/SoundManager';
import { getCurrentUserType } from '../roles';
import { speak, stopSpeaking, getVoicePrefs } from '../../Screen/Voice/speech';

/**
 * A reminder the person gave GBT Bot ("remind me at 5 to call Sahil") fills the whole screen when its time comes,
 * rings and is read out, and stays until it is marked Done or snoozed. Reminders that fell due while the app was
 * closed show as soon as it opens. The desktop app also bounces its icon and shows a notification that stays.
 */
const SNOOZE = [[10, '10 min'], [30, '30 min'], [60, '1 hour']];
const timeOf = (s) => {
  const d = new Date(String(s || '').replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

export default function ReminderAlert() {
  const [due, setDue] = useState([]);
  const [busy, setBusy] = useState(false);
  const next = useRef(null);
  const staff = [1, 2, 3, 4].includes(getCurrentUserType());

  const check = useCallback(async () => {
    const r = await api('getBotReminders', { claim: true }).catch(() => null);
    if (r?.error !== 'False') return;
    const fresh = r.data.due_now || [];
    if (fresh.length) {
      setDue((l) => [...l, ...fresh.filter((f) => !l.some((x) => x.id === f.id))]);
      const e = window.electronAPI;
      fresh.forEach((t) => {
        try {
          if (e?.showNotification) e.showNotification({ title: '⏰ Reminder', body: t.text, urgent: true, route: '/Dashboard' });
          else if (window.Notification?.permission === 'granted') new window.Notification('⏰ Reminder', { body: t.text, requireInteraction: true });
        } catch { /* no notification */ }
      });
      try { e?.requestAttention?.(true); } catch { /* not the desktop app */ }
      window.dispatchEvent(new Event('gbt-reminders'));
    }
    // look again exactly when the next one is due (and every 30 seconds anyway)
    clearTimeout(next.current);
    const soon = (r.data.reminders || []).map((t) => new Date(String(t.due_at || '').replace(' ', 'T')).getTime()).filter((ms) => ms > Date.now()).sort((a, b) => a - b)[0];
    if (soon && soon - Date.now() < 30 * 60000) next.current = setTimeout(check, soon - Date.now() + 1500);
  }, []);

  useEffect(() => {
    if (!staff) return undefined;
    const first = setTimeout(check, 3000);
    const timer = setInterval(check, 30000);
    window.addEventListener('focus', check);
    window.addEventListener('gbt-reminder-check', check);
    return () => { clearTimeout(first); clearInterval(timer); clearTimeout(next.current); window.removeEventListener('focus', check); window.removeEventListener('gbt-reminder-check', check); };
  }, [staff, check]);

  const item = due[0];
  // ring until it is handled (up to 2 minutes), and read it out once
  useEffect(() => {
    if (!item) return undefined;
    let stopRing = null;
    try { stopRing = loopSound('notify', { force: true }); } catch { /* no sound */ }
    const quiet = setTimeout(() => stopRing?.(), 120000);
    const hi = getVoicePrefs().lang === 'hi-IN';
    const say = setTimeout(() => { if (getVoicePrefs().speak !== false) speak(hi ? `रिमाइंडर. ${item.text}` : `Reminder. ${item.text}`); }, 900);
    return () => { clearTimeout(quiet); clearTimeout(say); stopRing?.(); stopSpeaking(); };
  }, [item]);

  if (!item) return null;
  const finish = async (call, data) => {
    setBusy(true);
    await api(call, data).catch(() => null);
    setBusy(false);
    setDue((l) => l.filter((x) => x.id !== item.id));
    try { window.electronAPI?.requestAttention?.(false); } catch { /* not the desktop app */ }
    window.dispatchEvent(new Event('gbt-reminders'));
  };
  return (
    <div className="fixed inset-0 z-[96] flex items-center justify-center p-5 bg-[#1d1447]/90 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-label={`Reminder: ${item.text}`}>
      <div className="w-full max-w-[440px] rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white p-6 sm:p-7 text-center shadow-2xl">
        <span className="relative mx-auto w-24 h-24 flex items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-[#f4c145] opacity-30 motion-safe:animate-ping" aria-hidden="true" />
          <span className="relative w-24 h-24 rounded-full bg-[#f4c145] text-[#3b2a00] flex items-center justify-center"><AlarmClock size={44} /></span>
        </span>
        <p className="mt-5 text-[14px] font-bold uppercase tracking-wide text-white/65">Reminder{item.due_at ? ` · ${timeOf(item.due_at)}` : ''}</p>
        <p className="mt-2 text-[26px] sm:text-[30px] font-black leading-tight break-words">{item.text}</p>
        {due.length > 1 && <p className="mt-2 text-[13.5px] text-white/65">{due.length - 1} more {due.length === 2 ? 'reminder is' : 'reminders are'} waiting</p>}
        <button type="button" autoFocus disabled={busy} onClick={() => finish('doneBotReminder', { id: item.id })}
          className="mt-6 w-full h-13 py-3.5 rounded-xl bg-white text-brand-800 text-[17px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60">
          <Check size={20} /> Done
        </button>
        <p className="mt-4 text-[13px] font-bold text-white/65 inline-flex items-center gap-1.5"><Clock size={14} /> Remind me again in</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {SNOOZE.map(([m, label]) => (
            <button key={m} type="button" disabled={busy} onClick={() => finish('snoozeBotReminder', { id: item.id, minutes: m })}
              className="h-11 rounded-xl bg-white/10 hover:bg-white/20 text-[15px] font-black whitespace-nowrap cursor-pointer disabled:opacity-60">{label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
