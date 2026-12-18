import React, { useCallback, useEffect, useState } from 'react';
import { IndianRupee, Receipt, Armchair, ShoppingBag, Flame, Wallet, Percent, Ban } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, rupees, isoDay, addDays, niceDay, Stat, Loading } from '../ui';
import { TYPE_NAME, payName } from './common';

/** Every hour from the first sale to the last (and at least 9am–10pm), empty ones as 0. */
const hours = (rows) => {
  const by = new Map(rows.map((x) => [Number(x.hour), x]));
  const lo = Math.min(9, ...by.keys()), hi = Math.max(22, ...by.keys());
  return Array.from({ length: hi - lo + 1 }, (_, i) => by.get(lo + i) || { hour: lo + i, total: 0, bills: 0 });
};
const hourName = (h) => `${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}`;

/** Sales for a day or a range: takings, bills by type and payment, busy hours, top dishes and categories. */
export default function Dashboard({ data, call, version, onGo }) {
  const [range, setRange] = useState({ from: isoDay(), to: isoDay() });
  const [r, setR] = useState(null);
  const load = useCallback(async () => { const x = await call('getRestaurantReport', range, { quiet: true, noReload: true }); const d = x?.data; setR(d ? { sum: {}, ...d, ...Object.fromEntries(['byType', 'byPayment', 'byHour', 'byDay', 'items', 'byCategory'].map((k) => [k, Array.isArray(d[k]) ? d[k] : []])) } : null); }, [call, range]);
  useEffect(() => { load(); }, [load, version]);
  const running = data.orders;
  const quick = [['Today', 0, 0], ['Yesterday', -1, -1], ['7 days', -6, 0], ['30 days', -29, 0]];
  const sum = r?.sum || {};
  const typeOf = (t) => r?.byType.find((x) => x.type === t) || { bills: 0, total: 0 };
  const oneDay = range.from === range.to;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        {quick.map(([t, a, b]) => { const on = range.from === addDays(isoDay(), a) && range.to === addDays(isoDay(), b); return <button key={t} type="button" aria-pressed={on} onClick={() => setRange({ from: addDays(isoDay(), a), to: addDays(isoDay(), b) })} className={`${quietBtn} ${on ? 'bg-brand-800 text-white border-brand-800 hover:bg-brand-900' : ''}`}>{t}</button>; })}
        <div><label htmlFor="d-from" className={label}>From</label><input id="d-from" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={field} style={{ width: 144, flex: 'none' }} /></div>
        <div><label htmlFor="d-to" className={label}>To</label><input id="d-to" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className={field} style={{ width: 144, flex: 'none' }} /></div>
      </div>

      {!r ? <Loading /> : (<>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <Stat icon={IndianRupee} label="Sales" value={rupees(sum.total)} tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" />
          <Stat icon={Receipt} label="Bills" value={`${Number(sum.bills || 0)} · avg ${rupees(sum.bills ? sum.total / sum.bills : 0)}`} tone="bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300" />
          <Stat icon={Armchair} label="Dine in" value={`${rupees(typeOf('dine_in').total)} · ${typeOf('dine_in').bills}`} tone="bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300" />
          <Stat icon={ShoppingBag} label="Pick up + delivery" value={`${rupees(Number(typeOf('takeaway').total) + Number(typeOf('delivery').total))} · ${Number(typeOf('takeaway').bills) + Number(typeOf('delivery').bills)}`} tone="bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300" />
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <button type="button" className="text-left cursor-pointer" onClick={() => onGo('tables')}><Stat icon={Flame} label="Running now" value={`${rupees(running.reduce((s, o) => s + Number(o.subtotal), 0))} · ${running.length}`} tone="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" /></button>
          <button type="button" className="text-left cursor-pointer" onClick={() => onGo('pending')}><Stat icon={Wallet} label="Pending payments" value={`${rupees(data.due?.total)} · ${Number(data.due?.bills || 0)}`} tone="bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" /></button>
          <Stat icon={Percent} label="Discount · GST" value={`${rupees(sum.discount)} · ${rupees(sum.tax)}`} />
          <Stat icon={Ban} label="Cancelled orders" value={r.cancelled} tone="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-3">
          <Card title={oneDay ? 'Sales by hour' : 'Sales by day'}>
            <Columns rows={oneDay ? hours(r.byHour).map((x) => ({ k: hourName(x.hour), v: Number(x.total), n: x.bills })) : r.byDay.map((x) => ({ k: niceDay(x.day), v: Number(x.total), n: x.bills }))} />
          </Card>
          <Card title="By payment">
            <Bars rows={r.byPayment.map((x) => ({ k: payName(x.payment), v: Number(x.total), sub: `${x.bills} bills` }))} money />
          </Card>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <Card title="Most ordered (quantity)"><Bars rows={r.items.slice(0, 8).map((x) => ({ k: x.name, v: Number(x.qty), sub: rupees(x.amount) }))} /></Card>
          <Card title="Most ordered (sales)"><Bars rows={[...r.items].sort((a, b) => b.amount - a.amount).slice(0, 8).map((x) => ({ k: x.name, v: Number(x.amount), sub: `${x.qty} sold` }))} money /></Card>
          <Card title="Sales by category"><Bars rows={r.byCategory.slice(0, 8).map((x) => ({ k: x.category, v: Number(x.amount), sub: `${x.qty} sold` }))} money /></Card>
        </div>
        {r.byType.length > 0 && <p className="text-[12px] text-slate-500">{r.byType.map((x) => `${TYPE_NAME[x.type]}: ${x.bills} bills, ${rupees(x.total)}`).join(' · ')}</p>}
      </>)}
    </div>
  );
}

