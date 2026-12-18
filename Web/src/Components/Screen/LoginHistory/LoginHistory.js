import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LogIn, Lock, RefreshCw, Monitor, Smartphone, Globe, Apple, MapPin, Building2, X, Loader2, Wifi, Laptop } from 'lucide-react';
import PageHero, { heroIconBtn, heroQuietBtn, softCard } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { roleLabel, teamLabel, canSeeLoginHistory } from '../../Utils/roles';
import { officeTimeZone } from '../Attendance/serverClock';

/**
 * Users → Login History (Admin only): who signed in, from which app (desktop app on Windows / Mac / Linux, website,
 * iPhone / Android app), the device and browser, the IP address, the place the device sent, and whether that session
 * is still signed in. "Outside office" compares the IP with the office IP addresses an Admin saves here.
 * Data: POST /getLoginHistory, POST /saveOfficeIps (Api/Route/Api/User/LoginHistory.js).
 */
const tz = () => { try { return officeTimeZone() || undefined; } catch { return undefined; } };
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: tz() }) : '');
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz() }) : '');
const ago = (iso) => {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${fmtDate(iso)}, ${fmtTime(iso)}`;
};

const APPS = [
  ['', 'All apps'], ['desktop', 'Desktop app (any)'], ['desktop-windows', 'Desktop app · Windows'], ['desktop-mac', 'Desktop app · Mac'],
  ['desktop-linux', 'Desktop app · Linux'], ['web', 'Website'], ['ios', 'iPhone app'], ['android', 'Android app'],
];
const appIcon = (app) => (app === 'desktop-mac' ? Apple : app.startsWith('desktop') ? Monitor : app === 'ios' || app === 'android' || app === 'phone' ? Smartphone : app === 'phone-web' ? Smartphone : Globe);
const placeOf = (r) => [r.city, r.country].filter(Boolean).join(', ');

const select = 'keep-size h-11 px-3 rounded-xl bg-white/10 border border-white/15 text-white text-[14px] font-bold outline-none cursor-pointer [color-scheme:dark]';
const dateInput = 'keep-size h-11 px-3 rounded-xl bg-white/10 border border-white/15 text-white text-[14px] font-bold outline-none [color-scheme:dark]';

function StatusPill({ r }) {
  if (r.status === 'online') return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 text-[12px] font-black whitespace-nowrap"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Online now</span>;
  if (r.status === 'signed_in') return <span className="inline-flex flex-col"><span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300 text-[12px] font-black whitespace-nowrap w-fit">Signed in</span><span className="mt-0.5 text-[11.5px] text-slate-500">active {ago(r.last_active)}</span></span>;
  return <span className="inline-flex flex-col"><span className="inline-flex px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400 text-[12px] font-black whitespace-nowrap w-fit">Signed out</span><span className="mt-0.5 text-[11.5px] text-slate-500">{fmtDate(r.signed_out)}, {fmtTime(r.signed_out)}</span></span>;
}

function WherePill({ r }) {
  if (r.in_office === true) return <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 text-[11px] font-black"><Building2 size={11} />Office</span>;
  if (r.in_office === false) return <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-[11px] font-black"><Wifi size={11} />Outside office</span>;
  return null;
}

function PersonCell({ r }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="w-8 h-8 rounded-lg bg-brand-800 text-white flex items-center justify-center text-[12px] font-black uppercase shrink-0" aria-hidden="true">{(r.name || '?').charAt(0)}</span>
      <div className="min-w-0">
        <p className="font-bold text-[13.5px] text-slate-900 dark:text-white truncate">{r.name}</p>
        <p className="text-[11.5px] text-slate-500 truncate">@{r.username} · {Number(r.type) === 4 && r.team ? teamLabel(r.team) : roleLabel(r.type)}</p>
      </div>
    </div>
  );
}

function AppCell({ r }) {
  return (
    <div className="min-w-0">
      <p className="inline-flex items-center gap-1.5 font-bold text-[13px] text-slate-800 dark:text-slate-100 whitespace-nowrap">{React.createElement(appIcon(r.app), { size: 15, className: 'text-brand-600 shrink-0' })}{r.app_label}</p>
      <p className="text-[11.5px] text-slate-500 truncate" title={r.app_guessed ? 'Older sign-in: the app was worked out from the browser details' : undefined}>{r.device}{r.app_guessed ? ' · from browser details' : ''}</p>
    </div>
  );
}

function PlaceCell({ r }) {
  const place = placeOf(r);
  return (
    <div className="min-w-0">
      <p className="text-[12.5px] font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap">{r.ip || '—'}</p>
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <WherePill r={r} />
        {place ? <span className="inline-flex items-center gap-1 text-[11.5px] text-slate-500"><MapPin size={11} />{place}</span>
          : <span className="text-[11.5px] text-slate-400">Place not known</span>}
      </div>
    </div>
  );
}

/** Admin: the office's internet addresses, so sign-ins from anywhere else show "Outside office". */
function OfficeIps({ saved, yourIp, onSaved, onClose }) {
  const toast = useToast();
  const [text, setText] = useState(saved.join('\n'));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await api('saveOfficeIps', { ips: text }).catch(() => null);
    setBusy(false);
    if (r?.error === 'False') { toast.success(r.message); onSaved(r.data.office_ips); } else toast.error(r?.message || 'Could not save');
  };
  return (
    <section className={`${softCard} p-4 sm:p-5`}>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-brand-600/10 text-brand-600 flex items-center justify-center shrink-0"><Building2 size={19} /></span>
        <div className="flex-1 min-w-0">
          <h2 className="text-[16px] font-black text-slate-900 dark:text-white">Office IP addresses</h2>
          <p className="text-[13px] text-slate-500">Sign-ins from any other address show as <b>Outside office</b>. One per line: an address (203.0.113.7), a range ending in * (203.0.113.*), or 203.0.113.0/24.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"><X size={18} /></button>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label="Office IP addresses" placeholder="203.0.113.7"
        className="mt-3 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] font-mono text-slate-900 dark:text-white outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20" />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {yourIp && (
          <button type="button" onClick={() => setText((t) => (t.split(/\s+/).includes(yourIp) ? t : `${t.trim() ? `${t.trim()}\n` : ''}${yourIp}`))}
            className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
            Add the address you use now ({yourIp})
          </button>
        )}
        <button type="button" onClick={save} disabled={busy}
          className="ml-auto h-9 px-4 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[13.5px] font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-60">
          {busy && <Loader2 size={14} className="animate-spin" />}Save
        </button>
      </div>
    </section>
  );
}

const PAGE = 60;

/** The button under the list: shows the next sign-ins, or loads older ones from the server. */
function LoadMore({ onClick, busy, left, more }) {
  return (
    <div className="p-3 flex justify-center border-t border-slate-100 dark:border-slate-800/60">
      <button type="button" onClick={onClick} disabled={busy}
        className="h-9 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-[13px] font-black text-slate-700 dark:text-slate-100 inline-flex items-center gap-2 cursor-pointer disabled:opacity-60">
        {busy && <Loader2 size={14} className="animate-spin" />}
        Load more{left > 0 ? ` (${Math.min(left, PAGE)} of ${left}${more ? '+' : ''} left)` : ' older sign-ins'}
      </button>
    </div>
  );
}

/** Admin and Sub Admin see the history; anyone else who opens the address is told it is not for them. */
export default function LoginHistory() {
  if (!canSeeLoginHistory()) {
    return (
      <div className={`${softCard} max-w-lg mx-auto mt-10 p-8 text-center`}>
        <span className="mx-auto w-12 h-12 rounded-2xl bg-brand-600/10 text-brand-600 flex items-center justify-center"><Lock size={22} /></span>
        <h1 className="mt-3 text-[18px] font-black text-slate-900 dark:text-white">Not allowed</h1>
        <p className="mt-1 text-[14px] text-slate-500">Login History is only for Admin and Sub Admin accounts.</p>
      </div>
    );
  }
  return <LoginHistoryPage />;
}

function LoginHistoryPage() {
  const [filters, setFilters] = useState({ user_id: '', app: '', from: '', to: '', where: 'all', status: 'all' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ipsOpen, setIpsOpen] = useState(false);
  // the list shows PAGE rows at a time; "Load more" shows the next ones, and asks the server for older ones once all are shown
  const [shown, setShown] = useState(PAGE);
  const [limit, setLimit] = useState(500);
  const set = (k) => (e) => { setShown(PAGE); setLimit(500); setFilters((f) => ({ ...f, [k]: e.target.value })); };

  const load = useCallback(async () => {
    setLoading(true);
    const r = await api('getLoginHistory', { ...filters, limit }).catch(() => null);
    setLoading(false);
    if (r?.error === 'False') { setData(r.data); setError(''); } else setError(r?.message || 'Could not load the login history.');
  }, [filters, limit]);
  useEffect(() => { load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect -- loads from the server
  const allRows = useMemo(() => data?.rows || [], [data]);
  const rows = useMemo(() => allRows.slice(0, shown), [allRows, shown]);
  const canLoadMore = allRows.length > shown || !!data?.more;
  const loadMore = () => {
    if (allRows.length <= shown && data?.more) setLimit((l) => Math.min(3000, l + 500));
    setShown((n) => n + PAGE);
  };
  const s = data?.summary;
  const filtered = filters.user_id || filters.app || filters.from || filters.to || filters.where !== 'all' || filters.status !== 'all';
  const noOfficeIps = data && !data.office_ips?.length;

  return (
    // computers: the page fills the window, the top card stays put and only the list scrolls under it.
    // Phones: the page scrolls as a whole, so the card does not take the small screen.
    <div className="flex flex-col gap-4 animate-in fade-in duration-200 md:h-full md:min-h-0">
      <PageHero className="shrink-0" icon={LogIn} eyebrow="Admin" title="Login History"
        text={s ? `${s.total} sign-ins shown · ${s.online} online now · ${s.signed_in} still signed in${data.office_ips?.length ? ` · ${s.outside} outside office` : ''}` : 'Who signed in, from which app, where and when'}
        actions={(
          <>
            <button type="button" onClick={load} disabled={loading} title="Refresh" aria-label="Refresh" className={heroIconBtn}><RefreshCw size={17} className={loading ? 'animate-spin' : ''} /></button>
            <button type="button" onClick={() => setIpsOpen((v) => !v)} aria-expanded={ipsOpen} className={heroQuietBtn}><Building2 size={16} /> Office IP addresses</button>
          </>
        )}>
        <div className="flex flex-wrap items-center gap-2.5">
          <select value={filters.user_id} onChange={set('user_id')} aria-label="Person" className={`${select} min-w-[160px] max-w-[220px] flex-1 sm:flex-none`}>
            <option value="">Everyone</option>
            {(data?.people || []).map((p) => <option key={p.id} value={p.id}>{p.name} (@{p.username})</option>)}
          </select>
          <select value={filters.app} onChange={set('app')} aria-label="App" className={select}>
            {APPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <label className="inline-flex items-center gap-1.5 text-[13px] font-bold text-white/80">From
            <input type="date" value={filters.from} max={filters.to || undefined} onChange={set('from')} aria-label="From date" className={dateInput} />
          </label>
          <label className="inline-flex items-center gap-1.5 text-[13px] font-bold text-white/80">To
            <input type="date" value={filters.to} min={filters.from || undefined} onChange={set('to')} aria-label="To date" className={dateInput} />
          </label>
          <select value={filters.where} onChange={set('where')} aria-label="Where" className={select}>
            <option value="all">Any place</option>
            <option value="outside">Outside office</option>
            <option value="office">In the office</option>
          </select>
          <select value={filters.status} onChange={set('status')} aria-label="Status" className={select}>
            <option value="all">Signed in and out</option>
            <option value="active">Still signed in</option>
          </select>
          {filtered && (
            <button type="button" onClick={() => { setShown(PAGE); setLimit(500); setFilters({ user_id: '', app: '', from: '', to: '', where: 'all', status: 'all' }); }} className={heroQuietBtn}><X size={15} /> Clear</button>
          )}
        </div>
      </PageHero>

      {ipsOpen && data && <OfficeIps saved={data.office_ips || []} yourIp={data.your_ip} onClose={() => setIpsOpen(false)} onSaved={() => { setIpsOpen(false); load(); }} />}
      {noOfficeIps && filters.where !== 'all' && (
        <p className="px-4 py-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[13.5px] font-bold text-amber-900 dark:text-amber-200">
          Add the office IP addresses first: until then no sign-in can be marked as in or outside the office.
          <button type="button" onClick={() => setIpsOpen(true)} className="ml-2 underline cursor-pointer">Add them</button>
        </p>
      )}

      {error ? (
        <p className={`${softCard} p-6 text-center text-[14px] font-bold text-rose-600`}>{error}</p>
      ) : loading && !data ? (
        <p className={`${softCard} p-10 flex items-center justify-center gap-2 text-[14px] text-slate-500`}><Loader2 size={18} className="animate-spin" /> Loading sign-ins…</p>
      ) : !rows.length ? (
        <div className={`${softCard} p-10 text-center`}>
          <Laptop size={28} className="mx-auto text-slate-300" />
          <p className="mt-2 text-[15px] font-black text-slate-800 dark:text-white">No sign-ins {filtered ? 'match these filters' : 'yet'}</p>
        </div>
      ) : (
        <>
          {/* larger screens: a table */}
          <div className={`${softCard} overflow-hidden hidden md:flex md:flex-col md:flex-1 md:min-h-[260px]`}>
            <div className="overflow-auto custom-scrollbar flex-1 min-h-0">
              <table className="w-full text-left">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 shadow-[0_1px_0_rgb(0_0_0/0.06)] text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">Person</th>
                    <th className="py-2.5 px-3">App and device</th>
                    <th className="py-2.5 px-3">IP and place</th>
                    <th className="py-2.5 px-3">Signed in</th>
                    <th className="py-2.5 px-3">Now</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] align-top">
                      <td className="py-2.5 px-4 max-w-[240px]"><PersonCell r={r} /></td>
                      <td className="py-2.5 px-3 max-w-[260px]"><AppCell r={r} /></td>
                      <td className="py-2.5 px-3"><PlaceCell r={r} /></td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <p className="text-[13px] font-bold text-slate-800 dark:text-slate-100">{fmtTime(r.signed_in)}</p>
                        <p className="text-[11.5px] text-slate-500">{fmtDate(r.signed_in)}</p>
                      </td>
                      <td className="py-2.5 px-3"><StatusPill r={r} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {canLoadMore && <LoadMore onClick={loadMore} busy={loading} left={allRows.length - shown} more={data?.more} />}
            </div>
          </div>
          {/* phones: one card per sign-in */}
          <div className="md:hidden space-y-2.5">
            {rows.map((r) => (
              <article key={r.id} className={`${softCard} p-3.5 space-y-2.5`}>
                <div className="flex items-start justify-between gap-2"><PersonCell r={r} /><StatusPill r={r} /></div>
                <AppCell r={r} />
                <PlaceCell r={r} />
                <p className="text-[12.5px] text-slate-500">Signed in {fmtDate(r.signed_in)}, {fmtTime(r.signed_in)}</p>
              </article>
            ))}
            {canLoadMore && <LoadMore onClick={loadMore} busy={loading} left={allRows.length - shown} more={data?.more} />}
          </div>
        </>
      )}
      {loading && data && <span className="sr-only" role="status">Loading</span>}
    </div>
  );
}
