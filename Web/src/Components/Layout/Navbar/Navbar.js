import React, { useState, useEffect, useMemo, useRef, useContext } from 'react';
import { forgetPhonePush } from '../../Utils/PhonePush';
import { tellServerSignOut } from '../../Backend/Backend';
import WorkspaceMenu from './WorkspaceMenu';
import { isInstalledApp } from '../../Utils/platform';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { NavPill } from '../../Utils/Motion/Motion';
import { appMode, appName, itemAllowed, suiteUrl, canUseSales, hrPayrollAllowed } from '../../Utils/appMode';
import { hasCloudVoice } from '../../Voice/voiceApi';
import { openHelp } from '../../Utils/HelpTour/HelpTour';
import {
  LayoutDashboard,
  TrendingUp,
  BriefcaseBusiness,
  GraduationCap,
  Users,
  User,
  UserCheck,
  FileCode2,
  LogOut,
  Sun,
  Moon,
  Star,
  ChevronDown,
  Menu,
  X,
  Megaphone,
  Send,
  Video,
  FileText,
  ShieldCheck,
  Award,
  MessagesSquare,
  Search,
  CornerDownLeft,
  Home as HomeIcon,
  MessageCircle,
  Bell,
  Hash,
  Plus,
  SquarePen,
  ArrowLeft,
  ArrowRight,
  Mail as MailIcon,
  Sheet as SheetIcon,
  NotebookText,
  ListChecks,
  CircleHelp,
  CalendarDays,
  ClipboardList,
  HeartHandshake,
  PartyPopper,
  Cctv,
  UserPlus as LinkedInIcon,
  UserRoundCheck,
  Globe,
  History,
  MonitorPlay,
  MonitorSmartphone,
  Boxes,
  CalendarClock,
  ListTodo,
  Receipt,
  Wallet,
  Banknote,
  PanelLeftClose,
  PanelLeftOpen,
  Clock,
  Bot,
  Settings,
  ShieldAlert,
  Share2,
  Mic,
  PhoneCall,
  LifeBuoy, Presentation, WandSparkles,
} from 'lucide-react';
import SocketContext from '../../context/SocketContext';
import { api as officeApi } from '../../Screen/Office/officeCommon';
import { isPersonal, workspaceName } from '../../Utils/workspace';
import { useChatNav } from '../../context/ChatNavContext';
import { convTitle } from '../../Screen/GBTConnect/chat/ChatList';
import { listTime, initials as chatInitials, avatarColor } from '../../Screen/GBTConnect/chat/format';
import { useAuth } from '../../context/AuthContext';
import { myRoleLabel, getCurrentUser, getCurrentUserType, getCurrentUserTeam, isManagementType, isSalesUser, manageableTypes, roleLabel, teamLabel, isCandidateUser, isOfficeTeam } from '../../Utils/roles';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { playLogout } from '../../Sound/SoundManager';
import { FestivalLogo } from '../../Utils/Festival/Festival';
import SignOutModal from './SignOutModal';
import ProfileMenu, { PrefsEffects } from './ProfileMenu';
import Preferences from './Preferences';
import NotificationBell from './NotificationBell';
import { BotButton, BotFace, openBot, botAllowed } from '../../Screen/Agents/GBTBot';
import SetReminderButton from '../../Utils/Reminder/SetReminder';
import { usePrefs, getPrefs, isHiddenPerson, shownStatus } from '../../Utils/Prefs/prefs';
import { useCalls } from '../../Calls/CallProvider';

const PRESET_EMOJIS = { dev: '👨‍💻', leader: '👩‍💼', rocket: '🚀', cyber: '⚡', crown: '👑', star: '🌟' };

const initials = (str) => {
  if (!str) return 'U';
  const parts = str.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return str.trim().charAt(0).toUpperCase();
};

