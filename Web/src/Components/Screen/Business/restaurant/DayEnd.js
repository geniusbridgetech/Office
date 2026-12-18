import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Printer, AlertTriangle, Lock } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, mainBtn, quietBtn, rupees, niceDay, niceTime, isoDay, addDays, Loading } from '../ui';
import { payName, printSlip } from './common';

const th = 'px-3 py-2 text-left text-[12px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap';
const td = 'px-3 py-2 text-[14px] whitespace-nowrap';

/**
 * Close the day: what was sold, money received by each method, expenses and supplier payments,
 * then the cash in the drawer counted against what it should be (opening + cash in − cash out).
 */
export default function DayEnd({ call, version, settings, canDelete }) {
  const [dd, setDd] = useState(isoDay());
  const [r, setR] = useState(null);
  const [f, setF] = useState({ opening_cash: '', counted: '', note: '' });
  const load = useCallback(async () => {
    setR(null);
    const x = await call('getRestaurantDayEnd', { day: dd }, { quiet: true, noReload: true });
    const v = x?.data || null;
    setR(v);
    if (v) setF(v.closed ? { opening_cash: String(v.closed.opening_cash), counted: String(v.closed.counted), note: v.closed.note || '' } : { opening_cash: String(v.openingSuggested || 0), counted: '', note: '' });
  }, [call, dd]);
  useEffect(() => { load(); }, [load, version]);
  if (!r) return <Loading />;
  const s = r.summary;
  const expected = Math.round(((Number(f.opening_cash) || 0) + s.cashIn - s.cashOut) * 100) / 100;
  const diff = f.counted === '' ? null : Math.round(((Number(f.counted) || 0) - expected) * 100) / 100;
  const expTotal = s.expenses.reduce((t, e) => t + e.amount, 0);
  const locked = !!r.closed && !canDelete;

  const print = () => printSlip(`Day end · ${niceDay(dd)}`, [
    ['Bills', String(s.bills)], ['Sales', rupees(s.sales)], ['Discount', rupees(s.discount)], ['GST', rupees(s.tax)], ['Unpaid (due)', rupees(s.unpaid)],
    ...(s.complimentary ? [['On the house', rupees(s.complimentary)]] : []), ['Guests served', String(s.guests)], null,
    ...s.received.map((x) => [`Received: ${payName(x.method)}`, rupees(x.amount)]), ...(s.duesReceived ? [['(old bills paid today)', rupees(s.duesReceived)]] : []),
    ...s.wallet.map((x) => [`Wallet top-up: ${payName(x.method)}`, rupees(x.amount)]), null,
    ...s.expenses.map((x) => [`Expense: ${x.category} (${payName(x.method)})`, rupees(x.amount)]),
    ...s.supplierPaid.map((x) => [`Paid to suppliers (${payName(x.method)})`, rupees(x.amount)]), null,
    ['Opening cash', rupees(f.opening_cash)], ['Cash in', rupees(s.cashIn)], ['Cash out', rupees(s.cashOut)], ['Expected in drawer', rupees(expected), 'b'],
    ['Counted', f.counted === '' ? '—' : rupees(f.counted), 'b'], ['Difference', diff === null ? '—' : `${diff > 0 ? '+' : ''}${rupees(diff)}`, 'b'],
    ...(s.cancelled.n ? [null, ['Cancelled orders', `${s.cancelled.n} · ${rupees(s.cancelled.amount)}`]] : []),
  ], settings);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        {[['Today', 0], ['Yesterday', -1]].map(([t, a]) => <button key={t} type="button" aria-pressed={dd === addDays(isoDay(), a)} onClick={() => setDd(addDays(isoDay(), a))} className={`${quietBtn} ${dd === addDays(isoDay(), a) ? 'bg-brand-800 text-white border-brand-800 hover:bg-brand-900' : ''}`}>{t}</button>)}
        <div><label htmlFor="de-day" className={label}>Day</label><input id="de-day" type="date" value={dd} max={isoDay()} onChange={(e) => setDd(e.target.value || isoDay())} className={field} style={{ width: 160, flex: 'none' }} /></div>
        {r.closed && <p className="ml-auto text-[13px] text-emerald-700 dark:text-emerald-300 font-bold inline-flex items-center gap-1.5"><Lock size={14} /> Closed {niceDay(r.closed.closed_at)} {niceTime(r.closed.closed_at)}{r.closed.by_name ? ` by ${r.closed.by_name}` : ''}</p>}
      </div>
      {dd === isoDay() && s.running.n > 0 && (
        <p className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-[14px] font-bold text-amber-800 dark:text-amber-200 inline-flex items-center gap-2">
          <AlertTriangle size={16} aria-hidden="true" /> {s.running.n} order{s.running.n === 1 ? ' is' : 's are'} still running ({rupees(s.running.amount)}). Bill them before you close the day.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
        <section className={`${softCard} p-4 space-y-1.5`} aria-label="Sales">
          <h3 className="text-[14px] font-black mb-2">Sales</h3>
          <Row k="Bills" v={s.bills} /><Row k="Sales" v={rupees(s.sales)} b /><Row k="Discount" v={rupees(s.discount)} /><Row k="GST" v={rupees(s.tax)} />
          <Row k="Left unpaid" v={rupees(s.unpaid)} />{s.complimentary > 0 && <Row k="On the house" v={rupees(s.complimentary)} />}
          <Row k="Guests served" v={s.guests} /><Row k="Cancelled orders" v={`${s.cancelled.n} · ${rupees(s.cancelled.amount)}`} />
        </section>
        <section className={`${softCard} p-4 space-y-1.5`} aria-label="Money received">
          <h3 className="text-[14px] font-black mb-2">Money received</h3>
          {!s.received.length && !s.wallet.length ? <p className="text-[13px] text-slate-500">Nothing received.</p> : null}
          {s.received.map((x) => <Row key={x.method} k={payName(x.method)} v={rupees(x.amount)} />)}
          {s.duesReceived > 0 && <p className="text-[12px] text-slate-500">Includes {rupees(s.duesReceived)} for older unpaid bills paid today.</p>}
          {s.wallet.map((x) => <Row key={`w${x.method}`} k={`Wallet top-up · ${payName(x.method)}`} v={rupees(x.amount)} />)}
          <h3 className="text-[14px] font-black pt-3">Money paid out</h3>
          {s.expenses.map((x, n) => <Row key={n} k={`${x.category} · ${payName(x.method)}`} v={rupees(x.amount)} />)}
          {s.supplierPaid.map((x) => <Row key={`s${x.method}`} k={`Suppliers · ${payName(x.method)}`} v={rupees(x.amount)} />)}
          {!s.expenses.length && !s.supplierPaid.length && <p className="text-[13px] text-slate-500">No expenses.</p>}
          {expTotal > 0 && <Row k="Expenses" v={rupees(expTotal)} b />}
        </section>
        <form className={`${softCard} p-4 space-y-3`} aria-label="Cash count" onSubmit={async (e) => { e.preventDefault(); if (await call('saveRestaurantDayEnd', { day: dd, ...f }, { noReload: true })) load(); }}>
          <h3 className="text-[14px] font-black">Cash in the drawer</h3>
          <div><label htmlFor="de-open" className={label}>Opening cash</label><input id="de-open" type="number" min="0" step="0.01" value={f.opening_cash} disabled={locked} onChange={(e) => setF({ ...f, opening_cash: e.target.value })} className={field} /></div>
          <Row k="+ Cash received" v={rupees(s.cashIn)} /><Row k="− Cash paid out" v={rupees(s.cashOut)} />
          <Row k="Should be in the drawer" v={rupees(expected)} b />
          <div><label htmlFor="de-count" className={label}>Cash counted</label><input id="de-count" type="number" min="0" step="0.01" required value={f.counted} disabled={locked} onChange={(e) => setF({ ...f, counted: e.target.value })} className={field} /></div>
          {diff !== null && <p className={`text-[15px] font-black ${diff === 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600'}`}>{diff === 0 ? 'Cash matches' : `${diff > 0 ? 'Over' : 'Short'} by ${rupees(Math.abs(diff))}`}</p>}
          <div><label htmlFor="de-note" className={label}>Note</label><input id="de-note" maxLength={200} value={f.note} disabled={locked} onChange={(e) => setF({ ...f, note: e.target.value })} className={field} /></div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={quietBtn} onClick={print}><Printer size={14} /> Print</button>
            <button type="submit" className={mainBtn} disabled={locked}><CalendarCheck size={15} /> {r.closed ? 'Close again' : 'Close the day'}</button>
          </div>
          {locked && <p className="text-[12px] text-slate-500">Only a Manager can close a closed day again.</p>}
        </form>
      </div>

      {r.past.length > 0 && (
        <section className={`${softCard} overflow-x-auto`} aria-label="Closed days">
          <h3 className="px-4 pt-3 text-[14px] font-black">Closed days</h3>
          <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
            <th className={th}>Day</th><th className={`${th} text-right`}>Sales</th><th className={`${th} text-right`}>Opening</th><th className={`${th} text-right`}>Expected</th><th className={`${th} text-right`}>Counted</th><th className={`${th} text-right`}>Difference</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/10">
              {r.past.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5" onClick={() => setDd(p.day)}>
                  <td className={`${td} font-bold`}>{niceDay(p.day)}</td><td className={`${td} text-right`}>{rupees(p.sales)}</td><td className={`${td} text-right`}>{rupees(p.opening_cash)}</td>
                  <td className={`${td} text-right`}>{rupees(p.expected)}</td><td className={`${td} text-right`}>{rupees(p.counted)}</td>
                  <td className={`${td} text-right font-black ${Number(p.difference) ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-300'}`}>{Number(p.difference) > 0 ? '+' : ''}{rupees(p.difference)}</td>
                </tr>
              ))}
            </tbody></table>
        </section>
      )}
    </div>
  );
}

function Row({ k, v, b }) {
  return <div className={`flex items-center text-[14px] ${b ? 'font-black' : ''}`}><span className="text-slate-600 dark:text-slate-300">{k}</span><span className="ml-auto pl-3">{v}</span></div>;
}
