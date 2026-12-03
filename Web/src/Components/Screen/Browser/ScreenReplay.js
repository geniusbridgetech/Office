import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Loader2, Film, Globe } from 'lucide-react';
import { api, apiBase, cx } from '../Office/officeCommon';
import appConfig from '../../config/appConfig';

/**
 * Screen replay (Admin and Managers): a person's work browser screen for a day, played back from the pictures the
 * desktop app saved about every 10 seconds while they used it. A slider moves through the day; Play steps through
 * the pictures (1 picture = about 10 seconds of the day). Pictures are kept 90 days.
 */
const headers = () => ({ token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' });
const SPEEDS = [{ label: '1×', ms: 1000 }, { label: '4×', ms: 250 }, { label: '10×', ms: 100 }];
const timeOf = (at) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });

export default function ScreenReplay({ userId, date }) {
  const [shots, setShots] = useState(null);
  const [error, setError] = useState('');
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [src, setSrc] = useState('');
  const cache = useRef(new Map()); // shot id → object URL (or a promise while loading)

  useEffect(() => {
    let gone = false;
    setShots(null); setError(''); setI(0); setPlaying(false); setSrc('');
    cache.current.forEach((u) => typeof u === 'string' && URL.revokeObjectURL(u));
    cache.current = new Map();
    api('getScreenShots', { user_id: userId, date }).then((r) => {
      if (gone) return;
      if (r?.error !== 'False') { setError(r?.message || 'Could not load the screen replay'); setShots([]); return; }
      setShots(r.data.shots || []);
      setI(Math.max(0, (r.data.shots || []).length - 1)); // the newest first, like a live view
    });
    return () => { gone = true; };
  }, [userId, date]);
  useEffect(() => () => cache.current.forEach((u) => typeof u === 'string' && URL.revokeObjectURL(u)), []);

  const load = (shot) => {
    if (!shot) return Promise.resolve('');
    const have = cache.current.get(shot.id);
    if (have) return Promise.resolve(have);
    const p = fetch(`${apiBase()}/screenShot`, { method: 'POST', headers: headers(), body: JSON.stringify({ data: { id: shot.id } }) })
      .then(async (r) => (r.ok && (r.headers.get('content-type') || '').startsWith('image/') ? URL.createObjectURL(await r.blob()) : ''))
      .catch(() => '')
      .then((u) => { if (u) cache.current.set(shot.id, u); else cache.current.delete(shot.id); return u; });
    cache.current.set(shot.id, p);
    return p;
  };

  // show the picture at the slider, and fetch the next few ahead
  useEffect(() => {
    if (!shots?.length) return undefined;
    let gone = false;
    load(shots[i]).then((u) => { if (!gone && u) setSrc(u); });
    for (let k = 1; k <= 6; k += 1) if (shots[i + k]) load(shots[i + k]);
    return () => { gone = true; };
  }, [shots, i]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing || !shots?.length) return undefined;
    const t = setTimeout(() => {
      if (i >= shots.length - 1) setPlaying(false);
      else setI(i + 1);
    }, SPEEDS[speed].ms);
    return () => clearTimeout(t);
  }, [playing, i, speed, shots]);

  const shot = shots?.[i];
  const btn = 'w-9 h-9 rounded-lg inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-35 disabled:cursor-default';

  return (
    <section className="mt-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-4">
      <h2 className="flex items-center gap-2 text-[15px] font-black text-slate-900 dark:text-white"><Film size={17} /> Screen replay
        <span className="ml-auto text-[12px] font-normal text-slate-500">a picture about every 10 seconds · kept 90 days</span>
      </h2>
      {!shots && <p className="mt-3 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      {error && <p role="alert" className="mt-3 text-[14px] font-bold text-rose-700">{error}</p>}
      {shots && !shots.length && !error && <p className="mt-2 text-[14px] text-slate-500">No saved screens this day.</p>}
      {shot && (
        <>
          <div className="mt-3 relative aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-slate-700">
            {src ? <img src={src} alt={`Screen at ${timeOf(shot.at)}`} className="absolute inset-0 w-full h-full object-contain" />
              : <span className="absolute inset-0 flex items-center justify-center text-slate-400"><Loader2 size={20} className="animate-spin" /></span>}
            <span className="absolute left-2 top-2 text-[12px] font-bold px-2 py-0.5 rounded-md bg-black/60 text-white tabular-nums">{timeOf(shot.at)}</span>
          </div>
          <p className="mt-2 text-[13px] min-w-0 flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Globe size={13} className="shrink-0 text-slate-400" />
            <b className="truncate text-slate-900 dark:text-white">{shot.title || shot.host}</b>
            <span className="truncate text-slate-500">{String(shot.url || shot.host).replace(/^https?:\/\//, '')}</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className={btn} onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} aria-label="Previous picture"><SkipBack size={17} /></button>
            <button type="button" onClick={() => { if (!playing && i >= shots.length - 1) setI(0); setPlaying(!playing); }}
              className="h-9 px-4 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer">
              {playing ? <><Pause size={16} /> Pause</> : <><Play size={16} /> Play</>}
            </button>
            <button type="button" className={btn} onClick={() => setI(Math.min(shots.length - 1, i + 1))} disabled={i >= shots.length - 1} aria-label="Next picture"><SkipForward size={17} /></button>
            <div role="radiogroup" aria-label="Speed" className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden">
              {SPEEDS.map((s, k) => (
                <button key={s.label} type="button" role="radio" aria-checked={speed === k} onClick={() => setSpeed(k)}
                  className={cx('h-9 px-3 text-[13px] font-bold cursor-pointer', speed === k ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5')}>{s.label}</button>
              ))}
            </div>
            <span className="ml-auto text-[13px] text-slate-500 tabular-nums">{i + 1} / {shots.length}</span>
          </div>
          <input type="range" min={0} max={shots.length - 1} value={i} onChange={(e) => { setPlaying(false); setI(Number(e.target.value)); }}
            aria-label="Time of day" aria-valuetext={timeOf(shot.at)} className="mt-2 w-full accent-[#3c267e] cursor-pointer" />
          <div className="flex justify-between text-[12px] text-slate-500 tabular-nums"><span>{timeOf(shots[0].at)}</span><span>{timeOf(shots[shots.length - 1].at)}</span></div>
        </>
      )}
    </section>
  );
}
