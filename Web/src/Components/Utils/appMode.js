import { isPhoneApp } from './platform';
import { narrowToCategories, categoryHides } from './workspaceCategories';
/**
 * One-app addresses. The same build runs at every address; the first part of the host name decides what it shows:
 *
 *   office.geniusbridgetech.com       everything
 *   mail.geniusbridgetech.com         only Mail
 *   meet.geniusbridgetech.com         only Meet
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
  attendance: { id: 'attendance', name: 'GBT Attendance', label: 'Attendance', home: '/Attendance', paths: ['/Attendance', '/Calendar'], rail: ['attendance'], tagline: 'Punch in, breaks and your hours' },
  chat: { id: 'chat', name: 'GBT Chat', label: 'Chat', home: '/GBTConnect', paths: ['/GBTConnect', '/Activity'], rail: ['home', 'dms', 'activity'], tagline: 'Team chat and calls' },
};
// Sales only: while this is true, staff on the full Office address (and the desktop app) see only the Sales,
// Chat and Users screens. Candidates and personal accounts are not affected. Set it to false to bring every screen back.
export const SALES_ONLY = true;
const SALES_APP = { id: 'sales', name: 'GBT Sales', label: 'Sales', home: '/Dashboard', paths: ['/Dashboard', '/AutoApply', '/ResumeMaker', '/Sales', '/SalesCrew', '/MyCandidates', '/Payments', '/Users', '/GBTConnect', '/Activity', '/Attendance', '/Calendar', '/Reports', '/Mail', '/Meet', '/Docs', '/Sheets', '/Agents', '/Bot', '/Phone', '/Social', '/HR', '/Voice', '/Tickets', '/Board', '/GBTDesk', '/Workspace3D'], rail: ['board', 'dashboard', 'sales', 'candidates', 'chat', 'attendance', 'reports', 'mail', 'meet', 'docs', 'sheets', 'users', 'autoapply', 'resume'], tagline: 'Sales, chat and users' };
const ALIASES = { sheets: 'excel', sheet: 'excel', connect: 'chat', meeting: 'meet', email: 'mail', doc: 'docs' };
// Pages every address keeps: your profile and the legal / sign-in helper pages
// Login History opens anywhere so others see its "not allowed" message instead of being sent away (it is in no menu for them)
const ALWAYS = ['/Profile', '/Terms', '/Privacy', '/DesktopSignIn', '/Download', '/Consent', '/Agreement', '/ID', '/LoginHistory'];

const detect = () => {
  if (typeof window === 'undefined') return null;
  const parts = String(window.location.hostname || '').toLowerCase().split('.');
  if (parts.length < 2) return null; // plain "localhost"
  const first = parts[0];
  return APPS[ALIASES[first] || first] || null;
};
const DETECTED = detect();
const salesOnly = () => {
  if (DETECTED || !SALES_ONLY) return false;
  try {
    const type = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '0', 10) || 0;
    return type >= 1 && type <= 4 && localStorage.getItem('accountKind') !== 'personal';
  } catch { return false; }
};
/** May the signed-in person use Sales? Admin, HR, Managers and the Sales department (the server checks the same). */
export const canUseSales = () => {
  try {
    const type = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '0', 10) || 0;
    if ([1, 2, 3].includes(type)) return true;
    const team = String(JSON.parse(localStorage.getItem('userdata') || '{}')?.team || '').toUpperCase();
    return type === 4 && team === 'SALES';
  } catch { return false; }
};
// Recruiters outside Sales: the same mode without the Sales screen; My candidates is their home
const NO_SALES_APP = { ...SALES_APP, home: '/Dashboard', paths: SALES_APP.paths.filter((p) => p !== '/Sales' && p !== '/SalesCrew'), rail: SALES_APP.rail.filter((r) => r !== 'sales') };
// HR: hiring new staff is their home; no Sales or Users (and no recruiter Candidates screen). They send their own work report too
const HR_HIDDEN = ['/Sales', '/SalesCrew', '/Users', '/MyCandidates'];
const HR_APP = { ...SALES_APP, name: 'GBT Office', tagline: 'Hiring, chat and attendance', home: '/Dashboard', paths: ['/Hiring', '/IdCards', '/Shifts', '/BGC', ...SALES_APP.paths.filter((p) => !HR_HIDDEN.includes(p))], rail: ['hiring', ...SALES_APP.rail.filter((r) => !['sales', 'users', 'candidates'].includes(r))] };
// Admin and Managers: everything in Sales mode, plus Hiring (they approve new staff)
const MGMT_APP = { ...SALES_APP, paths: [...SALES_APP.paths, '/Hiring', '/IdCards', '/BGC', '/Shifts'], rail: [...SALES_APP.rail, 'hiring'] };
// The Sales team's own recruiters: no "My candidates" screen (that is for recruiters outside Sales)
const SALES_TEAM_APP = { ...SALES_APP, paths: SALES_APP.paths.filter((p) => p !== '/MyCandidates'), rail: SALES_APP.rail.filter((r) => r !== 'candidates') };
// Office departments (IT, Support, Social Media, BGC): no Sales and no candidates.
// Social Media keeps the Social page; BGC gets the background check page.
const teamNow = () => { try { return String(JSON.parse(localStorage.getItem('userdata') || '{}')?.team || '').toUpperCase(); } catch { return ''; } };
const OFFICE_TEAMS = ['IT', 'SUPPORT', 'SOCIAL', 'BGC'];
const officeApp = (team) => ({
  ...NO_SALES_APP, name: 'GBT Office', tagline: 'Chat, mail and attendance',
  paths: [...NO_SALES_APP.paths.filter((p) => p !== '/MyCandidates' && p !== '/Board' && (p !== '/Social' || team === 'SOCIAL')), ...(team === 'BGC' ? ['/BGC'] : [])],
  rail: NO_SALES_APP.rail.filter((r) => r !== 'candidates' && r !== 'board'),
});
// Admin only: Billing (tax invoices), Expenses, Payroll, Calling, Cameras (office CCTV) and Login History
const ADMIN_APP = { ...MGMT_APP, paths: [...MGMT_APP.paths, '/Capture', '/Billing', '/Payments', '/Expenses', '/Payroll', '/Calling', '/Cameras', '/Security', '/Shifts', '/Website', '/LoginHistory'], rail: [...MGMT_APP.rail.filter((r) => r !== 'users'), 'billing', 'expenses', 'payroll', 'cameras', 'users', 'capture', 'autoapply', 'resume'] };
// Phone app (iPhone / Android) for recruiters, Sales, HR and Managers: only Attendance, Calendar, Profile and GBT Bot.
// Everything else is on the computer (desktop app or website).
const PHONE_STAFF_APP = { id: 'phonestaff', name: 'GBT Office', label: 'Attendance', home: '/Attendance', paths: ['/Attendance', '/Calendar', '/Parents', '/Bot', '/HR', '/Hiring', '/Voice', '/Tickets', '/Board'], rail: ['attendance'], tagline: 'Attendance, parents, calendar and profile' };
const phoneStaff = () => {
  try {
    const t = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '0', 10) || 0;
    return isPhoneApp() && [2, 3, 4].includes(t) && localStorage.getItem('accountKind') !== 'personal';
  } catch { return false; }
};
const userTypeNow = () => { try { return parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '0', 10) || 0; } catch { return 0; } };
// Worked out on each call: who is signed in can change without a reload
// Chat on the phone only when an Admin has turned it on for this person (AuthLayout stores it as phoneChat)
export const phoneChatAllowed = () => { try { return localStorage.getItem('phoneChat') === '1'; } catch { return false; } };
// Recruiters and Sales (type 4) also get their daily work on the phone: dashboard, today's report and their candidates
const PHONE_WORK_PATHS = ['/Dashboard', '/Reports', '/MyCandidates', '/CandidateUpdates', '/Sales'];
const phoneStaffApp = () => {
  // Managers do everyone's work (HR, recruiter, Sales), so on the phone they get every page they have on the computer.
  // Chat stays an Admin switch per person.
  const mgr = userTypeNow() === 3 ? MGMT_APP.paths.filter((p) => !['/GBTConnect', '/Activity'].includes(p)) : [];
  // HR set up shifts and power hours, so they get Shifts on the phone too (Managers have it in their list above)
  const paths = [...new Set([...PHONE_STAFF_APP.paths, ...(userTypeNow() === 2 ? ['/Shifts', '/Reports'] : []), ...(userTypeNow() === 4 ? PHONE_WORK_PATHS : []), ...mgr, ...(phoneChatAllowed() ? ['/GBTConnect', '/Activity'] : [])])];
  return { ...PHONE_STAFF_APP, paths, rail: phoneChatAllowed() ? [...PHONE_STAFF_APP.rail, 'chat'] : PHONE_STAFF_APP.rail };
};
// Payroll for HR only while an Admin keeps it switched on (AuthLayout stores it as payrollAccess)
export const hrPayrollAllowed = () => { try { return localStorage.getItem('payrollAccess') === '1'; } catch { return false; } };
const hrApp = () => (hrPayrollAllowed() ? { ...HR_APP, paths: [...HR_APP.paths, '/Payroll'], rail: [...HR_APP.rail, 'payroll'] } : HR_APP);
// The Team board is only for Admin, Managers and recruiters (staff with no team): not HR, Sales or any other team
// the Team board: Admin, Managers and recruiters (staff outside Sales and the office teams, as on the Users screen)
const boardAllowed = () => [1, 3].includes(userTypeNow()) || (userTypeNow() === 4 && !['SALES', 'IT', 'SUPPORT', 'SOCIAL', 'BGC'].includes(String(teamNow() || '').toUpperCase()));
const noBoard = (a) => (!a || boardAllowed() || !a.paths.includes('/Board') ? a : { ...a, paths: a.paths.filter((p) => p !== '/Board'), rail: a.rail.filter((r) => r !== 'board') });
// a workspace made for some categories (Hotel, CRM…) shows only their screens; one-app addresses stay as they are
const current = () => (DETECTED ? noBoard(currentRaw()) : narrowToCategories(noBoard(currentRaw())));
const currentRaw = () => DETECTED || (phoneStaff() ? phoneStaffApp() : null) || (salesOnly() ? (userTypeNow() === 2 ? hrApp() : userTypeNow() === 1 ? ADMIN_APP : userTypeNow() === 3 ? MGMT_APP : canUseSales() ? (userTypeNow() === 4 ? SALES_TEAM_APP : SALES_APP) : (userTypeNow() === 4 && OFFICE_TEAMS.includes(teamNow())) ? officeApp(teamNow()) : NO_SALES_APP) : null);

