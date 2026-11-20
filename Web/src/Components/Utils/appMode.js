/**
 * One-app addresses. The same build runs at every address; the first part of the host name decides what it shows:
 *
 *   office.geniusbridgetech.com       everything
 *   mail.geniusbridgetech.com         only Mail
 *   meet.geniusbridgetech.com         only Meet (outside guests join here)
 *   docs.geniusbridgetech.com         only Docs
 *   excel.geniusbridgetech.com        only Sheets
 *   attendance.geniusbridgetech.com   only Attendance
 *   chat.geniusbridgetech.com         only Chat
 *
 * All of them talk to the same Office API. For a local test use mail.localhost, meet.localhost, …
 */
export const SUITE_DOMAIN = 'geniusbridgetech.com';

const APPS = {
  mail: { id: 'mail', name: 'GBT Mail', label: 'Mail', home: '/Mail', paths: ['/Mail'], rail: ['mail'], tagline: 'Email for your team' },
  meet: { id: 'meet', name: 'GBT Meet', label: 'Meet', home: '/Meet', paths: ['/Meet'], rail: ['meet'], tagline: 'Video meetings with screen sharing' },
  docs: { id: 'docs', name: 'GBT Docs', label: 'Docs', home: '/Docs', paths: ['/Docs'], rail: ['docs'], tagline: 'Documents that open and save Word files' },
  excel: { id: 'excel', name: 'GBT Sheets', label: 'Sheets', home: '/Sheets', paths: ['/Sheets'], rail: ['sheets'], tagline: 'Spreadsheets that open and save Excel files' },
  attendance: { id: 'attendance', name: 'GBT Attendance', label: 'Attendance', home: '/Attendance', paths: ['/Attendance'], rail: ['attendance'], tagline: 'Punch in, breaks and your hours' },
  chat: { id: 'chat', name: 'GBT Chat', label: 'Chat', home: '/GBTConnect', paths: ['/GBTConnect', '/Activity'], rail: ['home', 'dms', 'activity'], tagline: 'Team chat and calls' },
};
const ALIASES = { sheets: 'excel', sheet: 'excel', connect: 'chat', meeting: 'meet', email: 'mail', doc: 'docs' };
// Pages every address keeps: your profile and the legal / sign-in helper pages
const ALWAYS = ['/Profile', '/Terms', '/Privacy', '/DesktopSignIn'];

const detect = () => {
  if (typeof window === 'undefined') return null;
  const parts = String(window.location.hostname || '').toLowerCase().split('.');
  if (parts.length < 2) return null; // plain "localhost"
  const first = parts[0];
  return APPS[ALIASES[first] || first] || null;
};
const CURRENT = detect();

/** The single app this address is for, or null on the full Office address. */
export const appMode = () => CURRENT;
export const appName = () => (CURRENT ? CURRENT.name : 'GBT Office');
const under = (pathname, p) => pathname === p || pathname.startsWith(`${p}/`);
/** True when the page may be shown at this address. */
export const pathAllowed = (pathname) => !CURRENT || ALWAYS.some((p) => under(pathname, p)) || CURRENT.paths.some((p) => under(pathname, p));
/** Menu / tab entries that belong at this address. */
export const itemAllowed = (path) => !CURRENT || CURRENT.paths.includes(path);

/** Which apps each kind of account has (the server enforces the same). */
export const appAvailable = ({ candidate, personal }) => {
  if (!CURRENT) return true;
  if (candidate) return ['mail', 'docs', 'excel', 'chat'].includes(CURRENT.id);
  if (personal) return ['mail', 'docs', 'excel'].includes(CURRENT.id);
  return true;
};

/** Address of another app in the suite, e.g. suiteUrl('meet') → https://meet.geniusbridgetech.com/ (null when it can't be worked out). */
export const suiteUrl = (sub) => {
  if (typeof window === 'undefined') return null;
  const { protocol, hostname, port } = window.location;
  const host = String(hostname || '').toLowerCase();
  if (protocol === 'file:' || host === SUITE_DOMAIN || host.endsWith(`.${SUITE_DOMAIN}`)) return `https://${sub}.${SUITE_DOMAIN}/`;
  if (host.endsWith('.localhost')) return `${protocol}//${sub}.localhost${port ? `:${port}` : ''}/`; // local test of the one-app addresses
  return null;
};
/** Where meeting invite links point: the Meet address when the app is on the company domain, else this page. */
export const meetBase = () => suiteUrl('meet') || `${window.location.origin}${window.location.pathname}`;
