import React, { useState, useEffect, useMemo, useRef } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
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
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getCurrentUser, getCurrentUserType, getCurrentUserTeam, isManagementType, manageableTypes, roleLabel, teamLabel } from '../../Utils/roles';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { playLogout } from '../../Sound/SoundManager';
import ConfirmationModal from '../../Utils/ConfirmationModal/ConfirmationModal';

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

  const sections = useMemo(() => [
    {
      title: 'Workspace',
      items: [
        { label: 'Dashboard', path: '/Home', icon: LayoutDashboard, show: true },
        { label: 'Chat', path: '/GBTConnect', icon: MessagesSquare, title: 'GBTConnect: team chat and calls', show: true },
        { label: 'Meet', path: '/Meet', icon: Video, title: 'Video meetings with screen sharing', show: true },
        { label: 'Attendance', path: '/Attendance', icon: UserCheck, show: true },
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
        { label: 'System logs', path: '/Logs', icon: FileCode2, show: type === 1 },
      ],
    },
  ].map((s) => ({ ...s, items: s.items.filter((i) => i.show) })).filter((s) => s.items.length), [type, team]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderAvatar = (cls, rounded = 'rounded-md') => (avatar
    ? <img src={avatar} alt="" className={`${cls} ${rounded} object-cover shrink-0`} />
    : preset && PRESET_EMOJIS[preset]
      ? <span className={`${cls} ${rounded} bg-brand-600 flex items-center justify-center shrink-0 select-none`}>{PRESET_EMOJIS[preset]}</span>
      : <span className={`${cls} ${rounded} bg-brand-600 text-white flex items-center justify-center font-bold shrink-0 select-none`}>{initials(name || username)}</span>);

  return { username, name, role, sections, renderAvatar };
}

const isActivePath = (pathname, path) => pathname === path || (path === '/Home' && pathname === '/') || (path === '/Meet' && pathname.startsWith('/Meet/'));