/** The single app this address is for, or null on the full Office address. */
export const appMode = () => current();
export const appName = () => (current() ? current().name : 'GBT Office');
const under = (pathname, p) => pathname === p || pathname.startsWith(`${p}/`);
/** True when the page may be shown at this address. */
export const pathAllowed = (pathname) => { const c = current(); return !c || ALWAYS.some((p) => under(pathname, p)) || c.paths.some((p) => under(pathname, p)); };
/** Menu / tab entries that belong at this address. */
export const itemAllowed = (path) => { if (categoryHides().paths.has(path)) return false; const c = current(); return !c || c.paths.includes(path); };

/** Which apps each kind of account has (the server enforces the same). */
export const appAvailable = ({ candidate, personal }) => {
  const c = current();
  if (!c) return true;
  if (candidate) return ['mail', 'docs', 'excel', 'chat'].includes(c.id);
  if (personal) return ['mail', 'docs', 'excel'].includes(c.id);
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
/**
 * Where meeting invite links point. Always an address that is known to work:
 *   - the page the person is on (office.…, or meet.… when they are using the Meet address itself)
 *   - the Office address for the desktop app, which has no web address of its own
 * Links never point at a one-app address the person is not already on, because that address may not be set up.
 */
export const meetBase = () => {
  if (typeof window === 'undefined') return '';
  const local = window.location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
  // The desktop app (and a local copy) talking to the live server: outside people need the public Office address
  let liveApi = false;
  try { liveApi = new URL(window.API_BASE_URL || '').hostname.toLowerCase().endsWith(SUITE_DOMAIN); } catch { /* no API address */ }
  // The phone app's own address (capacitor://localhost) opens nowhere else: outside people always get the public Office address
  let phone = window.location.protocol === 'capacitor:';
  try { phone = phone || !!window.Capacitor?.isNativePlatform?.(); } catch { /* not the phone app */ }
  if (window.location.protocol === 'file:' || phone || (local && liveApi)) return `https://office.${SUITE_DOMAIN}/`;
  return `${window.location.origin}${window.location.pathname}`;
};
