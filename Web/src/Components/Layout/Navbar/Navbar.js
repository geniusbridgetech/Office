import React, { useState, useEffect, useMemo, useRef, useContext } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { appMode, appName, itemAllowed, suiteUrl } from '../../Utils/appMode';
import { openHelp } from '../../Utils/HelpTour/HelpTour';
import {
  LayoutDashboard,
  TrendingUp,
  Users,
  User,
  UserCheck,
  FileCode2,
  LogOut,
  Sun,
  Moon,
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
  GitBranch,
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
  PanelLeftClose,
  PanelLeftOpen,
  Clock,
} from 'lucide-react';
import SocketContext from '../../context/SocketContext';
import { api as officeApi } from '../../Screen/Office/officeCommon';
import { isPersonal, workspaceName } from '../../Utils/workspace';
import { useChatNav } from '../../context/ChatNavContext';
import { convTitle } from '../../Screen/GBTConnect/chat/ChatList';
import { listTime, initials as chatInitials, avatarColor } from '../../Screen/GBTConnect/chat/format';
import { useAuth } from '../../context/AuthContext';
import { getCurrentUser, getCurrentUserType, getCurrentUserTeam, isManagementType, manageableTypes, roleLabel, teamLabel, isCandidateUser } from '../../Utils/roles';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { playLogout } from '../../Sound/SoundManager';
import SignOutModal from './SignOutModal';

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
  const role = roleLabel(type) + (team ? ` · ${teamLabel(team)}` : '');
  const mgmt = isManagementType(type);
  const staff = type === 4;
  const inTeam = (t) => mgmt || team === t;

  const personal = isPersonal();
  const candidate = isCandidateUser();
  const sections = useMemo(() => (candidate ? [
    {
      title: 'Workspace',
      items: [
        { label: 'My application', path: '/Home', icon: LayoutDashboard, show: true },
        { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare, title: 'Message the team working on your application', show: true },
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
        { label: 'Dashboard', path: '/Home', icon: LayoutDashboard, show: true },
        { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare, title: 'GBTConnect: team chat and calls', show: true },
        { label: 'Meet', path: '/Meet', icon: Video, title: 'Video meetings with screen sharing', show: true },
        { label: 'Mail', path: '/Mail', icon: MailIcon, title: 'Email: inbox, sent, drafts and labels', show: true, badge: 'mail' },
        { label: 'Docs', path: '/Docs', icon: NotebookText, title: 'Documents (opens and saves Word files)', show: true },
        { label: 'Sheets', path: '/Sheets', icon: SheetIcon, title: 'Spreadsheets (opens and saves Excel files)', show: true },
        { label: 'Attendance', path: '/Attendance', icon: UserCheck, show: true },
        { label: 'Playbooks', path: '/Playbooks', icon: ListChecks, title: 'Step-by-step routines the app walks you through', show: true },
      ],
    },
    {
      title: 'Candidates',
      items: [
        { label: 'Pipeline', path: '/Pipeline', icon: GitBranch, title: 'Sales → Compliance → Resume → Marketing → Placement', show: true },
        { label: 'Sales', path: '/Sales', icon: TrendingUp, show: inTeam('SALES') },
        { label: 'Resumes', path: '/Resumes', icon: FileText, show: mgmt || staff },
        // Staff (type 4) do not see Marketing
        { label: 'Marketing', path: '/Marketing', icon: Megaphone, show: mgmt },
        { label: 'Applications', path: '/Applications', icon: Send, title: 'Job applications and the Apply Assistant', show: mgmt || staff },
        { label: 'Placement', path: '/Placement', icon: Award, show: inTeam('COMPLIANCE') },
        { label: 'BGC', path: '/BGC', icon: ShieldCheck, title: 'Background checks', show: inTeam('COMPLIANCE') },
      ],
    },
    {
      title: 'Admin',
      items: [
        { label: 'Users', path: '/Users', icon: Users, show: manageableTypes(type).length > 0 },
        { label: 'Shifts', path: '/Shifts', icon: Clock, title: 'Shift times and breaks, and who works which shift', show: type === 1 || type === 2 },
        { label: 'System logs', path: '/Logs', icon: FileCode2, show: type === 1 },
      ],
    },
  ]).map((s) => ({ ...s, items: s.items.filter((i) => i.show && itemAllowed(i.path)) })).filter((s) => s.items.length), [type, team, personal, candidate]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderAvatar = (cls, rounded = 'rounded-md') => (avatar
    ? <img src={avatar} alt="" className={`${cls} ${rounded} object-cover shrink-0`} />
    : preset && PRESET_EMOJIS[preset]
      ? <span className={`${cls} ${rounded} bg-brand-600 flex items-center justify-center shrink-0 select-none`}>{PRESET_EMOJIS[preset]}</span>
      : <span className={`${cls} ${rounded} bg-brand-600 text-white flex items-center justify-center font-bold shrink-0 select-none`}>{initials(name || username)}</span>);

  return { username, name, role, sections, renderAvatar };
}