/** Desktop sidebar (large screens): workspace name, then the pages grouped like channels. */
export function Sidebar() {
  const { pathname } = useLocation();
  const { sections } = useWorkspace();
  const [closed, setClosed] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sidebarClosedSections') || '[]'); } catch { return []; }
  });
  const toggle = (t) => setClosed((c) => {
    const next = c.includes(t) ? c.filter((x) => x !== t) : [...c, t];
    try { localStorage.setItem('sidebarClosedSections', JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  return (
    <aside className="hidden lg:flex w-60 shrink-0 flex-col min-h-0 text-white/80" aria-label="Pages">
      <NavLink to="/Home" className="flex items-center gap-2.5 h-14 px-4 shrink-0 hover:bg-white/5">
        <img src="/logo.png" alt="" className="w-8 h-8 rounded-lg bg-white p-0.5 object-contain shrink-0" />
        <span className="min-w-0">
          <span className="block text-[17px] font-black text-white leading-tight truncate">GBT Office</span>
          <span className="block text-[11px] text-white/60 leading-tight truncate">GeniusBridgeTech</span>
        </span>
      </NavLink>
      <nav className="flex-1 overflow-y-auto px-2 pb-4 sidebar-scroll">
        {sections.map((s) => {
          const open = !closed.includes(s.title);
          return (
            <div key={s.title} className="mt-3">
              <button type="button" onClick={() => toggle(s.title)} aria-expanded={open}
                className="w-full flex items-center gap-1 px-2 h-7 rounded-md text-[13px] font-bold text-white/70 hover:bg-white/10 cursor-pointer">
                <ChevronDown size={14} className={`transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
                {s.title}
              </button>
              {open && (
                <ul className="mt-0.5 space-y-px">
                  {s.items.map((item) => {
                    const Icon = item.icon;
                    const active = isActivePath(pathname, item.path);
                    return (
                      <li key={item.path}>
                        <NavLink to={item.path} title={item.title || item.label} aria-current={active ? 'page' : undefined}
                          className={`flex items-center gap-2.5 h-8 pl-4 pr-2 rounded-md text-[15px] transition-colors ${active
                            ? 'bg-white text-aub-side font-bold dark:bg-brand-300 dark:text-brand-950'
                            : 'text-white/75 hover:bg-white/10 hover:text-white'}`}>
                          <Icon size={17} strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" className="shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}

/** Ctrl/⌘ + K page finder. */
function QuickSwitcher({ items, onClose }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const list = items.filter((i) => `${i.label} ${i.section} ${i.title || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { setSel(0); }, [q]);
  const go = (item) => { if (!item) return; navigate(item.path); onClose(); };
  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(list[sel]); }
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4" role="dialog" aria-modal="true" aria-label="Go to a page">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="flex items-center gap-3 px-4 h-14 border-b border-slate-200 dark:border-slate-700">
          <Search size={18} className="text-slate-500 shrink-0" aria-hidden="true" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder="Jump to a page…" aria-label="Page name"
            className="flex-1 bg-transparent outline-none text-[17px] text-slate-900 dark:text-white placeholder-slate-400" />
          <kbd className="text-[11px] text-slate-500 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5">Esc</kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto py-2" role="listbox" aria-label="Pages">
          {list.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">No page called “{q}”</li>}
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
      if (!e.target.closest('#profile-dropdown-container')) setIsProfileMenuOpen(false);
      if (!e.target.closest('#mobile-menu-container') && !e.target.closest('#mobile-menu-toggle') && !e.target.closest('[data-menu-toggle]')) {
        setIsMobileMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSwitcherOpen((v) => !v); }
    };
    document.addEventListener('click', handleClickOutside);
    document.addEventListener('keydown', onKey);
    // The bottom bar's "Menu" tab (Footer) opens the drawer
    const openMenu = () => setIsMobileMenuOpen(true);
    window.addEventListener('open_app_menu', openMenu);
    return () => {
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', onKey);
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

  const handleConfirmLogout = () => {
    try { playLogout(); } catch (e) { /* ignore */ }
    const keysToPreserve = ['accountsList', 'rememberMe', 'savedUsername', 'themeType', 'fontSize', 'sidebarClosedSections'];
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
    || allItems.find((i) => isActivePath(location.pathname, i.path))?.label || 'GBT Office';
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');

  return (
    <>
      {/* ─── Large screens: top bar with search and your profile ─── */}
      <header className="hidden lg:flex h-11 shrink-0 items-center gap-3 px-2 text-white">
        <div className="w-60 shrink-0" />
        <button type="button" onClick={() => setSwitcherOpen(true)}
          className="flex-1 max-w-2xl mx-auto h-7 flex items-center gap-2 px-3 rounded-md bg-white/15 hover:bg-white/25 border border-white/10 text-[13px] text-white/80 cursor-pointer">
          <Search size={14} aria-hidden="true" />
          <span className="flex-1 text-left">Search GBT Office</span>
          <kbd className="text-[11px] text-white/60">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={toggleTheme}
            className="w-8 h-8 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 cursor-pointer"
            title={themeName === 'light' ? 'Dark mode' : 'Light mode'} aria-label={themeName === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}>
            {themeName === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
          <div className="relative" id="profile-dropdown-container">
            <button type="button" onClick={(e) => { e.stopPropagation(); setIsProfileMenuOpen((v) => !v); }}
              className="relative flex items-center rounded-md hover:ring-2 hover:ring-white/30 cursor-pointer" aria-label="Your profile and sign out" aria-expanded={isProfileMenuOpen}>
              {renderAvatar('w-8 h-8 text-xs')}
              <span className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full bg-ok-500 border-2 border-aub-top dark:border-aub-darkTop" aria-hidden="true" />
            </button>
            {isProfileMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-2 z-50 text-slate-900 dark:text-slate-100">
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
                <NavLink to="/Profile" className="block px-4 py-1.5 text-[15px] hover:bg-brand-700 hover:text-white">Profile</NavLink>
                <button type="button" onClick={toggleTheme} className="w-full text-left px-4 py-1.5 text-[15px] hover:bg-brand-700 hover:text-white cursor-pointer">
                  {themeName === 'light' ? 'Dark mode' : 'Light mode'}
                </button>
                <div className="border-t border-slate-200 dark:border-slate-700 my-1" />
                <button type="button" onClick={() => { setIsProfileMenuOpen(false); setIsLogoutModalOpen(true); }}
                  className="w-full text-left px-4 py-1.5 text-[15px] hover:bg-brand-700 hover:text-white cursor-pointer">
                  Sign out of GBT Office
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ─── Phones & tablets: app bar (hidden on the phone chat screen, which has its own header) ─── */}
      <header className={`sticky top-0 z-40 w-full bg-aub-side dark:bg-aub-darkSide text-white lg:hidden ${isChatRoute ? 'hidden md:block' : ''}`}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="h-14 px-3 sm:px-4 flex items-center gap-3">
          <NavLink to="/Home" className="shrink-0" aria-label="GBT Office home">
            <img src="/logo.png" alt="" className="w-8 h-8 object-contain rounded-lg bg-white p-0.5" />
          </NavLink>
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-black truncate leading-tight">{currentPageLabel}</p>
            <p className="text-xs text-white/60 truncate leading-tight">GBT Office</p>
          </div>
          <button type="button" onClick={() => setSwitcherOpen(true)}
            className="w-10 h-10 flex items-center justify-center rounded-full text-white/85 hover:bg-white/15 cursor-pointer" aria-label="Search pages">
            <Search size={19} />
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
              <button type="button" onClick={() => { setIsMobileMenuOpen(false); setIsLogoutModalOpen(true); }}
                className="w-full flex items-center gap-3.5 px-3 h-11 rounded-lg text-[16px] text-white/85 hover:bg-white/10 cursor-pointer">
                <LogOut size={20} /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {switcherOpen && <QuickSwitcher items={allItems} onClose={() => setSwitcherOpen(false)} />}

      <ConfirmationModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleConfirmLogout}
        title="Sign out?"
        message={`You will be signed out of GBT Office as @${username}.`}
        confirmText="Sign out"
        cancelText="Cancel"
        variant="danger"
        icon={LogOut}
      />
    </>
  );
}
