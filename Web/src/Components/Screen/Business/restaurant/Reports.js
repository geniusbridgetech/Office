import React, { useCallback, useEffect, useState } from 'react';
import { FileDown, BarChart3 } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, rupees, niceDay, niceTime, isoDay, addDays, Empty, Loading } from '../ui';

const REPORTS = [
  ['items', 'Sales by item', 'Every dish sold: quantity, bills and sales.'],
  ['categories', 'Sales by category', 'Sales of each menu category.'],
  ['tables', 'Sales by table', 'Bills, guests and sales for each table, pick up and delivery.'],
  ['guests', 'Guests served', 'Dine-in guests each day and the spend per guest.'],
  ['gst', 'GST', 'Taxable value, CGST and SGST by GST rate, day by day.'],
  ['credit', 'Credit & wallet', 'Who owes the outlet (unpaid bills) and wallet balances.'],
  ['waiters', 'Sales by waiter', 'Orders and sales taken by each waiter or captain.'],
  ['cooktime', 'Cooking time', 'How long each dish takes from the KOT to Ready.'],
  ['cancelled', 'Cancelled orders', 'Orders cancelled, with the reason.'],
  ['recipecost', 'Recipe cost', 'Raw-material cost of one plate against its price (dishes with a recipe).'],
];
const NO_RANGE = ['credit', 'recipecost'];

const cell = (v, type) => (type === 'r' ? (typeof v === 'number' ? rupees(v) : v) : type === 'd' ? (v ? niceDay(v) : '') : type === 'n' ? (typeof v === 'number' ? v.toLocaleString('en-IN') : v)
  : /^\d{4}-\d{2}-\d{2}[ T]\d{2}:/.test(String(v || '')) ? `${niceDay(v)} ${niceTime(v)}` : v);

/** Every report the same way: pick one and the days, see the table, export it to Excel (CSV). */
export default function Reports({ call, version }) {
  const [kind, setKind] = useState(() => localStorage.getItem('rest.report') || 'items');
  const [range, setRange] = useState({ from: isoDay(), to: isoDay() });
  const [r, setR] = useState(null);
  const load = useCallback(async () => {
    setR(null);
    const x = await call('getRestaurantReports', { kind, ...range }, { quiet: true, noReload: true });
    setR(x ? x.data : { columns: [], rows: [] });
  }, [call, kind, range]);
  useEffect(() => { load(); }, [load, version]);
  const choose = (k) => { setKind(k); try { localStorage.setItem('rest.report', k); } catch { /* storage blocked */ } };
  const quick = [['Today', 0, 0], ['Yesterday', -1, -1], ['7 days', -6, 0], ['30 days', -29, 0], ['90 days', -89, 0]];
  const info = REPORTS.find(([k]) => k === kind) || REPORTS[0];
  const totals = r && r.rows.length ? r.columns.map((c) => (['r', 'n'].includes(c.type) && !['avg', 'per', 'pct', 'rate', 'max'].includes(c.key) && r.rows.every((x) => typeof x[c.key] === 'number')
    ? Math.round(r.rows.reduce((s, x) => s + x[c.key], 0) * 100) / 100 : null)) : [];

  const exportCsv = () => {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [r.columns.map((c) => q(c.label)).join(','), ...r.rows.map((x) => r.columns.map((c) => q(x[c.key])).join(','))];
    const blob = new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${info[1]} ${NO_RANGE.includes(kind) ? isoDay() : `${range.from} to ${range.to}`}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[230px_1fr] gap-3 items-start">
      <nav aria-label="Reports" className={`${softCard} p-2 flex lg:flex-col gap-1 overflow-x-auto`}>
        {REPORTS.map(([k, t]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => choose(k)}
            className={`shrink-0 text-left px-3 py-2 rounded-lg text-[13px] font-bold cursor-pointer ${kind === k ? 'bg-brand-800 text-white' : 'hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200'}`}>{t}</button>
        ))}
      </nav>
      <section className="space-y-3 min-w-0" aria-label={info[1]}>
        <div className={`${softCard} p-3 flex flex-wrap items-end gap-2`}>
          <div className="mr-auto"><h2 className="text-[16px] font-black">{info[1]}</h2><p className="text-[13px] text-slate-500">{info[2]}</p></div>
          {!NO_RANGE.includes(kind) && (<>
            <div className="flex flex-wrap gap-1">{quick.map(([t, a, b]) => { const on = range.from === addDays(isoDay(), a) && range.to === addDays(isoDay(), b); return <button key={t} type="button" aria-pressed={on} onClick={() => setRange({ from: addDays(isoDay(), a), to: addDays(isoDay(), b) })} className={`${quietBtn} ${on ? 'bg-brand-800 text-white border-brand-800 hover:bg-brand-900' : ''}`}>{t}</button>; })}</div>
            <div><label htmlFor="rp-from" className={label}>From</label><input id="rp-from" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={field} style={{ width: 144, flex: 'none' }} /></div>
            <div><label htmlFor="rp-to" className={label}>To</label><input id="rp-to" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className={field} style={{ width: 144, flex: 'none' }} /></div>
          </>)}
          <button type="button" className={`${quietBtn} h-10`} disabled={!r?.rows.length} onClick={exportCsv}><FileDown size={15} /> Export</button>
        </div>
        {!r ? <Loading /> : !r.rows.length ? <Empty icon={BarChart3} title="Nothing to show" text={NO_RANGE.includes(kind) ? 'There is no data for this report yet.' : 'Nothing for these days.'} /> : (
          <div className={`${softCard} overflow-x-auto`}>
            <table className="w-full">
              <thead className="border-b border-slate-100 dark:border-white/10"><tr>
                {r.columns.map((c) => <th key={c.key} className={`px-3 py-2.5 text-[12px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap ${['r', 'n'].includes(c.type) ? 'text-right' : 'text-left'}`}>{c.label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {r.rows.map((x, n) => (
                  <tr key={n}>{r.columns.map((c, i) => <td key={c.key} className={`px-3 py-2 text-[14px] ${['r', 'n'].includes(c.type) ? 'text-right whitespace-nowrap' : ''} ${i === 0 ? 'font-bold' : ''}`}>{cell(x[c.key], c.type)}</td>)}</tr>
                ))}
              </tbody>
              {totals.some((t) => t !== null) && (
                <tfoot className="border-t-2 border-slate-200 dark:border-white/15"><tr>
                  {r.columns.map((c, i) => <td key={c.key} className={`px-3 py-2.5 text-[14px] font-black ${['r', 'n'].includes(c.type) ? 'text-right whitespace-nowrap' : ''}`}>{i === 0 ? 'Total' : totals[i] === null ? '' : cell(totals[i], c.type)}</td>)}
                </tr></tfoot>
              )}
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
