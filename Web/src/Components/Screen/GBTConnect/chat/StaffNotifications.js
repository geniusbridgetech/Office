import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, Bell, ArrowLeft, RefreshCw, Loader2, Hourglass, UserPlus, FileText, Megaphone, Info, Trophy } from 'lucide-react';
import { api, cx } from '../../Office/officeCommon';

/**
 * Admin only: pick a person (Recruiter, Sales, Manager, HR) and see the notifications they got.
 * Only reading: nothing is marked as read and nothing is removed. What the person cleared from their bell is gone.
 */
const ROLES = ['All', 'Recruiter', 'Sales', 'IT', 'Support', 'Social Media', 'BGC', 'Manager', 'HR', 'Admin'];
const KIND_ICON = { early_end: Hourglass, candidate: UserPlus, document: FileText, announcement: Megaphone, sales_target: Trophy };
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  const rel = s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : s < 7 * 86400 ? `${Math.floor(s / 86400)}d ago` : '';
  const full = d.toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return rel ? `${rel} · ${full}` : full;
};

export default function StaffNotifications({ onClose }) {
  const [people, setPeople] = useState(null);
  const [err, setErr] = useState('');
  const [role, setRole] = useState('All');
  const [q, setQ] = useState('');
  const [who, setWho] = useState(null); // person picked
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadPeople = useCallback(async () => {
    const r = await api('getStaffNotifications', {});
    if (r?.error === 'False') { setPeople(r.data?.people || []); setErr(''); } else setErr(r?.message || 'Could not load the people');
  }, []);
  const loadItems = useCallback(async (id) => {
    setBusy(true);
    const r = await api('getStaffNotifications', { user_id: id, limit: 200 });
    setBusy(false);
    if (r?.error === 'False') { setItems(r.data?.items || []); setErr(''); } else { setItems([]); setErr(r?.message || 'Could not load the notifications'); }
  }, []);
  useEffect(() => { loadPeople(); }, [loadPeople]);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const pick = (p) => { setWho(p); setItems(null); loadItems(p.id); };
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (people || []).filter((p) => (role === 'All' || p.role === role) && (!s || `${p.name} ${p.username}`.toLowerCase().includes(s)));
  }, [people, role, q]);
  const counts = useMemo(() => { const c = { All: (people || []).length }; for (const p of people || []) c[p.role] = (c[p.role] || 0) + 1; return c; }, [people]);
  const chip = 'h-8 px-3 rounded-full text-[13px] font-bold whitespace-nowrap cursor-pointer shrink-0';

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-0 sm:p-4 bg-black/45" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="People's notifications"
        className="w-full h-full sm:h-[min(680px,90vh)] sm:max-w-4xl bg-white dark:bg-[#1e1c26] sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-4 sm:px-5 h-14 shrink-0 bg-gradient-to-r from-brand-800 to-brand-plum text-white">
          <Bell size={18} aria-hidden="true" />
          <h2 className="flex-1 min-w-0 text-[17px] font-black truncate">People's notifications</h2>
          <span className="hidden sm:inline text-[12.5px] text-white/75 whitespace-nowrap">Admin only · view only</span>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer"><X size={18} /></button>
        </div>

        <div className="flex-1 min-h-0 flex">
          {/* people */}
          <div className={cx('w-full sm:w-[310px] shrink-0 flex-col min-h-0 border-r border-slate-200 dark:border-slate-700', who ? 'hidden sm:flex' : 'flex')}>
            <div className="p-3 space-y-2 shrink-0">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a person" aria-label="Search a person"
                  className="keep-size w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14.5px] text-slate-900 dark:text-white" />
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Role">
                {ROLES.filter((r) => r === 'All' || counts[r]).map((r) => (
                  <button key={r} type="button" role="tab" aria-selected={role === r} onClick={() => setRole(r)}
                    className={cx(chip, role === r ? 'bg-brand-800 text-white' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}>{r} {counts[r] || 0}</button>
                ))}
              </div>
            </div>
            <ul className="flex-1 min-h-0 overflow-y-auto">
              {!people && <li className="p-4 text-[13.5px] text-slate-500 flex items-center gap-2">{err || <><Loader2 size={14} className="animate-spin" /> Loading…</>}</li>}
              {people && !shown.length && <li className="p-4 text-[13.5px] text-slate-500">No one found.</li>}
              {shown.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => pick(p)} aria-current={who?.id === p.id ? 'true' : undefined}
                    className={cx('w-full text-left flex items-center gap-3 px-3 py-2.5 cursor-pointer border-l-[3px]', who?.id === p.id ? 'bg-brand-800/[0.08] border-brand-800 dark:bg-white/10' : 'border-transparent hover:bg-slate-50 dark:hover:bg-white/5')}>
                    <span className="w-9 h-9 rounded-full bg-brand-800 text-white text-[12.5px] font-black flex items-center justify-center shrink-0" aria-hidden="true">{initials(p.name)}</span>
                    <span className="flex-1 min-w-0">
                      <b className="block text-[14.5px] text-slate-900 dark:text-white truncate">{p.name}</b>
                      <span className="block text-[12.5px] text-slate-500 dark:text-slate-400 truncate">{p.role} · {p.total ? `${p.total} in 60 days` : 'none yet'}</span>
                    </span>
                    {p.unread > 0 && <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-500 text-white text-[11.5px] font-black flex items-center justify-center shrink-0" aria-label={`${p.unread} unread`}>{p.unread > 99 ? '99+' : p.unread}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* the person's notifications */}
          <div className={cx('flex-1 min-w-0 flex-col min-h-0', who ? 'flex' : 'hidden sm:flex')}>
            {!who ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                <Bell size={38} className="text-slate-300 dark:text-slate-600" aria-hidden="true" />
                <p className="mt-3 text-[15px] font-bold text-slate-700 dark:text-slate-200">Pick a person</p>
                <p className="mt-1 text-[13.5px] text-slate-500 max-w-xs">You will see the notifications they got in the last 60 days. Nothing is marked as read.</p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 px-3 sm:px-4 h-14 shrink-0 border-b border-slate-200 dark:border-slate-700">
                  <button type="button" onClick={() => setWho(null)} aria-label="Back to people" className="sm:hidden w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer text-slate-700 dark:text-slate-200"><ArrowLeft size={18} /></button>
                  <div className="flex-1 min-w-0">
                    <b className="block text-[15.5px] text-slate-900 dark:text-white truncate">{who.name}</b>
                    <span className="block text-[12.5px] text-slate-500 dark:text-slate-400 truncate">{who.role}{items ? ` · ${items.length} notification${items.length === 1 ? '' : 's'}, ${items.filter((x) => !x.is_read).length} unread` : ''}</span>
                  </div>
                  <button type="button" onClick={() => { loadItems(who.id); loadPeople(); }} aria-label="Refresh" title="Refresh" className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer text-slate-600 dark:text-slate-300"><RefreshCw size={16} className={busy ? 'animate-spin' : ''} /></button>
                </div>
                <ul className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {!items && <li className="p-4 text-[13.5px] text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</li>}
                  {items && !items.length && <li className="px-4 py-12 text-center text-[13.5px] text-slate-500">{err || 'No notifications in the last 60 days (or this person cleared them).'}</li>}
                  {(items || []).map((n) => {
                    const Icon = KIND_ICON[n.kind] || Info;
                    return (
                      <li key={n.id} className={cx('flex gap-3 px-4 py-3', !n.is_read && 'bg-blue-50/70 dark:bg-blue-950/30')}>
                        <span className={cx('mt-0.5 w-8 h-8 shrink-0 rounded-full flex items-center justify-center',
                          n.type === 'error' || n.type === 'urgent' ? 'bg-rose-100 text-rose-600 dark:bg-rose-900/40' : n.type === 'warning' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40'
                            : n.type === 'success' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300')}><Icon size={15} aria-hidden="true" /></span>
                        <span className="flex-1 min-w-0">
                          <span className={cx('block text-[14px] leading-snug text-slate-900 dark:text-white', n.is_read ? 'font-semibold' : 'font-black')}>{n.title}</span>
                          {n.message && <span className="block text-[13px] text-slate-600 dark:text-slate-300 leading-snug break-words">{n.message}</span>}
                          <span className="block mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">{when(n.created_at)}{n.sender ? ` · from ${n.sender}` : ''}</span>
                        </span>
                        <span className={cx('mt-1 h-[22px] px-2 rounded-full text-[11.5px] font-black whitespace-nowrap shrink-0 inline-flex items-center',
                          n.is_read ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300' : 'bg-blue-600 text-white')}>{n.is_read ? 'Read' : 'Unread'}</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
