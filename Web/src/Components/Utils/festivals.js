/**
 * Festival looks: for the 15 days before a festival, and on the day itself (and the day after), the app and the
 * 3D office wear that festival's colours by themselves. Preferences → Look → "Festival look" turns it off.
 *
 * Indian festivals follow the moon, so their dates change every year: they are listed per year below.
 * Add the next year's dates once a year (a festival with no date for this year simply does not show).
 * Dates checked for 2026 and 2027; 2028 is from published calendars and worth a second look in late 2027.
 *
 * fx: what drifts across the top bar: 'snow' (white flakes fall), 'confetti' (coloured bits fall), 'sparkle' (lights twinkle).
 */
export const FESTIVALS = [
  { id: 'sankranti', name: 'Makar Sankranti', greeting: 'Happy Makar Sankranti', side: '#0e3a5c', accent: '#e8731a', fx: 'confetti', fxColors: ['#ffb02e', '#ff4d6d', '#2ec4ff'],
    dates: { 2026: '01-14', 2027: '01-15', 2028: '01-15' } },
  { id: 'republic', name: 'Republic Day', greeting: 'Happy Republic Day', side: '#0b4d2c', accent: '#e8741a', fx: 'confetti', fxColors: ['#ff9933', '#ffffff', '#138808'],
    every: '01-26' },
  { id: 'shivratri', name: 'Maha Shivratri', greeting: 'Happy Maha Shivratri', side: '#1b2340', accent: '#3a6fd8', fx: 'sparkle', fxColors: ['#dfe8ff', '#9fb8ff', '#ffffff'],
    dates: { 2026: '02-15', 2027: '03-06', 2028: '02-23' } },
  { id: 'holi', name: 'Holi', greeting: 'Happy Holi', side: '#4a1b6b', accent: '#e8318a', fx: 'confetti', fxColors: ['#ff3fa4', '#ffd23f', '#3fd2ff', '#5cff7a', '#b85cff'],
    dates: { 2026: '03-04', 2027: '03-22', 2028: '03-11' } },
  { id: 'eid', name: 'Eid', greeting: 'Eid Mubarak', side: '#0b3d36', accent: '#1f8a6e', fx: 'sparkle', fxColors: ['#ffd76a', '#fff3c4', '#ffffff'],
    dates: { 2026: '03-20', 2027: '03-10', 2028: '02-27' } },
  { id: 'ramnavami', name: 'Ram Navami', greeting: 'Happy Ram Navami', side: '#5a2a0c', accent: '#d9661f', fx: 'sparkle', fxColors: ['#ffcf5c', '#ffe9a8', '#ff9a3c'],
    dates: { 2026: '03-26', 2027: '04-15', 2028: '04-03' } },
  { id: 'independence', name: 'Independence Day', greeting: 'Happy Independence Day', side: '#0b4d2c', accent: '#e8741a', fx: 'confetti', fxColors: ['#ff9933', '#ffffff', '#138808'],
    every: '08-15' },
  { id: 'rakhi', name: 'Raksha Bandhan', greeting: 'Happy Raksha Bandhan', side: '#6b1238', accent: '#d6336c', fx: 'confetti', fxColors: ['#ffd23f', '#ff5c8a', '#ffffff'],
    dates: { 2026: '08-28', 2027: '08-17', 2028: '08-05' } },
  { id: 'janmashtami', name: 'Janmashtami', greeting: 'Happy Janmashtami', side: '#10285a', accent: '#2563eb', fx: 'sparkle', fxColors: ['#ffd76a', '#3fd2a0', '#7ab8ff'],
    dates: { 2026: '09-04', 2027: '08-25', 2028: '08-13' } },
  { id: 'ganesh', name: 'Ganesh Chaturthi', greeting: 'Ganpati Bappa Morya', side: '#6a2c05', accent: '#ea7a0e', fx: 'confetti', fxColors: ['#ffb000', '#ff6a00', '#ffe066'],
    dates: { 2026: '09-14', 2027: '09-04', 2028: '08-23' } },
  { id: 'dussehra', name: 'Navratri and Dussehra', greeting: 'Happy Dussehra', side: '#5c0d2a', accent: '#d0182e', fx: 'confetti', fxColors: ['#ff3b3b', '#ffd23f', '#ff7ad9', '#3fd2ff'],
    dates: { 2026: '10-20', 2027: '10-09', 2028: '09-27' } },
  { id: 'diwali', name: 'Diwali', greeting: 'Happy Diwali', side: '#2a1238', accent: '#c98a0b', fx: 'sparkle', fxColors: ['#ffd23f', '#ffb000', '#fff1b0'],
    dates: { 2026: '11-08', 2027: '10-29', 2028: '10-17' } },
  { id: 'christmas', name: 'Christmas', greeting: 'Merry Christmas', side: '#0f3d2a', accent: '#c62828', fx: 'snow', fxColors: ['#ffffff', '#ffffff', '#e8f4ff'], bulbs: ['#ff3b3b', '#36d16b', '#ffd23f', '#3aa0ff', '#ff7ad9'],
    every: '12-25' },
];

