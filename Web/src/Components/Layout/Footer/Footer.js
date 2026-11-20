import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  MessagesSquare,
  GitBranch,
  Menu,
  Mail,
  FileText,
  Sheet,
  Video,
  Bell,
} from 'lucide-react';
import { isPersonal } from '../../Utils/workspace';
import { appMode } from '../../Utils/appMode';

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
  const oneIcon = { mail: Mail, meet: Video, docs: FileText, excel: Sheet, attendance: UserCheck };
  const navTabs = one ? (one.id === 'chat'
    ? [{ label: 'Chat', path: '/GBTConnect', icon: MessagesSquare }, ...(userType === 5 ? [] : [{ label: 'Activity', path: '/Activity', icon: Bell }])]
    : [{ label: one.label, path: one.home, icon: oneIcon[one.id] }]) : userType === 5 ? [
    { label: 'Home', path: '/Home', icon: LayoutDashboard },
    { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare },
    { label: 'Mail', path: '/Mail', icon: Mail },
    { label: 'Docs', path: '/Docs', icon: FileText },
  ] : isPersonal() ? [
    { label: 'Home', path: '/Home', icon: LayoutDashboard },
    { label: 'Mail', path: '/Mail', icon: Mail },
    { label: 'Docs', path: '/Docs', icon: FileText },
    { label: 'Sheets', path: '/Sheets', icon: Sheet },
  ] : [
    { label: 'Home', path: '/Home', icon: LayoutDashboard },
    { label: 'Pipeline', path: '/Pipeline', icon: GitBranch },
    { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare },
    isManagement
      ? { label: 'Users', path: '/Users', icon: Users }
      : { label: 'Punch', path: '/Attendance', icon: UserCheck },
  ];

  return (
    <>
      {/* ─── Modern Mobile Native Bottom Navigation Bar ─────────────── */}
      <nav
        aria-label="Mobile Navigation"
        className="shrink-0 w-full bg-white dark:bg-[#1a1d21] border-t border-slate-200/90 dark:border-slate-800/90 md:hidden z-40 transition-colors duration-200"
        style={{
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 4px)',
          paddingTop: '4px',
        }}
      >
        <div className="flex items-stretch justify-around px-1">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = location.pathname === tab.path || (tab.path === '/Home' && location.pathname === '/');
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                className="flex flex-col items-center justify-center flex-1 min-h-[52px] select-none group"
                aria-current={isActive ? 'page' : undefined}
              >
                <span className={`flex items-center justify-center w-14 h-8 rounded-full transition-colors ${isActive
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