const isActivePath = (pathname, path) => pathname === path || (path === '/Home' && pathname === '/') || (path === '/Meet' && pathname.startsWith('/Meet/'));

const RAIL_KEY = 'railMode';
const readMode = () => { try { return localStorage.getItem(RAIL_KEY) || 'home'; } catch { return 'home'; } };
const saveMode = (m) => { try { localStorage.setItem(RAIL_KEY, m); } catch { /* ignore */ } window.dispatchEvent(new CustomEvent('gbt_rail_mode', { detail: m })); };

// Large-screen sidebar can be hidden to give the page more room; the choice is remembered
const SIDEBAR_KEY = 'sidebarHidden';
const noSidebar = () => !!appMode() && appMode().id !== 'chat';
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

function useRailMode() {
  const { pathname } = useLocation();
  const [mode, setMode] = useState(readMode);
  useEffect(() => {
    const on = (e) => setMode(e.detail);
    window.addEventListener('gbt_rail_mode', on);
    return () => window.removeEventListener('gbt_rail_mode', on);
  }, []);
  if (pathname.startsWith('/Activity')) return 'activity';
  if (pathname.startsWith('/Meet')) return 'meet';
  if (pathname.startsWith('/Mail')) return 'mail';
  if (pathname.startsWith('/Docs') && (isPersonal() || appMode())) return 'docs';
  if (pathname.startsWith('/Sheets') && (isPersonal() || appMode())) return 'sheets';
  if (pathname.startsWith('/Attendance') && appMode()) return 'attendance';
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
  ? <span className={`min-w-[18px] h-[18px] px-1 rounded-full bg-[#cd2553] text-white text-[11px] font-bold leading-[18px] text-center ${className}`}>{n > 99 ? '99+' : n}</span>
  : null);

/** Small square avatar with an online dot, for direct messages in the sidebar. */
function DmAvatar({ name, online, size = 'w-5 h-5 text-[9px]', ring = 'ring-aub-side dark:ring-aub-darkSide' }) {
  return (
    <span className="relative inline-flex shrink-0">
      <span className={`${size} rounded-[5px] flex items-center justify-center font-bold select-none ${avatarColor(name)}`} aria-hidden="true">{chatInitials(name)}</span>
      <span className={`absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full ring-2 ${ring} ${online ? 'bg-ok-500' : 'bg-transparent border-[1.5px] border-white/60'}`}
        aria-label={online ? 'online' : 'away'} />
    </span>
  );
}

