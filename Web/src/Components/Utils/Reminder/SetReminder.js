import React, { useEffect, useRef, useState } from 'react';
import { AlarmClockPlus, X, Check } from 'lucide-react';
import { api, Modal } from '../../Screen/Office/officeCommon';

/**
 * Top-bar button: set a reminder in two taps, no GBT Bot needed. "What" and "When" (quick picks or a date and time).
 * When the time comes, ReminderAlert fills the screen. Below the form: what is coming up, with × to remove.
 */
const pad = (n) => String(n).padStart(2, '0');
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeStr = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const later = (mins) => new Date(Date.now() + mins * 60000);
const tomorrowAt = (h) => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); return d; };
const QUICK = [['In 10 min', () => later(10)], ['In 30 min', () => later(30)], ['In 1 hour', () => later(60)], ['Tomorrow 10 AM', () => tomorrowAt(10)]];
const shown = (s) => {
  const d = new Date(String(s || '').replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '';
  const today = dateStr(new Date()) === dateStr(d);
  const tom = dateStr(tomorrowAt(0)) === dateStr(d);
  return `${today ? 'Today' : tom ? 'Tomorrow' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
};

function SetReminderModal({ onClose }) {
  const start = later(30);
  const [text, setText] = useState('');
  const [day, setDay] = useState(dateStr(start));
  const [time, setTime] = useState(timeStr(start));
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [list, setList] = useState(null);
  const textRef = useRef(null);
  const load = () => api('getBotReminders', {}).then((r) => setList(r?.error === 'False' ? r.data.reminders : [])).catch(() => setList([]));
  useEffect(() => { load(); }, []);

  const choose = ([label, at]) => { const d = at(); setDay(dateStr(d)); setTime(timeStr(d)); setPick(label); };
  const save = async (e) => {
    e?.preventDefault();
    const at = new Date(`${day}T${time}`);
    const mins = Math.round((at.getTime() - Date.now()) / 60000);
    if (!text.trim()) { setError('Write what to remind you about.'); textRef.current?.focus(); return; }
    if (Number.isNaN(at.getTime()) || mins < 1) { setError('Pick a time in the future.'); return; }
    setBusy(true); setError('');
    const r = await api('addBotReminder', { text: text.trim(), in_minutes: mins });
    setBusy(false);
    if (r?.error !== 'False') { setError(r?.message || 'Could not set the reminder.'); return; }
    setSaved(`Set for ${shown(r.data.reminder?.due_at) || `${day} ${time}`}`);
    setText(''); setPick('');
    window.dispatchEvent(new Event('gbt-reminders'));
    window.dispatchEvent(new Event('gbt-reminder-check'));
    load();
    textRef.current?.focus();
  };
  const remove = async (t) => {
    setList((l) => (l || []).filter((x) => x.id !== t.id)); setSaved('');
    await api('doneBotReminder', { id: t.id, remove: true });
    window.dispatchEvent(new Event('gbt-reminders'));
  };

  const field = 'w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#15131c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20';
  return (
    <Modal title="My reminders" onClose={onClose}>
      <form onSubmit={save} className="px-5 pb-5 space-y-3.5 overflow-y-auto">
        <label className="block">
          <span className="text-[13.5px] font-bold text-slate-700 dark:text-slate-200">What</span>
          <input ref={textRef} autoFocus className={`${field} mt-1`} maxLength={300} placeholder="For example: Call Sahil" value={text} onChange={(e) => { setText(e.target.value); setSaved(''); }} />
        </label>
        <div>
          <span className="text-[13.5px] font-bold text-slate-700 dark:text-slate-200">When</span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {QUICK.map((q) => (
              <button key={q[0]} type="button" onClick={() => choose(q)} aria-pressed={pick === q[0]}
                className={`h-9 px-3.5 rounded-full text-[13.5px] font-bold whitespace-nowrap cursor-pointer ${pick === q[0] ? 'bg-brand-800 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200'}`}>{q[0]}</button>
            ))}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <input type="date" aria-label="Day" className={field} value={day} min={dateStr(new Date())} onChange={(e) => { setDay(e.target.value); setPick(''); }} />
            <input type="time" aria-label="Time" className={field} value={time} onChange={(e) => { setTime(e.target.value); setPick(''); }} />
          </div>
        </div>
        {error && <p role="alert" className="text-[13.5px] font-bold text-rose-700 dark:text-rose-400">{error}</p>}
        {saved && <p role="status" className="text-[13.5px] font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5"><Check size={15} /> {saved}. It fills your screen when it is time.</p>}
        <button type="submit" disabled={busy}
          className="w-full h-12 rounded-xl bg-brand-800 hover:bg-[#2f1d65] text-white text-[16px] font-black inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60">
          <AlarmClockPlus size={18} /> {busy ? 'Setting…' : 'Set reminder'}
        </button>
        {list?.length > 0 && (
          <div className="pt-1">
            <p className="text-[13.5px] font-bold text-slate-700 dark:text-slate-200">Coming up <span className="font-normal text-slate-500">· × removes one</span></p>
            <ul className="mt-1.5 max-h-[260px] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700/60">
              {list.slice(0, 30).map((t) => (
                <li key={t.id} className="flex items-center gap-2 pl-3.5 pr-1.5 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-bold text-slate-900 dark:text-white truncate">{t.text}</p>
                    {t.due_at && <p className="text-[12.5px] text-slate-500">{shown(t.due_at)}</p>}
                  </div>
                  <button type="button" onClick={() => remove(t)} aria-label={`Remove ${t.text}`} title="Remove"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"><X size={15} /></button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </Modal>
  );
}

/** Opens the reminders dialog from anywhere (the top bar, the Home card). */
export const openReminders = () => window.dispatchEvent(new Event('gbt-open-reminders'));

/** Mounted once in the app layout: the one reminders dialog. */
export function ReminderDialogHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener('gbt-open-reminders', on);
    return () => window.removeEventListener('gbt-open-reminders', on);
  }, []);
  return open ? <SetReminderModal onClose={() => setOpen(false)} /> : null;
}

export default function SetReminderButton({ className = '', size = 17 }) {
  return <button type="button" onClick={openReminders} title="Set a reminder" aria-label="Set a reminder" className={className}><AlarmClockPlus size={size} /></button>;
}