const DAY = 86400000;
const LEAD = 15;   // days before the festival the look comes on
const AFTER = 1;   // and it stays one day after

/** The festival's day in a year (local midnight), or null when that year has no date listed. */
function dayOf(f, year) {
  const md = f.every || f.dates?.[year];
  if (!md) return null;
  const [m, d] = md.split('-').map(Number);
  return new Date(year, m - 1, d);
}

/* ---- The Admin's festival list (Festivals page, server) is the one that counts once it has answered ----
   FestivalProvider passes the server's festival of the day here. Until it answers (or with no sign-in, as on
   the public live office page) the built-in list above is used. */
let SERVER = undefined;   // undefined: not asked yet; null: the server says no festival today
const SERVER_IDS = { 'republic-day': 'republic', 'in-independence': 'independence', 'eid-al-fitr': 'eid', 'eid-al-adha': 'eid',
  'raksha-bandhan': 'rakhi', 'ganesh-chaturthi': 'ganesh', 'maha-shivratri': 'shivratri' };
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);
const toHex = (a) => '#' + a.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const shade = (h, t) => toHex(hexRgb(h).map((v) => v * (1 - t)));
const FX_OF_ICON = { tree: 'snow', diya: 'sparkle', moon: 'sparkle', star: 'sparkle', flame: 'sparkle', fireworks: 'sparkle', usflag: 'confetti', tricolor: 'confetti' };
/** A festival from the server as a look: one of ours when we know it (its colours, effect and 3D greeting), else
 *  made from the two colours the Admin picked. The server's own name, greeting and day count are kept. */
function fromServer(f) {
  if (!f) return null;
  const known = FESTIVALS.find((x) => x.id === (SERVER_IDS[f.fkey] || f.fkey));
  const day = new Date(`${f.date}T00:00:00`);
  const c1 = /^#[0-9a-f]{6}$/i.test(f.color1 || '') ? f.color1 : '#c62828', c2 = /^#[0-9a-f]{6}$/i.test(f.color2 || '') ? f.color2 : '#1e7b34';
  const base = known || { id: f.fkey, side: shade(c2, 0.55), accent: c1, fx: FX_OF_ICON[f.icon] || 'confetti', fxColors: [c1, c2, '#ffffff'] };
  return { ...base, name: f.name || base.name, greeting: (known?.greeting) || f.greeting || `Happy ${f.name}`, icon: f.icon, day, daysLeft: f.days };
}
const listeners = new Set();
export const onFestivalChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
/** Called by FestivalProvider with the server's festival of the day (or null). */
export function setServerFestival(f) {
  SERVER = f || null;
  listeners.forEach((fn) => { try { fn(); } catch { /* keep going */ } });
}

/** The festival whose look is on today: the Admin's list once the server has answered, else the built-in one. */
export function currentFestival(now = new Date()) {
  if (SERVER !== undefined) return fromServer(SERVER);
  return builtInFestival(now);
}

/** From the built-in list: of the festivals in their window, the one whose day comes first. */
export function builtInFestival(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let best = null;
  for (const f of FESTIVALS) {
    for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
      const day = dayOf(f, y);
      if (!day) continue;
      const diff = Math.round((day - today) / DAY);            // days until the festival (negative after it)
      if (diff > LEAD || diff < -AFTER) continue;
      if (!best || day < best.day) best = { ...f, day, daysLeft: diff };
    }
  }
  return best;
}

/** "until 9 Nov" for the Preferences hint. */
export const festivalUntil = (f) => new Date(f.day.getTime() + AFTER * DAY).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
