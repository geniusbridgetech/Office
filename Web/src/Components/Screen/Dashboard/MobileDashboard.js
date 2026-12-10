import React from 'react';
import { TargetsCard } from './SalesTargets';
import {
  Clock, ClipboardCheck, CalendarDays, Users, CalendarCheck, TrendingUp, BriefcaseBusiness, UserX, MonitorPlay, ChevronRight,
  RefreshCw, PartyPopper, GraduationCap, MessageSquare, Phone, Play, CheckCircle2, CircleDot, Sparkles,
} from 'lucide-react';
import { cx } from '../Office/officeCommon';
import HiringNeeds from '../Hiring/HiringNeeds';

/**
 * Home on phones: one column made for thumbs.
 *   1. A purple "today" card: greeting, my day (with the one button that matters now) and my report.
 *   2. Swipeable rows of small number cards per group (my numbers, sales, team, hiring).
 *   3. Quick actions for the role.
 *   4. Short lists (candidates, follow-ups, team, interviews, holidays) as rows, not tables.
 * The desktop layout (Dashboard.js) is unchanged; this one shows below the md breakpoint.
 */
const ROLE = { ADMIN: 'Admin', HR: 'HR', MANAGER: 'Manager', SALES: 'Sales', RECRUITER: 'Recruiter', IT: 'IT', SUPPORT: 'Support', SOCIAL: 'Social Media', BGC: 'BGC' };
const usd = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const dur = (sec) => { const m = Math.round((Number(sec) || 0) / 60); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const niceDay = (s) => { const d = new Date(`${String(s).slice(0, 10)}T00:00:00`); return isNaN(d) ? s : d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }); };
const niceWhen = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(s || '')); if (!m) return s; const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); return d.toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
const DOT = { purple: 'bg-purple-500', green: 'bg-emerald-500', amber: 'bg-amber-500', sky: 'bg-sky-500', rose: 'bg-rose-500', slate: 'bg-slate-400' };
const ICON = {
  purple: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  sky: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200',
};
const card = 'rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200/80 dark:border-slate-700/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)]';

