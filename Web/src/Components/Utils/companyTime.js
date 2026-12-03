// Company time zone. The Admin picks one zone (Preferences → Region) and the whole app runs on it:
// every date and time shown, "today" on every screen, attendance and reports.
//
// - Desktop app: the window itself is switched to the zone (electron/main.cjs), so every clock and calendar follows.
// - Browser and phone: every date the app formats (toLocaleString…, Intl.DateTimeFormat) defaults to the zone.
import { api } from '../Screen/Office/officeCommon';

const KEY = 'gbt_company_tz';
const OrigDTF = Intl.DateTimeFormat;
const listeners = new Set();

const valid = (z) => { try { new OrigDTF('en-US', { timeZone: z }); return !!z; } catch { return false; } };

let tz = (() => { try { const z = localStorage.getItem(KEY) || ''; return valid(z) ? z : ''; } catch { return ''; } })();

/** The zone this page's own clock runs on right now (in the desktop app this is already the company zone). */
export const deviceTimeZone = () => { try { return new OrigDTF().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

/** The company zone; this device's zone until the server has told us. */
export const companyTimeZone = () => tz || deviceTimeZone();

const tellDesktop = () => { try { if (tz) window.electronAPI?.setCompanyTimeZone?.(tz); } catch { /* not the desktop app */ } };

/** Use a zone everywhere in this app (from the server, or right after the Admin changes it). */
export function applyCompanyZone(z) {
  if (!valid(z)) return;
  const changed = z !== tz;
  tz = z;
  try { localStorage.setItem(KEY, z); } catch { /* private mode */ }
  tellDesktop();
  if (changed) listeners.forEach((fn) => { try { fn(z); } catch { /* listener failed */ } });
}

/** Hear when the company zone changes. Returns a function that stops listening. */
export const onCompanyZoneChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** Ask the server for the company zone (signed-in only). */
export async function loadCompanyTimeZone() {
  try {
    if (!localStorage.getItem('token') || localStorage.getItem('IsLoggedIn') !== '1') return;
    const r = await api('getCompanyTimeZone', {});
    if (r?.error === 'False' && r.data?.time_zone) applyCompanyZone(r.data.time_zone);
  } catch { /* keep the last known zone */ }
}

/** Wall-clock parts of a moment in the company zone. */
export function companyParts(d = new Date()) {
  const o = {};
  new OrigDTF('en-US', { timeZone: companyTimeZone(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).forEach((p) => { o[p.type] = p.value; });
  return { year: +o.year, month: +o.month, day: +o.day, hour: +o.hour % 24, minute: +o.minute, second: +o.second };
}

const pad = (n) => String(n).padStart(2, '0');

/** "YYYY-MM-DD" of a moment (default: now) in the company zone. */
export function companyYmd(d = new Date()) {
  const p = companyParts(d instanceof Date ? d : new Date(d));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** "YYYY-MM-DDTHH:MM" of a moment in the company zone (for datetime-local inputs). */
export function companyLocalInput(d = new Date()) {
  const p = companyParts(d);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

// ─── Every formatted date defaults to the company zone ───
// Code that names a zone keeps it; code that names none gets the company's.
(() => {
  if (typeof window === 'undefined' || window.__gbtCompanyZonePatched) return;
  window.__gbtCompanyZonePatched = true;
  const withZone = (opts) => (opts && opts.timeZone ? opts : { ...(opts || {}), timeZone: companyTimeZone() });
  const P = Date.prototype;
  ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'].forEach((m) => {
    const orig = P[m];
    P[m] = function (locales, opts) { return orig.call(this, locales, withZone(opts)); };
  });
  function DateTimeFormat(locales, opts) { return new OrigDTF(locales, withZone(opts)); }
  DateTimeFormat.prototype = OrigDTF.prototype;
  DateTimeFormat.supportedLocalesOf = OrigDTF.supportedLocalesOf.bind(OrigDTF);
  Intl.DateTimeFormat = DateTimeFormat;
  tellDesktop();
})();
