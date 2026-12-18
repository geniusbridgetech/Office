import SocketContext from '../../context/SocketContext';
import React, { useCallback, useContext, useEffect, useState } from 'react';
import { CountUp } from '../../Utils/Motion/Motion';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Clock, ClipboardCheck, CalendarDays, Users, Send, PhoneCall, CalendarCheck, TrendingUp, DollarSign,
  Hourglass, BriefcaseBusiness, UserCheck, UserX, Plane, ShieldCheck, ChevronRight, Loader2, RefreshCw, PartyPopper, GraduationCap, Play, CircleDot, MessagesSquare, Mail,
} from 'lucide-react';
import { api, cx } from '../Office/officeCommon';
import MobileDashboard from './MobileDashboard';
import { useTargets, TargetsCard, TargetsLayers } from './SalesTargets';
import HiringNeeds from '../Hiring/HiringNeeds';
import { FestivalCardDecor, FestivalLine, FestivalSurprise } from '../../Utils/Festival/Festival';
import MyReminders from '../Home/MyReminders';
import WorkspaceApps from '../Business/WorkspaceApps';
import { workspaceCategories } from '../../Utils/workspaceCategories';
import { pathAllowed } from '../../Utils/appMode';

// A workspace made for some categories (Hotel, CRM…) shows only their parts here; other workspaces show everything
const fits = (path) => !workspaceCategories().length || pathAllowed(path);
const fitWorkspace = (data) => ({
  ...data,
  sales: fits('/Sales') ? data.sales : null,
  hiring: fits('/Hiring') ? data.hiring : null,
  recruiter: fits('/MyCandidates') ? data.recruiter : null,
  team: fits('/Attendance') ? data.team : null,
});

/**
 * Dashboard: what matters to the person signed in.
 *   Everyone: my day, my report, browser time, my month, next holidays.
 *   Recruiter: my candidates and their numbers.  Sales: my sales, money and follow-ups.
 *   HR: hiring.  Manager / Admin: the team today, recruiters' numbers, sales, hiring.
 */
const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const usd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const dur = (sec) => { const m = Math.round((Number(sec) || 0) / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
const ROLE = { ADMIN: 'Admin', HR: 'HR', MANAGER: 'Manager', SALES: 'Sales', RECRUITER: 'Recruiter', IT: 'IT', SUPPORT: 'Support', SOCIAL: 'Social Media', BGC: 'BGC' };
const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const niceDay = (s) => { const d = new Date(`${String(s).slice(0, 10)}T00:00:00`); return isNaN(d) ? s : d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }); };
const niceWhen = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(s || '')); if (!m) return s; const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); return d.toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
const TONE = {
  purple: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  sky: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200',
};

