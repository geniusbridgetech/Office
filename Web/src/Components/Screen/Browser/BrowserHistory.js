import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { History, Search, X, BarChart3, MonitorPlay, Loader2, MoreVertical, ExternalLink, Copy, Globe, ArrowDown, ArrowUp } from 'lucide-react';
import { api } from '../Office/officeCommon';
import { loadProfiles, Avatar } from './Profiles';

/**
 * GBT Browser history, laid out like Chrome's history page: a menu on the left, a search box, and each day as a
 * card ("Today - Wednesday, 9 December 2026") with one row per page: time, site icon, title and site.
 * A row opens the page in GBT Browser. Older days load as you scroll. Admin and Managers also get the
 * Browsing report and Live screens in the menu.
 *
 * Profiles: each GBT Browser profile has its own history, like Chrome. The app's History page shows one profile at
 * a time (Main first, the others in the switcher on the left); a profile's own window opens History inside that
 * window (`profile` + `onOpen` + `onClose`), set to that profile only.
 */
const DAYS_PER_LOAD = 4;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const back = (s, n) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() - n); return ymd(d); };
const dayTitle = (s, today) => {
  const long = new Date(`${s}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (s === today) return `Today - ${long}`;
  if (s === back(today, 1)) return `Yesterday - ${long}`;
  return long;
};
const hhmm = (t) => { const d = new Date(String(t).replace(' ', 'T')); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
const minutesOf = (t) => { const d = new Date(String(t).replace(' ', 'T')); return Number.isNaN(d.getTime()) ? 0 : d.getTime() / 60000; };
const favicon = (host) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host || '')}&sz=32`;
const cleanHost = (h) => String(h || '').replace(/^www\./, '');

function SiteIcon({ host }) {
  const [bad, setBad] = useState(false);
  if (bad || !host) return <Globe size={16} className="text-slate-400 shrink-0" aria-hidden="true" />;
  return <img src={favicon(host)} alt="" width={16} height={16} className="w-4 h-4 shrink-0 rounded-sm" onError={() => setBad(true)} />;
}

function RowMenu({ v, onOpen, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [onClose]);
  const item = 'w-full flex items-center gap-2.5 px-3.5 h-10 text-left text-[14px] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer';
  return (
    <div ref={ref} role="menu" className="absolute right-2 top-10 z-20 w-56 py-1.5 rounded-xl bg-white dark:bg-[#2a2833] shadow-xl border border-slate-200 dark:border-white/10">
      <button type="button" role="menuitem" className={item} onClick={() => { onClose(); onOpen(v.url); }}><ExternalLink size={16} /> Open in GBT Browser</button>
      <button type="button" role="menuitem" className={item} onClick={() => { onClose(); try { navigator.clipboard.writeText(v.url); } catch { /* blocked */ } }}><Copy size={16} /> Copy link</button>
    </div>
  );
}

/** A short label for a time block on the rail: "Today · 23:00", "Yesterday · 14:00", "Mon 7 Dec · 09:00". */
const railLabel = (date, hour, today) => {
  const day = date === today ? 'Today' : date === back(today, 1) ? 'Yesterday'
    : new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} · ${String(hour).padStart(2, '0')}:00`;
};
// as many ticks as fit the window (18 px each, the rest is the percentage and the arrow); with more time blocks
// every n-th one is shown, plus the one being read
const railMax = () => Math.max(6, Math.min(30, Math.floor(((typeof window !== 'undefined' ? window.innerHeight : 800) - 300) / 18)));

/**
 * The scroll rail on the right: how far down the list you are, a tick for each hour of browsing (the one you are
 * reading is long and purple, with its date and time beside it), and an arrow that jumps to the next time block
 * (at the end it goes back to the top).
 */
function HistoryRail({ anchors, active, progress, onJump, atEnd }) {
  const [hover, setHover] = useState(-1);
  const step = Math.max(1, Math.ceil(anchors.length / railMax()));
  const ticks = anchors.map((a, i) => ({ ...a, i })).filter((a) => a.i % step === 0 || a.i === active);
  if (!anchors.length) return null;
  const pct = Math.round(progress * 100);
  return (
    <nav aria-label="Jump to a time" className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-10 w-[58px] max-h-[calc(100%-32px)] flex-col items-center py-4 rounded-full bg-slate-50/95 dark:bg-[#26252d]/95 border border-slate-200 dark:border-white/10 shadow-sm backdrop-blur">
      <span className="text-[13px] font-semibold tabular-nums text-slate-600 dark:text-slate-300" aria-live="polite">{pct}%</span>
      <div className="relative mt-3 flex-1 min-h-0 w-full">
        {/* progress line */}
        <span className="absolute right-[9px] top-0 bottom-0 w-[2px] rounded-full bg-slate-200 dark:bg-white/10" aria-hidden="true" />
        <span className="absolute right-[9px] top-0 w-[2px] rounded-full bg-brand-600 transition-[height] duration-150" style={{ height: `${Math.max(2, pct)}%` }} aria-hidden="true" />
        <ul className="h-full flex flex-col justify-between gap-1.5 pr-4">
          {ticks.map((a) => {
            const on = a.i === active;
            const show = on || hover === a.i;
            return (
              <li key={a.key} className="relative flex justify-end">
                <button type="button" onClick={() => onJump(a.i)} onMouseEnter={() => setHover(a.i)} onMouseLeave={() => setHover(-1)} onFocus={() => setHover(a.i)} onBlur={() => setHover(-1)}
                  aria-label={a.label} aria-current={on ? 'true' : undefined} className="h-3 w-9 flex items-center justify-end cursor-pointer">
                  <span className={`h-[3px] rounded-full transition-all ${on ? 'w-7 bg-brand-600' : hover === a.i ? 'w-5 bg-slate-500' : 'w-3.5 bg-slate-300 dark:bg-white/25'}`} />
                </button>
                {show && (
                  <span className="pointer-events-none absolute right-[calc(100%+14px)] top-1/2 -translate-y-1/2 whitespace-nowrap px-3 py-1 rounded-full bg-white dark:bg-[#2f2e37] border border-slate-200 dark:border-white/10 shadow-sm text-[13px] font-medium text-slate-800 dark:text-slate-100">{a.label}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <button type="button" onClick={() => onJump(atEnd ? -1 : active + 1)} aria-label={atEnd ? 'Back to the top' : 'Next time'}
        className="mt-3 w-10 h-10 shrink-0 rounded-full bg-slate-200/80 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer">
        {atEnd ? <ArrowUp size={18} /> : <ArrowDown size={18} />}
      </button>
    </nav>
  );
}

export default function BrowserHistory({ profile: fixedProfile = '', onOpen, onClose }) {
  const nav = useNavigate();
  const embedded = !!fixedProfile;
  const profiles = useMemo(() => loadProfiles(), []);
  const [profile, setProfile] = useState(fixedProfile || 'main');
  const profileName = (profiles.find((p) => p.id === profile) || profiles[0])?.name || 'Main';
  const [today, setToday] = useState('');
  const [days, setDays] = useState([]);          // [{ date, visits }] newest first
  const [oldest, setOldest] = useState('');      // the last day loaded
  const [loading, setLoading] = useState(true);
  const [canSeeAll, setCanSeeAll] = useState(false);
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(null);        // id of the row whose ⋮ menu is open
  const [error, setError] = useState('');
  const busy = useRef(false);
  const type = parseInt(localStorage.getItem('userType') || '0', 10);

  const gen = useRef(0);                         // bumps when the profile changes: late answers for the old one are dropped
  const loadDays = useCallback(async (from, n) => {
    if (busy.current) return;
    busy.current = true; setLoading(true);
    const mine = gen.current;
    try {
      const dates = Array.from({ length: n }, (_, i) => back(from, i));
      const res = await Promise.all(dates.map((d) => api('getMyBrowsing', { date: d, profile }).catch(() => null)));
      if (mine !== gen.current) return;
      if (res.every((r) => r?.error !== 'False')) { setError(res[0]?.message || 'Could not load your history.'); return; }
      setError('');
      const got = res.map((r, i) => ({ date: dates[i], visits: r?.error === 'False' ? (r.data.visits || []) : [] }));
      setDays((cur) => [...cur, ...got.filter((g) => !cur.some((c) => c.date === g.date))]);
      setOldest(dates[dates.length - 1]);
      const first = res.find((r) => r?.error === 'False');
      if (first?.data?.can_see_all) setCanSeeAll(true);
    } finally { if (mine === gen.current) { busy.current = false; setLoading(false); } }
  }, [profile]);

  // start: today from the server, then the last few days
  useEffect(() => {
    gen.current += 1; busy.current = false;
    const mine = gen.current;
    setDays([]); setOldest(''); setLoading(true);
    (async () => {
      const r = await api('getMyBrowsing', {}).catch(() => null);
      if (mine !== gen.current) return;
      const t = r?.error === 'False' && r.data?.today ? r.data.today : ymd(new Date());
      setToday(t);
      if (r?.data?.can_see_all) setCanSeeAll(true);
      loadDays(t, DAYS_PER_LOAD);
    })();
  }, [loadDays]);

  // older days as you scroll down (up to 90 days back). The list scrolls inside <main>, so this watches that
  // box: near its bottom, or while the list is too short to scroll (days with nothing opened), load more.
  const scroller = useRef(null);
  const more = oldest && today && oldest > back(today, 90);
  const loadMore = useCallback(() => {
    const el = scroller.current;
    if (!el || busy.current || !more) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 600) loadDays(back(oldest, 1), DAYS_PER_LOAD);
  }, [more, oldest, loadDays]);
  useEffect(() => { if (!loading) loadMore(); }, [loading, days, loadMore]);

  const openUrl = (url) => {
    if (onOpen) { onOpen(url); return; }          // a profile window: open it there
    try { sessionStorage.setItem('gbt_browser_open', url); } catch { /* storage off */ }
    window.dispatchEvent(new CustomEvent('gbt_browser_open', { detail: { url } }));
    nav('/Browser');
  };

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return days
      .map((d) => ({ ...d, visits: s ? d.visits.filter((v) => `${v.title} ${v.url} ${v.host}`.toLowerCase().includes(s)) : d.visits }))
      .filter((d) => d.visits.length);
  }, [days, q]);
  const isDesktop = typeof window !== 'undefined' && !!window.electronAPI;

  // the rail: one time block per hour of browsing in each day, newest first; its first row carries data-hist-anchor
  const anchors = useMemo(() => {
    const out = [];
    shown.forEach((d) => {
      let last = null;
      d.visits.forEach((v) => {
        const h = new Date(String(v.time).replace(' ', 'T')).getHours();
        if (h === last) return;
        last = h;
        out.push({ key: `${d.date}-${h}`, firstId: v.id, label: railLabel(d.date, h, today) });
      });
    });
    return out;
  }, [shown, today]);
  const firstIds = useMemo(() => new Map(anchors.map((a, i) => [a.firstId, i])), [anchors]);
  const [railActive, setRailActive] = useState(0);
  const [progress, setProgress] = useState(0);
  const frame = useRef(0);
  const trackRail = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = scroller.current;
      if (!el) return;
      const max = el.scrollHeight - el.clientHeight;
      setProgress(max > 0 ? Math.min(1, el.scrollTop / max) : 1);
      const top = el.getBoundingClientRect().top + 140;           // the block under the top of the list is the one being read
      let idx = 0;
      el.querySelectorAll('[data-hist-anchor]').forEach((n) => { if (n.getBoundingClientRect().top <= top) idx = Math.max(idx, Number(n.dataset.histAnchor)); });
      setRailActive(max > 0 && el.scrollTop >= max - 2 ? Math.max(idx, anchors.length - 1) : idx);
    });
  }, [anchors.length]);
  useEffect(() => { trackRail(); }, [anchors, trackRail]);
  const jump = (i) => {
    const el = scroller.current;
    if (!el) return;
    if (i < 0) { el.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const n = el.querySelector(`[data-hist-anchor="${Math.min(i, anchors.length - 1)}"]`);
    if (n) el.scrollTo({ top: n.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 90, behavior: 'smooth' });
  };

  const side = 'w-full flex items-center gap-4 h-12 pl-6 pr-4 rounded-r-full text-left text-[15px] font-semibold whitespace-nowrap cursor-pointer';
  return (
    // The app shows every /Browser… page full height with no page scroll (for the browser itself), so this page
    // scrolls its own list, like Chrome: the menu on the left stays put.
    <div className="w-full h-full min-h-0 flex bg-white dark:bg-[#1f1f23] overflow-hidden">
      {/* left menu, like Chrome */}
      <aside className="hidden lg:flex w-[270px] shrink-0 flex-col py-5 pr-4 border-r border-slate-100 dark:border-white/5">
        <div className="flex items-center gap-4 px-6 mb-5">
          <span className="w-9 h-9 rounded-full bg-brand-800 text-white flex items-center justify-center"><History size={19} /></span>
          <h1 className="text-[24px] font-semibold text-slate-900 dark:text-white">History</h1>
        </div>
        {embedded || profiles.length < 2 ? (
          <button type="button" className={`${side} bg-brand-50 text-brand-800 dark:bg-white/10 dark:text-white`} aria-current="page"><History size={20} /> {profileName} history</button>
        ) : (
          <>
            <p className="px-6 pb-1 text-[12px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Profiles</p>
            {profiles.map((p) => (
              <button key={p.id} type="button" onClick={() => setProfile(p.id)} aria-current={profile === p.id ? 'page' : undefined}
                className={`${side} ${profile === p.id ? 'bg-brand-50 text-brand-800 dark:bg-white/10 dark:text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5'}`}>
                <Avatar p={p} size={22} /> <span className="truncate">{p.name}</span>
              </button>
            ))}
          </>
        )}
        {!embedded && (canSeeAll || [1, 3].includes(type)) && (
          <>
            <button type="button" onClick={() => nav('/BrowsingReport')} className={`${side} text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5`}><BarChart3 size={20} /> Browsing report</button>
            <button type="button" onClick={() => nav('/LiveScreens')} className={`${side} text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5`}><MonitorPlay size={20} /> Live screens</button>
          </>
        )}
        <p className="mt-auto mx-6 pt-5 border-t border-slate-100 dark:border-white/5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
          {embedded ? `Pages opened in the ${profileName} profile.` : 'Each profile keeps its own history.'} Pages are kept for 90 days. Admin and Managers can see this history.
        </p>
      </aside>

      <div className="relative flex-1 min-w-0 min-h-0 flex">
      <main ref={scroller} onScroll={() => { loadMore(); trackRail(); }} className="flex-1 min-w-0 min-h-0 overflow-y-auto custom-scrollbar px-4 sm:px-8 md:pr-24 py-5">
        <div className="flex items-center gap-2 mb-3 lg:mb-0 max-w-[900px] mx-auto">
          <h1 className="lg:hidden text-[22px] font-semibold text-slate-900 dark:text-white flex items-center gap-2 min-w-0"><History size={20} className="shrink-0" /> <span className="truncate">{embedded ? `${profileName} history` : 'History'}</span></h1>
          {!embedded && profiles.length > 1 && (
            <select value={profile} onChange={(e) => setProfile(e.target.value)} aria-label="Profile" className="lg:hidden ml-auto h-9 px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#28282d] text-[14px] text-slate-800 dark:text-slate-100">
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          {onClose && (
            <button type="button" onClick={onClose} className="ml-auto lg:absolute lg:right-6 lg:top-5 h-9 px-3 rounded-lg inline-flex items-center gap-1.5 text-[14px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap z-20"><X size={16} /> Close</button>
          )}
        </div>
        {/* search */}
        <label className="relative block max-w-[900px] mx-auto">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search history" aria-label="Search history"
            className="w-full h-12 pl-12 pr-11 rounded-full bg-slate-100 dark:bg-white/[0.07] text-[15px] text-slate-900 dark:text-white placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-brand-600/40" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"><X size={16} /></button>}
        </label>

        <div className="max-w-[900px] mx-auto mt-5 space-y-4">
          {!isDesktop && <p className="text-[13.5px] text-slate-500 text-center">Rows open in GBT Browser in the desktop app.</p>}
          {error && <p role="alert" className="text-center text-[14px] text-rose-600 py-6">{error}</p>}
          {shown.map((d) => (
            <section key={d.date} className="rounded-2xl bg-white dark:bg-[#28282d] border border-slate-200/80 dark:border-white/5 shadow-sm">
              <h2 className="px-6 pt-5 pb-3 text-[17px] font-semibold text-slate-900 dark:text-white border-b border-slate-100 dark:border-white/5">{dayTitle(d.date, today)}</h2>
              <ul className="py-2">
                {d.visits.map((v, i) => {
                  const gap = i > 0 && minutesOf(d.visits[i - 1].time) - minutesOf(v.time) > 30;   // a break of more than 30 min: Chrome's little line
                  return (
                    <li key={v.id} data-hist-anchor={firstIds.has(v.id) ? firstIds.get(v.id) : undefined}>
                      {gap && <div className="ml-[84px] h-5 border-l-2 border-slate-200 dark:border-white/10" aria-hidden="true" />}
                      <div className="group relative flex items-center gap-4 pl-6 pr-3 h-12 hover:bg-slate-50 dark:hover:bg-white/[0.04]">
                        <time className="w-12 shrink-0 text-[14px] tabular-nums text-slate-600 dark:text-slate-300">{hhmm(v.time)}</time>
                        <button type="button" onClick={() => openUrl(v.url)} title={v.url} className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer">
                          <SiteIcon host={v.host} />
                          <span className="min-w-0 truncate text-[14.5px] text-slate-900 dark:text-white">
                            <span className="font-medium group-hover:underline">{v.title || cleanHost(v.host)}</span>
                            <span className="ml-2.5 text-slate-500 dark:text-slate-400">{cleanHost(v.host)}</span>
                          </span>
                        </button>
                        <button type="button" onClick={() => setMenu(menu === v.id ? null : v.id)} aria-label={`More actions for ${v.title || v.host}`} aria-haspopup="menu" aria-expanded={menu === v.id}
                          className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"><MoreVertical size={18} /></button>
                        {menu === v.id && <RowMenu v={v} onOpen={openUrl} onClose={() => setMenu(null)} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {!loading && !error && shown.length === 0 && (
            <div className="py-16 text-center">
              <History size={40} className="mx-auto text-slate-300 dark:text-slate-600" />
              <p className="mt-3 text-[16px] font-semibold text-slate-700 dark:text-slate-200">{q ? 'No pages match your search' : 'Your history is empty'}</p>
              <p className="mt-1 text-[14px] text-slate-500">{q ? 'Older days load as you scroll; try another word.' : 'Pages you open in GBT Browser show up here.'}</p>
            </div>
          )}
          <div className="h-10 flex items-center justify-center">
            {loading && <Loader2 size={18} className="animate-spin text-slate-400" aria-label="Loading" />}
            {!loading && !more && shown.length > 0 && <p className="text-[13px] text-slate-500">That is all: history is kept for 90 days.</p>}
          </div>
        </div>
      </main>
      <HistoryRail anchors={anchors} active={railActive} progress={progress} onJump={jump} atEnd={progress >= 0.995 && !more} />
      </div>
    </div>
  );
}
