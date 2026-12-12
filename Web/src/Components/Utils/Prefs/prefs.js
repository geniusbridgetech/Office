import { companyTimeZone, deviceTimeZone } from '../companyTime';
import { workspaceBrand } from '../workspaceBrand';
import { FESTIVALS, currentFestival } from '../festivals';
// ─── Your preferences (profile menu + Preferences window) ─────────────────────
// Saved per person on this device (localStorage "prefs:<user id>"). Quiet times (paused notifications and working
// hours) are also sent to the server so phone pushes stop too (/setNotifyQuiet).
import { useEffect, useState } from 'react';

export const DEFAULT_PREFS = {
  away: false,                       // "Set yourself as away": others see you offline
  status: { emoji: '', text: '', until: 0 },
  pauseUntil: 0,                     // ms; notifications paused until then
  hours: { on: false, days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00' }, // working hours (notifications only inside them)
  desktop: true,                     // system notification pop-ups on this computer / phone
  notifyAbout: 'all',                // 'all' | 'mentions' | 'none'
  threadReplies: true,
  keywords: '',                      // comma separated, act like mentions
  preview: true,                     // show the message text in notifications
  hiddenRail: [],                    // rail tabs you turned off
  railIconsOnly: false,
  hiddenSidebar: [],                 // sidebar sections you turned off
  colorMode: '',                     // '' = what ThemeContext has (light/dark); 'system' follows the computer
  frameTheme: 'house',               // see FRAME_THEMES; 'custom' uses customTheme
  festivalLook: true,                // a festival's theme for the 15 days before it (over the chosen one), see festivals.js
  customTheme: { side: '#322170', accent: '#5a3bbd' }, // Preferences → Look → Make your own
  compact: false,
  clock24: true,
  timeZone: '',                      // '' = this device's time zone
  underlineLinks: false,
  animations: true,
  startAt: 'left',                   // 'left' = where I left off (unread line), 'newest' = latest message
  // Audio and video
  camId: '', micId: '', speakerId: '',  // saved devices ('' = the computer's default)
  autoGain: true,
  noiseSuppression: true,
  dockOnLeave: true,                 // shrink a call to the corner when you go to another page
  joinMuted: false,
  blurBackground: false,             // only where the camera supports it
  joinPreview: true,                 // meetings: show the check-your-camera page before joining
  // Privacy
  hiddenPeople: [],                  // [{ id, name }]: their messages and notifications are hidden
  // Advanced
  enterSends: true,                  // false: Enter = new line, Ctrl/⌘+Enter sends
  codeEnter: true,                   // inside ``` Enter makes a new line
  smartQuotes: false,                // "quotes" → “quotes”, -- → –, ... → …
  shortenLinks: false,               // show links in messages as site + short path
  ctrlFSearch: true,                 // Ctrl/⌘+F searches the app (in a chat: that chat)
  ctrlKSwitcher: true,               // Ctrl/⌘+K opens Jump to
  confirmUnsend: true,               // ask before removing a message you just sent
  warnLinks: true,                   // warn before opening a link that looks risky
  // Automatic statuses (Working hours section)
  autoStatusCall: true,              // "In a call" while you are in a call or meeting
  autoStatusHours: false,            // "Outside working hours" after your hours
  // Alerts
  mobilePush: true,                  // phone pushes (the server skips you when off)
  vips: [],                          // [{ id, name }]: people whose messages always alert
  vipBypass: true,                   // VIP messages alert even while snoozed / after hours
  muteCallSounds: false,             // no ringing, dialling or hang-up sounds
  ringSound: 'ring',                 // incoming call sound: 'ring' | 'notify' | 'message'
  activityReactions: true,           // Activity shows reactions to your messages
  activityCalls: true,               // Activity shows missed calls
  // Sidebar
  homeDot: true,                     // unread count on the Home tab of the left bar
  dmFilter: 'all',                   // sidebar direct messages: 'all' (latest 15) | 'recent' (30 days) | 'unread'
  // Look
  font: 'lato',                      // see FONTS
  // Messages
  showTyping: true,                  // "Asha is typing…"
  emojiConvert: false,               // :) → 🙂 while typing
  // Region
  spellcheck: true,                  // spelling check in every text box (see Utils/Spelling)
  // Accessibility
  upArrow: 'edit',                   // Up in an empty message box: 'edit' last message | 'list' move to the messages | 'none'
  readNewMessages: false,            // screen readers announce new messages in the open chat
  // Opening chats
  confirmMarkAll: true,              // ask before Shift+Esc marks everything read
};

const uid = () => { try { return localStorage.getItem('id') || 'anon'; } catch { return 'anon'; } };
const keyFor = (id = uid()) => `prefs:${id}`;

let cache = null;
let cacheKey = '';
export function getPrefs() {
  const k = keyFor();
  if (cache && cacheKey === k) return cache;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { saved = {}; }
  cache = { ...DEFAULT_PREFS, ...saved, hours: { ...DEFAULT_PREFS.hours, ...(saved.hours || {}) }, status: { ...DEFAULT_PREFS.status, ...(saved.status || {}) } };
  cacheKey = k;
  return cache;
}

const QUIET_FIELDS = ['pauseUntil', 'hours', 'timeZone', 'mobilePush', 'vips', 'vipBypass'];

/** Change some preferences: saves, tells every screen ("gbt_prefs") and, for quiet times, the server. */
export function setPrefs(patch) {
  const prev = getPrefs();
  const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
  cache = next;
  try { localStorage.setItem(keyFor(), JSON.stringify(next)); } catch { /* storage full or blocked */ }
  window.dispatchEvent(new CustomEvent('gbt_prefs', { detail: next }));
  if (QUIET_FIELDS.some((f) => JSON.stringify(prev[f]) !== JSON.stringify(next[f]))) syncQuiet(next);
  return next;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (!e.key || e.key.startsWith('prefs:')) { cache = null; window.dispatchEvent(new CustomEvent('gbt_prefs')); } });
  window.addEventListener('auth_state_changed', () => { cache = null; });
}

