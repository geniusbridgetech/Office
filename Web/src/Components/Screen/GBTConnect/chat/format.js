// Formatting helpers for GBTConnect

import { inPrefZone, clockText, deviceTimeZone } from '../../../Utils/Prefs/prefs';

// Times show in your chosen time zone and clock (Preferences → Language & region, Messages & media)
const toDate = (v) => inPrefZone(v instanceof Date ? v : new Date(v));
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const timeOf = (v) => {
  const d = toDate(v);
  if (isNaN(d)) return '';
  return clockText(d.getHours(), d.getMinutes());
};

/** Chat list time: "14:05" today, "Yesterday", weekday within a week, else "12/10/2026". */
export const listTime = (v) => {
  if (!v) return '';
  const d = toDate(v);
  if (isNaN(d)) return '';
  const now = toDate(new Date());
  if (sameDay(d, now)) return timeOf(v);
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  if (now - d < 6 * 86400000) return d.toLocaleDateString('en-GB', { weekday: 'long', timeZone: deviceTimeZone() });
  return d.toLocaleDateString('en-GB', { timeZone: deviceTimeZone() });
};

/** Date separator in a conversation: "Today", "Yesterday", "Monday", "9 November 2026". */
export const dayLabel = (v) => {
  const d = toDate(v);
  const now = toDate(new Date());
  if (sameDay(d, now)) return 'Today';
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  if (now - d < 6 * 86400000) return d.toLocaleDateString('en-GB', { weekday: 'long', timeZone: deviceTimeZone() });
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: deviceTimeZone() });
};
/** A day as one number (20261211 for 11 Dec 2026), in the person's time zone: days compare with < and >. */
export const dayNum = (v) => {
  const d = toDate(v);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
};
export const dayKey = (v) => {
  const d = toDate(v);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

export const lastSeenText = (online, lastSeen) => {
  if (online) return 'online';
  if (!lastSeen) return 'offline';
  const d = toDate(lastSeen);
  if (isNaN(d)) return 'offline';
  const now = toDate(new Date());
  if (sameDay(d, now)) return `last seen today at ${timeOf(lastSeen)}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return `last seen yesterday at ${timeOf(lastSeen)}`;
  return `last seen ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: deviceTimeZone() })} at ${timeOf(lastSeen)}`;
};

export const initials = (name) => {
  const parts = String(name || '?').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return (parts[0] || '?').slice(0, 2).toUpperCase();
};

// Muted, readable avatar colours (stable per name)
const AVATAR_COLORS = [
  'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200',
  'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200',
  'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200',
  'bg-brand-100 text-brand-800 dark:bg-brand-900/60 dark:text-brand-200',
  'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200',
  'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-200',
  'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
];
const NAME_COLORS = ['text-sky-700 dark:text-sky-300', 'text-emerald-700 dark:text-emerald-300', 'text-amber-700 dark:text-amber-300',
  'text-rose-700 dark:text-rose-300', 'text-brand-700 dark:text-brand-300', 'text-teal-700 dark:text-teal-300', 'text-orange-700 dark:text-orange-300'];
const hash = (s) => [...String(s || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const avatarColor = (key) => AVATAR_COLORS[hash(key) % AVATAR_COLORS.length];
export const nameColor = (key) => NAME_COLORS[hash(key) % NAME_COLORS.length];

/** Split text into plain strings and safe http(s) links (rendered as React elements, never HTML). */
export const linkParts = (text) => {
  const out = [];
  const re = /\bhttps?:\/\/[^\s<>"']+/gi;
  let last = 0;
  let m;
  const s = String(text || '');
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    out.push({ href: m[0], text: m[0] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
};

export const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = reject;
  r.readAsDataURL(file);
});

export const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic)$/i;
export const AUDIO_EXT = /\.(mp3|m4a|ogg|oga|webm|wav|aac)$/i;
// every kind of file may be shared (zip, rar, 7z, apk, exe, code, design files…); the server makes the risky ones download only
export const ALLOWED_EXT = /^.+$/;
export const MAX_FILES_AT_ONCE = 10;
export const VIDEO_EXT = /\.(mp4|mov|m4v)$/i;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const previewText = (m) => {
  if (!m) return '';
  if (Number(m.is_deleted)) return 'This message was deleted';
  if (m.message_type === 'image') return m.message || (/\.gif$/i.test(m.attachment_name || '') ? 'GIF' : 'Photo');
  if (m.message_type === 'audio') return 'Voice message';
  if (m.message_type === 'file') return m.attachment_name || 'File';
  if (m.message_type === 'video') return m.message || 'Video';
  if (m.message_type === 'location') return 'Location';
  if (m.message_type === 'live_location') return 'Live location';
  if (m.message_type === 'call') { try { const c = JSON.parse(m.message); return c.status === 'missed' ? `Missed ${c.kind === 'video' ? 'video' : 'voice'} call` : `${c.kind === 'video' ? 'Video' : 'Voice'} call`; } catch (e) { return 'Call'; } }
  return m.message || '';
};

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
export const EMOJI_SET = [
  '😀', '😁', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '😘', '😎', '🤩', '🤔', '🤨', '😐', '😴', '😮', '😢', '😭', '😡',
  '👍', '👎', '👏', '🙌', '🙏', '💪', '👌', '✌️', '🤝', '👋', '❤️', '💙', '💚', '💛', '🔥', '⭐', '✅', '❌', '⚠️', '🎉',
  '📞', '📧', '📅', '📌', '📎', '📄', '💼', '💰', '🚀', '⏰',
];
