import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, MessageCircle } from 'lucide-react';
import { api, myId } from '../../Screen/Office/officeCommon';
import { getCurrentUserType } from '../roles';
import { playSound } from '../../Sound/SoundManager';

/**
 * Birthday wishes. From 5 days before a colleague's birthday (their date of birth is set on the Users page) the
 * app fills the screen once a day with a wish, at a random time of the working day: "Priya's birthday is in 3 days"
 * and, on the day, "Happy Birthday, Priya!". The person themself gets their own wish on the day.
 * Staff only. Each wish shows once a day on each device.
 */
const STAFF = [1, 2, 3, 4, 6];
const SEEN_KEY = 'gbtBirthdaySeen';
const FROM = 10 * 60, TO = 17 * 60 + 30;   // the random time falls between 10:00 and 17:30

const hash01 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };
const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch { return {}; } };
const markSeen = (key) => {
  const s = readSeen(); s[key] = Date.now();
  // keep a fortnight of keys
  Object.keys(s).forEach((k) => { if (Date.now() - s[k] > 14 * 86400000) delete s[k]; });
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch { /* shown again next time */ }
};
const minutesNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'them';
const dayName = (days) => new Date(Date.now() + days * 86400000).toLocaleDateString(undefined, { weekday: 'long' });

/** When today this wish comes up (minutes after midnight): random, but the same all day on this device. */
const wishTime = (today, b, me) => {
  const at = FROM + Math.floor(hash01(`${today}:${b.id}:${me}`) * (TO - FROM));
  return at;
};