/** Narrow icon rail (large screens): Home, DMs, Activity, Meet, then New and your profile at the bottom. */
export function Rail({ onProfile }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const mode = useRailMode();
  const chat = useChatNav();
  const { renderAvatar } = useWorkspace();
  const mailUnread = useMailUnread();
  const [activityUnread, setActivityUnread] = useState(0);
  useEffect(() => {
    const on = (e) => setActivityUnread(Number(e.detail) || 0);
    window.addEventListener('gbt_activity_unread', on);
    return () => window.removeEventListener('gbt_activity_unread', on);
  }, []);

  const personal = isPersonal();
  const items = isCandidateUser() ? [
    { id: 'home', label: 'Home', icon: HomeIcon, go: () => { saveMode('home'); navigate('/Home'); } },
    { id: 'dms', label: 'Chat', icon: MessageCircle, badge: chat?.unreadDirect || 0, go: () => { saveMode('dms'); if (!pathname.toLowerCase().startsWith('/gbtconnect')) navigate('/GBTConnect'); } },
    { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
  ] : personal ? [
    { id: 'home', label: 'Home', icon: HomeIcon, go: () => { saveMode('home'); navigate('/Home'); } },
    { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
    { id: 'docs', label: 'Docs', icon: NotebookText, go: () => navigate('/Docs') },
    { id: 'sheets', label: 'Sheets', icon: SheetIcon, go: () => navigate('/Sheets') },
  ] : [
    { id: 'home', label: 'Home', icon: HomeIcon, badge: chat ? chat.unreadTotal - chat.unreadDirect : 0, go: () => { saveMode('home'); if (pathname.startsWith('/Activity') || pathname.startsWith('/Meet')) navigate('/Home'); } },
    { id: 'dms', label: 'DMs', icon: MessageCircle, badge: chat?.unreadDirect || 0, go: () => { saveMode('dms'); if (!pathname.toLowerCase().startsWith('/gbtconnect')) navigate('/GBTConnect'); } },
    { id: 'activity', label: 'Activity', icon: Bell, badge: activityUnread, go: () => navigate('/Activity') },
    { id: 'meet', label: 'Meet', icon: Video, go: () => navigate('/Meet') },
    { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
  ];
  // A one-app address shows only that app on the rail
  const one = appMode();
  const railItems = !one ? items : one.id === 'chat'
    ? items.filter((it) => one.rail.includes(it.id)).map((it) => (it.id === 'home' ? { ...it, label: 'Chat', go: () => { saveMode('home'); navigate('/GBTConnect'); } } : it))
    : [({
      mail: { id: 'mail', label: 'Mail', icon: MailIcon, badge: mailUnread, go: () => navigate('/Mail') },
      meet: { id: 'meet', label: 'Meet', icon: Video, go: () => navigate('/Meet') },
      docs: { id: 'docs', label: 'Docs', icon: NotebookText, go: () => navigate('/Docs') },
      excel: { id: 'sheets', label: 'Sheets', icon: SheetIcon, go: () => navigate('/Sheets') },
      attendance: { id: 'attendance', label: 'Attendance', icon: UserCheck, go: () => navigate('/Attendance') },
    })[one.id]];
  const officeUrl = one ? suiteUrl('office') : null;
  return (
    <nav className="hidden lg:flex w-[70px] shrink-0 flex-col items-center pt-1 pb-3 gap-3 text-white" aria-label="Main">
      <NavLink to={one ? one.home : '/Home'} onClick={() => saveMode('home')} className="w-9 h-9 rounded-lg bg-white p-1 shadow-sm hover:ring-2 hover:ring-white/40" title={appName()} aria-label={`${appName()} home`}>
        <img src="/logo.png" alt="" className="w-full h-full object-contain" />
      </NavLink>
      <ul className="flex flex-col items-center gap-3 mt-1">
        {railItems.map((it) => {
          const Icon = it.icon;
          const active = mode === it.id;
          return (
            <li key={it.id}>
              <button type="button" onClick={it.go} data-tour={`rail-${it.id}`} aria-current={active ? 'page' : undefined} className="group flex flex-col items-center gap-1 cursor-pointer w-14">
                <span className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${active ? 'bg-white/25' : 'group-hover:bg-white/15'}`}>
                  <Icon size={19} strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" className={active ? '' : 'group-hover:scale-110 transition-transform'} />
                  <Badge n={it.badge} className="absolute -top-1.5 -right-2" />
                </span>
                <span className={`text-[11px] leading-none ${active ? 'font-bold' : 'font-bold text-white/80'}`}>{it.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto flex flex-col items-center gap-3">
        {officeUrl && <a href={officeUrl} target="_blank" rel="noopener noreferrer" title="Open the full GBT Office" aria-label="Open the full GBT Office"
          className="w-9 h-9 rounded-lg hover:bg-white/15 flex items-center justify-center">
          <LayoutDashboard size={19} aria-hidden="true" />
        </a>}
        {!personal && (!one || one.id === 'chat') && <button type="button" onClick={() => chat?.startNew('direct')} title="New message" aria-label="New message"
          className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center cursor-pointer">
          <Plus size={20} aria-hidden="true" />
        </button>}
        <button type="button" id="rail-profile" data-tour="profile" onClick={(e) => { e.stopPropagation(); onProfile(); }} aria-label="Your profile and sign out"
          className="relative rounded-lg hover:ring-2 hover:ring-white/40 cursor-pointer">
          {renderAvatar('w-9 h-9 text-xs', 'rounded-lg')}
          <span className="absolute -right-1 -bottom-1 w-3.5 h-3.5 rounded-full bg-ok-500 border-[3px] border-aub-rail dark:border-aub-darkRail" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

function SectionHeader({ title, open, onToggle, onAdd, addLabel }) {
  return (
    <div className="group flex items-center pr-1">
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex-1 flex items-center gap-1 px-2 h-7 rounded-md text-[15px] text-white/75 hover:bg-white/10 cursor-pointer">
        <ChevronDown size={15} className={`transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
        <span className="truncate">{title}</span>
      </button>
      {onAdd && (
        <button type="button" onClick={onAdd} aria-label={addLabel} title={addLabel}
          className="w-6 h-6 rounded-md flex items-center justify-center text-white/70 hover:bg-white/15 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer">
          <Plus size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

const rowCls = (active, unread) => `w-full flex items-center gap-2 h-7 pl-4 pr-2 rounded-md text-[15px] text-left cursor-pointer transition-colors ${active
  ? 'bg-white text-aub-side font-bold dark:bg-brand-300 dark:text-brand-950'
  : unread ? 'text-white font-black hover:bg-white/10' : 'text-white/75 hover:bg-white/10 hover:text-white'}`;

/** Sidebar (large screens). Home: pages, channels and direct messages. DMs: every direct message with a preview. */
export function Sidebar() {
  const { pathname } = useLocation();
  const mode = useRailMode();
  const chat = useChatNav();
  const { sections } = useWorkspace();
  const mailUnread = useMailUnread();
  const sidebarHidden = useSidebarHidden();
  const canCreateGroup = [1, 2, 3].includes(getCurrentUserType());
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
    <div className="flex items-center gap-2 h-12 px-4 shrink-0">
      <div className="min-w-0 flex-1">
        <p className="text-[18px] font-black text-white leading-tight truncate">{title}</p>
        {sub && <p className="text-[11px] text-white/55 leading-tight truncate">{sub}</p>}
      </div>
      {!isPersonal() && <button type="button" onClick={() => chat?.startNew('direct')} title="New message" aria-label="New message"
        className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer">
        <SquarePen size={16} aria-hidden="true" />
      </button>}
    </div>
  );

  if (sidebarHidden) return null;

  if (mode === 'dms') {
    const q = dmQuery.trim().toLowerCase();
    const list = (chat?.directs || []).filter((c) => !q || convTitle(c).toLowerCase().includes(q));
    return (
      <aside className="hidden lg:flex w-[300px] shrink-0 flex-col min-h-0 text-white/80 bg-aub-side/60 dark:bg-white/[0.03] rounded-l-lg mb-1.5" aria-label="Direct messages">
        {header('Direct messages')}
        <div className="px-3 pb-2 shrink-0">
          <label className="relative block">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/50" aria-hidden="true" />
            <input value={dmQuery} onChange={(e) => setDmQuery(e.target.value)} placeholder="Find a DM" aria-label="Find a direct message"
              className="w-full h-8 pl-8 pr-2 rounded-md bg-white/10 border border-white/10 text-[14px] text-white placeholder-white/50 outline-none focus:bg-white/15" />
          </label>
        </div>
        <ul className="flex-1 overflow-y-auto sidebar-scroll px-2 pb-3 space-y-px">
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-white/55">{chat?.loaded ? 'No direct messages yet' : 'Loading…'}</li>}
          {list.map((c) => {
            const name = convTitle(c);
            const active = String(chat?.activeId) === String(c.id);
            const unread = Number(c.unread_count) > 0;
            return (
              <li key={c.id}>
                <button type="button" onClick={() => chat.open(c.id)} aria-current={active ? 'true' : undefined}
                  className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-lg text-left cursor-pointer ${active ? 'bg-white/90 text-aub-side dark:bg-brand-300 dark:text-brand-950' : 'hover:bg-white/10'}`}>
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
      </aside>
    );
  }

  const pageItem = (item) => {
    const Icon = item.icon;
    const active = isActivePath(pathname, item.path) && !(item.path === '/GBTConnect');
    return (
      <li key={item.path}>
        <NavLink to={item.path} data-tour={`nav-${item.path.slice(1)}`} title={item.title || item.label} aria-current={active ? 'page' : undefined} className={rowCls(active, false)}>
          <Icon size={16} strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" className="shrink-0" />
          <span className="truncate flex-1">{item.label}</span>
          {item.badge === 'mail' && <Badge n={mailUnread} />}
        </NavLink>
      </li>
    );
  };
  // Chat and Meet live on the rail / in Channels and Direct messages, so leave them out of the page lists
  const pageSections = sections.map((s) => ({ ...s, items: s.items.filter((i) => !['/GBTConnect', '/Meet'].includes(i.path)) })).filter((s) => s.items.length);
  const [topSection, ...restSections] = pageSections;

  return (
    <aside className="hidden lg:flex w-[260px] shrink-0 flex-col min-h-0 text-white/80 bg-aub-side/60 dark:bg-white/[0.03] rounded-l-lg mb-1.5" aria-label="Workspace">
      {header(isPersonal() ? 'My space' : workspaceName(), isPersonal() ? 'Personal' : isCandidateUser() ? 'Candidate portal' : 'GBT Office')}
      <nav className="flex-1 overflow-y-auto px-2 pb-4 sidebar-scroll">
        {topSection && <ul className="space-y-px mt-1">{topSection.items.map(pageItem)}</ul>}
        {restSections.map((s) => (
          <div key={s.title} className="mt-4">
            <SectionHeader title={s.title} open={isOpen(s.title)} onToggle={() => toggle(s.title)} />
            {isOpen(s.title) && <ul className="mt-0.5 space-y-px">{s.items.map(pageItem)}</ul>}
          </div>
        ))}

        {chat && !isPersonal() && (
          <>
            <div className={isCandidateUser() ? 'hidden' : 'mt-4'}>
              <SectionHeader title="Channels" open={isOpen('Channels')} onToggle={() => toggle('Channels')}
                onAdd={canCreateGroup ? () => chat.startNew('group') : undefined} addLabel="Create a channel" />
              {isOpen('Channels') && (
                <ul className="mt-0.5 space-y-px">
                  {chat.channels.map((c) => {
                    const active = String(chat.activeId) === String(c.id);
                    const unread = Number(c.unread_count) > 0 && Number(c.is_muted) !== 1;
                    const Icon = c.type === 'broadcast' ? Megaphone : Hash;
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => chat.open(c.id)} className={rowCls(active, unread)} aria-current={active ? 'true' : undefined}>
                          <Icon size={15} aria-hidden="true" className="shrink-0 opacity-90" />
                          <span className="flex-1 truncate">{convTitle(c).replace(/^[^\p{L}\p{N}]+/u, '')}</span>
                          {unread && <Badge n={Number(c.unread_count)} />}
                        </button>
                      </li>
                    );
                  })}
                  {canCreateGroup && (
                    <li>
                      <button type="button" onClick={() => chat.startNew('group')} className={rowCls(false, false)}>
                        <span className="w-4 h-4 rounded bg-white/15 flex items-center justify-center shrink-0"><Plus size={12} aria-hidden="true" /></span>
                        Add a channel
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </div>
            <div className="mt-4">
              <SectionHeader title="Direct messages" open={isOpen('Direct messages')} onToggle={() => toggle('Direct messages')}
                onAdd={() => chat.startNew('direct')} addLabel="New direct message" />
              {isOpen('Direct messages') && (
                <ul className="mt-0.5 space-y-px">
                  {chat.directs.slice(0, 15).map((c) => {
                    const name = convTitle(c);
                    const active = String(chat.activeId) === String(c.id);
                    const unread = Number(c.unread_count) > 0;
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => chat.open(c.id)} className={rowCls(active, unread)} aria-current={active ? 'true' : undefined}>
                          <DmAvatar name={name} online={chat.presence[c.other_user?.id]} ring={active ? 'ring-white dark:ring-brand-300' : 'ring-aub-side dark:ring-aub-darkSide'} />
                          <span className="flex-1 truncate">{name}</span>
                          {unread && <Badge n={Number(c.unread_count)} />}
                        </button>
                      </li>
                    );
                  })}
                  <li>
                    <button type="button" onClick={() => chat.startNew('direct')} className={rowCls(false, false)}>
                      <span className="w-5 h-5 rounded-[5px] bg-white/15 flex items-center justify-center shrink-0"><Plus size={13} aria-hidden="true" /></span>
                      Message a colleague
                    </button>
                  </li>
                </ul>
              )}
            </div>
          </>
        )}
      </nav>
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

  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const allItems = useMemo(() => sections.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title })))
    .concat([{ label: 'My profile', path: '/Profile', icon: User, section: 'You' }]), [sections]);

  useEffect(() => {
    setIsProfileMenuOpen(false);
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('#profile-dropdown-container') && !e.target.closest('#rail-profile')) setIsProfileMenuOpen(false);
      if (!e.target.closest('#mobile-menu-container') && !e.target.closest('#mobile-menu-toggle') && !e.target.closest('[data-menu-toggle]')) {
        setIsMobileMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSwitcherOpen((v) => !v); }
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); toggleSidebar(); }
    };
    document.addEventListener('click', handleClickOutside);
    document.addEventListener('keydown', onKey);
    // The bottom bar's "Menu" tab (Footer) opens the drawer
    const openMenu = () => setIsMobileMenuOpen(true);
    const toggleProfile = () => setIsProfileMenuOpen((v) => !v);
    window.addEventListener('open_app_menu', openMenu);
    window.addEventListener('gbt_toggle_profile', toggleProfile);
    return () => {
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('open_app_menu', openMenu);
      window.removeEventListener('gbt_toggle_profile', toggleProfile);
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
    const keysToPreserve = ['accountsList', 'recentAccounts', 'themeType', 'fontSize', 'sidebarClosedSections', 'railMode', 'helpTourSeen', 'attendanceHelpSeen'];
    const preserved = {};
    keysToPreserve.forEach((k) => { preserved[k] = localStorage.getItem(k); });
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
  const currentPageLabel = ({ '/': 'Dashboard', '/Profile': 'My profile' })[location.pathname]
    || allItems.find((i) => isActivePath(location.pathname, i.path))?.label || appName();
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

  return (
    <>
      {/* ─── Large screens: top bar with back / forward, search and theme ─── */}
      <header className="hidden lg:flex h-11 shrink-0 items-center gap-2 px-2 text-white">
        <div className="w-[70px] shrink-0" />
        <div className="flex items-center gap-0.5 shrink-0">
          <button type="button" onClick={toggleSidebar} hidden={noSidebar()}
            aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'} aria-pressed={!sidebarHidden}
            title={`${sidebarHidden ? 'Show' : 'Hide'} sidebar (${isMac ? '⌘' : 'Ctrl'}+\\)`}
            className="w-7 h-7 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 cursor-pointer">
            {sidebarHidden ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <button type="button" onClick={() => navigate(-1)} aria-label="Back" title="Back"
            className="w-7 h-7 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 cursor-pointer"><ArrowLeft size={16} /></button>
          <button type="button" onClick={() => navigate(1)} aria-label="Forward" title="Forward"
            className="w-7 h-7 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 cursor-pointer"><ArrowRight size={16} /></button>
        </div>
        <button type="button" onClick={() => setSwitcherOpen(true)} data-tour="search"
          className="flex-1 max-w-[720px] mx-auto h-7 flex items-center gap-2 px-3 rounded-md bg-white/15 hover:bg-white/25 border border-white/10 text-[13px] text-white/85 cursor-pointer">
          <Search size={14} aria-hidden="true" />
          <span className="flex-1 text-left">Search {appName()}</span>
          <kbd className="text-[11px] text-white/60">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <div className="w-[70px] flex justify-end shrink-0">
          <button type="button" onClick={openHelp} data-tour="help"
            className="w-8 h-8 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 cursor-pointer" title="Help and tour" aria-label="Help and tour">
            <CircleHelp size={17} />
          </button>
          <button type="button" onClick={toggleTheme}
            className="w-8 h-8 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 cursor-pointer"
            title={themeName === 'light' ? 'Dark mode' : 'Light mode'} aria-label={themeName === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}>
            {themeName === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </header>

      {/* Profile menu, opened from the avatar at the bottom of the rail */}
      {isProfileMenuOpen && (
        <div id="profile-dropdown-container" className="hidden lg:block fixed left-[78px] bottom-3 w-72 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-2 z-[60] text-slate-900 dark:text-slate-100" role="menu">
          <div className="px-4 py-3 flex items-center gap-3">
            {renderAvatar('w-10 h-10 text-sm', 'rounded-lg')}
            <div className="min-w-0">
              <div className="font-black text-[15px] truncate">{name}</div>
              <div className="text-xs text-slate-500 truncate">@{username} · {role}</div>
              <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                <span className="w-2 h-2 rounded-full bg-ok-500" aria-hidden="true" /> Active
              </div>
            </div>
          </div>
          <div className="border-t border-slate-200 dark:border-slate-700 my-1" />
          <NavLink to="/Profile" role="menuitem" className="block px-4 py-1.5 text-[15px] hover:bg-brand-700 hover:text-white">Profile</NavLink>
          <button type="button" role="menuitem" onClick={toggleTheme} className="w-full text-left px-4 py-1.5 text-[15px] hover:bg-brand-700 hover:text-white cursor-pointer">
            {themeName === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
          <div className="border-t border-slate-200 dark:border-slate-700 my-1" />
          <button type="button" role="menuitem" onClick={() => { setIsProfileMenuOpen(false); setIsLogoutModalOpen(true); }}
            className="w-full text-left px-4 py-1.5 text-[15px] hover:bg-brand-700 hover:text-white cursor-pointer">
            Sign out of {appName()}
          </button>
        </div>
      )}

      {/* ─── Phones & tablets: app bar (hidden on the phone chat screen, which has its own header) ─── */}
      <header className={`sticky top-0 z-40 w-full bg-aub-side dark:bg-aub-darkSide text-white lg:hidden ${isChatRoute ? 'hidden md:block' : ''}`}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="h-14 px-3 sm:px-4 flex items-center gap-3">
          <NavLink to={appMode() ? appMode().home : '/Home'} className="shrink-0" aria-label={`${appName()} home`}>
            <img src="/logo.png" alt="" className="w-8 h-8 object-contain rounded-lg bg-white p-0.5" />
          </NavLink>
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-black truncate leading-tight">{currentPageLabel}</p>
            <p className="text-xs text-white/60 truncate leading-tight">{appName()}</p>
          </div>
          <button type="button" onClick={() => setSwitcherOpen(true)}
            className="w-10 h-10 flex items-center justify-center rounded-full text-white/85 hover:bg-white/15 cursor-pointer" aria-label="Search pages">
            <Search size={19} />
          </button>
          <button type="button" onClick={openHelp}
            className="w-10 h-10 flex items-center justify-center rounded-full text-white/85 hover:bg-white/15 cursor-pointer" aria-label="Help and tour">
            <CircleHelp size={20} />
          </button>
          <button id="mobile-menu-toggle" type="button" onClick={() => setIsMobileMenuOpen((v) => !v)}
            className="flex items-center gap-2 pl-1 pr-2.5 h-10 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
            aria-label="Open menu" aria-expanded={isMobileMenuOpen}>
            {renderAvatar('w-8 h-8 text-xs', 'rounded-full')}
            <Menu size={18} />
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
                  {s.items.map((item) => {
                    const Icon = item.icon;
                    const active = isActivePath(location.pathname, item.path);
                    return (
                      <NavLink key={item.path} to={item.path}
                        className={`flex items-center gap-3.5 px-3 h-11 rounded-lg text-[16px] ${active ? 'bg-white text-aub-side font-bold dark:bg-brand-300 dark:text-brand-950' : 'text-white/85 hover:bg-white/10'}`}>
                        <Icon size={20} aria-hidden="true" />
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="border-t border-white/10 p-2 space-y-1">
              <NavLink to="/Profile" className="flex items-center gap-3.5 px-3 h-11 rounded-lg text-[16px] text-white/85 hover:bg-white/10">
                <User size={20} aria-hidden="true" /> My profile
              </NavLink>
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