/** Who is signed in, and which pages they may open (the server enforces the same rules). */
function useWorkspace() {
  const [avatar, setAvatar] = useState(() => localStorage.getItem('userAvatar') || '');
  const [preset, setPreset] = useState(() => localStorage.getItem('userAvatarPreset') || '');
  useEffect(() => {
    const sync = () => {
      setAvatar(localStorage.getItem('userAvatar') || '');
      setPreset(localStorage.getItem('userAvatarPreset') || '');
    };
    window.addEventListener('user_avatar_updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('user_avatar_updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const username = localStorage.getItem('username') || localStorage.getItem('savedUsername') || 'Admin';
  const name = localStorage.getItem('name') || getCurrentUser().name || username;
  const type = getCurrentUserType();
  const team = getCurrentUserTeam();
  const role = (Number(type) === getCurrentUserType() ? myRoleLabel() : roleLabel(type)) + (team ? ` · ${teamLabel(team)}` : '');
  const mgmt = isManagementType(type);
  const staff = type === 4;
  // IT, Support and Social Media do not work with candidates
  const office = staff && isOfficeTeam(team);
  const recruiting = staff && !office;
  const inTeam = (t) => mgmt || team === t;

  const personal = isPersonal();
  const candidate = isCandidateUser();
  const cloudVoice = hasCloudVoice();
  const sections = useMemo(() => (candidate ? [
    {
      title: 'Workspace',
      items: [
        { label: 'My application', path: '/Home', icon: LayoutDashboard, show: true },
        { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare, title: 'Message the team working on your application', show: true },
        { label: 'Pending tasks', path: '/MyTasks', icon: ListTodo, title: 'Things your team needs from you', show: true },
        { label: 'Interviews', path: '/MyInterviews', icon: CalendarClock, title: 'Your interview times and meeting links', show: true },
        { label: 'Daily report', path: '/MyReport', icon: ClipboardList, title: 'What your team did for you each day', show: true },
        { label: 'Mail', path: '/Mail', icon: MailIcon, show: true, badge: 'mail' },
        { label: 'Docs', path: '/Docs', icon: NotebookText, show: true },
        { label: 'Sheets', path: '/Sheets', icon: SheetIcon, show: true },
      ],
    },
  ] : personal ? [
    {
      title: 'Workspace',
      items: [
        { label: 'Home', path: '/Home', icon: LayoutDashboard, show: true },
        { label: 'Mail', path: '/Mail', icon: MailIcon, title: 'Email: inbox, sent, drafts and labels', show: true, badge: 'mail' },
        { label: 'Docs', path: '/Docs', icon: NotebookText, title: 'Documents (opens and saves Word files)', show: true },
        { label: 'Sheets', path: '/Sheets', icon: SheetIcon, title: 'Spreadsheets (opens and saves Excel files)', show: true },
      ],
    },
  ] : [
    {
      title: 'Workspace',
      items: [
        { label: 'Dashboard', path: appMode() ? '/Dashboard' : '/Home', icon: LayoutDashboard, show: true },
        { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare, title: 'GBTConnect: team chat and calls', show: true },
        { label: 'Meet', path: '/Meet', icon: Video, title: 'Video meetings with screen sharing', show: true },
        { label: 'Mail', path: '/Mail', icon: MailIcon, title: 'Email: inbox, sent, drafts and labels', show: true, badge: 'mail' },
        { label: 'Docs', path: '/Docs', icon: NotebookText, title: 'Documents (opens and saves Word files)', show: true },
        { label: 'Sheets', path: '/Sheets', icon: SheetIcon, title: 'Spreadsheets (opens and saves Excel files)', show: true },
        { label: 'Attendance', path: '/Attendance', icon: UserCheck, show: true },
        { label: 'Calendar', path: '/Calendar', icon: CalendarDays, title: 'Holidays, leave and days worked', show: true },
        { label: 'Browser', path: '/Browser', icon: Globe, title: 'Work browser (in the desktop app): open websites without leaving GBT Office', show: true,
          // Admin and Managers: the browsing report and the live screens open from here
          children: (type === 1 || type === 3) ? [
            { label: 'Browsing report', path: '/BrowsingReport', icon: History, title: 'Websites each person opened in the work browser, and who is working right now' },
            { label: 'Live screens', path: '/LiveScreens', icon: MonitorPlay, title: 'A live mini screen of each person’s work browser' },
          ] : null },
        { label: 'GBTDesk', path: '/GBTDesk', icon: MonitorSmartphone, title: 'Remote connect to any office PC by its ID, like AnyDesk', show: [1, 2, 3, 4].includes(type) },
        { label: '3D Workspace', path: '/Workspace3D', icon: Boxes, title: 'A 3D office of your team: see who is active, click a person to chat, connect or view activity', show: [1, 2, 3, 4].includes(type) },
        { label: 'Work reports', path: '/Reports', icon: ClipboardList, title: 'Daily work report: submit yours, or read your team’s', show: true },
        { label: 'Team board', path: '/Board', icon: Presentation, title: 'Each recruiter’s candidates with role and time, like the office whiteboard', show: [1, 3].includes(type) || (type === 4 && !isOfficeTeam(getCurrentUserTeam()) && String(getCurrentUserTeam() || '').toUpperCase() !== 'SALES') },
        { label: 'Tickets', path: '/Tickets', icon: LifeBuoy, title: 'Ask Support for help. Support can pass a ticket to IT', show: [1, 2, 3, 4].includes(type) },
        { label: mgmt ? 'HR desk' : 'Leave and exit', path: '/HR', icon: mgmt ? BriefcaseBusiness : CalendarClock, title: mgmt ? 'Leave, resignations, warnings, salary, documents and the daily HR report' : 'Ask for leave, read notices from HR, or resign', show: true },
        { label: 'Parents', path: '/Parents', icon: HeartHandshake, title: 'Consent from parents (video and signature) before a trip or event', show: true },
        { label: 'Playbooks', path: '/Playbooks', icon: ListChecks, title: 'Step-by-step routines the app walks you through', show: true },
        { label: 'Voice assistant', path: '/Voice', icon: Mic, title: 'Ask GBT Bot by voice, in Hindi or English', show: type !== 5 },
        { label: 'AI Hub', path: '/Agents', icon: Bot, title: 'AI assistants (Claude, ChatGPT), automations and connections', show: type !== 5 },
      ],
    },
    {
      title: 'Candidates',
      items: [
        { label: 'My candidates', path: '/MyCandidates', icon: GraduationCap, title: 'The candidates assigned to you', show: recruiting },
        { label: 'Candidate updates', path: '/CandidateUpdates', icon: UserRoundCheck, title: 'Daily candidate update: interviews, calls, screenings, prospects', show: !office },
        { label: 'Website', path: '/Website', icon: Globe, title: 'Leads, job applications and reviews from geniusbridgetech.com', show: mgmt },
        { label: 'Social', path: '/Social', icon: Share2, title: 'Connect your social accounts and post to all of them from one place', show: mgmt || recruiting || team === 'SOCIAL' },
        { label: 'Sales', path: '/Sales', icon: TrendingUp, show: inTeam('SALES') },
        { label: 'LinkedIn leads', path: '/LinkedInLeads', icon: LinkedInIcon, title: 'Connection requests from the GBT Sales Helper, and who joined', show: inTeam('SALES') },
        { label: 'LinkedIn Bot', path: '/LinkedInBot', icon: Bot, title: 'Automated LinkedIn outreach, 10 approach messages & live seat tracker', show: isSalesUser() },
        { label: 'Resumes', path: '/Resumes', icon: FileText, show: mgmt || recruiting },
        { label: 'Auto Apply', path: '/AutoApply', icon: WandSparkles, title: 'Apply to jobs for candidates automatically', show: mgmt || recruiting },
        // Staff (type 4) do not see Marketing
        { label: 'Marketing', path: '/Marketing', icon: Megaphone, show: mgmt },
        { label: 'Applications', path: '/Applications', icon: Send, title: 'Job applications and the Apply Assistant', show: mgmt || recruiting },
        { label: 'Placement', path: '/Placement', icon: Award, show: inTeam('COMPLIANCE') },
        { label: 'BGC', path: '/BGC', icon: ShieldCheck, title: 'Background checks', show: inTeam('COMPLIANCE') || team === 'BGC' },
      ],
    },
    {
      title: 'Admin',
      items: [
        { label: 'Users', path: '/Users', icon: Users, show: manageableTypes(type).length > 0 },
        { label: 'Billing', path: '/Billing', icon: Receipt, title: 'Tax invoices (Admin only)', show: type === 1 },
        { label: 'Expenses', path: '/Expenses', icon: Wallet, title: 'Company expenses (Admin only)', show: type === 1 },
        { label: 'Payroll', path: '/Payroll', icon: Banknote, title: 'Pay slips from working days', show: type === 1 || (type === 2 && hrPayrollAllowed()) },
        { label: 'Festivals', path: '/Festivals', icon: PartyPopper, title: 'Festival themes for India and the USA: logo, greeting and colours', show: type === 1 || type === 2 },
        { label: 'Shifts', path: '/Shifts', icon: Clock, title: 'Shift times, breaks and power hours, and who works which shift', show: type === 1 || type === 2 || type === 3 },
        { label: 'Cameras', path: '/Cameras', icon: Cctv, title: 'Office cameras, live (Admin only)', show: type === 1 },
        { label: 'Suspicious activity', path: '/Security', icon: ShieldAlert, title: 'Developer tools opened and people marked for review (Admin only)', show: type === 1 },
        { label: 'System logs', path: '/Logs', icon: FileCode2, show: type === 1 },
      ],
    },
  ]).map((s) => ({ ...s, items: s.items.filter((i) => i.show && itemAllowed(i.path)).map((i) => (i.children ? { ...i, children: i.children.filter((c) => itemAllowed(c.path)) } : i)) })).filter((s) => s.items.length), [type, team, personal, candidate, cloudVoice]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderAvatar = (cls, rounded = 'rounded-md') => (avatar
    ? <img src={avatar} alt="" className={`${cls} ${rounded} object-cover shrink-0`} />
    : preset && PRESET_EMOJIS[preset]
      ? <span className={`${cls} ${rounded} bg-brand-600 flex items-center justify-center shrink-0 select-none`}>{PRESET_EMOJIS[preset]}</span>
      : <span className={`${cls} ${rounded} bg-brand-600 text-white flex items-center justify-center font-bold shrink-0 select-none`}>{initials(name || username)}</span>);

  return { username, name, role, sections, renderAvatar };
}

const isActivePath = (pathname, path) => pathname === path || (path === '/HR' && pathname.startsWith('/HR/')) || (path === '/Home' && pathname === '/') || (['/Meet', '/Docs', '/Sheets', '/Mail'].includes(path) && pathname.startsWith(`${path}/`));

const RAIL_KEY = 'railMode';
const readMode = () => { try { return localStorage.getItem(RAIL_KEY) || 'home'; } catch { return 'home'; } };
const saveMode = (m) => { try { localStorage.setItem(RAIL_KEY, m); } catch { /* ignore */ } window.dispatchEvent(new CustomEvent('gbt_rail_mode', { detail: m })); };

// Large-screen sidebar can be hidden to give the page more room; the choice is remembered
const SIDEBAR_KEY = 'sidebarHidden';
const noSidebar = () => !!appMode() && !['chat', 'sales'].includes(appMode().id);
const readSidebarHidden = () => { if (noSidebar()) return true; try { return localStorage.getItem(SIDEBAR_KEY) === '1'; } catch { return false; } };
export const toggleSidebar = () => {
  if (noSidebar()) return;
  const next = !readSidebarHidden();
  try { localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('gbt_sidebar_hidden', { detail: next }));
};
export function useSidebarHidden() {
  const [hidden, setHidden] = useState(readSidebarHidden);
  useEffect(() => {
    const on = (e) => setHidden(!!e.detail);
    window.addEventListener('gbt_sidebar_hidden', on);
    return () => window.removeEventListener('gbt_sidebar_hidden', on);
  }, []);
  return hidden;
}

// Large-screen sidebar width: drag its right edge (or use the arrow keys on the edge); double-click puts it back
const WIDTH_KEY = 'sidebarWidth';
const WIDTH_MIN = 200;
const WIDTH_MAX = 480;
const WIDTH_DEFAULT = 284;
const clampWidth = (w) => Math.round(Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Number(w) || WIDTH_DEFAULT)));
const readWidth = () => { try { return clampWidth(localStorage.getItem(WIDTH_KEY)); } catch { return WIDTH_DEFAULT; } };
function useSidebarWidth() {
  const [width, setWidth] = useState(readWidth);
  useEffect(() => {
    const on = (e) => setWidth(clampWidth(e.detail));
    window.addEventListener('gbt_sidebar_width', on);
    return () => window.removeEventListener('gbt_sidebar_width', on);
  }, []);
  const save = (w) => {
    const v = clampWidth(w);
    setWidth(v);
    try { localStorage.setItem(WIDTH_KEY, String(v)); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('gbt_sidebar_width', { detail: v }));
  };
  return [width, save];
}
function SidebarResizer({ width, onWidth }) {
  const [dragging, setDragging] = useState(false);
  const start = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = width;
    setDragging(true);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    // webviews and iframes would swallow the mouse while dragging over them
    const shield = document.createElement('div');
    shield.style.cssText = 'position:fixed;inset:0;z-index:9999;cursor:col-resize';
    document.body.appendChild(shield);
    const move = (ev) => onWidth(w0 + ev.clientX - x0);
    const up = () => {
      setDragging(false);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      shield.remove();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const key = (e) => {
    const step = e.shiftKey ? 40 : 10;
    if (e.key === 'ArrowLeft') { e.preventDefault(); onWidth(width - step); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); onWidth(width + step); }
    else if (e.key === 'Home') { e.preventDefault(); onWidth(WIDTH_MIN); }
    else if (e.key === 'End') { e.preventDefault(); onWidth(WIDTH_MAX); }
  };
  return (
    <div role="separator" aria-orientation="vertical" aria-label="Sidebar width" tabIndex={0}
      aria-valuenow={width} aria-valuemin={WIDTH_MIN} aria-valuemax={WIDTH_MAX}
      title="Drag to resize · double-click to reset"
      onPointerDown={start} onDoubleClick={() => onWidth(WIDTH_DEFAULT)} onKeyDown={key}
      className="group absolute top-0 -right-1 h-full w-2 z-20 cursor-col-resize outline-none">
      <span className={`absolute right-[3px] top-2 bottom-2 w-[2px] rounded-full transition-colors ${dragging ? 'bg-white/70' : 'bg-transparent group-hover:bg-white/40 group-focus-visible:bg-white/70'}`} />
    </div>
  );
}

function useRailMode() {
  const { pathname } = useLocation();
  const [mode, setMode] = useState(readMode);
  useEffect(() => {
    const on = (e) => setMode(e.detail);
    window.addEventListener('gbt_rail_mode', on);
    return () => window.removeEventListener('gbt_rail_mode', on);
  }, []);
  if (appMode()?.id === 'sales' && pathname.toLowerCase().startsWith('/gbtconnect')) return 'chat';
  if (appMode()?.id === 'sales' && pathname.startsWith('/MyCandidates')) return 'candidates';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Reports')) return 'reports';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Hiring')) return 'hiring';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Dashboard')) return 'dashboard';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Board')) return 'board';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Billing')) return 'billing';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Calling')) return 'calling';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Phone')) return 'phone';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Expenses')) return 'expenses';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Payroll')) return 'payroll';
  if (appMode()?.id === 'sales' && pathname.startsWith('/Cameras')) return 'cameras';
  if (appMode()?.id === 'sales' && pathname.startsWith('/AutoApply')) return 'autoapply';
  if (appMode()?.id === 'sales' && (pathname.startsWith('/Attendance') || pathname.startsWith('/Calendar'))) return 'attendance';
  if (appMode()?.id === 'sales' && (pathname.startsWith('/Browser') || pathname.startsWith('/BrowsingReport') || pathname.startsWith('/LiveScreens') || pathname.startsWith('/GBTDesk'))) return 'browser';
  if (pathname.startsWith('/MyTasks')) return 'tasks';
  if (pathname.startsWith('/MyInterviews')) return 'interviews';
  if (pathname.startsWith('/MyReport')) return 'report';
  if (pathname.startsWith('/Activity')) return 'activity';
  if (pathname.startsWith('/Meet')) return 'meet';
  if (pathname.startsWith('/Mail')) return 'mail';
  if (pathname.startsWith('/Docs') && (isPersonal() || appMode())) return 'docs';
  if (pathname.startsWith('/Sheets') && (isPersonal() || appMode())) return 'sheets';
  if (pathname.startsWith('/Attendance') && appMode()) return 'attendance';
  if (pathname.startsWith('/Sales') && appMode()) return 'sales';
  if (pathname.startsWith('/Users') && appMode()) return 'users';
  if (isPersonal()) return 'home';
  if (mode === 'dms' && !pathname.toLowerCase().startsWith('/gbtconnect')) return 'home';
  return mode;
}

