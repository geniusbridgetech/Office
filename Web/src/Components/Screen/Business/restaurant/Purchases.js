import React, { useCallback, useEffect, useState } from 'react';
import { Truck, Eye, IndianRupee } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, iconBtn, rupees, niceDay, isoDay, addDays, Empty, Loading, Modal, Stat } from '../ui';
import { PAYMENTS, payName } from './common';
import { amt } from './Stock';

const th = 'px-3 py-2.5 text-left text-[12px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap';
const td = 'px-3 py-2.5 text-[14px] whitespace-nowrap';

/**
 * Suppliers' bills: every stock purchase (entered under Stock → Stock in) with its bill number, total, what is paid
 * and what is still owed. Pay a bill off in parts; supplier payments in cash come off the cash at Day end.
 */
export default function Purchases({ call, version }) {
  const [f, setF] = useState({ from: addDays(isoDay(), -29), to: isoDay(), supplier: '', unpaid: false });
  const [d, setD] = useState(null);
  const [view, setView] = useState(null);
  const [pay, setPay] = useState(null);
  const load = useCallback(async () => { const r = await call('getRestaurantPurchases', f, { quiet: true, noReload: true }); setD(r ? r.data : { bills: [], suppliers: [] }); }, [call, f]);
  useEffect(() => { load(); }, [load, version]);
  const open = async (id) => { const r = await call('getRestaurantPurchase', { id }, { quiet: true, noReload: true }); if (r) setView(r.data); };
  const quick = [['7 days', -6], ['30 days', -29], ['90 days', -89], ['1 year', -364]];
  const owed = (d?.suppliers || []).reduce((s, x) => s + Number(x.balance), 0);
  const bills = d?.bills || [];

  return (
    <div className="space-y-3">
      <div className={`${softCard} p-3 flex flex-wrap items-end gap-2`}>
        <div className="flex gap-1">{quick.map(([t, a]) => { const on = f.from === addDays(isoDay(), a) && f.to === isoDay(); return <button key={t} type="button" aria-pressed={on} onClick={() => setF({ ...f, from: addDays(isoDay(), a), to: isoDay() })} className={`${quietBtn} ${on ? 'bg-brand-800 text-white border-brand-800 hover:bg-brand-900' : ''}`}>{t}</button>; })}</div>
        <div><label htmlFor="pu-from" className={label}>From</label><input id="pu-from" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={field} style={{ width: 144, flex: 'none' }} /></div>
        <div><label htmlFor="pu-to" className={label}>To</label><input id="pu-to" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={field} style={{ width: 144, flex: 'none' }} /></div>
        <div><label htmlFor="pu-sup" className={label}>Supplier</label><select id="pu-sup" value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} className={field} style={{ width: 180, flex: 'none' }}>
          <option value="">All</option>{(d?.suppliers || []).filter((x) => x.supplier).map((x) => <option key={x.supplier}>{x.supplier}</option>)}</select></div>
        <label className="inline-flex items-center gap-2 h-10 text-[13px] font-bold cursor-pointer"><input type="checkbox" checked={f.unpaid} onChange={(e) => setF({ ...f, unpaid: e.target.checked })} className="w-4 h-4 accent-brand-800" /> Only unpaid</label>
      </div>
      {!d ? <Loading /> : (<>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <Stat icon={Truck} label="Bought (these days)" value={rupees(bills.reduce((s, b) => s + Number(b.total), 0))} />
          <Stat icon={IndianRupee} label="Owed to suppliers (all)" value={rupees(owed)} tone="bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" />
          <Stat icon={Truck} label="Bills" value={bills.length} />
        </div>
        {(d.suppliers || []).some((x) => Number(x.balance) > 0) && (
          <p className="text-[13px] text-slate-600 dark:text-slate-300">To pay: {d.suppliers.filter((x) => Number(x.balance) > 0).map((x) => `${x.supplier || 'No supplier'} ${rupees(x.balance)}`).join(' · ')}</p>
        )}
        {!bills.length ? <Empty icon={Truck} title="No purchase bills" text="Record stock you buy under Stock → Stock in, with the supplier and their bill number." /> : (
          <div className={`${softCard} overflow-x-auto`}>
            <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
              <th className={th}>Day</th><th className={th}>Supplier</th><th className={th}>Bill no.</th><th className={th}>Items</th><th className={`${th} text-right`}>Total</th><th className={`${th} text-right`}>Paid</th><th className={`${th} text-right`}>To pay</th><th className={th} /></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {bills.map((b) => {
                  const left = Math.round((Number(b.total) - Number(b.paid)) * 100) / 100;
                  return (
                    <tr key={b.id}>
                      <td className={`${td} text-slate-600 dark:text-slate-300`}>{niceDay(b.day)}</td>
                      <td className={`${td} font-bold`}>{b.supplier || '—'}</td>
                      <td className={td}>{b.bill_no || '—'}</td>
                      <td className={td}>{Number(b.line_count)}</td>
                      <td className={`${td} text-right font-black`}>{rupees(b.total)}</td>
                      <td className={`${td} text-right`}>{rupees(b.paid)}</td>
                      <td className={`${td} text-right font-bold ${left > 0 ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-300'}`}>{left > 0 ? rupees(left) : 'Paid'}</td>
                      <td className={`${td} text-right`}><div className="inline-flex gap-1">
                        {left > 0 && <button type="button" className={quietBtn} onClick={() => setPay({ id: b.id, supplier: b.supplier, left, amount: String(left), method: PAYMENTS[0]?.[0] || 'cash', day: isoDay() })}>Pay</button>}
                        <button type="button" className={iconBtn} aria-label={`View bill ${b.bill_no || b.id}`} onClick={() => open(b.id)}><Eye size={15} /></button>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody></table>
          </div>
        )}
      </>)}
      {pay && (
        <Modal title={`Pay ${pay.supplier || 'supplier'} · ${rupees(pay.left)} left`} submitText="Save payment" onClose={() => setPay(null)}
          onSubmit={async () => { if (await call('payRestaurantPurchase', pay, { noReload: true })) { setPay(null); load(); } }}>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="pp-amt" className={label}>Amount (₹)</label><input id="pp-amt" type="number" min="1" step="0.01" max={pay.left} required autoFocus value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} className={field} /></div>
            <div><label htmlFor="pp-day" className={label}>Day</label><input id="pp-day" type="date" value={pay.day} onChange={(e) => setPay({ ...pay, day: e.target.value })} className={field} /></div>
          </div>
          <div><label htmlFor="pp-method" className={label}>Paid by</label><select id="pp-method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} className={field}>{PAYMENTS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></div>
        </Modal>
      )}
      {view && (
        <Modal title={`${view.supplier || 'Purchase'}${view.bill_no ? ` · Bill ${view.bill_no}` : ''}`} submitText="Close" onClose={() => setView(null)} onSubmit={() => setView(null)} wide>
          <p className="text-[13px] text-slate-500">{niceDay(view.day)}{view.note ? ` · ${view.note}` : ''}</p>
          <table className="w-full text-[14px]"><thead><tr className="text-left text-[12px] uppercase text-slate-500"><th className="py-1">Item</th><th className="py-1 text-right">Qty</th><th className="py-1 text-right">Rate</th><th className="py-1 text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/10">{view.lines.map((l, n) => <tr key={n}><td className="py-1.5 font-bold">{l.name}</td><td className="py-1.5 text-right">{amt(l.qty)} {l.unit}</td><td className="py-1.5 text-right">{rupees(l.cost)}</td><td className="py-1.5 text-right">{rupees(Number(l.qty) * Number(l.cost))}</td></tr>)}</tbody></table>
          <p className="text-[15px] font-black">Total {rupees(view.total)} · Paid {rupees(view.paid)}</p>
          {view.payments.length > 0 && <p className="text-[13px] text-slate-500">{view.payments.map((p) => `${niceDay(p.day)}: ${rupees(p.amount)} ${payName(p.method)}`).join(' · ')}</p>}
        </Modal>
      )}
    </div>
  );
}
