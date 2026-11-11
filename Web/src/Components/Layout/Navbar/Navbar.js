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
  Send,
  Video,
  FileText,
  ShieldCheck,
  Award,
  MessagesSquare,
  GitBranch,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getCurrentUser, getCurrentUserType, getCurrentUserTeam, isManagementType, manageableTypes, roleLabel, teamLabel } from '../../Utils/roles';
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
  const name = localStorage.getItem('name') || getCurrentUser().name || username;
  const server = localStorage.getItem('server') || 'GeniusBridgeTech';
  const currentUserType = getCurrentUserType();
  const currentTeam = getCurrentUserTeam();
  const userRole = roleLabel(currentUserType) + (currentTeam ? ` · ${teamLabel(currentTeam)}` : '');

  // One menu definition; each item says who sees it (the server enforces the same rules)
  const mgmt = isManagementType(currentUserType);
  const staff = currentUserType === 4;
  const inTeam = (t) => mgmt || currentTeam === t;
  const primaryNavItems = [
    { label: 'Dashboard', path: '/Home', icon: LayoutDashboard, show: true },
    { label: 'Pipeline', path: '/Pipeline', icon: GitBranch, title: 'Candidate pipeline: Sales → Compliance → Resume → Marketing → Placement', show: true },
    { label: 'GBTConnect', path: '/GBTConnect', icon: MessagesSquare, title: 'Team chat and announcements', show: true },
    { label: 'Meet', path: '/Meet', icon: Video, title: 'Video meetings with screen sharing', show: true },
    { label: 'Attendance', path: '/Attendance', icon: UserCheck, title: 'Attendance and punch roster', show: true },
    { label: 'Sales', path: '/Sales', icon: TrendingUp, show: inTeam('SALES') },
    // Staff (type 4): Resumes (view + hiring status) yes, Marketing no
    { label: 'Resumes', path: '/Resumes', icon: FileText, show: mgmt || staff },
    { label: 'Marketing', path: '/Marketing', icon: Megaphone, show: mgmt },
    { label: 'Applications', path: '/Applications', icon: Send, title: 'Job applications and the Apply Assistant extension', show: mgmt || staff },
    { label: 'Placement', path: '/Placement', icon: Award, show: inTeam('COMPLIANCE') },
    { label: 'BGC', path: '/BGC', icon: ShieldCheck, title: 'Background checks', show: inTeam('COMPLIANCE') },
    { label: 'Users', path: '/Users', icon: Users, show: manageableTypes(currentUserType).length > 0 },
    { label: 'Profile', path: '/Profile', icon: User, show: !mgmt },
  ].filter((i) => i.show);

  // Secondary modules in the "More" dropdown
  const secondaryNavItems = currentUserType === 1 ? [
    { label: 'System Logs', path: '/Logs', icon: FileCode2, desc: 'Audit trail and login history' },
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
      if (!e.target.closest('#mobile-menu-container') && !e.target.closest('#mobile-menu-toggle') && !e.target.closest('[data-menu-toggle]')) {
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    // The bottom bar's "Menu" tab (Footer) opens the drawer
    const openMenu = () => setIsMobileMenuOpen(true);
    window.addEventListener('open_app_menu', openMenu);
    return () => {
      document.removeEventListener('click', handleClickOutside);
      window.removeEventListener('open_app_menu', openMenu);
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

  // Handle user logout
  const handleConfirmLogout = () => {
    try {
      playLogout();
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
  const isChatRoute = ['/gbtconnect', '/chat', '/connect'].some((p) => location.pathname.toLowerCase().startsWith(p));
  const currentPageLabel = ({ '/': 'Dashboard', '/GBTConnect': 'Chat', '/Profile': 'My profile' })[location.pathname]
    || allNavItems.find((i) => i.path === location.pathname)?.label || 'GBT Office';

  const renderAvatar = (cls) => (navAvatar
    ? <img src={navAvatar} alt="" className={`${cls} rounded-full object-cover shrink-0`} />
    : navPreset && PRESET_EMOJIS[navPreset]
      ? <span className={`${cls} rounded-full bg-brand-600 flex items-center justify-center shrink-0 select-none`}>{PRESET_EMOJIS[navPreset]}</span>
      : <span className={`${cls} rounded-full bg-brand-600 text-white flex items-center justify-center font-semibold shrink-0 select-none`}>{getNavInitials(name || username)}</span>);

  return (
    <>
      <header className="sticky top-0 z-50 w-full bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800/80 shadow-xs transition-colors duration-200 hidden xl:block">
        <div className="w-full px-2.5 sm:px-4 h-12 flex items-center justify-between gap-2">

          {/* ─── Left: Brand Logo ─────────────────── */}
          <div className="flex items-center gap-2 shrink-0">
            <NavLink to="/Home" className="flex items-center gap-2 group shrink-0">
              <img
                src="/logo.png"
                alt="GeniusBridgeTech Logo"
                className="w-8 h-8 object-contain rounded-lg shadow-xs transition-transform duration-200"
              />

              <div className="flex flex-col">
                <span className="font-semibold text-sm tracking-tight leading-none text-slate-900 dark:text-white">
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
                    ? ' bg-purple-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-700/70'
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
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700/70'
                    }`}
                >
                  <MoreHorizontal size={11.5} />
                  <span>More</span>
                  <ChevronDown size={10} className={`transition-transform duration-150 ${isMoreMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isMoreMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-60 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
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
                  <img src={navAvatar} alt={username} className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-slate-200" />
                ) : navPreset && PRESET_EMOJIS[navPreset] ? (
                  <div className="w-5 h-5 rounded-full bg-purple-600 flex items-center justify-center text-[10px] shrink-0 select-none shadow-xs">
                    {PRESET_EMOJIS[navPreset]}
                  </div>
                ) : (
                  <div className="w-5 h-5 rounded-full bg-purple-600 text-white flex items-center justify-center font-bold text-[9px] shadow-xs shrink-0 select-none">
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
                <div className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100 text-xs">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
                    {navAvatar ? (
                      <img src={navAvatar} alt={username} className="w-8 h-8 rounded-xl object-cover shrink-0 ring-2 ring-slate-200 shadow-xs" />
                    ) : navPreset && PRESET_EMOJIS[navPreset] ? (
                      <div className="w-8 h-8 rounded-xl bg-purple-600 flex items-center justify-center text-base shrink-0 select-none shadow-xs">
                        {PRESET_EMOJIS[navPreset]}
                      </div>
                    ) : (
                      <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center font-semibold text-xs shadow-xs shrink-0 select-none">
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
                      to="/Profile"
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <User size={13} className="text-slate-500" />
                      <span>My profile</span>
                    </NavLink>
                    {currentUserType === 1 && (
                      <NavLink
                        to="/Logs"
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <FileCode2 size={13} className="text-slate-500" />
                        <span>System Logs</span>
                      </NavLink>
                    )}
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

      {/* ─── Phones & tablets: compact app bar (hidden on the phone chat screen, which has its own header) ─── */}
      <header className={`sticky top-0 z-40 w-full bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 xl:hidden ${isChatRoute ? 'hidden md:block' : ''}`}>
        <div className="h-14 px-3 sm:px-4 flex items-center gap-3">
          <NavLink to="/Home" className="flex items-center gap-2 shrink-0" aria-label="GBT Office home">
            <img src="/logo.png" alt="" className="w-8 h-8 object-contain rounded-lg" />
          </NavLink>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-slate-900 dark:text-white truncate leading-tight">{currentPageLabel}</p>
            <p className="text-xs text-slate-500 truncate leading-tight">GBT Office</p>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="hidden sm:flex w-10 h-10 items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label={themeName === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          >
            {themeName === 'light' ? <Moon size={19} /> : <Sun size={19} className="text-amber-400" />}
          </button>
          <button
            id="mobile-menu-toggle"
            type="button"
            onClick={() => setIsMobileMenuOpen((v) => !v)}
            className="flex items-center gap-2 pl-1 pr-2.5 h-10 rounded-full border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Open menu"
            aria-expanded={isMobileMenuOpen}
          >
            {renderAvatar('w-8 h-8 text-xs')}
            <Menu size={18} className="text-slate-600 dark:text-slate-300" />
          </button>
        </div>
      </header>

      {/* ─── Slide-in menu (phones & tablets) ─── */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-[60] xl:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setIsMobileMenuOpen(false)} />
          <div
            id="mobile-menu-container"
            className="absolute right-0 top-0 h-full w-[86%] max-w-sm bg-white dark:bg-slate-900 shadow-xl flex flex-col"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
          >
            {/* Who is signed in */}
            <div className="flex items-start gap-3 px-5 pt-5 pb-4 border-b border-slate-200 dark:border-slate-800">
              {renderAvatar('w-12 h-12 text-base')}
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900 dark:text-white truncate">{name}</p>
                <p className="text-sm text-slate-500 truncate">@{username}</p>
                <span className="inline-block mt-1.5 text-xs font-medium px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">{userRole}</span>
              </div>
              <button type="button" onClick={() => setIsMobileMenuOpen(false)} className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close menu">
                <X size={20} />
              </button>
            </div>

            {/* Pages */}
            <nav className="flex-1 overflow-y-auto py-2" aria-label="Pages">
              {[...primaryNavItems.filter((i) => i.path !== '/Profile'), ...secondaryNavItems].map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.path || (item.path === '/Home' && location.pathname === '/');
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={`flex items-center gap-3.5 mx-2 px-3 h-12 rounded-lg text-[15px] transition-colors ${active
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-200 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                  >
                    <Icon size={20} className={active ? 'text-brand-600 dark:text-brand-300' : 'text-slate-400'} />
                    <span>{item.label === 'GBTConnect' ? 'Chat' : item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            {/* Account */}
            <div className="border-t border-slate-200 dark:border-slate-800 p-2 space-y-1">
              <NavLink to="/Profile" className="flex items-center gap-3.5 px-3 h-12 rounded-lg text-[15px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">
                <User size={20} className="text-slate-400" /> My profile
              </NavLink>
              <button type="button" onClick={toggleTheme} className="w-full flex items-center gap-3.5 px-3 h-12 rounded-lg text-[15px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                {themeName === 'light' ? <Moon size={20} className="text-slate-400" /> : <Sun size={20} className="text-amber-400" />}
                {themeName === 'light' ? 'Dark mode' : 'Light mode'}
              </button>
              <button
                type="button"
                onClick={() => { setIsMobileMenuOpen(false); setIsLogoutModalOpen(true); }}
                className="w-full flex items-center gap-3.5 px-3 h-12 rounded-lg text-[15px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <LogOut size={20} /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}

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
