import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MonitorPlay, X, Loader2, Maximize2, EyeOff, Pin, PinOff, Globe, Plus, Trash2, MessageCircle, AppWindow } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, apiBase } from '../Office/officeCommon';
import PageHero from '../../Utils/PageHero';
import appConfig from '../../config/appConfig';
import SocketContext from '../../context/SocketContext';

/**
 * Capture (Admin and Sub Admins; a Sub Admin does not see the main Admin): each person's computer screen, live, while they have the GBT Office desktop app open.
 * When the app is closed nothing is captured. The wall updates about every 1.5 seconds; a screen opened large
 * streams about 2 pictures a second. Pictures arrive over the socket (memory only, nothing is saved); when it is
 * not connected, the page asks for the newest picture instead. The person sees a badge while they are watched.
 * Tiles keep their place: someone who opens the app later is added at the end, so nobody else moves.
 * Pinned people (kept on this computer) stay at the top, in the order they were pinned, even with the app closed.
 */
const headers = () => ({ token: localStorage.getItem('token') || '', id: localStorage.getItem('id') || '', username: localStorage.getItem('username') || '', EntryKey: appConfig.ENTRYKEY, 'Content-Type': 'application/json' });
const fetchFrame = async (userId) => {
  try {
    const r = await fetch(`${apiBase()}/liveFrame`, { method: 'POST', headers: headers(), body: JSON.stringify({ data: { user_id: userId } }) });
    return r.ok && (r.headers.get('content-type') || '').startsWith('image/') ? URL.createObjectURL(await r.blob()) : null;
  } catch { return null; }
};
const PINS_KEY = 'capture_pins';
const readPins = () => { try { const v = JSON.parse(localStorage.getItem(PINS_KEY) || '[]'); return Array.isArray(v) ? v.map(Number) : []; } catch { return []; } };
const ago = (s) => (s == null ? '' : s < 15 ? 'now' : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`);

function Dot({ on }) {
  return on ? (
    <span className="relative flex w-2.5 h-2.5 shrink-0" aria-label="Live"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-75 animate-ping" /><span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-emerald-500" /></span>
  ) : <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0" aria-label="Not live" />;
}

/**
 * Watch websites: when someone being captured opens one of these websites in a browser, a picture of their screen
 * is posted in the chat group "Website alerts" (only the Admin and the Sub Admins are in it).
 */
function WatchSites({ onClose }) {
  const navigate = useNavigate();
  const [w, setW] = useState(null);
  const [site, setSite] = useState('');
  const [appName, setAppName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const load = async (what) => {
    setBusy(true); setMsg('');
    const r = await api(what ? 'saveCaptureWatch' : 'getCaptureWatch', what || {});
    setBusy(false);
    if (r?.error === 'False') { setW(r.data); return true; }
    setMsg(r?.message || 'Could not load');
    return false;
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async (e) => { e.preventDefault(); if (site.trim() && await load({ add: site.trim() })) setSite(''); };
  const addApp = async (name) => { if (name.trim() && await load({ addApp: name.trim() })) setAppName(''); };
  const sites = (w?.sites || []).filter((x) => x.kind !== 'app');
  const apps = (w?.sites || []).filter((x) => x.kind === 'app');
  const row = (x, label, Icon) => (
    <li key={x.id} className="pl-4 pr-2 h-12 flex items-center gap-2">
      <Icon size={15} className="text-slate-400 shrink-0" />
      <span className="text-[14px] font-bold text-slate-900 dark:text-white truncate">{label}</span>
      <button type="button" onClick={() => load({ remove: x.id })} disabled={busy} aria-label={`Stop watching ${label}`}
        className="ml-auto w-9 h-9 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><Trash2 size={15} /></button>
    </li>
  );
  const field = 'h-11 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#15131c] px-3 text-[14px] text-slate-900 dark:text-white';
  return createPortal(
    <div className="fixed inset-0 z-[1000] bg-black/50 flex items-center justify-center p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="ws-title" className="w-full max-w-[560px] max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-xl bg-brand-800 text-white flex items-center justify-center shrink-0"><Globe size={20} /></span>
          <div className="min-w-0">
            <h2 id="ws-title" className="text-[19px] font-black text-slate-900 dark:text-white">Watch websites and apps</h2>
            <p className="text-[13px] text-slate-500">When someone opens one of these on their computer, a picture of their screen goes to the <b>Website alerts</b> group. Only Admin and Sub Admins are in it.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer text-slate-500"><X size={18} /></button>
        </div>

        <h3 className="mt-5 text-[13px] font-black text-slate-500 uppercase tracking-wide">Websites</h3>
        <form onSubmit={add} className="mt-2 flex gap-2">
          <label className="sr-only" htmlFor="ws-site">Website address</label>
          <input id="ws-site" value={site} onChange={(e) => setSite(e.target.value)} placeholder="https://web.whatsapp.com/" className={`${field} flex-1 min-w-0`} autoComplete="off" />
          <button type="submit" disabled={busy || !site.trim()} className="h-11 px-4 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"><Plus size={16} /> Add</button>
        </form>
        {msg && <p role="alert" className="mt-2 text-[13px] font-bold text-rose-700">{msg}</p>}

        {!w ? <p className="mt-5 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p> : (
          <>
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              {!sites.length && <li className="p-4 text-[13px] text-slate-500">No websites yet. Add one above, for example web.whatsapp.com.</li>}
              {sites.map((x) => row(x, `${x.host}${x.path || ''}`, Globe))}
            </ul>

            <h3 className="mt-5 text-[13px] font-black text-slate-500 uppercase tracking-wide">Apps on the computer</h3>
            <form onSubmit={(e) => { e.preventDefault(); addApp(appName); }} className="mt-2 flex gap-2">
              <label className="sr-only" htmlFor="ws-app">App name</label>
              <input id="ws-app" value={appName} onChange={(e) => setAppName(e.target.value)} placeholder="App name, like WhatsApp" className={`${field} flex-1 min-w-0`} autoComplete="off" />
              <button type="submit" disabled={busy || !appName.trim()} className="h-11 px-4 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"><Plus size={16} /> Add</button>
            </form>
            <div className="mt-2 flex flex-wrap gap-2">
              {['WhatsApp', 'Telegram'].filter((n) => !apps.some((x) => x.host === n.toLowerCase())).map((n) => (
                <button key={n} type="button" disabled={busy} onClick={() => addApp(n)} className="h-9 px-3 rounded-full border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center gap-1 cursor-pointer"><Plus size={14} /> {n} app</button>
              ))}
            </div>
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              {!apps.length && <li className="p-4 text-[13px] text-slate-500">No apps yet. A picture is sent when the app comes to the front.</li>}
              {apps.map((x) => row(x, `${x.keyword || x.host} app`, AppWindow))}
            </ul>

            <div className="mt-4">
              <label className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-2 text-[14px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                <input type="checkbox" checked={!!w.on} onChange={(e) => load({ on: e.target.checked })} className="w-4 h-4" /> {w.on ? 'Sending pictures: on' : 'Sending pictures: off'}
              </label>
            </div>

            <p className="mt-2 text-[12px] text-slate-500">Turn sending off to pause all pictures without deleting the list. A picture is sent each time someone opens a watched website or app.</p>

            {w.group && (
              <button type="button" onClick={() => navigate('/GBTConnect', { state: { openChat: w.group } })}
                className="mt-4 w-full h-11 rounded-xl border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 inline-flex items-center justify-center gap-2 cursor-pointer"><MessageCircle size={16} /> Open the Website alerts group</button>
            )}

            {!!w.recent?.length && (
              <div className="mt-5">
                <h3 className="text-[13px] font-black text-slate-500 uppercase tracking-wide">Latest pictures sent</h3>
                <ul className="mt-2 space-y-1">
                  {w.recent.map((h) => (
                    <li key={h.id} className="text-[13px] text-slate-700 dark:text-slate-200 flex gap-2">
                      <span className="font-bold truncate">{h.name || h.username}</span>
                      <span className="text-slate-500 truncate">{h.kind === 'app' ? `${h.app || h.host} app` : h.host}</span>
                      <span className="ml-auto text-slate-400 whitespace-nowrap">{new Date(h.date_created).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-4 text-[12px] text-slate-500">Works in the GBT Office desktop app. Apps are noticed on Mac and Windows when they come to the front. For websites on a Mac, the person is asked once to let GBT Office read the browser (Chrome, Safari, Edge, Brave or Arc); on Windows the browser window's name is used.</p>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

export default function Capture() {
  const socket = useContext(SocketContext);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [images, setImages] = useState({});   // user id → object URL of the newest picture
  const [big, setBig] = useState(null);       // user id shown large
  const [onlyLive, setOnlyLive] = useState(true);
  const [watchOpen, setWatchOpen] = useState(false);
  const [pins, setPins] = useState(readPins);   // user ids kept at the top, in pin order
  const place = useRef(new Map());              // user id → the place the tile first got, so tiles never jump around
  const togglePin = (id) => setPins((cur) => {
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    localStorage.setItem(PINS_KEY, JSON.stringify(next));
    return next;
  });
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
    if (r?.error !== 'False') { setError(r?.message || 'Could not load the live capture'); return; }
    setError('');
    // first load: by name; anyone new later goes after everyone already on the wall
    const fresh = (r.data.people || []).filter((p) => !place.current.has(p.id));
    if (fresh.length) {
      if (!place.current.size) fresh.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      fresh.forEach((p) => place.current.set(p.id, place.current.size));
    }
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
  const isLive = (p) => !!(p.live || (stream[p.id] && Date.now() - stream[p.id].at < 20000));
  const pinAt = (p) => { const i = pins.indexOf(p.id); return i < 0 ? Infinity : i; };
  const people = (data?.people || []).filter((p) => !onlyLive || isLive(p) || images[p.id] || pins.includes(p.id))
    .sort((a, b) => (pinAt(a) - pinAt(b)) || ((place.current.get(a.id) ?? 1e9) - (place.current.get(b.id) ?? 1e9)));
  const bigPerson = big && (data?.people || []).find((p) => p.id === big);

  return (
    <div className="w-full space-y-0">
      <PageHero icon={MonitorPlay} eyebrow="Team" title="Capture"
        text="Everyone's screen, live, while they have the GBT Office desktop app open. Closing the app stops it."
        actions={(
          <>
            <span className="h-11 px-4 rounded-xl bg-white/10 text-white text-[14px] font-bold inline-flex items-center gap-2"><Dot on /> {data ? `${data.live_count} live` : '…'}</span>
            <label className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={onlyLive} onChange={(e) => setOnlyLive(e.target.checked)} className="w-4 h-4 accent-white" /> Only people with the app open
            </label>
            <button type="button" onClick={() => setWatchOpen(true)} className="h-11 px-4 rounded-xl bg-white text-brand-900 hover:bg-white/90 text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"><Globe size={16} /> Watch websites & apps</button>
          </>
        )} />

      {error && <p role="alert" className="mt-4 text-[14px] font-bold text-rose-700">{error}</p>}
      {!data && !error && <p className="mt-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>}

      {data && !people.length && (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-10 text-center text-slate-500">
          <EyeOff className="mx-auto mb-2" />
          <p className="text-[15px] font-bold">Nobody has the desktop app open right now.</p>
          <p className="text-[13px]">Screens appear here a few seconds after someone opens GBT Office on their computer.</p>
        </div>
      )}

      <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
        {people.map((p) => (
          <li key={p.id} className={`group rounded-xl border bg-white dark:bg-[#1e1c26] overflow-hidden hover:shadow-md ${pins.includes(p.id) ? 'border-[#2563c9] ring-1 ring-[#2563c9]/40' : 'border-slate-200 dark:border-slate-700 hover:border-[#2563c9]'}`}>
            <div className="pl-3 pr-1.5 h-10 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800">
              <Dot on={isLive(p)} />
              <span className="text-[14px] font-black text-slate-900 dark:text-white truncate">{p.name}</span>
              {p.team_label && <span className="text-[12px] text-slate-500 truncate">{p.team_label}</span>}
              <span className="ml-auto text-[11.5px] text-slate-500 whitespace-nowrap">{images[p.id] ? ago(ageOf(p)) : isLive(p) ? 'waiting for screen…' : 'app closed'}</span>
              <button type="button" onClick={() => togglePin(p.id)} aria-pressed={pins.includes(p.id)}
                aria-label={pins.includes(p.id) ? `Unpin ${p.name}` : `Pin ${p.name} to the top`} title={pins.includes(p.id) ? 'Unpin' : 'Pin to the top'}
                className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 cursor-pointer ${pins.includes(p.id) ? 'text-[#2563c9] bg-[#2563c9]/10 hover:bg-[#2563c9]/20' : 'text-slate-400 hover:text-[#2563c9] hover:bg-slate-100 dark:hover:bg-white/10'}`}>
                {pins.includes(p.id) ? <PinOff size={14} /> : <Pin size={14} />}
              </button>
            </div>
            <button type="button" onClick={() => images[p.id] && setBig(p.id)} disabled={!images[p.id]} aria-label={`Open ${p.name}'s screen large`}
              className="relative block w-full aspect-video bg-slate-100 dark:bg-black/40 cursor-pointer disabled:cursor-default">
              {images[p.id] ? (
                <>
                  <img src={images[p.id]} alt={`${p.name}'s screen`} className={`absolute inset-0 w-full h-full object-cover object-top ${isLive(p) ? '' : 'grayscale opacity-60'}`} />
                  <span className="absolute right-2 bottom-2 w-7 h-7 rounded-md bg-black/50 text-white items-center justify-center hidden group-hover:flex"><Maximize2 size={14} /></span>
                </>
              ) : (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-400 text-[13px]">
                  {isLive(p) ? <Loader2 size={18} className="animate-spin" /> : <EyeOff size={18} />}
                  {isLive(p) ? 'The screen appears in a few seconds' : 'GBT Office is closed'}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {watchOpen && <WatchSites onClose={() => setWatchOpen(false)} />}

      {bigPerson && images[bigPerson.id] && createPortal(
        <div className="fixed inset-0 z-[1000] bg-black/80 flex flex-col p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && setBig(null)}>
          <div className="flex items-center gap-3 text-white mb-2">
            <Dot on={isLive(bigPerson)} />
            <span className="text-[17px] font-black">{bigPerson.name}</span>
            {bigPerson.team_label && <span className="text-[13px] text-white/70">{bigPerson.team_label}</span>}
                        {ageOf(bigPerson) != null && ageOf(bigPerson) < 5
              ? <span className="ml-auto text-[12px] font-black px-2 py-0.5 rounded-full bg-red-600 text-white whitespace-nowrap">● LIVE</span>
              : <span className="ml-auto text-[13px] text-white/70 whitespace-nowrap">{ago(ageOf(bigPerson))}</span>}
            <button type="button" onClick={() => setBig(null)} aria-label="Close" className="w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"><X size={18} /></button>
          </div>
          <div className="flex-1 min-h-0 flex items-center justify-center" onMouseDown={(e) => e.target === e.currentTarget && setBig(null)}>
            <img src={images[bigPerson.id]} alt={`${bigPerson.name}'s screen, large`} className="max-w-full max-h-full rounded-lg bg-white shadow-2xl" />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

