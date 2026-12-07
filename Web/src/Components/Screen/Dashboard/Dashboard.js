import React, { useCallback, useEffect, useState } from 'react';
import { CountUp } from '../../Utils/Motion/Motion';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Clock, ClipboardCheck, Globe, CalendarDays, Users, Send, PhoneCall, CalendarCheck, TrendingUp, DollarSign,
  Hourglass, BriefcaseBusiness, UserCheck, UserX, Plane, MonitorPlay, ShieldCheck, ChevronRight, Loader2, RefreshCw, PartyPopper, GraduationCap,
} from 'lucide-react';
import { api, cx } from '../Office/officeCommon';
import MobileDashboard from './MobileDashboard';

/**
 * Dashboard: what matters to the person signed in.
 *   Everyone: my day, my report, browser time, my month, next holidays.
 *   Recruiter: my candidates and their numbers.  Sales: my sales, money and follow-ups.
 *   HR: hiring.  Manager / Admin: the team today, recruiters' numbers, sales, hiring.
 */
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const usd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const dur = (sec) => { const m = Math.round((Number(sec) || 0) / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
const ROLE = { ADMIN: 'Admin', HR: 'HR', MANAGER: 'Manager', SALES: 'Sales', RECRUITER: 'Recruiter' };
const hello = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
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
        {Icon && <Icon size={16} className="text-[#3c267e] dark:text-purple-300" aria-hidden="true" />}
        <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">{title}</h2>
        {action && <button type="button" onClick={onAction} className="text-[13px] font-bold text-[#2563c9] dark:text-sky-300 hover:underline inline-flex items-center gap-0.5 cursor-pointer">{action} <ChevronRight size={14} /></button>}
      </div>
      {children}
    </section>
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
  const load = useCallback(async () => {
    const r = await api('getMyDashboard', {});
    if (r?.error === 'False') { setD(r.data); setErr(''); } else setErr(r?.message || 'Could not load the dashboard');
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    return () => clearInterval(t);
  }, [load]);

  if (!d) return <p className="p-6 text-sm text-slate-500 flex items-center gap-2">{err || <><Loader2 size={14} className="animate-spin" /> Loading your dashboard…</>}</p>;
  const me = d.me || {};
  const day = me.day || {};
  const month = me.month || {};
  const report = me.report || {};
  const mgmt = ['MANAGER', 'ADMIN'].includes(d.kind);

  return (
    <>
    {/* phones: a layout made for one column (MobileDashboard.js); tablets and computers: the grid below */}
    <div className="md:hidden"><MobileDashboard d={d} nav={nav} load={load} /></div>
    <div className="hidden md:block w-full space-y-4">
      {/* hello */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-[#3c267e] text-white flex items-center justify-center shrink-0"><LayoutDashboard size={22} /></span>
        <div className="flex-1 min-w-[220px]">
          <h1 className="text-[24px] leading-tight font-black text-slate-900 dark:text-white">{hello()}, {String(d.name || '').split(' ')[0] || 'there'}</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">{niceDay(d.today)} · <span className="font-bold">{ROLE[d.kind]}</span> dashboard</p>
        </div>
        <button type="button" onClick={load} aria-label="Refresh" title="Refresh" className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><RefreshCw size={15} /></button>
      </div>

      {/* my day: everyone except Admin (Admin does not punch in or send a report) */}
      <Grid>
        {d.kind !== 'ADMIN' && <Tile icon={Clock} tone={day.started ? (day.ended ? 'slate' : 'green') : 'amber'} label="My day"
          value={!day.started ? 'Not started' : day.ended ? 'Day ended' : 'Working'}
          sub={day.started ? `Started ${day.punch_in}${day.punch_out ? ` · ended ${day.punch_out}` : ''}${day.status && day.status !== 'Present' ? ` · ${day.status}` : ''}` : 'Press Start my day in Attendance'}
          onClick={() => nav('/Attendance')} />}
        {d.kind !== 'ADMIN' && <Tile icon={ClipboardCheck} tone={report.submitted ? 'green' : 'amber'} label="Today's report" value={report.submitted ? 'Submitted' : 'Not yet'} sub={report.submitted ? 'Thank you' : 'Submit it before you leave'} onClick={() => nav('/Reports')} />}
        <Tile icon={Globe} tone="sky" label="Browser today" value={dur(me.browser?.seconds)} sub={`${me.browser?.sites || 0} websites`} onClick={() => nav('/Browser')} />
        {d.kind !== 'ADMIN' && <Tile icon={CalendarDays} tone="purple" label={`My ${d.month_label}`} value={`${month.worked || 0} days`} sub={`${month.late || 0} late · ${month.leave || 0} leave · ${month.absent || 0} absent`} onClick={() => nav('/Calendar')} />}
      </Grid>

      {/* recruiter */}
      {d.kind === 'RECRUITER' && d.recruiter && (
        <>
          <Grid>
            <Tile icon={Send} tone="purple" label="Applications today" value={d.recruiter.today.applications} sub={`${d.recruiter.today.long_applications} long · ${d.recruiter.today.short_applications} short`} />
            <Tile icon={PhoneCall} tone="sky" label="Screenings today" value={d.recruiter.today.screenings} />
            <Tile icon={CalendarCheck} tone="green" label="Interviews today" value={d.recruiter.today.interviews} />
            <Tile icon={TrendingUp} tone="slate" label={`This month`} value={d.recruiter.month.applications} sub={`applications · ${d.recruiter.month.screenings} screenings · ${d.recruiter.month.interviews} interviews`} />
          </Grid>
          <Panel title={`My candidates (${(d.recruiter.candidates || []).length})`} icon={GraduationCap} action="Open" onAction={() => nav('/MyCandidates')}>
            {!(d.recruiter.candidates || []).length ? <Empty>No candidates are assigned to you yet.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px]">
                  <thead><tr className="text-left text-[11.5px] uppercase tracking-wide text-slate-500"><th className="py-1.5 font-bold">Candidate</th><th className="py-1.5 font-bold text-right">Applications today</th><th className="py-1.5 font-bold text-right">Screenings</th><th className="py-1.5 font-bold text-right">Interviews</th></tr></thead>
                  <tbody>
                    {d.recruiter.candidates.map((c) => (
                      <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="py-1.5 font-bold text-slate-900 dark:text-white">{c.name}</td>
                        <td className="py-1.5 text-right tabular-nums">{c.today.applications || <span className="text-slate-400">0</span>}</td>
                        <td className="py-1.5 text-right tabular-nums">{c.today.screenings || <span className="text-slate-400">0</span>}</td>
                        <td className="py-1.5 text-right tabular-nums">{c.today.interviews || <span className="text-slate-400">0</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}

      {/* sales (Sales: mine; Manager / Admin: everyone's) */}
      {d.sales && (
        <>
          <h2 className="pt-1 text-[16px] font-black text-slate-900 dark:text-white">{mgmt ? 'Sales' : 'My sales'} · {d.month_label}</h2>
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

      {/* the team today: Manager / Admin */}
      {mgmt && d.team && (
        <>
          <h2 className="pt-1 text-[16px] font-black text-slate-900 dark:text-white">Team today</h2>
          <Grid cols="lg:grid-cols-5">
            <Tile icon={UserCheck} tone="green" label="Started work" value={`${d.team.started} / ${d.team.total}`} onClick={() => nav('/Attendance')} />
            <Tile icon={Clock} tone="amber" label="Late" value={d.team.late} />
            <Tile icon={Plane} tone="sky" label="On leave" value={d.team.on_leave} onClick={() => nav('/Calendar')} />
            <Tile icon={ClipboardCheck} tone="purple" label="Reports in" value={`${d.team.reports} / ${d.team.total}`} onClick={() => nav('/Reports')} />
            <Tile icon={MonitorPlay} tone="rose" label="Live in browser" value={d.team.live} onClick={() => nav('/LiveScreens')} />
          </Grid>
          <div className="grid lg:grid-cols-3 gap-3">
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

      {/* holidays: everyone */}
      <Panel title="Next holidays" icon={PartyPopper} action="Calendar" onAction={() => nav('/Calendar')}>
        {!(me.holidays || []).length ? <Empty>No holidays coming up.</Empty> : (
          <ul className="flex flex-wrap gap-2">
            {me.holidays.map((h) => (
              <li key={h.id} className="h-8 px-3 rounded-full bg-purple-50 dark:bg-purple-950/40 text-[13px] inline-flex items-center gap-2">
                <b className="text-purple-900 dark:text-purple-200">{h.title}</b>
                <span className="text-purple-700/80 dark:text-purple-300/80">{niceDay(h.date_from)}{h.date_to !== h.date_from ? ` – ${niceDay(h.date_to)}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
    </>
  );
}
