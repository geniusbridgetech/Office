import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Users, GraduationCap, TrendingUp, UserCheck, Laptop, Headset, Share2, ShieldCheck, PhoneCall, Briefcase, Crown, LogIn, FileCheck2, BriefcaseBusiness } from 'lucide-react';
import { manageableTypes, isSalesUser, canSeeLoginHistory } from '../../Utils/roles';
import { itemAllowed } from '../../Utils/appMode';

/**
 * Users → submenu: All, one item per tab of the Users page (the same tabs, labels and order), then Login History
 * (Admin only) under a line. Each tab item opens /Users?tab=… so the page opens on that tab.
 * `type` 4 tabs (Sales, Compliance, Recruiters, IT, Support, Social Media, BGC) show when the person may manage type 4 accounts.
 */
const TABS = [
  { key: 'candidates', label: 'Candidates', icon: GraduationCap, type: 5 },
  { key: 'placement', label: 'Placement', icon: BriefcaseBusiness, type: 5 },
  { key: 'sales', label: 'Sales', icon: TrendingUp, type: 4 },
  { key: 'compliance', label: 'Compliance', icon: FileCheck2, type: 4 },
  { key: 'recruiters', label: 'Recruiters', icon: UserCheck, type: 4 },
  { key: 'it', label: 'IT', icon: Laptop, type: 4 },
  { key: 'support', label: 'Support', icon: Headset, type: 4 },
  { key: 'social', label: 'Social Media', icon: Share2, type: 4 },
  { key: 'bgc', label: 'BGC', icon: ShieldCheck, type: 4 },
  { key: 'calling', label: 'Calling', icon: PhoneCall, type: 6 },
  { key: 'hr', label: 'HR', icon: Briefcase, type: 2 },
  { key: 'managers', label: 'Managers', icon: ShieldCheck, type: 3 },
  { key: 'subadmins', label: 'Sub Admins', icon: Crown, type: 7 },
  { key: 'admins', label: 'Admins', icon: Crown, type: 1 },
];

/** The submenu items for this person: [{ label, searchLabel, path, icon, divider }] (empty: no submenu). */
export function usersSubmenu(type) {
  if (isSalesUser()) return []; // the Sales team's Users page is one candidate list, no tabs
  const can = manageableTypes(type);
  const tabs = TABS.filter((t) => can.includes(t.type));
  const items = [
    ...(can.length > 1 ? [{ label: 'All', searchLabel: 'Users: everyone', path: '/Users?tab=all', icon: Users }] : []),
    ...tabs.map((t) => ({ label: t.label, searchLabel: `Users: ${t.label}`, path: `/Users?tab=${t.key}`, icon: t.icon })),
  ];
  if (canSeeLoginHistory() && itemAllowed('/LoginHistory')) {
    items.push({ label: 'Login History', path: '/LoginHistory', icon: LogIn, divider: true, title: 'Who signed in, from which app, where and when (Admin and Sub Admin only)' });
  }
  return items;
}

/** Is a menu link the page that is open? Links with ?tab= match the whole address. */
export const linkActive = (pathname, search, path) => (String(path).includes('?') ? `${pathname}${search}` === path : pathname === path);

/**
 * The rail's pop-out menu (the Users button on the narrow icon rail): opens to the right of the button,
 * the same white card as the workspace menu. Closes on a pick, Esc or a click outside.
 */
export function RailFlyout({ anchor, title, items, pathname, search, onPick, onClose }) {
  const box = useRef(null);
  useEffect(() => {
    const away = (e) => { if (box.current && !box.current.contains(e.target) && !anchor.el?.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', onClose);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); window.removeEventListener('resize', onClose); };
  }, [anchor, onClose]);
  // beside the button; kept inside the window when the button is low on the screen
  const maxH = Math.min(window.innerHeight - 16, 720);
  const top = Math.max(8, Math.min(anchor.top - 8, window.innerHeight - maxH - 8));
  const item = 'w-full flex items-center gap-2.5 px-2.5 h-8 rounded-lg text-left text-[13px] cursor-pointer';
  return createPortal(
    <div ref={box} role="menu" aria-label={`${title} menu`} style={{ position: 'fixed', left: anchor.right + 8, top, maxHeight: maxH, zIndex: 960 }}
      className="w-56 overflow-y-auto p-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1e1c26] shadow-2xl">
      <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">{title}</p>
      {items.map((it) => {
        const Icon = it.icon;
        const on = linkActive(pathname, search, it.path);
        return (
          <React.Fragment key={it.path}>
            {it.divider && <div className="my-1.5 border-t border-slate-100 dark:border-white/10" role="separator" />}
            <button type="button" role="menuitem" aria-current={on ? 'page' : undefined} title={it.title} onClick={() => onPick(it)}
              className={`${item} ${on ? 'bg-brand-800 text-white font-bold' : 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10'}`}>
              <Icon size={16} className={on ? '' : 'text-slate-500 dark:text-slate-400'} aria-hidden="true" />
              <span className="flex-1 truncate">{it.label}</span>
            </button>
          </React.Fragment>
        );
      })}
    </div>,
    document.body,
  );
}