function Tile({ icon: Icon, label, value, sub, tone = 'slate', onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      className={cx(card, 'gbt-lift p-3 text-left flex items-start gap-3 min-w-0', onClick && 'hover:border-[#2563c9] hover:shadow-sm cursor-pointer')}>
      <span className={cx('gbt-lift-icon w-9 h-9 rounded-lg flex items-center justify-center shrink-0', TONE[tone])}><Icon size={18} aria-hidden="true" /></span>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-bold text-slate-500 dark:text-slate-400 truncate">{label}</span>
        <span className="block text-[22px] leading-tight font-black text-slate-900 dark:text-white tabular-nums truncate"><CountUp value={value} /></span>
        {sub && <span className="block text-[12px] text-slate-500 truncate">{sub}</span>}
      </span>
    </Tag>
  );
}
function Panel({ title, icon: Icon, action, onAction, children, className = '' }) {
  return (
    <section className={cx(card, 'p-4 min-w-0', className)}>
      <div className="flex items-center gap-2 mb-3">
        {Icon && <Icon size={16} className="text-brand-800 dark:text-purple-300" aria-hidden="true" />}
        <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">{title}</h2>
        {action && <button type="button" onClick={onAction} className="text-[13px] font-bold text-[#2563c9] dark:text-sky-300 hover:underline inline-flex items-center gap-0.5 cursor-pointer">{action} <ChevronRight size={14} /></button>}
      </div>
      {children}
    </section>
  );
}
/* The same pieces as the phone Home screen: stat card with a colour dot, list card with rows */
const DOT = { purple: 'bg-[#6d4fc7]', sky: 'bg-[#3b9be0]', green: 'bg-[#34b27b]', amber: 'bg-amber-500', slate: 'bg-slate-400' };
function Stat({ label, value, sub, dot = 'purple', onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={cx(card, 'gbt-lift px-[18px] py-4 text-left min-w-0', onClick && 'hover:border-[#2563c9] cursor-pointer')}>
      <span className="flex items-center gap-2 text-[14px] font-bold text-slate-600 dark:text-slate-300 truncate"><span className={cx('w-2 h-2 rounded-full shrink-0', DOT[dot])} />{label}</span>
      <span className="block mt-1.5 text-[28px] leading-none font-black text-slate-900 dark:text-white tabular-nums truncate"><CountUp value={value} /></span>
      {sub && <span className="block mt-1.5 text-[13px] text-slate-500 dark:text-slate-400 truncate">{sub}</span>}
    </Tag>
  );
}
function ListCard({ title, note, action, onAction, children }) {
  return (
    <section className={cx(card, 'min-w-0 overflow-hidden')}>
      <div className="flex items-center gap-2 px-5 pt-4 pb-3">
        <h2 className="flex-1 min-w-0 text-[16px] font-black text-slate-900 dark:text-white truncate">{title}{note && <span className="font-bold text-slate-500 dark:text-slate-400"> · {note}</span>}</h2>
        {action && <button type="button" onClick={onAction} className="text-[14px] font-bold text-[#2563c9] dark:text-sky-300 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer">{action} <ChevronRight size={15} /></button>}
      </div>
      {children}
    </section>
  );
}
const rowCls = 'flex items-center gap-3 px-5 py-[11px] border-t border-slate-100 dark:border-slate-700/60';
const chipCls = 'w-9 h-9 rounded-xl bg-brand-800/[0.07] text-brand-800 dark:bg-white/10 dark:text-white flex items-center justify-center shrink-0 text-[13px] font-black';
const pillCls = 'text-[12px] font-black px-2.5 py-0.5 rounded-full whitespace-nowrap';
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const stageName = (st) => String(st || '').replace(/_/g, ' ').toLowerCase().replace(/^./, (ch) => ch.toUpperCase());
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function Bar({ label, value, max }) {
  return (
    <div className={rowCls}>
      <b className="w-28 shrink-0 text-[14px] text-slate-900 dark:text-white">{label}</b>
      <span className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden"><span className="block h-full rounded-full bg-brand-800 dark:bg-purple-400" style={{ width: `${max ? Math.round((value / max) * 100) : 0}%` }} /></span>
      <span className="w-10 text-right text-[15px] font-black text-slate-900 dark:text-white tabular-nums">{value}</span>
    </div>
  );
}

const Grid = ({ children, cols = 'lg:grid-cols-4' }) => <div className={cx('grid grid-cols-2 gap-3', cols)}>{children}</div>;
const Empty = ({ children }) => <p className="text-[13.5px] text-slate-500">{children}</p>;
const People = ({ list }) => (
  <ul className="flex flex-wrap gap-1.5">
    {list.map((p) => <li key={p.id} className="h-7 px-2.5 rounded-full bg-slate-100 dark:bg-white/10 text-[12.5px] inline-flex items-center gap-1.5"><b className="text-slate-800 dark:text-slate-100">{p.name}</b><span className="text-slate-500">{p.role}</span></li>)}
  </ul>
);

