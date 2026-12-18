import React, { useEffect, useState } from 'react';
import { ChefHat, CookingPot, BellRing, Check, Clock3, Maximize2, MonitorPlay, X, Minimize2 } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { mainBtn, quietBtn, iconBtn, Empty } from '../ui';
import { KITCHEN, pill, ago, orderPlace, stationOf } from './common';

const ORDER = ['new', 'cooking', 'ready', 'served'];
const NEXT = { new: ['cooking', 'Start cooking', CookingPot], cooking: ['ready', 'Ready', BellRing], ready: ['served', 'Served', Check] };
const STATION_KEY = 'rest.station';

/** Running orders and pick-ups paid first that the kitchen has not finished. */
const kitchenOrders = (data) => [...data.orders, ...(data.cooking || [])];

/**
 * Kitchen display: one ticket per KOT that still has dishes to serve, oldest first.
 * Tap a dish to move it on, or move the whole ticket at once. A ticket waiting over 15 minutes turns red.
 * With kitchen stations, each station picks its own (remembered on this device); dishes with no station show everywhere.
 * `big` is the full-screen kitchen display (KDS) for a screen on the kitchen wall.
 */
export default function Kitchen({ data, call, big = false, onDisplay }) {
  const { tables, stations = [], categories = [] } = data;
  const [station, setStationRaw] = useState(() => Number(localStorage.getItem(STATION_KEY) || 0));
  const setStation = (id) => { setStationRaw(id); try { localStorage.setItem(STATION_KEY, String(id)); } catch { /* storage blocked */ } };
  const here = stations.some((s) => s.id === station) ? station : 0;
  const mine = (i) => !here || !stationOf(i, categories) || stationOf(i, categories) === here;
  const tickets = kitchenOrders(data).flatMap((o) => o.kots.map((k) => ({ ...k, order: o, items: o.items.filter((i) => i.kot_id === k.id && mine(i)) })))
    .filter((t) => t.items.some((i) => i.kitchen_status !== 'served'))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id);

  /** Moves this station's dishes on one ticket along together (other stations' dishes on it stay as they are). */
  const moveAll = async (t, to) => {
    let last = null;
    for (const i of t.items.filter((x) => ORDER.indexOf(x.kitchen_status) < ORDER.indexOf(to))) last = await call('setRestaurantItemStatus', { id: i.id, status: to }, { quiet: true, noReload: true });
    if (last) last.reload();
  };

  const bar = (
    <div className="flex flex-wrap items-center gap-2">
      {stations.length > 0 && (
        <div role="tablist" aria-label="Kitchen station" className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/10">
          {[{ id: 0, name: 'All stations' }, ...stations].map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={here === s.id} onClick={() => setStation(s.id)}
              className={`h-8 px-3 rounded-lg text-[13px] font-bold cursor-pointer ${here === s.id ? 'bg-white dark:bg-[#2a2733] text-brand-800 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>{s.name}</button>
          ))}
        </div>
      )}
      {!big && onDisplay && <span className="ml-auto inline-flex gap-2">
        <button type="button" className={quietBtn} onClick={() => onDisplay('kitchen')} title="A full-screen kitchen display for a screen in the kitchen"><Maximize2 size={14} /> Kitchen screen</button>
        <button type="button" className={quietBtn} onClick={() => onDisplay('tokens')} title="Token numbers for guests waiting to pick up: Preparing and Ready"><MonitorPlay size={14} /> Token screen</button>
      </span>}
    </div>
  );

  return (
    <div className="space-y-3">
      {bar}
      {!tickets.length ? <Empty icon={ChefHat} title="The kitchen is clear" text="Every KOT sent from the floor shows here until its dishes are served." /> : (
        <div className={`grid gap-3 items-start ${big ? 'grid-cols-[repeat(auto-fill,minmax(300px,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(250px,1fr))]'}`}>
          {tickets.map((t) => {
            const low = t.items.filter((i) => i.kitchen_status !== 'served').reduce((m, i) => Math.min(m, ORDER.indexOf(i.kitchen_status)), 3);
            const [to, text, Icon] = NEXT[ORDER[low]];
            const late = (Date.now() - new Date(String(t.created_at).replace(' ', 'T')).getTime()) > 15 * 60000 && low < 2;
            return (
              <article key={t.id} aria-label={`KOT ${t.id}`} className={`${softCard} overflow-hidden ${late ? 'ring-2 ring-rose-400' : ''}`}>
                <header className={`px-4 py-2.5 flex items-center gap-2 ${late ? 'bg-rose-50 dark:bg-rose-950/30' : 'bg-slate-50 dark:bg-white/5'}`}>
                  <div className="min-w-0"><p className={`${big ? 'text-[19px]' : 'text-[15px]'} font-black truncate`}>{orderPlace(t.order, tables)}</p>
                    <p className="text-[12px] text-slate-500">KOT #{t.id}{t.order.waiter ? ` · ${t.order.waiter}` : ''}{t.order.status !== 'open' ? ' · Paid' : ''}{t.order.source === 'qr' ? ' · QR' : ''}</p></div>
                  <span className={`ml-auto text-[12px] font-bold inline-flex items-center gap-1 ${late ? 'text-rose-600' : 'text-slate-500'}`}><Clock3 size={13} aria-hidden="true" /> {ago(t.created_at)}</span>
                </header>
                <ul className="px-4 py-2 divide-y divide-slate-100 dark:divide-white/10">
                  {t.items.map((i) => {
                    const nx = NEXT[i.kitchen_status];
                    return (
                      <li key={i.id}>
                        <button type="button" disabled={!nx} onClick={() => call('setRestaurantItemStatus', { id: i.id, status: nx[0] }, { quiet: true })}
                          className="w-full py-2 flex items-start gap-2 text-left cursor-pointer disabled:cursor-default" title={nx ? `Mark ${nx[1].toLowerCase()}` : ''}>
                          <span className={`flex-1 ${big ? 'text-[18px]' : 'text-[15px]'} font-bold ${i.kitchen_status === 'served' ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>{i.qty} × {i.name}
                            {i.includes && <span className="block text-[12px] font-normal text-slate-500">{i.includes}</span>}
                            {i.note && <span className="block text-[12px] font-normal text-amber-700 dark:text-amber-300">› {i.note}</span>}</span>
                          <span className={`${pill} ${KITCHEN[i.kitchen_status][1]}`}>{KITCHEN[i.kitchen_status][0]}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {t.note && <p className="px-4 pb-2 text-[13px] font-bold text-amber-700 dark:text-amber-300">Note: {t.note}</p>}
                <div className="px-4 pb-4"><button type="button" className={`w-full ${mainBtn}`} onClick={() => moveAll(t, to)}><Icon size={16} /> {text} — all</button></div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Covers the whole app (and the whole screen, if the browser allows) for a wall screen; Esc or ✕ goes back. */
export function Display({ title, onClose, children }) {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !document.fullscreenElement) onClose(); };
    const fs = () => setFull(!!document.fullscreenElement);
    document.addEventListener('keydown', esc);
    document.addEventListener('fullscreenchange', fs);
    return () => { document.removeEventListener('keydown', esc); document.removeEventListener('fullscreenchange', fs); };
  }, [onClose]);
  const toggle = () => Promise.resolve(document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()).catch(() => {});
  return (
    <div className="fixed inset-0 z-[150] bg-slate-100 dark:bg-[#15131c] text-slate-900 dark:text-white overflow-y-auto p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex items-center gap-2 mb-3">
        <h1 className="text-[20px] font-black">{title}</h1>
        <span className="text-[13px] text-slate-500">{new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
        <button type="button" className={`ml-auto ${quietBtn}`} onClick={toggle}>{full ? <><Minimize2 size={14} /> Exit full screen</> : <><Maximize2 size={14} /> Full screen</>}</button>
        <button type="button" className={iconBtn} onClick={() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); onClose(); }} aria-label="Close"><X size={18} /></button>
      </div>
      {children}
    </div>
  );
}

/**
 * Token screen for guests waiting to pick up: token numbers under Preparing and Ready.
 * A token leaves the screen once all its dishes are served (handed over).
 */
export function Tokens({ data }) {
  const list = kitchenOrders(data).filter((o) => o.type !== 'dine_in' && o.token && o.items.length && !o.items.every((i) => i.kitchen_status === 'served'));
  const ready = list.filter((o) => o.items.every((i) => ['ready', 'served'].includes(i.kitchen_status)));
  const preparing = list.filter((o) => !ready.includes(o));
  const col = (title, rows, tone) => (
    <section aria-label={title} className={`${softCard} p-5 min-h-[60vh]`}>
      <h2 className={`text-[28px] font-black mb-4 ${tone}`}>{title}</h2>
      {!rows.length ? <p className="text-[18px] text-slate-400">—</p> : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3">
          {rows.map((o) => (
            <li key={o.id} className={`rounded-2xl text-center py-4 ${title === 'Ready' ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-white/10'}`}>
              <span className="block text-[48px] font-black leading-none">{o.token}</span>
              {o.customer_name && <span className="block mt-1 text-[14px] font-bold truncate px-2">{o.customer_name}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {col('Preparing', preparing, 'text-amber-600')}
      {col('Ready', ready, 'text-emerald-600')}
    </div>
  );
}
