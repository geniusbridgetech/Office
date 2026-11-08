import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  MessagesSquare,
  User,
  CheckCircle2,
  ShieldCheck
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

  // Hide Users tab in mobile bottom bar for userType === 4 (Staff) and userType === 5 (Candidate)
  const navTabs = [
    { label: 'Home', path: '/Home', icon: LayoutDashboard },
    { label: 'Connect', path: '/GBTConnect', icon: MessagesSquare },
    { label: 'Punch', path: '/Attendance', icon: UserCheck },
    ...(userType === 4 || userType === 5 ? [] : [
      { label: 'Users', path: '/Users', icon: Users },
    ]),
    { label: 'Profile', path: '/Profile', icon: User },
  ];

  return (
    <>
      {/* ─── Desktop / Tablet Status Bar (hidden on mobile) ─────────── */}
      <footer className="shrink-0 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 shadow-xs transition-colors duration-200 hidden md:block z-30">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-8 flex items-center justify-between gap-4 text-[10px] font-medium text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
              <CheckCircle2 size={11} />
              <span>All Systems Operational</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1">
              <ShieldCheck size={11} className="text-emerald-500" />
              <span>TLS Security Active</span>
            </div>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span>v1.0.0 Enterprise</span>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <span>© {new Date().getFullYear()} GeniusBridgeTech</span>
          </div>
        </div>
      </footer>

      {/* ─── Modern Mobile Native Bottom Navigation Bar ─────────────── */}
      <nav
        aria-label="Mobile Navigation"
        className="shrink-0 w-full bg-white/98 dark:bg-slate-950/98 backdrop-blur-2xl border-t border-slate-200/90 dark:border-slate-800/90 shadow-[0_-2px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_-2px_12px_rgba(0,0,0,0.3)] md:hidden z-40 transition-colors duration-200"
        style={{
          paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 4px)',
          paddingTop: '4px',
        }}
      >
        <div className="flex items-center justify-around px-1">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              location.pathname === tab.path ||
              (tab.path === '/Home' && location.pathname === '/');

            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                className="flex flex-col items-center justify-center flex-1 py-0.5 transition-transform active:scale-90 select-none group"
              >
                {/* Icon Container with Subtle Active Glow Pill */}
                <div
                  className={`flex items-center justify-center w-11 h-6 rounded-full transition-all duration-150 ${
                    isActive
                      ? 'bg-purple-100/90 dark:bg-purple-950/80 text-purple-600 dark:text-purple-400'
                      : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-300'
                  }`}
                >
                  <Icon
                    size={17}
                    strokeWidth={isActive ? 2.35 : 1.85}
                  />
                </div>

                {/* Tab Label */}
                <span
                  className={`text-[9.5px] tracking-tight mt-0.5 leading-none transition-colors duration-150 ${
                    isActive
                      ? 'text-purple-600 dark:text-purple-400 font-bold'
                      : 'text-slate-500 dark:text-slate-400 font-medium'
                  }`}
                >
                  {tab.label}
                </span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </>
  );
}
