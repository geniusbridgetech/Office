import React from 'react';
import { ChefHat, CookingPot, BellRing, Check, Clock3 } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { mainBtn, Empty } from '../ui';
import { KITCHEN, pill, ago, orderPlace } from './common';

const ORDER = ['new', 'cooking', 'ready', 'served'];
const NEXT = { new: ['cooking', 'Start cooking', CookingPot], cooking: ['ready', 'Ready', BellRing], ready: ['served', 'Served', Check] };

/**
 * Kitchen display: one ticket per KOT that still has dishes to serve, oldest first.
 * Tap a dish to move it on, or move the whole ticket at once. A ticket waiting over 15 minutes turns red.
 */
export default function Kitchen({ data, call }) {
  const { orders, tables } = data;
  const tickets = orders.flatMap((o) => o.kots.map((k) => ({ ...k, order: o, items: o.items.filter((i) => i.kot_id === k.id) })))
    .filter((t) => t.items.some((i) => i.kitchen_status !== 'served'))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id);
  if (!tickets.length) return <Empty icon={ChefHat} title="The kitchen is clear" text="Every KOT sent from the floor shows here until its dishes are served." />;

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3 items-start">
      {tickets.map((t) => {
        const low = t.items.filter((i) => i.kitchen_status !== 'served').reduce((m, i) => Math.min(m, ORDER.indexOf(i.kitchen_status)), 3);
        const [to, text, Icon] = NEXT[ORDER[low]];
        const late = (Date.now() - new Date(String(t.created_at).replace(' ', 'T')).getTime()) > 15 * 60000 && low < 2;
        return (
          <article key={t.id} aria-label={`KOT ${t.id}`} className={`${softCard} overflow-hidden ${late ? 'ring-2 ring-rose-400' : ''}`}>
            <header className={`px-4 py-2.5 flex items-center gap-2 ${late ? 'bg-rose-50 dark:bg-rose-950/30' : 'bg-slate-50 dark:bg-white/5'}`}>
              <div className="min-w-0"><p className="text-[15px] font-black truncate">{orderPlace(t.order, tables)}</p>
                <p className="text-[12px] text-slate-500">KOT #{t.id}{t.order.waiter ? ` · ${t.order.waiter}` : ''}</p></div>
              <span className={`ml-auto text-[12px] font-bold inline-flex items-center gap-1 ${late ? 'text-rose-600' : 'text-slate-500'}`}><Clock3 size={13} aria-hidden="true" /> {ago(t.created_at)}</span>
            </header>
            <ul className="px-4 py-2 divide-y divide-slate-100 dark:divide-white/10">
              {t.items.map((i) => {
                const nx = NEXT[i.kitchen_status];
                return (
                  <li key={i.id}>
                    <button type="button" disabled={!nx} onClick={() => call('setRestaurantItemStatus', { id: i.id, status: nx[0] }, { quiet: true })}
                      className="w-full py-2 flex items-start gap-2 text-left cursor-pointer disabled:cursor-default" title={nx ? `Mark ${nx[1].toLowerCase()}` : ''}>
                      <span className={`flex-1 text-[15px] font-bold ${i.kitchen_status === 'served' ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>{i.qty} × {i.name}
                        {i.note && <span className="block text-[12px] font-normal text-amber-700 dark:text-amber-300">› {i.note}</span>}</span>
                      <span className={`${pill} ${KITCHEN[i.kitchen_status][1]}`}>{KITCHEN[i.kitchen_status][0]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {t.note && <p className="px-4 pb-2 text-[13px] font-bold text-amber-700 dark:text-amber-300">Note: {t.note}</p>}
            <div className="px-4 pb-4"><button type="button" className={`w-full ${mainBtn}`} onClick={() => call('setRestaurantItemStatus', { kot_id: t.id, status: to }, { quiet: true })}><Icon size={16} /> {text} — all</button></div>
          </article>
        );
      })}
    </div>
  );
}