/** Unread conversations in the Mail inbox (kept fresh by socket events). */
export function useMailUnread() {
  const socket = useContext(SocketContext);
  const [n, setN] = useState(0);
  useEffect(() => {
    let t;
    const load = () => { clearTimeout(t); t = setTimeout(async () => { const r = await officeApi('getMailCounts', {}); if (r?.error === 'False') setN(r.data.inbox || 0); }, 300); };
    load();
    const on = (e) => setN(Number(e.detail) || 0);
    window.addEventListener('gbt_mail_unread', on);
    socket?.on('mail_new', load);
    socket?.on('mail_changed', load);
    return () => { clearTimeout(t); window.removeEventListener('gbt_mail_unread', on); socket?.off('mail_new', load); socket?.off('mail_changed', load); };
  }, [socket]);
  return n;
}

const Badge = ({ n, className = '' }) => (n > 0
  ? <span className={`min-w-[18px] h-[18px] px-1 rounded-full bg-[#f4c145] text-[#3b2a00] text-[11px] font-black leading-[18px] text-center ${className}`}>{n > 99 ? '99+' : n}</span>
  : null);

/** Small square avatar with an online dot, for direct messages in the sidebar. */
function DmAvatar({ name, online, size = 'w-6 h-6 text-[10px]', ring = 'ring-aub-side dark:ring-aub-darkSide' }) {
  return (
    <span className="relative inline-flex shrink-0">
      <span className={`${size} rounded-lg flex items-center justify-center font-bold select-none ${avatarColor(name)}`} aria-hidden="true">{chatInitials(name)}</span>
      <span className={`absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full ring-2 ${ring} ${online ? 'bg-ok-500' : 'bg-transparent border-[1.5px] border-white/60'}`}
        aria-label={online ? 'online' : 'away'} />
    </span>
  );
}

// The rail's tabs as last drawn, for Preferences → Navigation (Home / Dashboard and Activity always show)
const RAIL_LOCKED = ['home', 'dashboard', 'activity'];
let lastRailTabs = [];
export const currentRailTabs = () => lastRailTabs.map((t) => ({ ...t, locked: RAIL_LOCKED.includes(t.id) }));

/** Narrow icon rail (large screens): Home, DMs, Activity, Meet, then New and your profile at the bottom. */
/** Rail width: wide with big labelled icons (the same with the sidebar open or closed). */
const railWidth = (big) => (big ? 'w-[76px]' : 'w-[56px]');