/** React: the current preferences, re-rendering when they change. */
export function usePrefs() {
  const [p, setP] = useState(getPrefs);
  useEffect(() => {
    const on = () => setP(getPrefs());
    window.addEventListener('gbt_prefs', on);
    on();
    return () => window.removeEventListener('gbt_prefs', on);
  }, []);
  return p;
}

// ─── Time zone and clock ───
// The whole app runs on the company time zone the Admin picked (Utils/companyTime.js)
export { deviceTimeZone };
export const prefTimeZone = () => companyTimeZone();

const fmtCache = {};
/** The wall-clock parts (weekday 0–6, hour, minute…) of a moment in your chosen time zone. */
export function zonedParts(d = new Date(), tz = prefTimeZone()) {
  let f = fmtCache[tz];
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    } catch { f = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
    fmtCache[tz] = f;
  }
  const o = {};
  f.formatToParts(d).forEach((p) => { o[p.type] = p.value; });
  return {
    year: Number(o.year), month: Number(o.month) - 1, day: Number(o.day), hour: Number(o.hour) % 24, minute: Number(o.minute),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday),
  };
}

/**
 * A Date whose local getters (getHours, getDate…) read as the wall clock in your chosen time zone.
 * Only for showing times; when no zone is chosen the date is returned as it is.
 */
export function inPrefZone(d) {
  const tz = companyTimeZone();
  if (!tz || tz === deviceTimeZone() || isNaN(d)) return d;
  const p = zonedParts(d, tz);
  return new Date(p.year, p.month, p.day, p.hour, p.minute, d.getSeconds(), d.getMilliseconds());
}