export default function BirthdayWish() {
  const navigate = useNavigate();
  const staff = STAFF.includes(Number(getCurrentUserType()));
  const [show, setShow] = useState(null);
  const listRef = useRef({ today: null, birthdays: [] });
  const openedAt = useRef(minutesNow());
  const showRef = useRef(null);
  showRef.current = show;

  const check = useCallback(() => {
    if (showRef.current) return;
    const { today, birthdays } = listRef.current;
    if (!today) return;
    const me = myId();
    const seen = readSeen();
    const now = minutesNow();
    for (const b of birthdays) {
      if (b.me && b.days !== 0) continue;   // your own wish comes on the day itself
      const key = `${today}:${b.id}`;
      if (seen[key]) continue;
      let at = wishTime(today, b, me);
      // the app opened after that time: a few random minutes after opening instead
      if (at < openedAt.current) at = openedAt.current + 2 + Math.floor(hash01(`${key}:late`) * 18);
      if (now < at) continue;
      markSeen(key);
      setShow(b);
      try { playSound('notify', { force: true }); } catch { /* no sound */ }
      return;
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await api('getUpcomingBirthdays', {});
      if (r?.error === 'False') listRef.current = { today: r.data?.today || null, birthdays: Array.isArray(r.data?.birthdays) ? r.data.birthdays : [] };
    } catch { /* keep what we have */ }
    check();
  }, [check]);

  useEffect(() => {
    if (!staff) return undefined;
    load();
    const tick = setInterval(check, 30000);
    const reload = setInterval(load, 60 * 60000);   // the day may change while the app stays open
    // Preview from anywhere: window.dispatchEvent(new CustomEvent('gbt_birthday_preview', { detail: { name, days } }))
    const onPreview = (e) => setShow({ id: 0, name: e.detail?.name || 'Your colleague', days: Number(e.detail?.days) || 0, me: !!e.detail?.me, preview: true });
    window.addEventListener('gbt_birthday_preview', onPreview);
    return () => { clearInterval(tick); clearInterval(reload); window.removeEventListener('gbt_birthday_preview', onPreview); };
  }, [staff, load, check]);

  useEffect(() => {
    if (!show) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setShow(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show]);

  if (!show) return null;
  const today = show.days === 0;
  const name = firstName(show.name);
  const title = show.me ? `Happy Birthday, ${name}!` : today ? `Happy Birthday, ${name}!` : show.days === 1 ? `${name}’s birthday is tomorrow!` : `${name}’s birthday is in ${show.days} days`;
  const sub = show.me ? 'Wishing you a wonderful year ahead, from all of us at GeniusBridgeTech.'
    : today ? `Today is ${show.name}’s birthday. Send them your wishes!`
      : `Get ready to wish ${name} on ${dayName(show.days)}.`;
  const close = () => setShow(null);
  const pieces = Array.from({ length: 60 }, (_, i) => i);
  const balloons = ['#ff4d6d', '#ffd43b', '#4dabf7', '#69db7c', '#b197fc', '#ff922b', '#f783ac'];

  return (
    <div role="dialog" aria-modal="true" aria-label={title}
      className="bday-root fixed inset-0 z-[97] overflow-hidden flex items-center justify-center text-white bg-gradient-to-br from-[#ff5f8f] via-[#a24bd6] to-[#3b2a8f]">
      {/* confetti */}
      {pieces.map((i) => (
        <span key={`c${i}`} aria-hidden="true" className="bday-confetti"
          style={{ left: `${hash01(`c${i}`) * 100}%`, background: balloons[i % balloons.length], animationDelay: `${hash01(`d${i}`) * -6}s`, animationDuration: `${4 + hash01(`s${i}`) * 4}s`, width: i % 3 ? 8 : 6, height: i % 3 ? 14 : 6, borderRadius: i % 3 ? 2 : 6 }} />
      ))}
      {/* balloons rising */}
      {balloons.map((c, i) => (
        <span key={`b${i}`} aria-hidden="true" className="bday-balloon" style={{ left: `${6 + i * 14}%`, animationDelay: `${i * -1.7}s`, animationDuration: `${9 + (i % 3) * 2}s` }}>
          <svg width="46" height="90" viewBox="0 0 46 90"><ellipse cx="23" cy="26" rx="20" ry="25" fill={c} /><ellipse cx="16" cy="17" rx="5" ry="8" fill="#fff" opacity=".35" /><path d="M20 50 h6 l-3 5 z" fill={c} /><path d="M23 55 q -6 12 0 20 t 0 15" stroke="rgba(255,255,255,.7)" strokeWidth="1.2" fill="none" /></svg>
        </span>
      ))}

      <button type="button" onClick={close} aria-label="Close" className="absolute top-5 right-5 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"><X size={22} /></button>

      <div className="relative z-[1] max-w-xl mx-6 text-center flex flex-col items-center">
        {/* cake */}
        <svg className="bday-cake" width="150" height="140" viewBox="0 0 150 140" aria-hidden="true">
          {[42, 64, 86, 108].map((x, i) => (
            <g key={x}>
              <rect x={x - 3} y="30" width="6" height="22" rx="2" fill={['#ffd43b', '#4dabf7', '#69db7c', '#f783ac'][i]} />
              <path className="bday-flame" style={{ animationDelay: `${i * -0.2}s` }} d={`M${x} 14 c 5 7 5 12 0 15 c -5 -3 -5 -8 0 -15 z`} fill="#ffb703" />
            </g>
          ))}
          <rect x="22" y="52" width="106" height="34" rx="8" fill="#fff0f6" />
          <path d="M22 62 q 13 10 26 0 t 27 0 t 26 0 t 27 0 v-4 a8 8 0 0 0 -8 -6 h-90 a8 8 0 0 0 -8 6 z" fill="#f06595" />
          <rect x="12" y="86" width="126" height="38" rx="9" fill="#ffdeeb" />
          <path d="M12 96 q 16 10 31 0 t 32 0 t 31 0 t 32 0 v-2 a9 9 0 0 0 -9 -8 h-108 a9 9 0 0 0 -9 8 z" fill="#cc5de8" />
          {[30, 55, 80, 105, 125].map((x, i) => <circle key={x} cx={x} cy={112} r="3" fill={['#ffd43b', '#4dabf7', '#69db7c', '#ff922b', '#ffffff'][i]} />)}
          <rect x="2" y="124" width="146" height="8" rx="4" fill="rgba(255,255,255,.55)" />
        </svg>
        <p className="mt-4 text-[13px] font-bold uppercase tracking-[0.2em] text-white/80">{show.me ? 'It’s your day' : today ? 'Birthday today' : 'Birthday coming up'}</p>
        <h1 className="mt-2 text-[40px] sm:text-[54px] leading-[1.05] font-black [text-shadow:0_3px_12px_rgba(0,0,0,.25)]">{title}</h1>
        <p className="mt-4 text-[17px] sm:text-[19px] text-white/90">{sub}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {!show.me && (
            <button type="button" onClick={() => { close(); navigate('/GBTConnect', { state: { newChat: 'direct' } }); }}
              className="h-12 px-6 rounded-2xl bg-white text-[#a24bd6] text-[16px] font-black flex items-center gap-2 hover:brightness-95 cursor-pointer shadow-lg">
              <MessageCircle size={19} />Send wishes
            </button>
          )}
          <button type="button" onClick={close} className="h-12 px-6 rounded-2xl bg-white/15 hover:bg-white/25 text-[16px] font-bold cursor-pointer">{show.me ? 'Thank you!' : 'Close'}</button>
        </div>
      </div>
    </div>
  );
}