export function Rail({ onProfile }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const mode = useRailMode();
  const chat = useChatNav();
  const { renderAvatar } = useWorkspace();
  const prefs = usePrefs();
  const calls = useCalls();
  const railStatus = shownStatus(prefs, !!calls?.call);
  const mailUnread = useMailUnread();
  // Redraw when an Admin turns GBT Cloud Voice on or off for this person
  const [, setVoiceTick] = useState(0);
  useEffect(() => { const on = () => setVoiceTick((n) => n + 1); window.addEventListener('cloud_voice_changed', on); return () => window.removeEventListener('cloud_voice_changed', on); }, []);
  const [activityUnread, setActivityUnread] = useState(0);
  useEffect(() => {
    const on = (e) => setActivityUnread(Number(e.detail) || 0);
    window.addEventListener('gbt_activity_unread', on);
    return () => window.removeEventListener('gbt_activity_unread', on);
  }, []);
  // Candidates: how many tasks wait for their answer
  const [candTasks, setCandTasks] = useState(0);
  useEffect(() => {
    if (!isCandidateUser()) return undefined;
    let alive = true;
    const check = () => officeApi('getMyPendingTaskCount', {}).then((r) => { if (alive && r?.error === 'False') setCandTasks(Number(r.data?.pending) || 0); }).catch(() => { });
    check();
    const t = setInterval(check, 120000);
    window.addEventListener('candidate-tasks-changed', check);
    return () => { alive = false; clearInterval(t); window.removeEventListener('candidate-tasks-changed', check); };
  }, []);
  // Hiring: how many job cards wait for my approval (Managers and Admin)
  const [hiringWaiting, setHiringWaiting] = useState(0);
  useEffect(() => {
    if (![1, 3].includes(Number(getCurrentUserType())) || !appMode()?.rail?.includes('hiring')) return undefined;
    let alive = true;
    const check = () => officeApi('getHiringBadge', {}).then((r) => { if (alive && r?.error === 'False') setHiringWaiting(Number(r.data?.waiting) || 0); }).catch(() => { });
    check();
    const t = setInterval(check, 120000);
    window.addEventListener('hiring-changed', check);
    return () => { alive = false; clearInterval(t); window.removeEventListener('hiring-changed', check); };
  }, []);

  const personal = isPersonal();
  const items = isCandidateUser() ? [
    { id: 'home', label: 'Home', icon: HomeIcon, go: () => { saveMode('home'); navigate('/Home'); } },
    { id: 'dms', label: 'Chat', icon: MessageCircle, badge: chat?.unreadDirect || 0, go: () => { saveMode('dms'); if (!pathname.toLowerCase().startsWith('/gbtconnect')) navigate('/GBTConnect'); } },
    { id: 'tasks', label: 'Tasks', icon: ListTodo, badge: candTasks, go: () => navigate('/MyTasks') },
    { id: 'interviews', label: 'Interviews', icon: CalendarClock, go: () => navigate('/MyInterviews') },
    { id: 'report', label: 'Report', icon: ClipboardList, go: () => navigate('/MyReport') },
    { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
  ] : personal ? [
    { id: 'home', label: 'Home', icon: HomeIcon, go: () => { saveMode('home'); navigate('/Home'); } },
    { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
    { id: 'docs', label: 'Docs', icon: NotebookText, go: () => navigate('/Docs') },
    { id: 'sheets', label: 'Sheets', icon: SheetIcon, go: () => navigate('/Sheets') },
  ] : [
    { id: 'home', label: 'Home', icon: HomeIcon, badge: chat && prefs.homeDot ? chat.unreadTotal - chat.unreadDirect : 0, go: () => { saveMode('home'); if (pathname.startsWith('/Activity') || pathname.startsWith('/Meet')) navigate('/Home'); } },
    { id: 'dms', label: 'DMs', icon: MessageCircle, badge: chat?.unreadDirect || 0, go: () => { saveMode('dms'); if (!pathname.toLowerCase().startsWith('/gbtconnect')) navigate('/GBTConnect'); } },
    { id: 'activity', label: 'Activity', icon: Bell, badge: activityUnread, go: () => navigate('/Activity') },
    { id: 'meet', label: 'Meet', icon: Video, go: () => navigate('/Meet') },
    { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
  ];
  // A one-app address shows only that app on the rail
  const one = appMode();
  const allRailItems = !one ? items : one.id === 'chat'
    ? items.filter((it) => one.rail.includes(it.id)).map((it) => (it.id === 'home' ? { ...it, label: 'Chat', go: () => { saveMode('home'); navigate('/GBTConnect'); } } : it))
    : [// the team board comes first, then Home
      ...(one.id === 'sales' ? [{ id: 'board', label: 'Board', icon: Presentation, go: () => navigate('/Board') }] : []),
      ...(one.id === 'sales' ? [{ id: 'dashboard', label: 'Home', icon: LayoutDashboard, go: () => navigate('/Dashboard') }] : []), ({
      mail: { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
      meet: { id: 'meet', label: 'Meet', icon: Video, go: () => navigate('/Meet') },
      docs: { id: 'docs', label: 'Docs', icon: NotebookText, go: () => navigate('/Docs') },
      excel: { id: 'sheets', label: 'Sheets', icon: SheetIcon, go: () => navigate('/Sheets') },
      attendance: { id: 'attendance', label: 'Attendance', icon: UserCheck, go: () => navigate('/Attendance') },
      sales: canUseSales() ? { id: 'sales', label: 'Sales', icon: TrendingUp, go: () => navigate('/Sales') } : null,
    })[one.id],
    ...(one.id === 'sales' && Number(getCurrentUserType()) === 4 ? [{ id: 'candidates', label: 'Candidates', icon: GraduationCap, go: () => navigate('/MyCandidates') }] : []),
    ...(one.id === 'sales' ? [{ id: 'chat', label: 'Chat', icon: MessageCircle, badge: chat?.unreadTotal || 0, go: () => { saveMode('home'); navigate('/GBTConnect'); } }] : []),
    // Phone: only for people an Admin gave GBT Cloud Voice to
    ...(one.id === 'sales' ? [{ id: 'attendance', label: 'Attendance', icon: UserCheck, go: () => navigate('/Attendance') }] : []),
    ...(one.id === 'sales' ? [{ id: 'hiring', label: 'Hiring', icon: BriefcaseBusiness, badge: hiringWaiting, go: () => navigate('/Hiring') }] : []),
    ...(one.id === 'sales' ? [{ id: 'reports', label: 'Reports', icon: ClipboardList, go: () => navigate('/Reports') }] : []),
    ...(one.id === 'sales' ? [{ id: 'browser', label: 'Browser', icon: Globe, go: () => navigate('/Browser') }] : []),
    // Mail, Meet, Docs and Sheets for everyone
    ...(one.id === 'sales' ? [
      { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
      { id: 'meet', label: 'Meet', icon: Video, go: () => navigate('/Meet') },
      { id: 'docs', label: 'Docs', icon: NotebookText, go: () => navigate('/Docs') },
      { id: 'sheets', label: 'Sheets', icon: SheetIcon, go: () => navigate('/Sheets') },
    ] : []),
    ...(one.id === 'sales' && Number(getCurrentUserType()) === 1 ? [{ id: 'billing', label: 'Billing', icon: Receipt, go: () => navigate('/Billing') }, { id: 'expenses', label: 'Expenses', icon: Wallet, go: () => navigate('/Expenses') }, { id: 'payroll', label: 'Payroll', icon: Banknote, go: () => navigate('/Payroll') }, { id: 'cameras', label: 'Cameras', icon: Cctv, go: () => navigate('/Cameras') }] : []),
    // HR: Payroll while an Admin keeps it switched on
    ...(one.id === 'sales' && Number(getCurrentUserType()) === 2 && hrPayrollAllowed() ? [{ id: 'payroll', label: 'Payroll', icon: Banknote, go: () => navigate('/Payroll') }] : []),
    ...(one.id === 'sales' && manageableTypes(getCurrentUserType()).length
      ? [{ id: 'users', label: 'Users', icon: Users, go: () => navigate('/Users') }] : []),
    // Auto Apply: Admin, HR, Managers and recruiters (not IT, Support or Social Media)
    ...(one.id === 'sales' && (isManagementType(getCurrentUserType()) || (Number(getCurrentUserType()) === 4 && !isOfficeTeam(getCurrentUserTeam())))
      ? [{ id: 'autoapply', label: 'Auto Apply', icon: WandSparkles, go: () => navigate('/AutoApply') }] : [])].filter(Boolean)
      // only what this person's version of the app has (HR: no Sales or Users)
      .filter((it) => one.id !== 'sales' || one.rail.includes(it.id));
  lastRailTabs = allRailItems.map(({ id, label }) => ({ id, label }));
  // Preferences → Navigation: tabs you turned off
  const railItems = allRailItems.filter((it) => RAIL_LOCKED.includes(it.id) || !prefs.hiddenRail.includes(it.id));
  const officeUrl = one && one.id !== 'sales' ? suiteUrl('office') : null;
  // The rail looks the same whether the sidebar is open or closed: big icons with their names.
  const big = true;
  const showLabels = big && !prefs.railIconsOnly;
  return (
    <nav className={`hidden lg:flex ${railWidth(big)} shrink-0 min-h-0 flex-col items-center pt-1 pb-2.5 gap-2 text-white transition-[width] duration-300 ease-out motion-reduce:transition-none`} aria-label="Main">
      <WorkspaceMenu home={one ? one.home : '/Home'} onHome={() => saveMode('home')} title={appName()}>
        <FestivalLogo className="w-full h-full" />
      </WorkspaceMenu>
      {/* scrolls when the window is too short for every item; the buttons below always stay in view */}
      <ul className={`flex-1 flex flex-col items-center ${big ? 'gap-1' : 'gap-1.5'} pt-1 min-h-0 w-full overflow-y-auto rail-scroll transition-[gap] duration-300`}>
        {railItems.map((it) => {
          const Icon = it.icon;
          const active = mode === it.id;
          return (
            <li key={it.id} className="w-full flex justify-center">
              <button type="button" onClick={it.go} data-tour={`rail-${it.id}`} title={showLabels ? undefined : it.label} aria-label={it.label} aria-current={active ? 'page' : undefined}
                className="group flex justify-center cursor-pointer w-full px-1">
                <span className={`relative isolate flex flex-col items-center justify-center transition-all duration-300 ease-out motion-reduce:transition-none ${showLabels ? 'w-[64px] py-1.5 rounded-2xl' : big ? 'w-11 h-11 rounded-xl' : 'w-9 h-9 rounded-xl'} ${active ? '' : 'group-hover:bg-white/10'}`}>
                  <NavPill show={active} id="rail-pill" className="rounded-[inherit] bg-white/[0.16]" />
                  {active && <span className="absolute -left-[5px] top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-[#f4c145]" aria-hidden="true" />}
                  <span className="relative flex">
                    <Icon strokeWidth={active ? 2.3 : 1.9} aria-hidden="true"
                      className={`${big ? 'w-[21px] h-[21px]' : 'w-[17px] h-[17px]'} transition-all duration-300 ease-out motion-reduce:transition-none ${active ? '' : 'group-hover:scale-110'}`} />
                    {prefs.railIconsOnly && it.badge > 0
                      ? <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#f4c145] ring-2 ring-aub-rail dark:ring-aub-darkRail" aria-hidden="true" />
                      : <Badge n={it.badge} className="absolute -top-2 -right-3" />}
                  </span>
                  <span aria-hidden="true"
                    className={`block max-w-full px-0.5 truncate text-[11px] leading-[13px] overflow-hidden transition-all duration-300 ease-out motion-reduce:transition-none ${showLabels ? 'max-h-4 mt-1 opacity-100' : 'max-h-0 mt-0 opacity-0'} ${active ? 'font-black' : 'font-bold text-white/70'}`}>
                    {it.label}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col items-center gap-2">
        {officeUrl && <a href={officeUrl} target="_blank" rel="noopener noreferrer" title="Open the full GBT Office" aria-label="Open the full GBT Office"
          className="w-9 h-9 rounded-lg hover:bg-white/15 flex items-center justify-center">
          <LayoutDashboard size={19} aria-hidden="true" />
        </a>}
        {!personal && (!one || one.id === 'chat' || one.id === 'sales') && <button type="button" onClick={() => chat?.startNew('direct')} title="New message" aria-label="New message"
          className={`${big ? 'w-10 h-10 rounded-[14px]' : 'w-9 h-9 rounded-xl'} bg-white/[0.12] hover:bg-white/25 flex items-center justify-center cursor-pointer transition-all duration-300`}>
          <Plus size={big ? 20 : 18} aria-hidden="true" />
        </button>}
        <button type="button" id="rail-profile" data-tour="profile" onClick={(e) => { e.stopPropagation(); onProfile(); }} aria-haspopup="menu"
          aria-label={`Your profile, status and preferences (${prefs.away ? 'away' : 'active'})`}
          title={railStatus ? `${railStatus.emoji} ${railStatus.text}`.trim() : undefined}
          className={`relative ${big ? 'rounded-[14px]' : 'rounded-xl'} hover:ring-2 hover:ring-white/40 focus-visible:ring-2 focus-visible:ring-white/70 outline-none cursor-pointer`}>
          {renderAvatar(big ? 'w-10 h-10 text-sm' : 'w-9 h-9 text-xs', big ? 'rounded-[14px]' : 'rounded-xl')}
          <span className={`absolute -right-1 -bottom-1 w-3.5 h-3.5 rounded-full border-[3px] border-aub-rail dark:border-aub-darkRail ${prefs.away ? 'bg-aub-rail dark:bg-aub-darkRail ring-[1.5px] ring-inset ring-white/80' : 'bg-ok-500'}`} aria-hidden="true" />
          {railStatus?.emoji && <span className="absolute -left-1.5 -top-1.5 text-[13px] leading-none" aria-hidden="true">{railStatus.emoji}</span>}
        </button>
      </div>
    </nav>
  );
}

const labelCls = 'text-[11.5px] font-black uppercase tracking-[0.08em] text-white/50';

function SectionHeader({ title, open, onToggle, onAdd, addLabel }) {
  return (
    <div className="group flex items-center pr-1">
      <button type="button" onClick={onToggle} aria-expanded={open}
        className={`flex-1 min-w-0 flex items-center gap-1.5 px-2 h-7 rounded-lg hover:text-white/80 cursor-pointer ${labelCls}`}>
        <span className="truncate">{title}</span>
        <ChevronDown size={13} className={`shrink-0 transition-all ${open ? 'opacity-0 group-hover:opacity-100' : '-rotate-90'}`} aria-hidden="true" />
      </button>
      {onAdd && (
        <button type="button" onClick={onAdd} aria-label={addLabel} title={addLabel}
          className="w-6 h-6 rounded-lg flex items-center justify-center text-white/60 hover:bg-white/15 hover:text-white cursor-pointer">
          <Plus size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

const rowCls = (active, unread) => `relative isolate w-full flex items-center gap-2.5 h-9 px-2.5 rounded-xl text-[14.5px] text-left cursor-pointer transition-colors ${active
  ? 'text-aub-side font-black dark:text-brand-950'
  : unread ? 'text-white font-black hover:bg-white/[0.08]' : 'text-white/80 font-bold hover:bg-white/[0.08] hover:text-white'}`;
const asideCls = 'relative hidden lg:flex shrink-0 flex-col min-h-0 text-white/80 bg-white/[0.07] dark:bg-white/[0.04] border border-white/10 rounded-[20px] mb-1.5 mr-1.5 overflow-hidden';
const chipCls = (active) => `w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${active ? 'bg-aub-side/10' : 'bg-white/10'}`;
// Pages of the first group that are tools, not daily work
const TOOL_PATHS = ['/Mail', '/Docs', '/Sheets', '/Browser', '/Agents', '/Playbooks', '/Voice'];

/** Sidebar (large screens). Home: pages, channels and direct messages. DMs: every direct message with a preview. */
export function Sidebar() {
  const { pathname } = useLocation();
  const mode = useRailMode();
  const chat = useChatNav();
  const { sections, name: myName, role: myRole, renderAvatar } = useWorkspace();
  const prefs = usePrefs();
  const { hiddenSidebar, dmFilter } = prefs; // also re-draws when people are hidden (Preferences → Privacy)
  const mailUnread = useMailUnread();
  const sidebarHidden = useSidebarHidden();
  const [width, setWidth] = useSidebarWidth();
  const canCreateGroup = [1, 2, 3].includes(getCurrentUserType());
  const [openSubs, setOpenSubs] = useState([]); // items whose sub-pages are shown (Browser)
  const [closed, setClosed] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sidebarClosedSections') || '[]'); } catch { return []; }
  });
  const [dmQuery, setDmQuery] = useState('');
  const toggle = (t) => setClosed((c) => {
    const next = c.includes(t) ? c.filter((x) => x !== t) : [...c, t];
    try { localStorage.setItem('sidebarClosedSections', JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const isOpen = (t) => !closed.includes(t);
  const header = (title, sub) => (
    <div className="flex items-center gap-2.5 px-4 pt-4 pb-3 shrink-0">
      <div className="min-w-0 flex-1">
        <p className="text-[18px] font-black text-white leading-tight truncate">{title}</p>
        {sub && <p className="text-[12.5px] text-white/60 leading-tight truncate mt-0.5">{sub}</p>}
      </div>
      {!isPersonal() && <button type="button" onClick={() => chat?.startNew('direct')} title="New message" aria-label="New message"
        className="h-9 px-3 rounded-xl bg-white text-aub-side dark:text-brand-950 hover:bg-white/90 flex items-center gap-1.5 text-[13.5px] font-black whitespace-nowrap shrink-0 cursor-pointer">
        <SquarePen size={15} aria-hidden="true" />New
      </button>}
    </div>
  );
  const status = shownStatus(prefs, false);
  const footer = (
    <div className="mx-2.5 mb-2.5 p-2 rounded-2xl bg-white/[0.08] flex items-center gap-2.5 shrink-0">
      <button type="button" onClick={(e) => { e.stopPropagation(); window.dispatchEvent(new Event('gbt_toggle_profile')); }} aria-haspopup="menu"
        title="Your profile and status" className="flex-1 min-w-0 flex items-center gap-2.5 text-left rounded-xl cursor-pointer">
        {renderAvatar('w-9 h-9 text-xs', 'rounded-xl')}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-black text-white leading-tight">{myName}</span>
          <span className="flex items-center gap-1.5 text-[12px] text-white/65 leading-tight mt-0.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${prefs.away ? 'bg-white/40' : 'bg-ok-500'}`} aria-hidden="true" />
            <span className="truncate">{status?.text || `${myRole} · ${prefs.away ? 'Away' : 'Active'}`}</span>
          </span>
        </span>
      </button>
      <button type="button" onClick={(e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('gbt_open_prefs')); }} title="Preferences" aria-label="Preferences"
        className="w-8 h-8 rounded-xl flex items-center justify-center text-white/70 hover:bg-white/15 hover:text-white shrink-0 cursor-pointer">
        <Settings size={17} aria-hidden="true" />
      </button>
    </div>
  );

  if (sidebarHidden) return null;

  if (mode === 'dms') {
    const q = dmQuery.trim().toLowerCase();
    const list = (chat?.directs || []).filter((c) => !isHiddenPerson(c.other_user?.id) && (!q || convTitle(c).toLowerCase().includes(q)));
    return (
      <aside style={{ width }} className={asideCls} aria-label="Direct messages">
        <SidebarResizer width={width} onWidth={setWidth} />
        {header('Direct messages')}
        <div className="px-3 pb-2 shrink-0">
          <label className="relative block">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/50" aria-hidden="true" />
            <input value={dmQuery} onChange={(e) => setDmQuery(e.target.value)} placeholder="Find a DM" aria-label="Find a direct message"
              className="w-full h-[38px] pl-8 pr-2 rounded-xl bg-white/[0.08] border border-transparent text-[14px] text-white placeholder-white/50 outline-none focus:bg-white/15" />
          </label>
        </div>
        <ul className="flex-1 overflow-y-auto sidebar-scroll px-2 pb-3 space-y-px">
          {botAllowed() && (!q || 'gbt bot'.includes(q)) && (
            <li>
              <button type="button" onClick={() => openBot()} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer hover:bg-white/[0.08]">
                <BotFace size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-white">GBT Bot</span>
                  <span className="block truncate text-[13px] text-white/60">Your AI assistant: ask it to find, write or do things</span>
                </span>
              </button>
            </li>
          )}
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-white/55">{chat?.loaded ? 'No direct messages yet' : 'Loading…'}</li>}
          {list.map((c) => {
            const name = convTitle(c);
            const active = String(chat?.activeId) === String(c.id);
            const unread = Number(c.unread_count) > 0;
            return (
              <li key={c.id}>
                <button type="button" onClick={() => chat.open(c.id)} aria-current={active ? 'true' : undefined}
                  className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer ${active ? 'bg-white text-aub-side dark:bg-brand-300 dark:text-brand-950' : 'hover:bg-white/[0.08]'}`}>
                  <DmAvatar name={name} online={chat.presence[c.other_user?.id]} size="w-9 h-9 text-xs" ring={active ? 'ring-white dark:ring-brand-300' : 'ring-aub-side dark:ring-aub-darkSide'} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className={`flex-1 truncate text-[15px] ${unread || active ? 'font-black' : 'font-bold'} ${active ? '' : 'text-white'}`}>{name}</span>
                      <span className={`text-xs shrink-0 ${active ? 'opacity-70' : 'text-white/55'}`}>{listTime(c.last_message_time || c.date_created)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`flex-1 truncate text-[13px] ${active ? 'opacity-75' : unread ? 'text-white' : 'text-white/60'}`}>{c.last_message || 'No messages yet'}</span>
                      <Badge n={Number(c.unread_count) || 0} />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {footer}
      </aside>
    );
  }

  const pageItem = (item) => {
    const Icon = item.icon;
    const active = isActivePath(pathname, item.path) && !(item.path === '/GBTConnect');
    // An item with sub-pages (Browser → Browsing report, Live screens): a small dropdown under it
    if (item.children?.length) {
      const inside = item.children.some((c) => isActivePath(pathname, c.path));
      const open = openSubs.includes(item.path) || inside;
      return (
        <li key={item.path}>
          <div className="flex items-center gap-0.5">
            <NavLink to={item.path} data-tour={`nav-${item.path.slice(1)}`} title={item.title || item.label} aria-current={active ? 'page' : undefined} className={`${rowCls(active, false)} flex-1 min-w-0`}>
              <NavPill show={active} />
              <Icon size={18} strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" className="shrink-0" />
              <span className="truncate flex-1">{item.label}</span>
            </NavLink>
            <button type="button" onClick={() => setOpenSubs((o) => (o.includes(item.path) ? o.filter((x) => x !== item.path) : [...o, item.path]))}
              aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} ${item.label} options`} title={`${item.label} options`}
              className="w-8 h-9 shrink-0 rounded-xl flex items-center justify-center text-white/70 hover:bg-white/10 hover:text-white cursor-pointer">
              <ChevronDown size={15} className={`transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
            </button>
          </div>
          {open && (
            <ul className="mt-0.5 ml-5 pl-2 border-l border-white/15 space-y-0.5">
              {item.children.map((c) => {
                const CIcon = c.icon;
                const on = isActivePath(pathname, c.path);
                return (
                  <li key={c.path}>
                    <NavLink to={c.path} title={c.title || c.label} aria-current={on ? 'page' : undefined} className={rowCls(on, false)}>
                      <NavPill show={on} />
                      <CIcon size={15} strokeWidth={on ? 2.3 : 1.9} aria-hidden="true" className="shrink-0" />
                      <span className="truncate flex-1">{c.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          )}
        </li>
      );
    }
    return (
      <li key={item.path}>
        <NavLink to={item.path} data-tour={`nav-${item.path.slice(1)}`} title={item.title || item.label} aria-current={active ? 'page' : undefined} className={rowCls(active, false)}>
          <NavPill show={active} />
          <Icon size={18} strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" className="shrink-0" />
          <span className="truncate flex-1">{item.label}</span>
          {item.badge === 'mail' && <Badge n={mailUnread} />}
        </NavLink>
      </li>
    );
  };
  // Chat and Meet live on the rail / in Channels and Direct messages, so leave them out of the page lists
  const pageSections = sections.map((s) => ({ ...s, items: s.items.filter((i) => !['/GBTConnect', '/Meet'].includes(i.path)) })).filter((s) => s.items.length);
  const [topSection, ...allRest] = pageSections;
  const restSections = allRest.filter((s) => !hiddenSidebar.includes(s.title)); // Preferences → Home
  const workItems = (topSection?.items || []).filter((i) => !TOOL_PATHS.includes(i.path));
  const toolItems = (topSection?.items || []).filter((i) => TOOL_PATHS.includes(i.path));

  return (
    <aside style={{ width }} className={asideCls} aria-label="Workspace">
      <SidebarResizer width={width} onWidth={setWidth} />
      {header(isPersonal() ? 'My space' : workspaceName(), isPersonal() ? 'Personal' : isCandidateUser() ? 'Candidate portal' : 'GBT Office')}
      <div className="px-3 pb-1.5 shrink-0">
        <button type="button" onClick={(e) => { e.stopPropagation(); window.dispatchEvent(new Event('gbt_open_switcher')); }}
          className="w-full h-[38px] px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.13] flex items-center gap-2 text-[14px] text-white/60 text-left cursor-pointer">
          <Search size={15} aria-hidden="true" className="shrink-0" />
          <span className="truncate">Find a page or person</span>
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-2.5 pb-3 sidebar-scroll">
        {workItems.length > 0 && (
          <>
            <p className={`px-2 pt-2.5 pb-1.5 ${labelCls}`}>My work</p>
            <ul className="space-y-0.5">{workItems.map(pageItem)}</ul>
          </>
        )}
        {toolItems.length > 0 && (
          <>
            <p className={`px-2 pt-4 pb-1.5 ${labelCls}`}>Tools</p>
            <ul className="space-y-0.5">{toolItems.map(pageItem)}</ul>
          </>
        )}
        {restSections.map((s) => (
          <div key={s.title} className="mt-3">
            <SectionHeader title={s.title} open={isOpen(s.title)} onToggle={() => toggle(s.title)} />
            {isOpen(s.title) && <ul className="mt-0.5 space-y-0.5">{s.items.map(pageItem)}</ul>}
          </div>
        ))}

        {chat && !isPersonal() && (
          <>
            {/* Starred chats first (star a chat from its header); they leave Channels / Direct messages while starred */}
            {chat.starred.length > 0 && (
              <div className="mt-3">
                <SectionHeader title="Starred" open={isOpen('Starred')} onToggle={() => toggle('Starred')} />
                {isOpen('Starred') && (
                  <ul className="mt-0.5 space-y-0.5">
                    {chat.starred.map((c) => {
                      const active = String(chat.activeId) === String(c.id);
                      const unread = Number(c.unread_count) > 0 && Number(c.is_muted) !== 1;
                      const name = c.type === 'direct' ? convTitle(c) : convTitle(c).replace(/^[^\p{L}\p{N}]+/u, '');
                      const Icon = c.type === 'broadcast' ? Megaphone : Hash;
                      return (
                        <li key={c.id}>
                          <button type="button" onClick={() => chat.open(c.id)} className={rowCls(active, unread)} aria-current={active ? 'true' : undefined}>
                            {c.type === 'direct'
                              ? <DmAvatar name={name} online={chat.presence[c.other_user?.id]} ring={active ? 'ring-white dark:ring-brand-300' : 'ring-aub-side dark:ring-aub-darkSide'} />
                              : <span className={chipCls(active)}><Icon size={14} aria-hidden="true" /></span>}
                            <span className="flex-1 truncate">{name}</span>
                            {unread && <Badge n={Number(c.unread_count)} />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
            <div className={isCandidateUser() || hiddenSidebar.includes('Channels') ? 'hidden' : 'mt-3'}>
              <SectionHeader title="Channels" open={isOpen('Channels')} onToggle={() => toggle('Channels')}
                onAdd={canCreateGroup ? () => chat.startNew('group') : undefined} addLabel="Create a channel" />
              {isOpen('Channels') && (
                <ul className="mt-0.5 space-y-0.5">
                  {chat.channels.filter((c) => Number(c.is_starred) !== 1).map((c) => {
                    const active = String(chat.activeId) === String(c.id);
                    const unread = Number(c.unread_count) > 0 && Number(c.is_muted) !== 1;
                    const Icon = c.type === 'broadcast' ? Megaphone : Hash;
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => chat.open(c.id)} className={rowCls(active, unread)} aria-current={active ? 'true' : undefined}>
                          <NavPill show={active} />
                          <span className={chipCls(active)}><Icon size={14} aria-hidden="true" /></span>
                          <span className="flex-1 truncate">{convTitle(c).replace(/^[^\p{L}\p{N}]+/u, '')}</span>
                          {unread && <Badge n={Number(c.unread_count)} />}
                        </button>
                      </li>
                    );
                  })}
                  {canCreateGroup && (
                    <li>
                      <button type="button" onClick={() => chat.startNew('group')} className={rowCls(false, false)}>
                        <span className={chipCls(false)}><Plus size={13} aria-hidden="true" /></span>
                        Add a channel
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </div>
            <div className={hiddenSidebar.includes('Direct messages') ? 'hidden' : 'mt-3'}>
              <SectionHeader title="Direct messages" open={isOpen('Direct messages')} onToggle={() => toggle('Direct messages')}
                onAdd={() => chat.startNew('direct')} addLabel="New direct message" />
              {isOpen('Direct messages') && (
                <ul className="mt-0.5 space-y-0.5">
                  {botAllowed() && (
                    <li>
                      <button type="button" onClick={() => openBot()} className={rowCls(false, false)} title="GBT Bot: your AI assistant">
                        <BotFace size={24} />
                        <span className="flex-1 truncate">GBT Bot</span>
                      </button>
                    </li>
                  )}
                  {chat.directs.filter((c) => !isHiddenPerson(c.other_user?.id) && Number(c.is_starred) !== 1)
                    // Preferences → Sidebar: which direct messages to list
                    .filter((c) => dmFilter === 'unread' ? Number(c.unread_count) > 0 || String(chat.activeId) === String(c.id)
                      : dmFilter === 'recent' ? Date.now() - new Date(c.last_message_time || c.date_created).getTime() < 30 * 86400000
                      : true)
                    .slice(0, dmFilter === 'all' || !dmFilter ? 15 : 100).map((c) => {
                    const name = convTitle(c);
                    const active = String(chat.activeId) === String(c.id);
                    const unread = Number(c.unread_count) > 0;
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => chat.open(c.id)} className={rowCls(active, unread)} aria-current={active ? 'true' : undefined}>
                          <NavPill show={active} />
                          <DmAvatar name={name} online={chat.presence[c.other_user?.id]} ring={active ? 'ring-white dark:ring-brand-300' : 'ring-aub-side dark:ring-aub-darkSide'} />
                          <span className="flex-1 truncate">{name}</span>
                          {unread && <Badge n={Number(c.unread_count)} />}
                        </button>
                      </li>
                    );
                  })}
                  <li>
                    <button type="button" onClick={() => chat.startNew('direct')} className={rowCls(false, false)}>
                      <span className={chipCls(false)}><Plus size={13} aria-hidden="true" /></span>
                      Message a colleague
                    </button>
                  </li>
                </ul>
              )}
            </div>
          </>
        )}

        {/* Website designer (Admin only): design the public website and put it live */}
        {getCurrentUserType() === 1 && !isPersonal() && (() => {
          const active = pathname === '/Website' && window.location.hash.includes('view=design');
          return (
            <div className="mt-3">
              <p className={`px-2 h-7 flex items-center ${labelCls}`}>Website</p>
              <ul className="mt-0.5 space-y-0.5">
                <li>
                  <NavLink to="/Website?view=design" title="Design your public website and put it live" aria-current={active ? 'page' : undefined} className={rowCls(active, false)}>
                    <NavPill show={active} />
                    <Globe size={16} strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" className="shrink-0" />
                    <span className="truncate flex-1">Website design</span>
                  </NavLink>
                </li>
              </ul>
            </div>
          );
        })()}
      </nav>
      {footer}
    </aside>
  );
}

/** Ctrl/⌘ + K page finder. */
function QuickSwitcher({ items, onClose }) {
  const navigate = useNavigate();
  const chat = useChatNav();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const chatItems = (chat?.conversations || []).map((c) => ({
    label: convTitle(c), section: c.type === 'direct' ? 'Direct message' : 'Channel', path: `chat-${c.id}`, chatId: c.id,
    icon: c.type === 'direct' ? MessageCircle : c.type === 'broadcast' ? Megaphone : Hash,
  }));
  const needle = q.trim().toLowerCase();
  const list = [...items, ...chatItems].filter((i) => `${i.label} ${i.section} ${i.title || ''}`.toLowerCase().includes(needle)).slice(0, needle ? 30 : 12);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { setSel(0); }, [q]);
  const go = (item) => { if (!item) return; if (item.chatId != null) chat?.open(item.chatId); else navigate(item.path); onClose(); };
  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(list[sel]); }
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4" role="dialog" aria-modal="true" aria-label="Jump to">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="flex items-center gap-3 px-4 h-14 border-b border-slate-200 dark:border-slate-700">
          <Search size={18} className="text-slate-500 shrink-0" aria-hidden="true" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder="Jump to a page, channel or person…" aria-label="Page, channel or person"
            className="flex-1 bg-transparent outline-none text-[17px] text-slate-900 dark:text-white placeholder-slate-400" />
          <kbd className="text-[11px] text-slate-500 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5">Esc</kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto py-2" role="listbox" aria-label="Pages">
          {list.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">Nothing called “{q}”</li>}
          {list.map((item, i) => {
            const Icon = item.icon;
            return (
              <li key={item.path} role="option" aria-selected={i === sel}>
                <button type="button" onMouseEnter={() => setSel(i)} onClick={() => go(item)}
                  className={`w-full flex items-center gap-3 px-4 h-11 text-left cursor-pointer ${i === sel ? 'bg-brand-700 text-white' : 'text-slate-800 dark:text-slate-200'}`}>
                  <Icon size={18} aria-hidden="true" />
                  <span className="flex-1 font-bold text-[15px]">{item.label}</span>
                  <span className={`text-xs ${i === sel ? 'text-white/70' : 'text-slate-500'}`}>{item.section}</span>
                  {i === sel && <CornerDownLeft size={14} aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setIsLoggedIn } = useAuth();
  const { themeName, toggleTheme } = useTheme();
  const sidebarHidden = useSidebarHidden();
  const toast = useToast();
  const { username, name, role, sections, renderAvatar } = useWorkspace();
  // Call someone and the voice assistant: staff only, and only in apps that have those pages
  const staffTools = [1, 2, 3, 4].includes(Number(getCurrentUserType())) && itemAllowed('/HR') && itemAllowed('/Voice');

  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(null); // Preferences window: the section to show

  // Sidebar sections a person can hide (Preferences → Home)
  const sidebarChoices = useMemo(() => [
    ...sections.slice(1).filter((s) => s.items.some((i) => !['/GBTConnect', '/Meet'].includes(i.path))).map((s) => s.title),
    ...(!isPersonal() && !isCandidateUser() ? ['Channels'] : []),
    ...(!isPersonal() ? ['Direct messages'] : []),
  ], [sections]);

  const allItems = useMemo(() => sections.flatMap((s) => s.items.flatMap((i) => [i, ...(i.children || [])].map((x) => ({ ...x, section: s.title }))))
    .concat([{ label: 'My profile', path: '/Profile', icon: User, section: 'You' }]), [sections]);

  useEffect(() => {
    setIsProfileMenuOpen(false);
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      // iPhone sends an extra click on the page itself (<html>) before the real one: it is not a tap outside
      if (e.target === document.documentElement || e.target === document.body) return;
      if (!e.target.closest('#profile-dropdown-container') && !e.target.closest('#rail-profile')) setIsProfileMenuOpen(false);
      // the slide-in menu closes from its own dark backdrop, its X and its items (no outside-click rule needed)
    };
    const onKey = (e) => {
      // Preferences → Advanced: Ctrl/⌘+K opens Jump to; Ctrl/⌘+F searches the open chat, or the app
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && getPrefs().ctrlKSwitcher) { e.preventDefault(); setSwitcherOpen((v) => !v); }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f' && getPrefs().ctrlFSearch) {
        e.preventDefault();
        if (window.dispatchEvent(new CustomEvent('gbt_find', { cancelable: true }))) setSwitcherOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); toggleSidebar(); }
    };
    document.addEventListener('click', handleClickOutside);
    document.addEventListener('keydown', onKey);
    // The bottom bar's "Menu" tab (Footer) opens the drawer
    const openMenu = () => setIsMobileMenuOpen(true);
    const toggleProfile = () => setIsProfileMenuOpen((v) => !v);
    window.addEventListener('open_app_menu', openMenu);
    window.addEventListener('gbt_toggle_profile', toggleProfile);
    const openSwitcher = () => setSwitcherOpen(true);
    window.addEventListener('gbt_open_switcher', openSwitcher);
    const openPrefs = (e) => setPrefsOpen(e?.detail || 'availability');
    window.addEventListener('gbt_open_prefs', openPrefs);
    return () => {
      window.removeEventListener('gbt_open_prefs', openPrefs);
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('open_app_menu', openMenu);
      window.removeEventListener('gbt_toggle_profile', toggleProfile);
      window.removeEventListener('gbt_open_switcher', openSwitcher);
    };
  }, []);

  // Esc closes the drawer; lock page scroll while it is open
  useEffect(() => {
    if (!isMobileMenuOpen) return undefined;
    const esc = (e) => e.key === 'Escape' && setIsMobileMenuOpen(false);
    document.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev; };
  }, [isMobileMenuOpen]);

  const handleConfirmLogout = () => {
    try { playLogout(); } catch (e) { /* ignore */ }
    const keysToPreserve = ['accountsList', 'recentAccounts', 'themeType', 'fontSize', 'sidebarClosedSections', 'sidebarWidth', 'railMode', 'helpTourSeen', 'attendanceHelpSeen'];
    const preserved = {};
    // each person's Preferences on this device (prefs:<id>) are kept too
    Object.keys(localStorage).filter((k) => k.startsWith('prefs:')).forEach((k) => keysToPreserve.push(k));
    keysToPreserve.forEach((k) => { preserved[k] = localStorage.getItem(k); });
    forgetPhonePush(); // phone app: stop chat pushes to this phone
    tellServerSignOut(); // the sign-out time shows in Users → History
    localStorage.clear();
    Object.entries(preserved).forEach(([k, v]) => { if (v !== null) localStorage.setItem(k, v); });
    localStorage.setItem('IsLoggedIn', '0');
    if (setIsLoggedIn) setIsLoggedIn(false);
    window.dispatchEvent(new Event('auth_state_changed'));
    window.dispatchEvent(new Event('storage'));
    toast.info('Signed out');
    setIsLogoutModalOpen(false);
    navigate('/');
  };

  const isChatRoute = ['/gbtconnect', '/chat', '/connect'].some((p) => location.pathname.toLowerCase().startsWith(p));
  const currentPageLabel = ({ '/': 'Dashboard', '/Profile': 'My profile', '/MyCandidates': 'My candidates', '/Calendar': 'Calendar', '/Browser': 'Browser', '/Hiring': 'Hiring', '/Sales': 'Sales', '/Billing': 'Billing', '/Expenses': 'Expenses', '/Payroll': 'Payroll', '/Calling': 'Calling', '/Phone': 'Phone' })[location.pathname]
    || allItems.find((i) => isActivePath(location.pathname, i.path))?.label || appName();
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

  return (
    <>
      {/* ─── Large screens: top bar with back / forward, search and theme ─── */}
      <header className="hidden lg:flex h-[52px] shrink-0 items-center gap-2 px-2 text-white">
        <div className={`${railWidth(true)} shrink-0 transition-[width] duration-300 ease-out`} />
        <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-white/[0.08] shrink-0">
          <button type="button" onClick={toggleSidebar} hidden={noSidebar()}
            aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'} aria-pressed={!sidebarHidden}
            title={`${sidebarHidden ? 'Show' : 'Hide'} sidebar (${isMac ? '⌘' : 'Ctrl'}+\\)`}
            className="w-8 h-8 flex items-center justify-center rounded-[10px] text-white/80 hover:bg-white/15 hover:text-white cursor-pointer">
            {sidebarHidden ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
          <button type="button" onClick={() => navigate(-1)} aria-label="Back" title="Back"
            className="w-8 h-8 flex items-center justify-center rounded-[10px] text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"><ArrowLeft size={17} /></button>
          <button type="button" onClick={() => navigate(1)} aria-label="Forward" title="Forward"
            className="w-8 h-8 flex items-center justify-center rounded-[10px] text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"><ArrowRight size={17} /></button>
          {[1, 2, 3, 4].includes(Number(getCurrentUserType())) && (
            <button type="button" onClick={() => navigate('/Workspace3D')} aria-label="3D Workspace" title="3D Workspace"
              className="w-8 h-8 flex items-center justify-center rounded-[10px] text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"><Boxes size={17} /></button>
          )}
        </div>
        <div className="flex-1 max-w-[760px] mx-auto flex items-center gap-2 min-w-0">
          <button type="button" onClick={() => setSwitcherOpen(true)} data-tour="search"
            className="flex-1 min-w-0 h-9 flex items-center gap-2.5 pl-3.5 pr-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-[14px] text-white/75 cursor-pointer transition-colors">
            <Search size={16} aria-hidden="true" className="shrink-0" />
            <span className="flex-1 text-left truncate">Search {appName()}</span>
            <kbd className="shrink-0 h-6 px-2 rounded-lg bg-white/10 flex items-center text-[11px] font-bold font-sans text-white/70 whitespace-nowrap">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
          {/* GBT Bot, right after search */}
          <BotButton className="w-9 h-9 shrink-0 !rounded-xl bg-white/[0.1]" />
          {/* staff: call a person to your desk, and the voice assistant */}
          {staffTools && (
            <>
              <button type="button" onClick={() => navigate('/HR/call')} title="Call someone" aria-label="Call someone"
                className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl bg-white/[0.1] text-white/85 hover:bg-white/[0.18] hover:text-white cursor-pointer"><PhoneCall size={17} /></button>
              <button type="button" onClick={() => navigate('/Voice')} title="Voice assistant" aria-label="Voice assistant"
                className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl bg-[#f4c145] text-[#3b2a00] hover:brightness-105 cursor-pointer"><Mic size={17} /></button>
              <SetReminderButton className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl bg-white/[0.1] text-white/85 hover:bg-white/[0.18] hover:text-white cursor-pointer" />
            </>
          )}
        </div>
        <div className={`${railWidth(true).replace('w-', 'min-w-')} flex items-center justify-end gap-1.5 shrink-0 pr-1`}>
          <NotificationBell className="w-9 h-9 rounded-xl bg-white/[0.08]" size={18} />
          <button type="button" onClick={openHelp} data-tour="help"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/[0.08] text-white/80 hover:bg-white/15 hover:text-white cursor-pointer" title="Help and tour" aria-label="Help and tour">
            <CircleHelp size={18} />
          </button>
          <button type="button" onClick={toggleTheme}
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-white/[0.08] text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
            title={themeName === 'light' ? 'Dark mode' : 'Light mode'} aria-label={themeName === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}>
            {themeName === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          </button>
        </div>
      </header>

      {/* Profile menu, opened from the avatar at the bottom of the rail */}
      <PrefsEffects />
      <ProfileMenu open={isProfileMenuOpen} onClose={() => setIsProfileMenuOpen(false)} name={name} renderAvatar={renderAvatar}
        workspace={isPersonal() ? 'My space' : workspaceName()}
        onProfile={() => navigate('/Profile')} onPreferences={(sec) => setPrefsOpen(sec || 'availability')} onSignOut={() => setIsLogoutModalOpen(true)}
        onIdCards={isManagementType(getCurrentUserType()) && !isPersonal() ? () => navigate('/IdCards') : null}
        onDownload={isInstalledApp() ? null : () => navigate('/Download')} />
      {prefsOpen && <Preferences section={prefsOpen} onClose={() => setPrefsOpen(null)} sidebarChoices={sidebarChoices} railTabs={currentRailTabs()} />}

      {/* ─── Phones & tablets: app bar (hidden on the phone chat screen, which has its own header) ─── */}
      {/* no top safe-area padding here: the app wrapper (App.jsx, .safe-area-top) already leaves room for the phone's status bar */}
      <header className={`sticky top-0 z-40 w-full bg-aub-side dark:bg-aub-darkSide text-white lg:hidden ${isChatRoute ? 'hidden md:block' : ''}`}>
        {/* phones: the page name must never be cut off, so Help lives in the menu and the menu button is the avatar alone */}
        <div className={`h-14 px-3 sm:px-4 flex items-center sm:gap-3 ${staffTools ? 'gap-1.5' : 'gap-2.5'}`}>
          {/* staff phones carry two more buttons (Call, Voice), so the logo gives its room to the page name; Home is in the bottom bar */}
          <NavLink to={appMode() ? appMode().home : '/Home'} className={`shrink-0 ${staffTools ? 'hidden sm:block' : ''}`} aria-label={`${appName()} home`}>
            <FestivalLogo className="w-8 h-8 rounded-lg bg-white p-0.5" />
          </NavLink>
          <div className="min-w-0 flex-1">
            <p className={`${staffTools ? 'text-[16px] sm:text-[17px]' : 'text-[17px]'} font-black truncate leading-tight`}>{currentPageLabel}</p>
            <p className="text-xs text-white/60 truncate leading-tight">{appName()}</p>
          </div>
          <button type="button" onClick={() => setSwitcherOpen(true)}
            className="w-9 h-9 sm:w-10 sm:h-10 -mr-1.5 sm:mr-0 shrink-0 flex items-center justify-center rounded-full text-white/85 hover:bg-white/15 cursor-pointer" aria-label="Search pages">
            <Search size={19} />
          </button>
          <BotButton className="w-9 h-9 sm:w-10 sm:h-10 -mr-1.5 sm:mr-0 shrink-0 rounded-full" />
          {staffTools && (
            <>
              <button type="button" onClick={() => navigate('/HR/call')} aria-label="Call someone"
                className="w-9 h-9 sm:w-10 sm:h-10 -mr-1.5 sm:mr-0 shrink-0 flex items-center justify-center rounded-full text-white/85 hover:bg-white/15 cursor-pointer"><PhoneCall size={19} /></button>
              <SetReminderButton size={19} className="w-9 h-9 sm:w-10 sm:h-10 -mr-1.5 sm:mr-0 shrink-0 flex items-center justify-center rounded-full text-white/85 hover:bg-white/15 cursor-pointer" />
              <button type="button" onClick={() => navigate('/Voice')} aria-label="Voice assistant"
                className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-full bg-[#f4c145] text-[#3b2a00] cursor-pointer"><Mic size={17} /></button>
            </>
          )}
          <NotificationBell className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-full" size={20} />
          <button type="button" onClick={openHelp}
            className="hidden sm:flex w-10 h-10 items-center justify-center rounded-full text-white/85 hover:bg-white/15 cursor-pointer" aria-label="Help and tour">
            <CircleHelp size={20} />
          </button>
          <button id="mobile-menu-toggle" type="button" onClick={() => setIsMobileMenuOpen((v) => !v)}
            className="shrink-0 flex items-center gap-2 sm:pl-1 sm:pr-2.5 h-10 rounded-full sm:bg-white/10 sm:hover:bg-white/20 cursor-pointer"
            aria-label="Open menu" aria-expanded={isMobileMenuOpen}>
            {renderAvatar('w-8 h-8 text-xs', 'rounded-full')}
            <Menu size={18} className="hidden sm:block" />
          </button>
        </div>
      </header>

      {/* ─── Slide-in menu (phones & tablets) ─── */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/50" onClick={() => setIsMobileMenuOpen(false)} />
          <div id="mobile-menu-container"
            className="absolute left-0 top-0 h-full w-[86%] max-w-sm bg-aub-side dark:bg-aub-darkSide text-white shadow-2xl flex flex-col"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            <div className="flex items-start gap-3 px-5 pt-5 pb-4 border-b border-white/10">
              {renderAvatar('w-12 h-12 text-base', 'rounded-lg')}
              <div className="min-w-0 flex-1">
                <p className="font-black text-[17px] truncate">{name}</p>
                <p className="text-sm text-white/60 truncate">@{username}</p>
                <span className="inline-block mt-1.5 text-xs font-bold px-2 py-0.5 rounded-full bg-white/15">{role}</span>
              </div>
              <button type="button" onClick={() => setIsMobileMenuOpen(false)} className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-white/70 hover:bg-white/10 cursor-pointer" aria-label="Close menu">
                <X size={20} />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-2 px-2" aria-label="Pages">
              {sections.map((s) => (
                <div key={s.title} className="mt-2">
                  <p className="px-3 py-1 text-[13px] font-bold text-white/55">{s.title}</p>
                  {s.items.flatMap((i) => [i, ...(i.children || []).map((c) => ({ ...c, sub: true }))]).map((item) => {
                    const Icon = item.icon;
                    const active = isActivePath(location.pathname, item.path);
                    return (
                      <NavLink key={item.path} to={item.path} onClick={() => setIsMobileMenuOpen(false)}
                        className={`flex items-center gap-3.5 ${item.sub ? 'pl-9 pr-3' : 'px-3'} h-11 rounded-lg text-[16px] ${active ? 'bg-white text-aub-side font-bold dark:bg-brand-300 dark:text-brand-950' : 'text-white/85 hover:bg-white/10'}`}>
                        <Icon size={20} aria-hidden="true" />
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="border-t border-white/10 p-2 space-y-1">
              <NavLink to="/Profile" onClick={() => setIsMobileMenuOpen(false)} className="flex items-center gap-3.5 px-3 h-11 rounded-lg text-[16px] text-white/85 hover:bg-white/10">
                <User size={20} aria-hidden="true" /> My profile
              </NavLink>
              <button type="button" onClick={() => { setIsMobileMenuOpen(false); setPrefsOpen('notifications'); }} className="w-full flex items-center gap-3.5 px-3 h-11 rounded-lg text-[16px] text-white/85 hover:bg-white/10 cursor-pointer">
                <Settings size={20} aria-hidden="true" /> Preferences
              </button>
              <button type="button" onClick={toggleTheme} className="w-full flex items-center gap-3.5 px-3 h-11 rounded-lg text-[16px] text-white/85 hover:bg-white/10 cursor-pointer">
                {themeName === 'light' ? <Moon size={20} /> : <Sun size={20} />}
                {themeName === 'light' ? 'Dark mode' : 'Light mode'}
              </button>
              <button type="button" onClick={() => { setIsMobileMenuOpen(false); openHelp(); }} className="w-full flex items-center gap-3.5 px-3 h-11 rounded-lg text-[16px] text-white/85 hover:bg-white/10 cursor-pointer">
                <CircleHelp size={20} /> Help and tour
              </button>
              <button type="button" onClick={() => { setIsMobileMenuOpen(false); setIsLogoutModalOpen(true); }}
                className="w-full flex items-center gap-3.5 px-3 h-11 rounded-lg text-[16px] text-white/85 hover:bg-white/10 cursor-pointer">
                <LogOut size={20} /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {switcherOpen && <QuickSwitcher items={allItems} onClose={() => setSwitcherOpen(false)} />}

      <SignOutModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleConfirmLogout}
        name={name}
        username={username}
        role={role}
        workspace={isPersonal() ? 'My space' : workspaceName()}
        renderAvatar={renderAvatar}
      />
    </>
  );
}