/** "14:05" or "2:05 PM", following the 24-hour clock preference. */
export function clockText(h, m) {
  const mm = String(m).padStart(2, '0');
  if (getPrefs().clock24) return `${String(h).padStart(2, '0')}:${mm}`;
  return `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}

// ─── Quiet times ───
const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

/** Outside your working hours right now? */
export function outsideWorkingHours(p = getPrefs(), now = new Date()) {
  if (!p.hours?.on) return false;
  const z = zonedParts(now);
  if (!(p.hours.days || []).includes(z.weekday)) return true;
  const mins = z.hour * 60 + z.minute;
  const from = toMin(p.hours.from);
  const to = toMin(p.hours.to);
  const inside = from <= to ? mins >= from && mins < to : mins >= from || mins < to;
  return !inside;
}

export const isPaused = (p = getPrefs()) => Number(p.pauseUntil) > Date.now();

/** Notifications quiet now (paused, or outside working hours)? Pop-ups and sounds stay off. */
export const isNotifyQuiet = () => { const p = getPrefs(); return isPaused(p) || outsideWorkingHours(p); };

/** Someone you marked as a VIP (Preferences → Alerts)? */
export const isVip = (id) => id != null && (getPrefs().vips || []).some((p) => String(p.id) === String(id));
/** A VIP's message alerts even while snoozed or after hours (when that box is ticked). */
export const vipGetsThrough = (id) => getPrefs().vipBypass && isVip(id);

/** May this device show a system notification pop-up now? `senderId`: a VIP gets through quiet times. */
export const desktopNotifyAllowed = (senderId) => getPrefs().desktop && (!isNotifyQuiet() || vipGetsThrough(senderId));

/**
 * Should a new chat message notify you (sound / pop-up)? `u` is the chat_conversation_updated payload.
 * Direct messages, @mentions and your keywords count as mentions.
 */
export function chatNotifyWanted(u, conv) {
  const p = getPrefs();
  if (isNotifyQuiet() && !vipGetsThrough(u?.sender_id)) return false;
  if (p.notifyAbout === 'none') return false;
  if (isHiddenPerson(u?.sender_id)) return false;
  if (!p.threadReplies && u?.reply_to_id) return false;
  if (p.notifyAbout === 'mentions') {
    const type = u?.conversation_type || conv?.type;
    if (type === 'direct') return true;
    const text = String(u?.last_message || '').toLowerCase();
    let me = [];
    try { me = [localStorage.getItem('username'), localStorage.getItem('name')].filter(Boolean).map((x) => `@${x.toLowerCase()}`); } catch { /* ignore */ }
    const words = String(p.keywords || '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
    return me.some((h) => text.includes(h)) || ['@everyone', '@channel', '@here'].some((h) => text.includes(h)) || words.some((w) => text.includes(w));
  }
  return true;
}

/** What a notification shows: the message, or just "New message" when previews are off. */
export const notifyBody = (body) => (getPrefs().preview ? body : 'New message');

// ─── Server copy of the quiet times (stops phone pushes) ───
let syncTimer = null;
function syncQuiet(p) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    try {
      const { api } = await import('../../Screen/Office/officeCommon');
      await api('setNotifyQuiet', {
        pause_until: Number(p.pauseUntil) > Date.now() ? Number(p.pauseUntil) : null,
        hours: { on: !!p.hours?.on, days: p.hours?.days || [], from: toMin(p.hours?.from), to: toMin(p.hours?.to), tz: companyTimeZone() },
        push_off: !p.mobilePush,
        vip_ids: p.vipBypass ? (p.vips || []).map((v) => Number(v.id)).filter(Boolean) : [],
      });
    } catch { /* offline: the next change sends it again */ }
  }, 400);
}
export const resendQuiet = () => syncQuiet(getPrefs());

// ─── Pause helpers (profile menu) ───
export function pauseFor(kind) {
  const now = new Date();
  let until;
  if (kind === '30m') until = Date.now() + 30 * 60000;
  else if (kind === '1h') until = Date.now() + 60 * 60000;
  else if (kind === '2h') until = Date.now() + 120 * 60000;
  else if (kind === 'tomorrow') { const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); until = d.getTime(); }
  else if (kind === 'week') { const d = new Date(now); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); d.setHours(9, 0, 0, 0); until = d.getTime(); }
  else until = Number(kind) || 0;
  setPrefs({ pauseUntil: until });
  return until;
}
export const resumeNotifications = () => setPrefs({ pauseUntil: 0 });

export function untilText(ms) {
  const d = new Date(ms);
  const now = new Date();
  const time = clockText(d.getHours(), d.getMinutes());
  if (d.toDateString() === now.toDateString()) return `until ${time}`;
  const t = new Date(now); t.setDate(now.getDate() + 1);
  if (d.toDateString() === t.toDateString()) return `until tomorrow at ${time}`;
  return `until ${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })} at ${time}`;
}

// ─── Themes (Preferences → Look): the frame (rail, sidebar, top bar) and the brand colour ───
// A theme sets CSS variables on <html>: --aub-* for the frame and --brand-50…950 for buttons, links and highlights
// (tailwind.config.js reads them; with none set the house purple shows). Theme swatches carry their own colours.
const hexRgb = (hex) => { const h = String(hex || '').replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0); };
const rgbHex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => { const x = hexRgb(a); const y = hexRgb(b); return rgbHex(x.map((v, i) => v * (1 - t) + y[i] * t)); };
const triplet = (hex) => hexRgb(hex).join(' ');
export const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));
/** How readable white text is on a colour (WCAG contrast ratio, 1–21). */
export function whiteContrast(hex) {
  const l = hexRgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const lum = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  return 1.05 / (lum + 0.05);
}

const INK = '#141316';
/** Brand shades 50…950 around one colour (used as shade 600). */
export function brandScale(base) {
  const up = { 50: 0.93, 100: 0.86, 200: 0.72, 300: 0.52, 400: 0.3, 500: 0.14 };
  const down = { 700: 0.17, 800: 0.32, 900: 0.46, 950: 0.62 };
  const out = { 600: base };
  Object.entries(up).forEach(([k, t]) => { out[k] = mix(base, '#ffffff', t); });
  Object.entries(down).forEach(([k, t]) => { out[k] = mix(base, '#000000', t); });
  return out;
}
/** Frame colours from a sidebar colour and an accent. */
function frameFrom(side, accent, extra = {}) {
  const rail = extra.rail || mix(side, '#000000', 0.18);
  const top = extra.top || mix(side, '#000000', 0.35);
  return {
    rail, side, top,
    hover: extra.hover || mix(side, accent, 0.3),
    active: extra.active || accent,
    darkRail: mix(top, INK, 0.7), darkSide: mix(rail, INK, 0.82), darkTop: mix(top, INK, 0.8),
  };
}

// One colour: [950, 900, 800, 700, 600] of a palette, and the brand shade (defaults to 600)
const one = (id, name, [c950, c900, c800, c700, c600], brand = c600) => ({
  id, name, group: 'single', brand, swatch: [c900, c600],
  frame: frameFrom(c800, c600, { rail: c900, top: c950, hover: c700 }),
});
// Two colours: a sidebar colour and an accent
const two = (group) => (id, name, side, accent, extra) => ({
  id, name, group, hint: extra?.hint, brand: extra?.brand || accent, swatch: [side, extra?.active || accent],
  frame: frameFrom(side, accent, extra),
});
const easy = two('easy'); const fun = two('fun'); const classic = two('classic');

export const THEME_GROUPS = [
  { id: 'single', label: 'Single colour' },
  { id: 'easy', label: 'Easier to see', hint: 'Colour pairs that stay apart for colour-blind eyes' },
  { id: 'fun', label: 'Fun' },
  { id: 'classic', label: 'Classic' },
  { id: 'festival', label: 'Festivals', hint: 'Each comes on by itself for the 15 days before its festival' },
];
// The first eight ids were the old "frame colour" choices, so saved picks keep working.
export const FRAME_THEMES = [
  // The default: the workspace's own colours (from the logo its Admin uploaded); GBT purple when it has none
  { id: 'house', name: 'Workspace colours', group: 'single', swatch: ['#281a5c', '#6248b8'] },
  one('forest', 'Forest', ['#022c22', '#064e3b', '#065f46', '#047857', '#059669']),
  one('harbour', 'Harbour', ['#082f49', '#0c4a6e', '#075985', '#0369a1', '#0284c7']),
  one('ember', 'Ember', ['#431407', '#7c2d12', '#9a3412', '#c2410c', '#ea580c'], '#c2410c'),
  one('saffron', 'Saffron', ['#451a03', '#78350f', '#92400e', '#b45309', '#d97706'], '#b45309'),
  one('rosewood', 'Rosewood', ['#4c0519', '#881337', '#9f1239', '#be123c', '#e11d48']),
  one('midnight', 'Midnight', ['#1e1b4b', '#312e81', '#3730a3', '#4338ca', '#4f46e5']),
  one('stone', 'Stone', ['#0c0a09', '#1c1917', '#292524', '#44403c', '#57534e']),
  easy('tritan', 'Blue–yellow safe', '#2b2d31', '#c8284f', { hint: 'For tritanopia' }),
  easy('protan', 'Red–green safe', '#1b365d', '#1d64c8', { active: '#a85400', hint: 'For protanopia and deuteranopia' }),
  easy('contrast', 'Strong contrast', '#0b0b0c', '#1a56db', { hover: '#2a2a2e', hint: 'Darkest frame, brightest accent' }),
  fun('peach', 'Peach Fizz', '#7a2e3a', '#c2452a'),
  fun('nightmarket', 'Night Market', '#1b1d3a', '#c0347a'),
  fun('mango', 'Mango Lassi', '#6e3604', '#b86b00'),
  fun('cardamom', 'Cardamom', '#1f4d3a', '#4d7c1f'),
  fun('berry', 'Berry Jam', '#4a1240', '#a3245e'),
  fun('monsoon', 'Monsoon', '#1c3346', '#2a7180'),
  fun('dusk', 'Desert Dusk', '#4b2a4f', '#b2582b'),
  fun('aurora', 'Northern Lights', '#0f2b3a', '#16805f'),
  fun('reef', 'Coral Reef', '#0e3a4a', '#c94a44'),
  classic('inkwell', 'Inkwell', '#1f2430', '#2f5fbf'),
  classic('terracotta', 'Terracotta', '#5a2a1c', '#b5552f'),
  classic('brass', 'Navy and Brass', '#14233f', '#8f6420'),
  classic('olive', 'Olive Grove', '#33391c', '#5f6d22'),
  classic('plumgold', 'Plum and Gold', '#3d1f45', '#8a5d10'),
  classic('slateblue', 'Slate Blue', '#2c3a4f', '#4a689c'),
  // the festival looks (festivals.js), also there to pick on any day
  ...FESTIVALS.map((f) => two('festival')(f.id, f.name, f.side, f.accent)),
];
export const CUSTOM_DEFAULT = { side: '#322170', accent: '#5a3bbd' };

/** The colours a custom theme makes (also used for the live preview). */
export function customTheme(c = CUSTOM_DEFAULT) {
  const side = isHex(c?.side) ? c.side : CUSTOM_DEFAULT.side;
  const accent = isHex(c?.accent) ? c.accent : CUSTOM_DEFAULT.accent;
  return { id: 'custom', name: 'Your own', brand: accent, swatch: [side, accent], frame: frameFrom(side, accent) };
}

const FRAME_VARS = { rail: 'aub-rail', side: 'aub-side', top: 'aub-top', hover: 'aub-hover', active: 'aub-active', darkRail: 'aub-dark-rail', darkSide: 'aub-dark-side', darkTop: 'aub-dark-top' };
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

/** The festival whose look is on now for this person (null when none, or when they turned festival looks off). */
export const festivalNow = (p = getPrefs()) => (p.festivalLook === false || p.xmasLook === false ? null : currentFestival());
/** A theme the person chose themselves wins: the festival look only takes over the default (workspace) colours. */
export const ownTheme = (p = getPrefs()) => !!p.frameTheme && p.frameTheme !== 'house';

/** Put the theme on the page (CSS variables on <html>); the house colours need none.
 *  Around a festival (the Admin's Festivals list) its look replaces the default colours, unless the person chose a
 *  theme of their own or turned "Festival look" off in Preferences → Look. */
export function applyFrameTheme(id, custom) {
  const root = document.documentElement;
  delete root.dataset.frame;
  // the festival's look: on its own when the person keeps the default colours, or when they picked a festival theme
  const picked = FESTIVALS.find((f) => f.id === id);
  const fest = picked ? { ...picked } : (id && id !== 'house' ? null : festivalNow());
  if (fest) {
    // ours: its ready-made theme; one only on the Admin's list: made from its two colours
    id = FESTIVALS.some((f) => f.id === fest.id) ? fest.id : 'fest-own';
    if (id === 'fest-own') custom = { side: fest.side, accent: fest.accent };
    root.dataset.season = fest.id;
    root.dataset.fx = fest.fx;
    fest.fxColors.forEach((c, i) => root.style.setProperty(`--fx-c${i + 1}`, c));
    for (let i = fest.fxColors.length; i < 5; i++) root.style.setProperty(`--fx-c${i + 1}`, fest.fxColors[i % fest.fxColors.length]);
    // the hanging bulbs: their own colours (Christmas), else the festival's colours and its accent, never plain white
    const bulbs = fest.bulbs || [...fest.fxColors.filter((c) => c.toLowerCase() !== '#ffffff'), fest.accent];
    for (let i = 0; i < 5; i++) root.style.setProperty(`--bulb-c${i + 1}`, bulbs[i % bulbs.length]);
    // dark mode: the festival's own colour into its accent (the dark frame otherwise takes only the accent)
    root.style.setProperty('--fest-a', mix(fest.side, INK, 0.45));
    root.style.setProperty('--fest-b', mix(fest.accent, INK, 0.72));
    root.style.setProperty('--fest-glow', `rgb(${triplet(fest.accent)} / 0.22)`);
  } else { delete root.dataset.season; delete root.dataset.fx; }
  const ws = workspaceBrand();
  const t = id === 'fest-own' ? { ...customTheme(custom), id: fest.id }
    : id === 'custom' ? customTheme(custom)
    : (!id || id === 'house') && ws?.side && ws?.accent ? { ...customTheme({ side: ws.side, accent: ws.accent }), id: 'workspace' }
      : FRAME_THEMES.find((x) => x.id === id);
  // light mode: a soft page and cards in the theme's (or festival's) tint instead of glaring white
  const tint = fest?.accent || t?.brand;
  if (tint && /^#[0-9a-f]{6}$/i.test(tint)) {
    root.style.setProperty('--soft-page', mix(tint, '#ece8e3', 0.9));
    root.style.setProperty('--soft-card', mix(tint, '#faf8f5', 0.96));
  } else { root.style.removeProperty('--soft-page'); root.style.removeProperty('--soft-card'); }
  if (!t || !t.frame) {
    Object.values(FRAME_VARS).forEach((v) => root.style.removeProperty(`--${v}`));
    SHADES.forEach((k) => root.style.removeProperty(`--brand-${k}`));
    root.style.removeProperty('--brand-plum');
    root.dataset.theme = 'house';
    return;
  }
  Object.entries(FRAME_VARS).forEach(([k, v]) => root.style.setProperty(`--${v}`, triplet(t.frame[k])));
  const scale = brandScale(t.brand);
  SHADES.forEach((k) => root.style.setProperty(`--brand-${k}`, triplet(scale[k])));
  // the big cards (My day, the hello card, Team board): their gradient follows the theme too
  root.style.setProperty('--brand-plum', triplet(scale[700]));
  root.dataset.theme = t.id;
}

// ─── Fonts (Preferences → Look) ───
// Lato ships with the app; the others are the computer's own fonts or load from Google Fonts on first use.
export const FONTS = [
  { id: 'lato', name: 'Lato (default)', stack: "'Lato', 'Inter', system-ui, sans-serif" },
  { id: 'system', name: 'This computer’s font', stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { id: 'atkinson', name: 'Atkinson Hyperlegible (easy to read)', stack: "'Atkinson Hyperlegible', system-ui, sans-serif", google: 'Atkinson+Hyperlegible:wght@400;700' },
  { id: 'inter', name: 'Inter', stack: "'Inter', system-ui, sans-serif", google: 'Inter:wght@400;600;700;900' },
  { id: 'serif', name: 'Serif', stack: "Georgia, 'Times New Roman', serif" },
];
export function applyFont(id) {
  const f = FONTS.find((x) => x.id === id) || FONTS[0];
  const root = document.documentElement;
  if (f.id === 'lato') { root.style.removeProperty('--app-font'); delete root.dataset.font; return; }
  if (f.google && !document.getElementById(`font-${f.id}`)) {
    const l = document.createElement('link');
    l.id = `font-${f.id}`; l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?family=${f.google}&display=swap`;
    document.head.appendChild(l);
  }
  root.style.setProperty('--app-font', f.stack);
  root.dataset.font = f.id;
}

