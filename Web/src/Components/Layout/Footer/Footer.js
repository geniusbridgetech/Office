import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  MessagesSquare,
  GitBranch,
  Menu
} from 'lucide-react';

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
  const navTabs = [
    { label: 'Home', path: '/Home', icon: LayoutDashboard },
    { label: 'Pipeline', path: '/Pipeline', icon: GitBranch },
    { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare },
    isManagement
      ? { label: 'Users', path: '/Users', icon: Users }
      : { label: 'Punch', path: '/Attendance', icon: UserCheck },
  ];

  return (
    <>
      {/* ─── Desktop / Tablet Status Bar (hidden on mobile) ─────────── */}
      <footer className="shrink-0 w-full bg-white dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800/80 shadow-xs transition-colors duration-200 hidden md:block z-30">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-8 flex items-center justify-between gap-4 text-[10px] font-medium text-slate-500 dark:text-slate-400">
          <span>GBT Office</span>

          <div className="flex items-center gap-2.5 shrink-0">
            <span>Version 1.0.0</span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span>© {new Date().getFullYear()} GeniusBridgeTech</span>
          </div>
        </div>
      </footer>

      {/* ─── Modern Mobile Native Bottom Navigation Bar ─────────────── */}
      <nav
        aria-label="Mobile Navigation"
        className="shrink-0 w-full bg-white dark:bg-slate-950 border-t border-slate-200/90 dark:border-slate-800/90 md:hidden z-40 transition-colors duration-200"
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
                  ? 'bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200'
                  : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200'
                  }`}>
                  <Icon size={21} strokeWidth={isActive ? 2.25 : 1.9} />
                </span>
                <span className={`text-[11px] mt-0.5 leading-none ${isActive ? 'text-brand-700 dark:text-brand-300 font-semibold' : 'text-slate-500 dark:text-slate-400 font-medium'}`}>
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
