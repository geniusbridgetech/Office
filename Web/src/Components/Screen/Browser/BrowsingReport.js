import React, { useCallback, useEffect, useState } from 'react';
import { History, ChevronLeft, ChevronRight, Loader2, ArrowLeft, Globe, MonitorPlay } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, Btn, cx, iconBtn } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import ScreenReplay from './ScreenReplay';

/**
 * Browsing report (time spent in the desktop app's work browser).
 *   Admin and Managers: every person for a day — total time, their websites, each page opened, and (today)
 *   who is working in the browser right now and on which page (updated about every 30 seconds).
 *   HR and staff: a plain history of the pages they opened that day (no time spent; the server sends none).
 */
const input = 'h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[15px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const card = 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26]';
const nice = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const shift = (s, n) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** 45 sec · 12 min · 1 h 05 min */
export const dur = (sec) => {
  const s = Math.round(Number(sec) || 0);
  if (s < 60) return `${s} sec`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
};

/** Websites with a bar for the share of time. */
function Sites({ sites, total }) {
  const max = Math.max(1, ...sites.map((s) => s.seconds));
  if (!sites.length) return <p className="text-[15px] text-slate-600 dark:text-slate-300">Nothing opened in the work browser this day.</p>;
  return (
    <div className="overflow-x-auto">
    <table className="w-full text-[14px]">
      <thead><tr className="text-left text-[12px] uppercase tracking-wide text-slate-500"><th className="py-1.5 font-bold">Website</th><th className="py-1.5 font-bold w-[40%] hidden sm:table-cell">Share of time</th><th className="py-1.5 font-bold text-right">Time</th><th className="py-1.5 pl-3 font-bold text-right">Pages</th></tr></thead>
      <tbody>
        {sites.map((s) => (
          <tr key={s.host} className="border-t border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200">
            <td className="py-1.5 pr-2"><span className="flex items-center gap-1.5 font-semibold"><Globe size={14} className="text-slate-400 shrink-0" /><span className="break-all">{s.host}</span></span>{s.title && <span className="block pl-5 text-[12px] text-slate-500 truncate max-w-[320px]">{s.title}</span>}</td>
            <td className="py-1.5 hidden sm:table-cell"><div className="h-2 rounded-full bg-slate-100 dark:bg-white/10"><div className="h-2 rounded-full bg-[#3c267e] dark:bg-brand-300" style={{ width: `${Math.max(2, (s.seconds / max) * 100)}%` }} /></div></td>
            <td className="py-1.5 text-right tabular-nums font-bold whitespace-nowrap">{dur(s.seconds)}{total > 0 && <span className="font-normal text-slate-500"> · {Math.round((s.seconds / total) * 100)}%</span>}</td>
            <td className="py-1.5 pl-3 text-right tabular-nums">{s.visits}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

function Visits({ visits, plain = false }) {
  if (!visits.length) return plain ? <p className={cx(card, 'mt-3 p-6 text-center text-[15px] text-slate-600 dark:text-slate-300')}>No pages opened in the work browser this day.</p> : null;
  return (
    <section className={plain ? 'mt-3' : 'mt-4'}>
      <h2 className="text-[15px] font-black text-slate-900 dark:text-white mb-2">{plain ? 'Pages' : 'Pages opened'} ({visits.length}{visits.length >= 500 ? '+' : ''})</h2>
      <ul className={cx(card, 'divide-y divide-slate-100 dark:divide-slate-800', !plain && 'max-h-[460px] overflow-y-auto')}>
        {visits.map((v) => (
          <li key={v.id} className="px-4 py-2 flex gap-3 text-[14px]">
            <time className="shrink-0 w-[70px] text-slate-500 tabular-nums">{new Date(v.time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
            <span className="min-w-0"><span className="block font-semibold text-slate-900 dark:text-white truncate">{v.title || v.host}</span><span className="block text-[13px] text-slate-500 break-all">{v.url}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "● now · LinkedIn — Jobs · linkedin.com/jobs/…" */
function LiveLine({ live, className = '' }) {
  return (
    <span className={cx('flex items-center gap-2 text-[13.5px] min-w-0', className)}>
      <span className="shrink-0 text-[11px] font-black px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">{live.ago < 45 ? 'now' : `${Math.round(live.ago)}s ago`}</span>
      <Globe size={14} className="text-slate-400 shrink-0" />
      <span className="min-w-0 truncate"><b className="text-slate-900 dark:text-white">{live.title || live.host}</b> <span className="text-slate-500">· {String(live.url || live.host).replace(/^https?:\/\//, '')}</span></span>
    </span>
  );
}

export default function BrowsingReport() {
  const toast = useToast();
  const nav = useNavigate();
  const [mode, setMode] = useState(null);     // 'all' (Admin, HR) or 'mine'
  const [date, setDate] = useState('');
  const [team, setTeam] = useState('');
  const [person, setPerson] = useState(null); // id of the person being looked at (Admin, HR)
  const [data, setData] = useState(null);

  const load = useCallback(async (m = mode, d = date, t = team, p = person) => {
    if (m === 'all') {
      const r = await api('getBrowsingReport', { date: d || undefined, team: t || undefined, user_id: p || undefined });
      if (r?.error !== 'False') { toast.error(r?.message || 'Could not load the report'); return; }
      setData(r.data); setDate(r.data.date);
    } else {
      const r = await api('getMyBrowsing', { date: d || undefined });
      if (r?.error !== 'False') { toast.error(r?.message || 'Could not load'); return; }
      setData(r.data); setDate(r.data.date);
      return r.data;
    }
    return null;
  }, [mode, date, team, person, toast]);

  // Today's everyone view keeps itself current, so "Live now" stays live
  useEffect(() => {
    if (mode !== 'all' || !date || date !== (data?.today || '')) return undefined;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(mode, date, team, person); }, 30000);
    return () => clearInterval(t);
  }, [mode, date, team, person, data?.today, load]);

  useEffect(() => {
    api('getMyBrowsing', {}).then((r) => {
      if (r?.error !== 'False') { setMode('mine'); setData({ sites: [], visits: [], total_seconds: 0, date: '', today: '' }); return; }
      if (r.data.can_see_all) { setMode('all'); setDate(r.data.date); load('all', r.data.date, '', null); }
      else { setMode('mine'); setData(r.data); setDate(r.data.date); }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (d) => { setDate(d); setData(null); load(mode, d, team, person); };
  const today = data?.today || date;
  const all = mode === 'all';
  const plain = !all && !!data?.plain; // HR and staff: just the history

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-[#3c267e] text-white flex items-center justify-center shrink-0"><History size={22} /></span>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">{plain ? 'History' : 'Browsing report'}</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">{all ? 'Who is working in the browser right now, the websites each person opened, and the time on each.' : plain ? 'The pages you opened in the work browser, newest first. While you use the work browser, Admin and Managers can see its screen live and play it back (kept 90 days).' : 'The websites you opened in the work browser, and the time on each.'}</p>
        </div>
        {[1, 3].includes(parseInt(localStorage.getItem('userType') || '0', 10)) && (
          <button type="button" onClick={() => nav('/LiveScreens')} className="h-10 px-4 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"><MonitorPlay size={17} /> Live screens</button>
        )}
      </div>

      <div className={cx(card, 'mt-4 p-3 flex flex-wrap items-center gap-3')}>
        <div className="flex items-center gap-1">
          <button type="button" className={iconBtn} onClick={() => go(shift(date, -1))} disabled={!date} aria-label="Previous day"><ChevronLeft size={18} /></button>
          <input type="date" aria-label="Day" className={input} value={date} max={today} onChange={(e) => e.target.value && go(e.target.value)} />
          <button type="button" className={iconBtn} onClick={() => go(shift(date, 1))} disabled={!date || date >= today} aria-label="Next day"><ChevronRight size={18} /></button>
          {date && date !== today && <Btn className="ml-1" onClick={() => go(today)}>Today</Btn>}
        </div>
        <span className="flex-1" />
        {all && !person && (
          <>
            <label htmlFor="br-team" className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Department</label>
            <select id="br-team" className={input} value={team} onChange={(e) => { setTeam(e.target.value); setData(null); load(mode, date, e.target.value, null); }}>
              <option value="">All departments</option>
              {(data?.teams || []).map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </>
        )}
      </div>

      {!data && <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}

      {/* one person's day (mine, or a person Admin / HR opened) */}
      {data && plain && <Visits visits={data.visits || []} plain />}

      {data && !plain && (!all || person) && (
        <>
          {all && person && (
            <button type="button" onClick={() => { setPerson(null); setData(null); load(mode, date, team, null); }} className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-bold text-[#2563c9] dark:text-[#0891b2] hover:underline cursor-pointer"><ArrowLeft size={16} /> Everyone</button>
          )}
          <section className={cx(card, 'mt-3 p-4')}>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h2 className="text-[18px] font-black text-slate-900 dark:text-white">{data.person ? data.person.name : 'My day'}</h2>
              {data.person?.team_label && <span className="text-[13px] text-slate-500">{data.person.team_label}</span>}
              <span className="ml-auto text-[15px] text-slate-700 dark:text-slate-300">{date ? nice(date) : ''} · <b className="text-slate-900 dark:text-white">{dur(data.total_seconds)}</b> in the browser</span>
            </div>
            {data.live && <LiveLine live={data.live} className="mt-2" />}
            <div className="mt-3"><Sites sites={data.sites || []} total={data.total_seconds} /></div>
          </section>
          {all && person && <ScreenReplay userId={person} date={date} />}
          <Visits visits={data.visits || []} />
        </>
      )}

      {/* everyone (Admin, HR) */}
      {data && all && !person && (
        <>
          {date === today && (
            <section className={cx(card, 'mt-3 p-4')} aria-live="polite">
              <h2 className="flex items-center gap-2 text-[15px] font-black text-slate-900 dark:text-white">
                <span className="relative flex w-2.5 h-2.5"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-75 animate-ping" /><span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-emerald-500" /></span>
                Live now · {data.live_count || 0} {(data.live_count || 0) === 1 ? 'person' : 'people'} working in the browser
                <span className="ml-auto text-[12px] font-normal text-slate-500">updates every 30 seconds</span>
              </h2>
              {(data.people || []).some((p) => p.live) ? (
                <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {data.people.filter((p) => p.live).map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => { setPerson(p.id); setData(null); load(mode, date, team, p.id); }} className="w-full py-2 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg px-1 cursor-pointer">
                        <span className="w-[180px] shrink-0 min-w-0"><span className="block text-[14px] font-black text-slate-900 dark:text-white truncate">{p.name}</span>{p.team_label && <span className="block text-[12px] text-slate-500">{p.team_label}</span>}</span>
                        <LiveLine live={p.live} className="flex-1 min-w-0" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-[14px] text-slate-500">Nobody is using the work browser right now.</p>}
            </section>
          )}
          <div className="mt-3 grid sm:grid-cols-3 gap-3">
            <div className={cx(card, 'p-3')}><p className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Used the browser</p><p className="text-[26px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{data.used} <span className="text-[15px] font-bold text-slate-500">of {data.people.length} people</span></p></div>
            <div className={cx(card, 'p-3')}><p className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Total time</p><p className="text-[26px] font-black text-slate-900 dark:text-white tabular-nums leading-tight">{dur(data.total_seconds)}</p></div>
            <div className={cx(card, 'p-3')}><p className="text-[13px] font-bold text-slate-600 dark:text-slate-300">Most used website</p><p className="text-[20px] font-black text-slate-900 dark:text-white leading-tight break-all">{data.top_sites[0]?.host || '—'}</p>{data.top_sites[0] && <p className="text-[13px] text-slate-500">{dur(data.top_sites[0].seconds)} · {data.top_sites[0].people} {data.top_sites[0].people === 1 ? 'person' : 'people'}</p>}</div>
          </div>

          {data.top_sites.length > 0 && (
            <section className={cx(card, 'mt-3 p-4')}>
              <h2 className="text-[15px] font-black text-slate-900 dark:text-white mb-1">Websites, everyone together</h2>
              <Sites sites={data.top_sites} total={data.total_seconds} />
            </section>
          )}

          <h2 className="mt-5 mb-2 text-[15px] font-black text-slate-900 dark:text-white">People · {date ? nice(date) : ''}</h2>
          <ul className="grid lg:grid-cols-2 gap-3">
            {data.people.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => { setPerson(p.id); setData(null); load(mode, date, team, p.id); }} className={cx(card, 'w-full p-4 text-left hover:border-[#2563c9] cursor-pointer')}>
                  <span className="flex items-baseline gap-2">
                    <span className="text-[16px] font-black text-slate-900 dark:text-white">{p.name}</span>
                    {p.team_label && <span className="text-[13px] text-slate-500">{p.team_label}</span>}
                    {p.live && <span className="text-[11px] font-black px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">● Live</span>}
                    <span className="ml-auto text-[16px] font-black text-slate-900 dark:text-white tabular-nums">{p.total_seconds ? dur(p.total_seconds) : '—'}</span>
                  </span>
                  {p.sites.length ? (
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      {p.sites.map((s) => <span key={s.host} className="text-[13px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200"><b>{s.host}</b> {dur(s.seconds)}</span>)}
                    </span>
                  ) : <span className="mt-1 block text-[14px] text-slate-500">Did not use the work browser this day.</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
