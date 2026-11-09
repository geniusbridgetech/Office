import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  TrendingUp,
  Target,
  Users,
  User,
  UserCheck,
  Briefcase,
  FolderKanban,
  Receipt,
  FileCode2,
  Settings,
  LogOut,
  Sun,
  Moon,
  ChevronDown,
  Menu,
  X,
  MoreHorizontal,
  Building2,
  BadgePercent,
  Megaphone,
  FileText,
  ShieldCheck,
  Award,
  MessagesSquare
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { playLogout } from '../../Sound/SoundManager';
import ConfirmationModal from '../../Utils/ConfirmationModal/ConfirmationModal';

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setIsLoggedIn } = useAuth();
  const { themeName, toggleTheme } = useTheme();
  const toast = useToast();

  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // User avatar state
  const [navAvatar, setNavAvatar] = useState(() => localStorage.getItem('userAvatar') || '');
  const [navPreset, setNavPreset] = useState(() => localStorage.getItem('userAvatarPreset') || '');

  useEffect(() => {
    const syncAvatar = () => {
      setNavAvatar(localStorage.getItem('userAvatar') || '');
      setNavPreset(localStorage.getItem('userAvatarPreset') || '');
    };
    window.addEventListener('user_avatar_updated', syncAvatar);
    window.addEventListener('storage', syncAvatar);
    return () => {
      window.removeEventListener('user_avatar_updated', syncAvatar);
      window.removeEventListener('storage', syncAvatar);
    };
  }, []);

  const PRESET_EMOJIS = {
    dev: '👨‍💻',
    leader: '👩‍💼',
    rocket: '🚀',
    cyber: '⚡',
    crown: '👑',
    star: '🌟'
  };

  const getNavInitials = (str) => {
    if (!str) return 'U';
    const parts = str.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return str.trim().charAt(0).toUpperCase();
  };

  // User credentials from localStorage
  const username = localStorage.getItem('username') || localStorage.getItem('savedUsername') || 'Admin';
  const name = localStorage.getItem('name') || username;
  const server = localStorage.getItem('server') || 'GeniusBridgeTech';
  const currentUserType = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '1', 10);
  const userRole = currentUserType === 1 ? 'Super Admin' : currentUserType === 2 ? 'HR' : currentUserType === 3 ? 'Manager' : currentUserType === 4 ? 'Staff' : 'Candidate';

  // Role-based navigation modules
  let primaryNavItems = [];

  if (currentUserType === 4) {
    // Regular Staff (Type 4) sees Resumes and Marketing + Profile
    primaryNavItems = [
      { label: 'Dashboard', path: '/Home', icon: LayoutDashboard },
      { label: 'GBTConnect', path: '/GBTConnect', icon: MessagesSquare, title: 'GBTConnect Real-Time Chat & Broadcast' },
      { label: 'Attendance', path: '/Attendance', icon: UserCheck, title: 'Attendance & Punch Roster' },
      { label: 'Resumes', path: '/Resumes', icon: FileText },
      { label: 'Marketing', path: '/Marketing', icon: Megaphone },
      { label: 'Profile', path: '/Profile', icon: User },
    ];
  } else if (currentUserType === 5) {
    // Candidate (Type 5)
    primaryNavItems = [
      { label: 'Dashboard', path: '/Home', icon: LayoutDashboard },
      { label: 'GBTConnect', path: '/GBTConnect', icon: MessagesSquare, title: 'GBTConnect Real-Time Chat & Broadcast' },
      { label: 'Attendance', path: '/Attendance', icon: UserCheck, title: 'Attendance & Punch Roster' },
      { label: 'Profile', path: '/Profile', icon: User },
    ];
  } else if (currentUserType === 2) {
    // HR (Type 2)
    primaryNavItems = [
      { label: 'Dashboard', path: '/Home', icon: LayoutDashboard },
      { label: 'GBTConnect', path: '/GBTConnect', icon: MessagesSquare, title: 'GBTConnect Real-Time Chat & Broadcast' },
      { label: 'Attendance', path: '/Attendance', icon: UserCheck, title: 'Attendance & Punch Roster' },
      { label: 'Resumes', path: '/Resumes', icon: FileText },
      { label: 'User', path: '/Users', icon: Users },
    ];
  } else if (currentUserType === 3) {
    // Manager (Type 3)
    primaryNavItems = [
      { label: 'Dashboard', path: '/Home', icon: LayoutDashboard },
      { label: 'GBTConnect', path: '/GBTConnect', icon: MessagesSquare, title: 'GBTConnect Real-Time Chat & Broadcast' },
      { label: 'Attendance', path: '/Attendance', icon: UserCheck, title: 'Attendance & Punch Roster' },
      { label: 'Sales', path: '/Sales', icon: TrendingUp },
      { label: 'Resumes', path: '/Resumes', icon: FileText },
      { label: 'Marketing', path: '/Marketing', icon: Megaphone },
      { label: 'User', path: '/Users', icon: Users },
    ];
  } else {
    // Super Admin (Type 1)
    primaryNavItems = [
      { label: 'Dashboard', path: '/Home', icon: LayoutDashboard },
      { label: 'GBTConnect', path: '/GBTConnect', icon: MessagesSquare, title: 'GBTConnect Real-Time Chat & Broadcast' },
      { label: 'Attendance', path: '/Attendance', icon: UserCheck, title: 'Attendance & Punch Roster' },
      { label: 'Sales', path: '/Sales', icon: TrendingUp },
      { label: 'Resumes', path: '/Resumes', icon: FileText },
      { label: 'Marketing', path: '/Marketing', icon: Megaphone },
      { label: 'BGC', path: '/BGC', icon: ShieldCheck, title: 'BGC (Background Check)' },
      { label: 'Placement', path: '/Placement', icon: Award },
      { label: 'User', path: '/Users', icon: Users },
    ];
  }

  // Secondary office management modules in the "More" dropdown
  const secondaryNavItems = currentUserType === 1 ? [
    { label: 'Projects & Tasks', path: '/Projects', icon: FolderKanban, desc: 'Sprint tracking & task board' },
    { label: 'Finance & Invoices', path: '/Finance', icon: Receipt, desc: 'Billing, expenses & payroll' },
    { label: 'System Logs', path: '/Logs', icon: FileCode2, desc: 'Audit trails & login logs' },
    // { label: 'Company Settings', path: '/Settings', icon: Settings, desc: 'Permissions & configuration' },
  ] : [];

  const allNavItems = [...primaryNavItems, ...secondaryNavItems];

  // Close menus on route change or outside click
  useEffect(() => {
    setIsProfileMenuOpen(false);
    setIsMoreMenuOpen(false);
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('#profile-dropdown-container')) {
        setIsProfileMenuOpen(false);
      }
      if (!e.target.closest('#more-dropdown-container')) {
        setIsMoreMenuOpen(false);
      }
      if (!e.target.closest('#mobile-menu-container') && !e.target.closest('#mobile-menu-toggle')) {
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Handle user logout
  const handleConfirmLogout = () => {
    try {
      playLogout(0.8, server);
    } catch (e) { }

    const keysToPreserve = ['accountsList', 'rememberMe', 'savedUsername', 'themeType', 'fontSize'];
    const preserved = {};
    keysToPreserve.forEach(k => {
      preserved[k] = localStorage.getItem(k);
    });

    localStorage.clear();

    Object.entries(preserved).forEach(([k, v]) => {
      if (v !== null) localStorage.setItem(k, v);
    });

    localStorage.setItem('IsLoggedIn', '0');

    if (setIsLoggedIn) {
      setIsLoggedIn(false);
    }
    window.dispatchEvent(new Event('auth_state_changed'));
    window.dispatchEvent(new Event('storage'));

    toast.info('Logged out of session');
    setIsLogoutModalOpen(false);
    navigate('/');
  };

  const isSecondaryActive = secondaryNavItems.some(item => location.pathname === item.path);

  return (
    <>
      <header className="sticky top-0 z-50 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 shadow-xs transition-colors duration-200 hidden md:block">
        <div className="w-full px-2.5 sm:px-4 h-12 flex items-center justify-between gap-2">

          {/* ─── Left: Brand Logo ─────────────────── */}
          <div className="flex items-center gap-2 shrink-0">
            <NavLink to="/Home" className="flex items-center gap-2 group shrink-0">
              <img
                src="/logo.png"
                alt="GeniusBridgeTech Logo"
                className="w-8 h-8 object-contain rounded-lg shadow-xs group-hover:scale-105 transition-transform duration-200"
              />

              <div className="flex flex-col">
                <span className="font-black text-sm tracking-tight leading-none bg-clip-text text-transparent bg-gradient-to-r from-purple-600 via-fuchsia-500 to-pink-500 dark:from-purple-400 dark:via-fuchsia-400 dark:to-pink-400">
                  GBT Office
                </span>
                <span className="text-[9px] text-slate-400 font-medium tracking-wider uppercase leading-none mt-0.5 hidden sm:block">
                  GeniusBridgeTech
                </span>
              </div>
            </NavLink>
          </div>

          {/* ─── Center: 11 Office Modules Navigation (Desktop) ──────── */}
          <nav className="hidden xl:flex items-center gap-0.5 2xl:gap-1 p-0.5 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 shrink-0 relative">
            {primaryNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path || (item.path === '/Home' && location.pathname === '/');
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  title={item.title || item.label}
                  className={`flex items-center gap-1 px-1.5 2xl:px-2 py-0.5 rounded-md text-[10px] 2xl:text-[10.5px] font-semibold transition-all duration-150 whitespace-nowrap ${isActive
                    ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/80 dark:hover:bg-slate-700/70'
                    }`}
                >
                  <Icon size={11.5} className={isActive ? 'text-white' : 'text-slate-400'} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}

            {/* "More" Office Modules Dropdown (Admin only) */}
            {secondaryNavItems.length > 0 && (
              <div className="relative" id="more-dropdown-container">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMoreMenuOpen(prev => !prev);
                  }}
                  className={`flex items-center gap-1 px-1.5 2xl:px-2 py-0.5 rounded-md text-[10px] 2xl:text-[10.5px] font-semibold transition-all cursor-pointer whitespace-nowrap ${isSecondaryActive || isMoreMenuOpen
                    ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-700/70'
                    }`}
                >
                  <MoreHorizontal size={11.5} />
                  <span>More</span>
                  <ChevronDown size={10} className={`transition-transform duration-150 ${isMoreMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isMoreMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-60 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                    <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 mb-1">
                      Office Operations
                    </div>
                    {secondaryNavItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = location.pathname === item.path;
                      return (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          onClick={() => setIsMoreMenuOpen(false)}
                          className={`flex items-start gap-2.5 px-3 py-2 text-[11px] rounded-lg mx-1 transition-colors ${isActive
                            ? 'bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 font-bold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                        >
                          <Icon size={14} className="mt-0.5 text-purple-500 shrink-0" />
                          <div className="flex flex-col">
                            <span className="leading-tight font-semibold">{item.label}</span>
                            <span className="text-[9.5px] text-slate-400 font-normal leading-tight mt-0.5">{item.desc}</span>
                          </div>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* ─── Right: Theme, Profile & Logout Buttons (Desktop/Tablet only) ── */}
          <div className="hidden md:flex items-center gap-1 sm:gap-1.5 shrink-0">

            {/* Theme Switcher Button */}
            <button
              onClick={toggleTheme}
              className="p-1 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              title={`Switch to ${themeName === 'light' ? 'Dark' : 'Light'} Mode`}
              aria-label="Toggle Theme"
            >
              {themeName === 'light' ? <Moon size={13} /> : <Sun size={13} className="text-amber-400" />}
            </button>

            {/* Profile Dropdown Chip */}
            <div className="relative" id="profile-dropdown-container">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsProfileMenuOpen(prev => !prev);
                }}
                className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-lg bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 transition-all text-left cursor-pointer select-none"
              >
                {navAvatar ? (
                  <img src={navAvatar} alt={username} className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-purple-500/40" />
                ) : navPreset && PRESET_EMOJIS[navPreset] ? (
                  <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-purple-600 to-pink-500 flex items-center justify-center text-[10px] shrink-0 select-none shadow-xs">
                    {PRESET_EMOJIS[navPreset]}
                  </div>
                ) : (
                  <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-purple-600 via-fuchsia-600 to-pink-500 text-white flex items-center justify-center font-bold text-[9px] shadow-xs shrink-0 select-none">
                    {getNavInitials(name || username)}
                  </div>
                )}
                <span className="hidden md:inline text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate max-w-[80px]">
                  {username}
                </span>
                <ChevronDown size={11} className={`text-slate-400 transition-transform duration-150 shrink-0 ${isProfileMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {/* Profile Dropdown Menu */}
              {isProfileMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100 text-xs">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
                    {navAvatar ? (
                      <img src={navAvatar} alt={username} className="w-8 h-8 rounded-xl object-cover shrink-0 ring-2 ring-purple-500/30 shadow-xs" />
                    ) : navPreset && PRESET_EMOJIS[navPreset] ? (
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-pink-500 flex items-center justify-center text-base shrink-0 select-none shadow-xs">
                        {PRESET_EMOJIS[navPreset]}
                      </div>
                    ) : (
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 via-fuchsia-600 to-pink-500 text-white flex items-center justify-center font-black text-xs shadow-xs shrink-0 select-none">
                        {getNavInitials(name || username)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{name}</div>
                      <div className="text-[10px] text-purple-600 dark:text-purple-400 font-mono truncate">@{username} • {userRole}</div>
                    </div>
                  </div>

                  <div className="p-1 space-y-0.5 text-[11px]">
                    <NavLink
                      to="/Home"
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <LayoutDashboard size={13} className="text-purple-500" />
                      <span>Dashboard</span>
                    </NavLink>
                    <NavLink
                      to="/Logs"
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <FileCode2 size={13} className="text-blue-500" />
                      <span>System Logs</span>
                    </NavLink>
                    {/* <NavLink
                      to="/Settings"
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Settings size={13} className="text-slate-500" />
                      <span>Settings</span>
                    </NavLink> */}
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-1 px-1.5">
                    <button
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        setIsLogoutModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors text-left cursor-pointer"
                    >
                      <LogOut size={13} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Direct Logout Button */}
            <button
              onClick={() => setIsLogoutModalOpen(true)}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500 hover:text-white border border-rose-500/20 font-semibold text-[10.5px] transition-all cursor-pointer"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut size={11} />
              <span className="hidden sm:inline">Logout</span>
            </button>

          </div>
        </div>
      </header>

      {/* Logout Confirmation Modal */}
      <ConfirmationModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleConfirmLogout}
        title="Sign Out Confirmation"
        message={`Are you sure you want to end your session for @${username}?`}
        confirmText="Yes, Log Out"
        cancelText="Cancel"
        variant="danger"
        icon={LogOut}
      />
    </>
  );
}