export default function Dashboard() {
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const targets = useTargets(!!d?.sales);
  const load = useCallback(async () => {
    const r = await api('getMyDashboard', {});
    if (r?.error === 'False') { setD(fitWorkspace(r.data)); setErr(''); } else setErr(r?.message || 'Could not load the dashboard');
  }, []);
  const socket = useContext(SocketContext);
  useEffect(() => {
    load();
    const again = () => { if (document.visibilityState === 'visible') load(); };
    const t = setInterval(again, 60000);
    // back to the app (phones sleep in the background), or a punch on my other device: show it at once
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    socket?.on?.('attendance_updated', load);
    socket?.on?.('attendance_auto_closed', load);
    return () => {
      clearInterval(t); window.removeEventListener('focus', again); document.removeEventListener('visibilitychange', again);
      socket?.off?.('attendance_updated', load); socket?.off?.('attendance_auto_closed', load);
    };
  }, [load, socket]);

  if (!d) return <p className="p-6 text-sm text-slate-500 flex items-center gap-2">{err || <><Loader2 size={14} className="animate-spin" /> Loading your dashboard…</>}</p>;
  const me = d.me || {};
  const day = me.day || {};
  const month = me.month || {};
  const report = me.report || {};
  const mgmt = ['MANAGER', 'ADMIN'].includes(d.kind);

  const rm = d.kind === 'RECRUITER' && d.recruiter ? d.recruiter.month : null;
  const rmMax = rm ? Math.max(rm.applications || 0, rm.screenings || 0, rm.interviews || 0) : 0;
  const monthCard = d.kind === 'ADMIN' || !fits('/Attendance') ? null : (
    <ListCard title="This month" note={d.month_label} action="Attendance" onAction={() => nav('/Attendance')}>
      <div className={cx(rowCls, 'flex-wrap')}>
        <b className="flex-1 text-[14px] text-slate-900 dark:text-white whitespace-nowrap">Days present</b>
        <span className={cx(pillCls, TONE.green)}>{plural(month.worked || 0, 'day')}</span>
        <span className={cx(pillCls, month.late ? TONE.amber : TONE.slate)}>{month.late || 0} late</span>
        <span className={cx(pillCls, TONE.slate)}>{month.leave || 0} leave</span>
        <span className={cx(pillCls, month.absent ? TONE.rose : TONE.slate)}>{month.absent || 0} absent</span>
      </div>
      {rm && <><Bar label="Applications" value={rm.applications || 0} max={rmMax} /><Bar label="Screenings" value={rm.screenings || 0} max={rmMax} /><Bar label="Interviews" value={rm.interviews || 0} max={rmMax} /></>}
    </ListCard>
  );
  const holidayCard = !fits('/Calendar') ? null : (
    <ListCard title="Next holidays" action="Calendar" onAction={() => nav('/Calendar')}>
      {!(me.holidays || []).length ? <p className={cx(rowCls, 'text-[14px] text-slate-500')}>No holidays coming up.</p>
        : me.holidays.map((h) => (
          <div key={h.id} className={rowCls}>
            <span className={chipCls}>{new Date(`${String(h.date_from).slice(0, 10)}T00:00:00`).getDate() || ''}</span>
            <span className="flex-1 min-w-0">
              <b className="block text-[14px] text-slate-900 dark:text-white truncate">{h.title}</b>
              <span className="block text-[13px] text-slate-500 dark:text-slate-400 truncate">{niceDay(h.date_from)}{h.date_to !== h.date_from ? ` – ${niceDay(h.date_to)}` : ''}</span>
            </span>
          </div>
        ))}
    </ListCard>
  );

  return (
    <>
    {/* phones: a layout made for one column (MobileDashboard.js); tablets and computers: the grid below */}
    {/* what I asked GBT Bot to remind me of: first of all, on phones and computers */}
    <MyReminders className="shrink-0 w-auto md:w-full max-w-[1180px] mx-3 md:mx-auto mt-3 md:mt-0 mb-4" />
    {/* a workspace made for Hotel, Restaurant, CRM…: its screens first */}
    <WorkspaceApps className="w-auto md:w-full max-w-[1180px] mx-3 md:mx-auto mb-4" />
    <div className="md:hidden"><MobileDashboard d={d} nav={nav} load={load} targets={targets} /></div>
    <TargetsLayers s={targets} />
    <div className="hidden md:block w-full max-w-[1180px] mx-auto space-y-4">
      {/* HR, Managers and Admin: the positions to fill, at the very top (urgent within 5 days in red) */}
      {['HR', 'MANAGER', 'ADMIN'].includes(d.kind) && fits('/Hiring') && <HiringNeeds alert />}
      {/* a sales person sees their target first, before everything else */}
      {!mgmt && fits('/Sales') && <TargetsCard s={targets} />}
      {/* hello: the purple card from the phone Home screen, with my day and my report inside */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white px-8 py-7 shadow-lg shadow-brand-800/20">
        <span aria-hidden="true" className="pointer-events-none absolute -top-32 -right-16 w-[300px] h-[300px] rounded-full bg-white/[0.08]" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-36 right-44 w-[200px] h-[200px] rounded-full bg-white/[0.08]" />
        <FestivalCardDecor />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-bold uppercase tracking-wide text-white/70">{niceDay(d.today)} · {ROLE[d.kind]}</p>
            <h1 className="mt-1 text-[30px] leading-tight font-black truncate">{hello()}, {String(d.name || '').split(' ')[0] || 'there'}</h1>
            <FestivalLine className="mt-2" />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <FestivalSurprise />
            <button type="button" onClick={load} aria-label="Refresh" title="Refresh" className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"><RefreshCw size={17} /></button>
          </div>
        </div>
        {d.kind !== 'ADMIN' && (
          <div className="relative mt-5 grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-3.5">
            {fits('/Attendance') && <div className="rounded-2xl bg-white/10 px-[18px] py-4 flex items-center gap-4 min-w-0">
              <span className="w-12 h-12 rounded-xl bg-white/[0.14] flex items-center justify-center shrink-0"><Clock size={22} /></span>
              <div className="flex-1 min-w-0">
                <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-white/70"><span className={cx('w-2 h-2 rounded-full', !day.started ? 'bg-amber-400' : day.ended ? 'bg-slate-300' : 'bg-emerald-400')} />My day</p>
                <p className="mt-0.5 text-[21px] leading-tight font-black truncate">{!day.started ? 'Not started' : day.ended ? 'Day ended' : 'Working'}</p>
                <p className="text-[13px] text-white/75 truncate">{day.started ? `Started ${day.punch_in}${day.punch_out ? ` · ended ${day.punch_out}` : ''}${day.status && day.status !== 'Present' ? ` · ${day.status}` : ''}` : 'Press start when you begin work'}</p>
              </div>
              <button type="button" onClick={() => nav('/Attendance')} className="h-11 px-5 rounded-xl bg-white text-brand-800 text-[15px] font-black inline-flex items-center gap-2 whitespace-nowrap shrink-0 hover:bg-white/90 cursor-pointer">
                {!day.started ? <Play size={17} /> : <CircleDot size={17} />} {!day.started ? 'Start my day' : day.ended ? 'See my day' : 'Breaks & end of day'}
              </button>
            </div>}
            <div className="rounded-2xl bg-white/10 px-[18px] py-4 flex items-center gap-4 min-w-0">
              <span className="w-12 h-12 rounded-xl bg-white/[0.14] flex items-center justify-center shrink-0"><ClipboardCheck size={22} /></span>
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-bold uppercase tracking-wide text-white/70">Today's report</p>
                <p className="mt-0.5 text-[21px] leading-tight font-black truncate">{report.submitted ? 'Submitted' : 'Not yet'}</p>
                <p className="text-[13px] text-white/75 truncate">{report.submitted ? 'Thank you' : 'Submit it before you leave'}</p>
              </div>
              <button type="button" onClick={() => nav('/Reports')} className={cx('h-11 px-5 rounded-xl text-[15px] font-black inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer', report.submitted ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-[#f4c145] hover:bg-[#f0b72b] text-[#3b2a00]')}>{report.submitted ? 'Open' : 'Submit'}</button>
            </div>
          </div>
        )}
        <div className="relative mt-[18px] flex flex-wrap gap-2.5">
          {[['Attendance', '/Attendance', UserCheck], ...(d.kind === 'RECRUITER' ? [['My candidates', '/MyCandidates', GraduationCap]] : []), ['Chat', '/GBTConnect', MessagesSquare], ['Mail', '/Mail', Mail], ['Calendar', '/Calendar', CalendarDays]].filter(([, to]) => fits(to)).map(([t, to, Icon]) => (
            <button key={to} type="button" onClick={() => nav(to)} className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-[14px] font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"><Icon size={16} /> {t}</button>
          ))}
        </div>
      </section>

      {/* sales (Sales: mine; Manager / Admin: everyone's) */}
      {d.sales && (
        <>
          <h2 className="pt-1 text-[16px] font-black text-slate-900 dark:text-white">{mgmt ? 'Sales' : 'My sales'} · {d.month_label}</h2>
          {mgmt && <TargetsCard s={targets} />}
          <Grid cols="lg:grid-cols-5">
            <Tile icon={TrendingUp} tone="purple" label="Leads" value={d.sales.leads} onClick={() => nav('/Sales')} />
            <Tile icon={UserCheck} tone="green" label="Deals closed" value={d.sales.closed} sub={d.sales.leads ? `${Math.round((d.sales.closed / d.sales.leads) * 100)}% of leads` : ''} />
            <Tile icon={DollarSign} tone="green" label="Deal value" value={usd(d.sales.amount)} />
            <Tile icon={DollarSign} tone="sky" label="Collected" value={usd(d.sales.received)} />
            <Tile icon={Hourglass} tone="amber" label="Payment pending" value={usd(d.sales.pending_amount)} sub={`${d.sales.pending_count} ${d.sales.pending_count === 1 ? 'person' : 'people'}`} />
          </Grid>
          <div className={cx('grid gap-3', mgmt && d.sales.reps?.length ? 'lg:grid-cols-2' : '')}>
            <Panel title="Follow-ups due (today, late and the next 3 days)" icon={CalendarCheck} action="Sales" onAction={() => nav('/Sales')}>
              {!(d.sales.follow_ups || []).length ? <Empty>No follow-ups due. </Empty> : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {d.sales.follow_ups.map((f) => (
                    <li key={f.id} className="py-1.5 flex items-center gap-2 text-[13.5px]">
                      <span className={cx('text-[11px] font-black px-1.5 py-0.5 rounded shrink-0', f.days_left < 0 ? TONE.rose : f.days_left === 0 ? TONE.amber : TONE.slate)}>{f.days_left < 0 ? `${-f.days_left}d late` : f.days_left === 0 ? 'Today' : f.days_left === 1 ? 'Tomorrow' : `In ${f.days_left} days`}</span>
                      <b className="text-slate-900 dark:text-white truncate">{f.name}</b>
                      <span className="text-slate-500 truncate">{f.stage}</span>
                      {f.phone && <a href={`tel:${f.phone}`} className="ml-auto font-mono text-[12.5px] text-[#2563c9] dark:text-sky-300 hover:underline shrink-0">{f.phone}</a>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {mgmt && d.sales.reps?.length > 0 && (
              <Panel title="By sales person" icon={Users}>
                <div className="overflow-x-auto">
                <table className="w-full text-[13.5px]">
                  <thead><tr className="text-left text-[11.5px] uppercase tracking-wide text-slate-500"><th className="py-1 font-bold">Rep</th><th className="py-1 font-bold text-right">Leads</th><th className="py-1 font-bold text-right">Closed</th><th className="py-1 font-bold text-right">Value</th></tr></thead>
                  <tbody>{d.sales.reps.map((r) => <tr key={r.name} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1.5 font-bold text-slate-900 dark:text-white">{r.name}</td><td className="py-1.5 text-right tabular-nums">{r.leads}</td><td className="py-1.5 text-right tabular-nums">{r.closed}</td><td className="py-1.5 text-right tabular-nums font-bold">{usd(r.amount)}</td></tr>)}</tbody>
                </table>
                </div>
              </Panel>
            )}
          </div>
        </>
      )}

      {/* today's numbers: Recruiter gets theirs; everyone gets browser time */}
      <h2 className="pt-2 text-[16px] font-black text-slate-900 dark:text-white">My numbers <span className="font-bold text-slate-500 dark:text-slate-400">· today</span></h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {d.kind === 'RECRUITER' && d.recruiter && (
          <>
            <Stat dot="purple" label="Applications" value={d.recruiter.today.applications} sub={`${d.recruiter.today.long_applications} long · ${d.recruiter.today.short_applications} short`} />
            <Stat dot="sky" label="Screenings" value={d.recruiter.today.screenings} sub="today" />
            <Stat dot="green" label="Interviews" value={d.recruiter.today.interviews} sub="today" />
          </>
        )}
        {d.kind === 'SOCIAL' && (() => {
          const n = me.report?.numbers || {}; const m = d.social?.month || {};
          const month = (k) => `${m[k] || 0} this month`;
          return (
            <>
              <Stat dot="purple" label="Posts" value={n.posts || 0} sub={month('posts')} onClick={() => nav('/Reports')} />
              <Stat dot="sky" label="Reels" value={n.reels || 0} sub={month('reels')} onClick={() => nav('/Reports')} />
              <Stat dot="green" label="LinkedIn posts" value={n.linkedin || 0} sub={month('linkedin')} onClick={() => nav('/Reports')} />
              <Stat dot="purple" label="YouTube videos" value={n.youtube_videos || 0} sub={month('youtube_videos')} onClick={() => nav('/Reports')} />
              <Stat dot="sky" label="YouTube Shorts" value={n.youtube_shorts || 0} sub={month('youtube_shorts')} onClick={() => nav('/Reports')} />
              <Stat dot="green" label="New reels made" value={n.reels_made || 0} sub={month('reels_made')} onClick={() => nav('/Reports')} />
              <Stat dot="amber" label="My accounts" value={d.social?.accounts || 0} sub="given to me" onClick={() => nav('/Social?view=accounts')} />
            </>
          );
        })()}
      </div>

      {/* recruiter: my candidates beside my month and the holidays */}
      {d.kind === 'RECRUITER' && d.recruiter && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3.5 items-start pt-2">
          <ListCard title={`My candidates (${(d.recruiter.candidates || []).length})`} action="Open all" onAction={() => nav('/MyCandidates')}>
            {!(d.recruiter.candidates || []).length ? <p className={cx(rowCls, 'text-[14px] text-slate-500')}>No candidates are assigned to you yet.</p>
              : d.recruiter.candidates.map((c) => {
                const bits = [c.today.applications && plural(c.today.applications, 'application'), c.today.screenings && plural(c.today.screenings, 'screening'), c.today.interviews && plural(c.today.interviews, 'interview')].filter(Boolean);
                return (
                  <button key={c.id} type="button" onClick={() => nav('/MyCandidates')} className={cx(rowCls, 'w-full text-left hover:bg-slate-50 dark:hover:bg-white/[0.03] cursor-pointer')}>
                    <span className={chipCls}>{initials(c.name)}</span>
                    <span className="flex-1 min-w-0">
                      <b className="block text-[14px] text-slate-900 dark:text-white truncate">{c.name}</b>
                      <span className="block text-[13px] text-slate-500 dark:text-slate-400 truncate">{bits.length ? `${bits.join(' · ')} today` : 'Nothing reported today'}</span>
                    </span>
                    {c.stage && <span className={cx(pillCls, TONE.sky)}>{stageName(c.stage)}</span>}
                  </button>
                );
              })}
          </ListCard>
          <div className="space-y-3.5 min-w-0">{monthCard}{holidayCard}</div>
        </div>
      )}

      {/* the team today: Manager / Admin */}
      {mgmt && d.team && (
        <>
          <h2 className="pt-1 text-[16px] font-black text-slate-900 dark:text-white">Team today</h2>
          <Grid cols="lg:grid-cols-4">
            <Tile icon={UserCheck} tone="green" label="Started work" value={`${d.team.started} / ${d.team.total}`} onClick={() => nav('/Attendance')} />
            <Tile icon={Clock} tone="amber" label="Late" value={d.team.late} />
            <Tile icon={Plane} tone="sky" label="On leave" value={d.team.on_leave} onClick={() => nav('/Calendar')} />
            <Tile icon={ClipboardCheck} tone="purple" label="Reports in" value={`${d.team.reports} / ${d.team.total}`} onClick={() => nav('/Reports')} />
          </Grid>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <Panel title={`Not started yet (${(d.team.not_started || []).length})`} icon={UserX}>{(d.team.not_started || []).length ? <People list={d.team.not_started || []} /> : <Empty>Everyone has started.</Empty>}</Panel>
            <Panel title={`Started, no report yet (${(d.team.no_report || []).length})`} icon={ClipboardCheck}>{(d.team.no_report || []).length ? <People list={d.team.no_report || []} /> : <Empty>Nobody is missing a report.</Empty>}</Panel>
            <Panel title="Recruiters' numbers today" icon={Send}>
              <dl className="grid grid-cols-3 gap-2 text-center">
                {[['Applications', d.team.numbers.applications], ['Screenings', d.team.numbers.screenings], ['Interviews', d.team.numbers.interviews]].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-slate-50 dark:bg-white/5 py-2"><dd className="text-[20px] font-black text-slate-900 dark:text-white tabular-nums">{v}</dd><dt className="text-[11.5px] text-slate-500">{k}</dt></div>
                ))}
              </dl>
            </Panel>
          </div>
        </>
      )}

      {/* hiring: HR, Manager, Admin */}
      {d.hiring && (
        <>
          <h2 className="pt-1 text-[16px] font-black text-slate-900 dark:text-white">Hiring</h2>
          <Grid cols="lg:grid-cols-5">
            <Tile icon={BriefcaseBusiness} tone="slate" label="New job cards" value={d.hiring.counts.new} onClick={() => nav('/Hiring')} />
            <Tile icon={CalendarCheck} tone="sky" label="In interview" value={d.hiring.counts.interview} onClick={() => nav('/Hiring')} />
            <Tile icon={ShieldCheck} tone="amber" label="Waiting approval" value={d.hiring.counts.waiting} sub={d.hiring.waiting_for_me ? `${d.hiring.waiting_for_me} waiting for you` : ''} onClick={() => nav('/Hiring')} />
            <Tile icon={UserCheck} tone="green" label="Approved · make login" value={d.hiring.counts.approved} onClick={() => nav('/Hiring')} />
            <Tile icon={PartyPopper} tone="purple" label="Hired" value={d.hiring.counts.hired} onClick={() => nav('/Hiring')} />
          </Grid>
          <Panel title="Interviews coming up" icon={CalendarCheck} action="Hiring" onAction={() => nav('/Hiring')}>
            {!(d.hiring.interviews || []).length ? <Empty>No interviews scheduled.</Empty> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {d.hiring.interviews.map((i) => (
                  <li key={i.id} className="py-1.5 flex flex-wrap items-center gap-2 text-[13.5px]">
                    <span className="text-[12px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">{niceWhen(i.at)}</span>
                    <b className="text-slate-900 dark:text-white">{i.name}</b>
                    <span className="text-slate-500">{i.title}{i.with ? ` · with ${i.with}` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}

      {/* my month and holidays: Recruiter has them beside the candidates */}
      {d.kind !== 'RECRUITER' && <div className={cx('grid grid-cols-1 gap-3.5 items-start', d.kind !== 'ADMIN' && 'lg:grid-cols-2')}>{monthCard}{holidayCard}</div>}
    </div>
    </>
  );
}