function Card({ title, children }) {
  return <section className={`${softCard} p-4`} aria-label={title}><h3 className="text-[14px] font-black mb-3">{title}</h3>{children}</section>;
}
function Bars({ rows, money }) {
  if (!rows.length) return <p className="py-6 text-center text-[13px] text-slate-500">No sales yet.</p>;
  const max = Math.max(...rows.map((x) => x.v), 1);
  return (
    <ul className="space-y-2">
      {rows.map((x) => (
        <li key={x.k}>
          <div className="flex text-[13px]"><span className="font-bold truncate">{x.k}</span><span className="ml-auto font-black pl-2">{money ? rupees(x.v) : x.v}</span></div>
          <div className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-white/10"><div className="h-2 rounded-full bg-brand-800 dark:bg-fuchsia-300" style={{ width: `${Math.max(2, (x.v / max) * 100)}%` }} /></div>
          {x.sub && <p className="text-[11px] text-slate-500">{x.sub}</p>}
        </li>
      ))}
    </ul>
  );
}
function Columns({ rows }) {
  if (!rows.length) return <p className="py-10 text-center text-[13px] text-slate-500">No sales yet.</p>;
  const max = Math.max(...rows.map((x) => x.v), 1);
  return (
    <div className="h-48 flex items-end gap-1.5 overflow-x-auto" role="list">
      {rows.map((x) => (
        <div key={x.k} role="listitem" className="flex-1 min-w-[30px] max-w-[64px] h-full flex flex-col items-center justify-end gap-1" title={`${x.k}: ${rupees(x.v)} · ${x.n} bills`}>
          <span className="text-[10px] font-bold text-slate-500">{!x.v ? '' : x.v >= 1000 ? `${(x.v / 1000).toFixed(1)}k` : Math.round(x.v)}</span>
          <div className="w-full rounded-t-md bg-brand-800 dark:bg-fuchsia-300" style={{ height: x.v ? `${Math.max(3, (x.v / max) * 80)}%` : '2px', opacity: x.v ? 1 : 0.25 }} />
          <span className="text-[10px] text-slate-500 whitespace-nowrap">{x.k}</span>
        </div>
      ))}
    </div>
  );
}