// ─── Automatic status (profile menu, rail picture) ───
/** Your own status, or the automatic one (in a call / outside working hours) when you have none. */
export function shownStatus(p = getPrefs(), inCall = false) {
  if (p.status?.text || p.status?.emoji) return { ...p.status, auto: false };
  if (p.autoStatusCall && inCall) return { emoji: '📞', text: 'In a call', auto: true };
  if (p.autoStatusHours && outsideWorkingHours(p)) return { emoji: '🌙', text: 'Outside working hours', auto: true };
  return null;
}

// ─── People you've hidden ───
export const isHiddenPerson = (id) => id != null && (getPrefs().hiddenPeople || []).some((p) => String(p.id) === String(id));

// ─── Calls: your saved devices and sound processing ───
export function micConstraints(deviceId) {
  const p = getPrefs();
  // a device picked during the call must be used; the saved one is preferred but may be unplugged
  const dev = deviceId ? { deviceId: { exact: deviceId } } : p.micId ? { deviceId: { ideal: p.micId } } : {};
  return { echoCancellation: true, noiseSuppression: !!p.noiseSuppression, autoGainControl: !!p.autoGain, ...dev };
}
export const blurSupported = () => { try { return !!navigator.mediaDevices?.getSupportedConstraints?.().backgroundBlur; } catch { return false; } };
export function camConstraints(deviceId, base = {}) {
  const p = getPrefs();
  const dev = deviceId ? { deviceId: { exact: deviceId } } : p.camId ? { deviceId: { ideal: p.camId } } : {};
  return { ...base, ...dev, ...(p.blurBackground && blurSupported() ? { backgroundBlur: true } : {}) };
}
/** Play call sound through your chosen speaker (where the browser allows choosing). */
export function applySpeaker(el) {
  const id = getPrefs().speakerId;
  if (el && typeof el.setSinkId === 'function' && (el.sinkId || '') !== (id || '')) el.setSinkId(id || '').catch(() => {});
}

// ─── Links ───
/** "example.com/some/long/pa…" for Preferences → Advanced → shorter links. */
export function shortLink(href) {
  try {
    const u = new URL(href);
    const path = (u.pathname + u.search).replace(/\/$/, '');
    const host = u.hostname.replace(/^www\./, '');
    return path.length > 18 ? `${host}${path.slice(0, 16)}…` : `${host}${path}`;
  } catch { return href; }
}
/** Why a link looks risky, or '' if it looks fine. */
export function linkRisk(href) {
  let u;
  try { u = new URL(href); } catch { return 'This link is not a normal web address.'; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'This link opens something other than a web page.';
  if (u.username || u.password) return 'This link hides its real address behind a user name.';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname) || u.hostname.startsWith('[')) return 'This link goes to a bare IP address instead of a website name.';
  if (u.hostname.split('.').some((part) => part.startsWith('xn--'))) return 'This website name uses look-alike letters.';
  if (u.protocol === 'http:') return 'This website is not secure (no https).';
  return '';
}

// Put your look on the page straight away, before the app draws, so the house purple does not flash first.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  try { const q = getPrefs(); applyFrameTheme(q.frameTheme, q.customTheme); applyFont(q.font); } catch { /* not ready */ }
}