/** Small number card in a swipe row. */
function Stat({ label, value, sub, tone = 'slate', onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      className={cx(card, 'snap-start shrink-0 w-[31%] min-w-[108px] px-2.5 py-2 text-left flex flex-col justify-start items-stretch active:scale-[0.98] transition-transform')}>
      <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
        <span className={cx('w-1.5 h-1.5 rounded-full', DOT[tone])} aria-hidden="true" />
        <span className="truncate">{label}</span>
      </span>
      <span className="mt-1 block text-[19px] leading-none font-black text-slate-900 dark:text-white tabular-nums">{value}</span>
      {sub ? <span className="mt-1 block text-[10.5px] leading-snug text-slate-500 dark:text-slate-400 truncate">{sub}</span> : null}
    </Tag>
  );
}
/** A titled group: heading row + horizontally swipeable stats. */
function StatRow({ title, action, onAction, children }) {
  return (
    <section>
      <div className="flex items-center px-1 mb-2">
        <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">{title}</h2>
        {action && <button type="button" onClick={onAction} className="text-[13px] font-bold text-[#2563c9] dark:text-sky-300 inline-flex items-center cursor-pointer">{action}<ChevronRight size={15} /></button>}
      </div>
      <div className="-mx-3 px-3 scroll-px-3 flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1">{children}</div>
    </section>
  );
}
function ListCard({ title, icon: Icon, action, onAction, children }) {
  return (
    <section className={cx(card, 'overflow-hidden')}>
      <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
        {Icon && <Icon size={16} className="text-brand-800 dark:text-purple-300" aria-hidden="true" />}
        <h2 className="flex-1 text-[15px] font-black text-slate-900 dark:text-white">{title}</h2>
        {action && <button type="button" onClick={onAction} className="text-[13px] font-bold text-[#2563c9] dark:text-sky-300 inline-flex items-center cursor-pointer">{action}<ChevronRight size={15} /></button>}
      </div>
      <div className="pb-1.5">{children}</div>
    </section>
  );
}
const Empty = ({ children }) => <p className="px-4 pb-3 text-[13.5px] text-slate-500">{children}</p>;
const Row = ({ children, className = '' }) => <div className={cx('px-4 py-2.5 flex items-center gap-3 border-t border-slate-100 dark:border-slate-800 first:border-t-0', className)}>{children}</div>;
const Avatar = ({ name }) => (
  <span className="w-8 h-8 rounded-full bg-brand-800/10 dark:bg-purple-400/15 text-brand-800 dark:text-purple-200 text-[12px] font-black flex items-center justify-center shrink-0">
    {String(name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
  </span>
);

export default function MobileDashboard({ d, nav, load, targets }) {
  const me = d.me || {};
  const day = me.day || {};
  const month = me.month || {};
  const report = me.report || {};
  const mgmt = ['MANAGER', 'ADMIN'].includes(d.kind);
  const first = String(d.name || '').split(' ')[0] || 'there';

  // The one button that matters for my day right now
  const dayState = !day.started ? { label: 'Not started', tone: 'amber', text: 'Start my day', icon: Play }
    : day.ended ? { label: 'Day ended', tone: 'slate', text: 'See my day', icon: CheckCircle2 }
      : { label: 'Working', tone: 'green', text: 'Breaks & end of day', icon: CircleDot };
  const dayLine = day.started ? `Started ${day.punch_in}${day.punch_out ? ` · ended ${day.punch_out}` : ''}${day.status && day.status !== 'Present' ? ` · ${day.status}` : ''}` : 'Press start when you begin work';

  const actions = [
    { label: 'Attendance', icon: Clock, to: '/Attendance' },
    { label: 'Report', icon: ClipboardCheck, to: '/Reports', hide: d.kind === 'ADMIN' },
    d.kind === 'RECRUITER' && { label: 'Candidates', icon: GraduationCap, to: '/MyCandidates' },
    (d.kind === 'SALES' || mgmt) && d.sales && { label: 'Sales', icon: TrendingUp, to: '/Sales' },
    (d.kind === 'HR' || mgmt) && d.hiring && { label: 'Hiring', icon: BriefcaseBusiness, to: '/Hiring' },
    mgmt && { label: 'Live', icon: MonitorPlay, to: '/LiveScreens' },
    { label: 'Chat', icon: MessageSquare, to: '/GBTConnect' },
    { label: 'Calendar', icon: CalendarDays, to: '/Calendar' },
  ].filter((a) => a && !a.hide).slice(0, 4);

  return (
    <div className="w-full space-y-4 pb-2">
      {/* HR, Managers and Admin: the positions to fill, at the very top */}
      {['HR', 'MANAGER', 'ADMIN'].includes(d.kind) && <HiringNeeds compact alert />}
      {/* a sales person sees their target first, before everything else */}
      {!mgmt && targets && <TargetsCard s={targets} />}
      {/* 1. today */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-plum to-brand-900 text-white p-4 shadow-lg shadow-brand-800/20">
        <span className="pointer-events-none absolute -right-10 -top-12 w-40 h-40 rounded-full bg-white/10" aria-hidden="true" />
        <span className="pointer-events-none absolute -right-2 top-16 w-20 h-20 rounded-full bg-white/5" aria-hidden="true" />
        <div className="relative flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-[12.5px] font-bold text-white/70">{niceDay(d.today)} · {ROLE[d.kind]}</p>
            <h1 className="mt-0.5 text-[24px] leading-tight font-black">{hello()}, {first}</h1>
          </div>
          <button type="button" onClick={load} aria-label="Refresh" className="w-9 h-9 rounded-xl bg-white/10 active:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"><RefreshCw size={16} /></button>
        </div>

        {d.kind !== 'ADMIN' && <div className="relative mt-4 rounded-2xl bg-white/10 backdrop-blur-sm p-3">
          <div className="flex items-center gap-2">
            <span className={cx('w-2 h-2 rounded-full', DOT[dayState.tone])} aria-hidden="true" />
            <span className="text-[12px] font-bold uppercase tracking-wide text-white/70">My day</span>
            <span className="ml-auto text-[15px] font-black">{dayState.label}</span>
          </div>
          <p className="mt-1 text-[13px] text-white/80">{dayLine}</p>
          <button type="button" onClick={() => nav('/Attendance', { state: !day.started ? { autoStart: true } : undefined })}
            className="mt-3 w-full h-11 rounded-xl bg-white text-brand-800 text-[15px] font-black inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-transform cursor-pointer">
            <dayState.icon size={17} /> {dayState.text}
          </button>
        </div>}

        {d.kind !== 'ADMIN' && (
          <button type="button" onClick={() => nav('/Reports')}
            className="relative mt-2.5 w-full flex items-center gap-3 rounded-2xl bg-white/10 active:bg-white/15 px-3 py-2.5 text-left cursor-pointer">
            <ClipboardCheck size={18} className="shrink-0 text-white/80" />
            <span className="flex-1 min-w-0">
              <span className="block text-[13.5px] font-black">{report.submitted ? "Today's report is in" : "Today's report: not yet"}</span>
              <span className="block text-[12px] text-white/70">{report.submitted ? 'Thank you' : 'Submit it before you leave'}</span>
            </span>
            {!report.submitted && <span className="text-[12px] font-black px-2.5 py-1 rounded-full bg-amber-400 text-amber-950">Submit</span>}
            {report.submitted && <CheckCircle2 size={18} className="text-emerald-300" />}
          </button>
        )}
      </section>

      {/* 2. quick actions */}
      <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2">
        {actions.map((a) => (
          <button key={a.label} type="button" onClick={() => nav(a.to)}
            className="flex flex-col items-center gap-1.5 py-2 rounded-2xl active:bg-slate-100 dark:active:bg-white/5 cursor-pointer">
            <span className="w-12 h-12 rounded-2xl bg-brand-800/[0.07] dark:bg-purple-400/15 text-brand-800 dark:text-purple-200 flex items-center justify-center"><a.icon size={21} /></span>
            <span className="text-[12px] font-bold text-slate-700 dark:text-slate-200">{a.label}</span>
          </button>
        ))}
      </nav>

      {/* sales */}
      {d.sales && (
        <>
          {mgmt && targets && <TargetsCard s={targets} />}
          <StatRow title={`${mgmt ? 'Sales' : 'My sales'} · ${d.month_label}`} action="Sales" onAction={() => nav('/Sales')}>
            <Stat tone="purple" label="Leads" value={d.sales.leads} onClick={() => nav('/Sales')} />
            <Stat tone="green" label="Deals closed" value={d.sales.closed} sub={d.sales.leads ? `${Math.round((d.sales.closed / d.sales.leads) * 100)}% of leads` : ''} />
            <Stat tone="green" label="Deal value" value={usd(d.sales.amount)} />
            <Stat tone="sky" label="Collected" value={usd(d.sales.received)} />
            <Stat tone="amber" label="Payment pending" value={usd(d.sales.pending_amount)} sub={`${d.sales.pending_count} ${d.sales.pending_count === 1 ? 'person' : 'people'}`} />
          </StatRow>
          <ListCard title="Follow-ups due" icon={CalendarCheck} action="All" onAction={() => nav('/Sales')}>
            {!(d.sales.follow_ups || []).length ? <Empty>No follow-ups due in the next 3 days.</Empty> : d.sales.follow_ups.map((f) => (
              <Row key={f.id}>
                <span className={cx('text-[11px] font-black px-2 py-1 rounded-lg shrink-0 w-[72px] text-center', f.days_left < 0 ? ICON.rose : f.days_left === 0 ? ICON.amber : ICON.slate)}>
                  {f.days_left < 0 ? `${-f.days_left}d late` : f.days_left === 0 ? 'Today' : f.days_left === 1 ? 'Tomorrow' : `In ${f.days_left} days`}
                </span>
                <span className="flex-1 min-w-0">
                  <b className="block truncate text-[14px] text-slate-900 dark:text-white">{f.name}</b>
                  <span className="block truncate text-[12px] text-slate-500">{f.stage}</span>
                </span>
                {f.phone && <a href={`tel:${f.phone}`} aria-label={`Call ${f.name}`} className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 flex items-center justify-center shrink-0"><Phone size={16} /></a>}
              </Row>
            ))}
          </ListCard>
          {mgmt && d.sales.reps?.length > 0 && (
            <ListCard title="By sales person" icon={Users}>
              {d.sales.reps.map((r) => (
                <Row key={r.name}>
                  <Avatar name={r.name} />
                  <span className="flex-1 min-w-0">
                    <b className="block truncate text-[14px] text-slate-900 dark:text-white">{r.name}</b>
                    <span className="block text-[12px] text-slate-500">{r.leads} leads · {r.closed} closed</span>
                  </span>
                  <b className="text-[14px] tabular-nums text-slate-900 dark:text-white">{usd(r.amount)}</b>
                </Row>
              ))}
            </ListCard>
          )}
        </>
      )}

      {/* 3. my numbers */}
      <StatRow title="My numbers · today">
        {d.kind === 'RECRUITER' && d.recruiter && (
          <>
            <Stat tone="purple" label="Applications" value={d.recruiter.today.applications} sub={`${d.recruiter.today.long_applications} long · ${d.recruiter.today.short_applications} short`} />
            <Stat tone="sky" label="Screenings" value={d.recruiter.today.screenings} />
            <Stat tone="green" label="Interviews" value={d.recruiter.today.interviews} />
            <Stat tone="slate" label={`${d.month_label}`} value={d.recruiter.month.applications} sub={`applications · ${d.recruiter.month.screenings} screenings · ${d.recruiter.month.interviews} interviews`} />
          </>
        )}
        <Stat tone="purple" label="Days worked" value={month.worked || 0} sub={`${String(d.month_label || '').split(' ')[0]} · ${month.late || 0} late · ${month.leave || 0} leave`} onClick={() => nav('/Calendar')} />
        {d.kind === 'SOCIAL' && (() => {
          const n = me.report?.numbers || {}; const m = d.social?.month || {};
          const month = (k) => `${m[k] || 0} this month`;
          return (
            <>
              <Stat tone="purple" label="Posts" value={n.posts || 0} sub={month('posts')} />
              <Stat tone="sky" label="Reels" value={n.reels || 0} sub={month('reels')} />
              <Stat tone="green" label="LinkedIn" value={n.linkedin || 0} sub={month('linkedin')} />
              <Stat tone="purple" label="YouTube videos" value={n.youtube_videos || 0} sub={month('youtube_videos')} />
              <Stat tone="sky" label="Shorts" value={n.youtube_shorts || 0} sub={month('youtube_shorts')} />
              <Stat tone="green" label="Reels made" value={n.reels_made || 0} sub={month('reels_made')} />
            </>
          );
        })()}
        <Stat tone="sky" label="Browser" value={dur(me.browser?.seconds)} sub={`${me.browser?.sites || 0} websites`} onClick={() => nav('/Browser')} />
      </StatRow>

      {/* recruiter: my candidates */}
      {d.kind === 'RECRUITER' && d.recruiter && (
        <ListCard title={`My candidates (${(d.recruiter.candidates || []).length})`} icon={GraduationCap} action="Open" onAction={() => nav('/MyCandidates')}>
          {!(d.recruiter.candidates || []).length ? <Empty>No candidates are assigned to you yet.</Empty> : d.recruiter.candidates.map((c) => (
            <Row key={c.id}>
              <Avatar name={c.name} />
              <b className="flex-1 min-w-0 truncate text-[14px] text-slate-900 dark:text-white">{c.name}</b>
              <span className="flex gap-1 text-[11.5px] font-bold tabular-nums">
                <span title="Applications today" className="px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300">{c.today.applications || 0} app</span>
                <span title="Screenings today" className="px-1.5 py-0.5 rounded-md bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">{c.today.screenings || 0} scr</span>
                <span title="Interviews today" className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{c.today.interviews || 0} int</span>
              </span>
            </Row>
          ))}
        </ListCard>
      )}

      {/* team today: Manager / Admin */}
      {mgmt && d.team && (
        <>
          <StatRow title="Team today" action="Attendance" onAction={() => nav('/Attendance')}>
            <Stat tone="green" label="Started work" value={`${d.team.started}/${d.team.total}`} onClick={() => nav('/Attendance')} />
            <Stat tone="purple" label="Reports in" value={`${d.team.reports}/${d.team.total}`} onClick={() => nav('/Reports')} />
            <Stat tone="amber" label="Late" value={d.team.late} />
            <Stat tone="sky" label="On leave" value={d.team.on_leave} onClick={() => nav('/Calendar')} />
            <Stat tone="rose" label="Live in browser" value={d.team.live} onClick={() => nav('/LiveScreens')} />
            <Stat tone="slate" label="Recruiters' applications" value={d.team.numbers?.applications || 0} sub={`${d.team.numbers?.screenings || 0} screenings · ${d.team.numbers?.interviews || 0} interviews`} />
          </StatRow>
          <ListCard title={`Not started yet (${(d.team.not_started || []).length})`} icon={UserX}>
            {!(d.team.not_started || []).length ? <Empty>Everyone has started.</Empty> : (d.team.not_started || []).map((p) => (
              <Row key={p.id}><Avatar name={p.name} /><b className="flex-1 truncate text-[14px] text-slate-900 dark:text-white">{p.name}</b><span className="text-[12px] text-slate-500">{p.role}</span></Row>
            ))}
          </ListCard>
          {(d.team.no_report || []).length > 0 && (
            <ListCard title={`Started, no report yet (${d.team.no_report.length})`} icon={ClipboardCheck}>
              {d.team.no_report.map((p) => (
                <Row key={p.id}><Avatar name={p.name} /><b className="flex-1 truncate text-[14px] text-slate-900 dark:text-white">{p.name}</b><span className="text-[12px] text-slate-500">{p.role}</span></Row>
              ))}
            </ListCard>
          )}
        </>
      )}

      {/* hiring: HR, Manager, Admin */}
      {d.hiring && (
        <>
          <StatRow title="Hiring" action="Open" onAction={() => nav('/Hiring')}>
            <Stat tone="amber" label="Waiting approval" value={d.hiring.counts.waiting} sub={d.hiring.waiting_for_me ? `${d.hiring.waiting_for_me} waiting for you` : ''} onClick={() => nav('/Hiring')} />
            <Stat tone="sky" label="In interview" value={d.hiring.counts.interview} onClick={() => nav('/Hiring')} />
            <Stat tone="slate" label="New job cards" value={d.hiring.counts.new} onClick={() => nav('/Hiring')} />
            <Stat tone="green" label="Approved · make login" value={d.hiring.counts.approved} onClick={() => nav('/Hiring')} />
            <Stat tone="purple" label="Hired" value={d.hiring.counts.hired} onClick={() => nav('/Hiring')} />
          </StatRow>
          <ListCard title="Interviews coming up" icon={CalendarCheck} action="Hiring" onAction={() => nav('/Hiring')}>
            {!(d.hiring.interviews || []).length ? <Empty>No interviews scheduled.</Empty> : d.hiring.interviews.map((i) => (
              <Row key={i.id}>
                <Avatar name={i.name} />
                <span className="flex-1 min-w-0">
                  <b className="block truncate text-[14px] text-slate-900 dark:text-white">{i.name}</b>
                  <span className="block truncate text-[12px] text-slate-500">{i.title}{i.with ? ` · with ${i.with}` : ''}</span>
                </span>
                <span className="text-[11.5px] font-bold text-sky-800 dark:text-sky-200 text-right leading-tight max-w-[92px]">{niceWhen(i.at)}</span>
              </Row>
            ))}
          </ListCard>
        </>
      )}

      {/* holidays: everyone */}
      <ListCard title="Next holidays" icon={PartyPopper} action="Calendar" onAction={() => nav('/Calendar')}>
        {!(me.holidays || []).length ? <Empty>No holidays coming up.</Empty> : me.holidays.map((h) => (
          <Row key={h.id}>
            <span className="w-11 shrink-0 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-center py-1">
              <span className="block text-[10px] font-black uppercase text-purple-600 dark:text-purple-300">{new Date(`${String(h.date_from).slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { month: 'short' })}</span>
              <span className="block text-[17px] leading-none font-black text-purple-900 dark:text-purple-100">{new Date(`${String(h.date_from).slice(0, 10)}T00:00:00`).getDate()}</span>
            </span>
            <span className="flex-1 min-w-0">
              <b className="block truncate text-[14px] text-slate-900 dark:text-white">{h.title}</b>
              <span className="block text-[12px] text-slate-500">{niceDay(h.date_from)}{h.date_to !== h.date_from ? ` – ${niceDay(h.date_to)}` : ''}</span>
            </span>
            <Sparkles size={15} className="text-purple-400" aria-hidden="true" />
          </Row>
        ))}
      </ListCard>
    </div>
  );
}

