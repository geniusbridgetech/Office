import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  MessagesSquare,
  Menu,
  Mail,
  FileText,
  Sheet,
  Video,
  Bell,
  TrendingUp,
  GraduationCap, BriefcaseBusiness, CalendarClock, ClipboardList, ListTodo, CalendarDays, UserRound, HeartHandshake, CalendarOff } from 'lucide-react';
import { isPersonal } from '../../Utils/workspace';
import { appMode, canUseSales } from '../../Utils/appMode';
import { manageableTypes, getCurrentUserTeam } from '../../Utils/roles';

export default function Footer() {
  const location = useLocation();

  const [userType, setUserType] = useState(() =>
    parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '1', 10)
  );

  useEffect(() => {
    const handleAuthChange = () => {
      setUserType(
        parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '1', 10)
      );
    };
    window.addEventListener('storage', handleAuthChange);
    window.addEventListener('auth_state_changed', handleAuthChange);
    return () => {
      window.removeEventListener('storage', handleAuthChange);
      window.removeEventListener('auth_state_changed', handleAuthChange);
    };
  }, []);

  // Phone bottom bar: 4 main screens + Menu (opens the full menu with every page, profile and sign out)
  const isManagement = [1, 2, 3].includes(userType);
  const one = appMode();
  const oneIcon = { mail: Mail, meet: Video, docs: FileText, excel: Sheet, attendance: UserCheck, sales: TrendingUp };
  const navTabs = one?.id === 'phonestaff' && userType === 4
    // Recruiters and Sales: their daily work first; Parents, Calendar and Profile are in the Menu
    ? [{ label: 'Attendance', path: '/Attendance', icon: UserCheck },
      { label: 'Home', path: '/Dashboard', icon: LayoutDashboard },
      // Sales team: Sales in place of Report (the report stays in the Menu and on Home)
      getCurrentUserTeam() === 'SALES' ? { label: 'Sales', path: '/Sales', icon: TrendingUp } : { label: 'Report', path: '/Reports', icon: ClipboardList },
      { label: 'Candidates', path: '/MyCandidates', icon: GraduationCap },
      one.paths.includes('/GBTConnect') ? { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare } : { label: 'Leave', path: '/HR', icon: CalendarOff }]
    : one?.id === 'phonestaff' && userType === 3
    // Managers: the team's work first; the rest (Candidates, Hiring, Users, Parents, Calendar, Profile…) is in the Menu
    ? [{ label: 'Attendance', path: '/Attendance', icon: UserCheck },
      { label: 'Home', path: '/Dashboard', icon: LayoutDashboard },
      { label: 'Sales', path: '/Sales', icon: TrendingUp },
      { label: 'HR', path: '/HR', icon: BriefcaseBusiness },
      one.paths.includes('/GBTConnect') ? { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare } : { label: 'Reports', path: '/Reports', icon: ClipboardList }]
    : one?.id === 'phonestaff'
    // With chat turned on, Chat sits in the centre and Profile moves to the Menu
    ? [{ label: 'Attendance', path: '/Attendance', icon: UserCheck },
      // HR, Admin and Managers: the HR desk. Everyone else: their own leave, notices and resignation
      { label: [1, 2, 3].includes(userType) ? 'HR' : 'Leave', path: '/HR', icon: [1, 2, 3].includes(userType) ? BriefcaseBusiness : CalendarOff },
      { label: 'Parents', path: '/Parents', icon: HeartHandshake },
      ...(one.paths.includes('/GBTConnect') ? [{ label: 'Chat', path: '/GBTConnect', icon: MessagesSquare }] : []),
      { label: 'Calendar', path: '/Calendar', icon: CalendarDays },
      ...(one.paths.includes('/GBTConnect') ? [] : [{ label: 'Profile', path: '/Profile', icon: UserRound }])]
    : one ? (one.id === 'chat'
    ? [{ label: 'Chat', path: '/GBTConnect', icon: MessagesSquare }, ...(userType === 5 ? [] : [{ label: 'Activity', path: '/Activity', icon: Bell }])]
    : [...(one.id === 'sales' ? [{ label: 'Home', path: '/Dashboard', icon: LayoutDashboard }] : []), ...(one.id !== 'sales' || canUseSales() ? [{ label: one.label, path: one.id === 'sales' ? '/Sales' : one.home, icon: oneIcon[one.id] }] : []), ...(one.id === 'sales' && userType === 4 ? [{ label: 'Candidates', path: '/MyCandidates', icon: GraduationCap }] : []), ...(one.id === 'sales' && [1, 2, 3].includes(userType) ? [{ label: 'Hiring', path: '/Hiring', icon: BriefcaseBusiness }] : []), ...(one.id === 'sales' ? [{ label: 'Chat', path: '/GBTConnect', icon: MessagesSquare }, { label: 'Attendance', path: '/Attendance', icon: UserCheck }] : []), ...(one.id === 'sales' && manageableTypes(userType).length ? [{ label: 'Users', path: '/Users', icon: Users }] : [])].filter((t) => one.id !== 'sales' || one.paths.includes(t.path))) : userType === 5 ? [
    { label: 'Home', path: '/Home', icon: LayoutDashboard },
    { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare },
    { label: 'Tasks', path: '/MyTasks', icon: ListTodo },
    { label: 'Interviews', path: '/MyInterviews', icon: CalendarClock },
  ] : isPersonal() ? [
    { label: 'Home', path: '/Home', icon: LayoutDashboard },
    { label: 'Mail', path: '/Mail', icon: Mail },
    { label: 'Docs', path: '/Docs', icon: FileText },
    { label: 'Sheets', path: '/Sheets', icon: Sheet },
  ] : [
    { label: 'Home', path: '/Home', icon: LayoutDashboard },
    { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare },
    isManagement
      ? { label: 'Users', path: '/Users', icon: Users }
      : { label: 'Punch', path: '/Attendance', icon: UserCheck },
  ];

  // A phone fits 5 tabs + Menu. Extra tabs live in Menu; the page you are on always keeps its tab.
  const MAX_TABS = 5;
  const isTabActive = (tab) => location.pathname === tab.path || (tab.path === '/HR' && location.pathname.startsWith('/HR/')) || (tab.path === '/Home' && location.pathname === '/');
  let shownTabs = navTabs.slice(0, MAX_TABS);
  const activeExtra = navTabs.slice(MAX_TABS).find(isTabActive);
  if (activeExtra) shownTabs = [...shownTabs.slice(0, MAX_TABS - 1), activeExtra];

  return (
    <>
      {/* ─── Modern Mobile Native Bottom Navigation Bar ─────────────── */}
      <nav
        aria-label="Mobile Navigation"
        className="shrink-0 w-full bg-white dark:bg-[#16151c] border-t border-slate-200/90 dark:border-slate-800/90 md:hidden z-40 transition-colors duration-200"
        style={{
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 4px)',
          paddingTop: '4px',
        }}
      >
        <div className="flex items-stretch justify-around px-1">
          {shownTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = isTabActive(tab);
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                className="flex flex-col items-center justify-center flex-1 min-w-0 min-h-[52px] select-none group"
                aria-current={isActive ? 'page' : undefined}
              >
                <span className={`flex items-center justify-center w-full max-w-14 h-8 rounded-full transition-colors ${isActive
                  ? 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200'
                  }`}>
                  <Icon size={21} strokeWidth={isActive ? 2.25 : 1.9} />
                </span>
                <span className={`text-[11px] mt-0.5 leading-none ${isActive ? 'text-brand-800 dark:text-white font-bold' : 'text-slate-500 dark:text-slate-400 font-medium'}`}>
                  {tab.label}
                </span>
              </NavLink>
            );
          })}
          <button
            type="button"
            data-menu-toggle
            onClick={() => window.dispatchEvent(new Event('open_app_menu'))}
            className="flex flex-col items-center justify-center flex-1 min-h-[52px] select-none group cursor-pointer"
            aria-label="Open menu"
          >
            <span className="flex items-center justify-center w-14 h-8 rounded-full text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200">
              <Menu size={21} strokeWidth={1.9} />
            </span>
            <span className="text-[11px] mt-0.5 leading-none text-slate-500 dark:text-slate-400 font-medium">Menu</span>
          </button>
        </div>
      </nav>
    </>
  );
}
