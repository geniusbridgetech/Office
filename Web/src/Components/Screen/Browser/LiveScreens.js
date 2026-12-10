import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { MonitorPlay, X, Globe, Loader2, History, Maximize2, EyeOff } from 'lucide-react';
import { api, apiBase } from '../Office/officeCommon';
import appConfig from '../../config/appConfig';
import SocketContext from '../../context/SocketContext';

/**
 * Live screens (Admin and Managers): what each person has open in the work browser, in real time.
 * The wall updates about every 1.5 seconds; a screen opened large streams about 3 pictures a second.
 * Pictures arrive over the socket; when it is not connected, the page asks for the newest picture instead.
 * Saved screens (about every 10 seconds, kept 90 days) are played back in the Browsing report.
 */
const headers = () => ({ token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' });
const fetchFrame = async (userId) => {
  try {
    const r = await fetch(`${apiBase()}/liveFrame`, { method: 'POST', headers: headers(), body: JSON.stringify({ data: { user_id: userId } }) });
    return r.ok && (r.headers.get('content-type') || '').startsWith('image/') ? URL.createObjectURL(await r.blob()) : null;
  } catch { return null; }
};
const ago = (s) => (s == null ? '' : s < 15 ? 'now' : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`);

function Dot({ on }) {
  return on ? (
    <span className="relative flex w-2.5 h-2.5 shrink-0" aria-label="Live"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-75 animate-ping" /><span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-emerald-500" /></span>
  ) : <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0" aria-label="Not live" />;
}

export default function LiveScreens() {
  const nav = useNavigate();
  const socket = useContext(SocketContext);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [images, setImages] = useState({});   // user id → object URL of the newest picture
  const [big, setBig] = useState(null);       // user id shown large
  const [onlyLive, setOnlyLive] = useState(true);
  const seen = useRef({});                    // user id → frame_at already fetched
  const imagesRef = useRef({}); imagesRef.current = images;
  const [stream, setStream] = useState({});  // user id → { at, url, title, host } of the newest real-time picture
  const [, setNow] = useState(0);             // re-draws the "now / 3s ago" labels
  const bigRef = useRef(null); bigRef.current = big;
  const setImage = (id, url) => setImages((m) => { if (m[id]) URL.revokeObjectURL(m[id]); return { ...m, [id]: url }; });

  // Real time: tell the server what is being watched (the wall, or one person large), again every 10 seconds,
  // and show each picture as it arrives
  useEffect(() => {
    if (!socket) return undefined;
    const watch = () => socket.emit('live_watch', bigRef.current ? { user_id: bigRef.current } : {});
    const onFrame = (f) => {
      if (!f?.user_id || !f.image) return;
      const url = URL.createObjectURL(new Blob([f.image], { type: 'image/jpeg' }));
      seen.current[f.user_id] = f.at;
      setImage(f.user_id, url);
      setStream((m) => ({ ...m, [f.user_id]: { at: Date.now(), url: f.url, title: f.title, host: f.host } }));
    };
    watch();
    socket.on('live_frame', onFrame);
    socket.on('connect', watch);
    const t = setInterval(watch, 10000);
    return () => { clearInterval(t); socket.off('live_frame', onFrame); socket.off('connect', watch); socket.emit('live_unwatch'); };
  }, [socket]);
  useEffect(() => { if (socket) socket.emit('live_watch', big ? { user_id: big } : {}); }, [socket, big]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const load = useCallback(async () => {
    const r = await api('getLiveScreens', {});
    if (r?.error !== 'False') { setError(r?.message || 'Could not load the live screens'); return; }
    setError('');
    setData(r.data);
    // pictures the socket has not brought yet (first load, or no socket connection)
    const changed = (r.data.people || []).filter((p) => p.frame_at && (seen.current[p.id] || 0) < p.frame_at);
    await Promise.all(changed.map(async (p) => {
      const url = await fetchFrame(p.id);
      if (!url) return;
      seen.current[p.id] = p.frame_at;
      setImage(p.id, url);
    }));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, socket?.connected ? 10000 : 3000);
    return () => { clearInterval(t); Object.values(imagesRef.current).forEach((u) => URL.revokeObjectURL(u)); };
  }, [load, socket]);
  useEffect(() => {
    if (!big) return undefined;
    const k = (e) => e.key === 'Escape' && setBig(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [big]);

  // the newest real-time picture's page and age win over the list's (which is up to 10 seconds old)
  const ageOf = (p) => (stream[p.id] ? Math.max(0, Math.round((Date.now() - stream[p.id].at) / 1000)) : p.frame_age);
  const pageOf = (p) => (stream[p.id] ? { title: stream[p.id].title, url: stream[p.id].url, host: stream[p.id].host } : p.page);
  const isLive = (p) => p.live || (stream[p.id] && Date.now() - stream[p.id].at < 20000);
  const people = (data?.people || []).filter((p) => !onlyLive || isLive(p) || images[p.id]);
  const bigPerson = big && (data?.people || []).find((p) => p.id === big);

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-brand-800 text-white flex items-center justify-center shrink-0"><MonitorPlay size={22} /></span>
        <div className="flex-1 min-w-[220px]">
          <h1 className="text-[26px] leading-tight font-black text-slate-900 dark:text-white">Live screens</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">What each person has open in the work browser, in real time. Open a screen to watch it live. Past screens: Browsing report → a person → Screen replay.</p>
        </div>
        <span className="text-[14px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2"><Dot on /> {data ? `${data.live_count} live` : '…'}</span>
        <label className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer select-none">
          <input type="checkbox" checked={onlyLive} onChange={(e) => setOnlyLive(e.target.checked)} className="w-4 h-4 accent-brand-800" /> Only people in the browser
        </label>
        <button type="button" onClick={() => nav('/BrowsingReport')} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><History size={15} /> Browsing report</button>
      </div>

      {error && <p role="alert" className="mt-4 text-[14px] font-bold text-rose-700">{error}</p>}
      {!data && !error && <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}

      {data && !people.length && (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-10 text-center text-slate-500">
          <EyeOff className="mx-auto mb-2" />
          <p className="text-[15px] font-bold">Nobody is using the work browser right now.</p>
          <p className="text-[13px]">Screens appear here as soon as someone opens a page in the desktop app's Browser.</p>
        </div>
      )}

      <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
        {people.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => images[p.id] && setBig(p.id)} disabled={!images[p.id]}
              className="group w-full text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] overflow-hidden hover:border-[#2563c9] hover:shadow-md cursor-pointer disabled:cursor-default">
              <div className="px-3 h-10 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800">
                <Dot on={isLive(p)} />
                <span className="text-[14px] font-black text-slate-900 dark:text-white truncate">{p.name}</span>
                {p.team_label && <span className="text-[12px] text-slate-500 truncate">{p.team_label}</span>}
                <span className="ml-auto text-[11.5px] text-slate-500 whitespace-nowrap">{images[p.id] ? ago(ageOf(p)) : isLive(p) ? 'waiting for screen…' : 'not in the browser'}</span>
              </div>
              <div className="relative aspect-video bg-slate-100 dark:bg-black/40">
                {images[p.id] ? (
                  <>
                    <img src={images[p.id]} alt={`${p.name}'s browser`} className={`absolute inset-0 w-full h-full object-cover object-top ${isLive(p) ? '' : 'grayscale opacity-60'}`} />
                    <span className="absolute right-2 bottom-2 w-7 h-7 rounded-md bg-black/50 text-white items-center justify-center hidden group-hover:flex"><Maximize2 size={14} /></span>
                  </>
                ) : (
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-400 text-[13px]">
                    {isLive(p) ? <Loader2 size={18} className="animate-spin" /> : <EyeOff size={18} />}
                    {isLive(p) ? 'The screen appears in a few seconds' : 'Not using the work browser'}
                  </span>
                )}
              </div>
              <div className="px-3 py-2 min-h-[44px]">
                {pageOf(p) ? (
                  <p className="text-[12.5px] leading-snug min-w-0">
                    <span className="block font-bold text-slate-800 dark:text-slate-100 truncate">{pageOf(p).title || pageOf(p).host}</span>
                    <span className="flex items-center gap-1 text-slate-500 truncate"><Globe size={11} className="shrink-0" /> {String(pageOf(p).url || pageOf(p).host).replace(/^https?:\/\//, '')}</span>
                  </p>
                ) : <p className="text-[12.5px] text-slate-400">—</p>}
              </div>
            </button>
          </li>
        ))}
      </ul>

      {bigPerson && images[bigPerson.id] && createPortal(
        <div className="fixed inset-0 z-[1000] bg-black/80 flex flex-col p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && setBig(null)}>
          <div className="flex items-center gap-3 text-white mb-2">
            <Dot on={isLive(bigPerson)} />
            <span className="text-[17px] font-black">{bigPerson.name}</span>
            {bigPerson.team_label && <span className="text-[13px] text-white/70">{bigPerson.team_label}</span>}
            <span className="text-[13px] text-white/70 truncate min-w-0">{pageOf(bigPerson) ? `· ${pageOf(bigPerson).title || pageOf(bigPerson).host}` : ''}</span>
            {ageOf(bigPerson) != null && ageOf(bigPerson) < 5
              ? <span className="ml-auto text-[12px] font-black px-2 py-0.5 rounded-full bg-red-600 text-white whitespace-nowrap">● LIVE</span>
              : <span className="ml-auto text-[13px] text-white/70 whitespace-nowrap">{ago(ageOf(bigPerson))}</span>}
            <button type="button" onClick={() => setBig(null)} aria-label="Close" className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"><X size={18} /></button>
          </div>
          <div className="flex-1 min-h-0 flex items-center justify-center" onMouseDown={(e) => e.target === e.currentTarget && setBig(null)}>
            <img src={images[bigPerson.id]} alt={`${bigPerson.name}'s browser, large`} className="max-w-full max-h-full rounded-lg bg-white shadow-2xl" />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
