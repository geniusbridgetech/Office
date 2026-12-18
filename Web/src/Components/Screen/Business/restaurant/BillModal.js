import React, { useEffect, useMemo, useState } from 'react';
import { X, Plus, Trash2, Printer, Receipt } from 'lucide-react';
import { field, label, mainBtn, quietBtn, iconBtn, rupees } from '../ui';
import { PAYMENTS, billFor, orderPlace, printBill } from './common';

const seg = (on) => `h-10 px-3 rounded-lg text-[13px] font-bold cursor-pointer border ${on ? 'bg-brand-800 text-white border-brand-800' : 'border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10'}`;

/**
 * Bill a running order: the dishes, discount (% or ₹), extra charges (packing, service…), CGST + SGST,
 * then how the guest paid. "Unpaid" keeps the bill under Pending payments. The table is freed.
 */
export default function BillModal({ order, data, call, fetchOrder, canDelete, onClose, onDone }) {
  const { settings = {}, tables } = data;
  const [dType, setDType] = useState('pct');
  const [dValue, setDValue] = useState('');
  const [gstOn, setGstOn] = useState(settings.gst_on !== 0);
  const [charges, setCharges] = useState([]);
  const [payment, setPayment] = useState('');
  const [guest, setGuest] = useState({ customer_name: order.customer_name || '', customer_phone: order.customer_phone || '' });
  const [split, setSplit] = useState(() => [{ method: PAYMENTS[0]?.[0] || 'cash', amount: '' }, { method: PAYMENTS[1]?.[0] || PAYMENTS[0]?.[0] || 'cash', amount: '' }]);
  const [busy, setBusy] = useState(false);
  // the customer's wallet balance, once a mobile is on the bill
  const [wallet, setWallet] = useState(null);
  useEffect(() => {
    const phone = guest.customer_phone.trim();
    if (phone.replace(/\D/g, '').length < 6) { setWallet(null); return undefined; }
    const t = setTimeout(async () => { const r = await call('getRestaurantCustomers', { phone }, { quiet: true, noReload: true }); setWallet(r?.data ? Number(r.data.wallet || 0) : 0); }, 350);
    return () => clearTimeout(t);
  }, [guest.customer_phone, call]);
  const methods = [...PAYMENTS, ...(wallet > 0 ? [['wallet', `Wallet ₹${Math.round(wallet)}`]] : [])];
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [busy, onClose]);

  const lines = useMemo(() => [...order.items.reduce((m, i) => { const k = `${i.name}|${i.price}`; const x = m.get(k) || { ...i, qty: 0 }; x.qty += Number(i.qty); return m.set(k, x); }, new Map()).values()], [order.items]);
  const comp = payment === 'complimentary';
  const bill = comp ? { ...billFor(order.items, {}), discount: billFor(order.items, {}).subtotal, total: 0, round_off: 0, charges: [] }
    : billFor(order.items, { discount_type: dType, discount_value: dValue, charges, gst_on: gstOn });
  const splitSum = split.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const splitOk = (payment !== 'part' || Math.abs(splitSum - bill.total) < 0.01) && !(payment === 'wallet' && wallet < bill.total);
  const draft = { ...order, ...guest, billed_at: null, bill_no: null, payment: null };

  const confirm = async (printIt) => {
    if (!payment) { document.getElementById('bill-pay')?.focus(); return; }
    if (!splitOk) return;
    setBusy(true);
    const r = await call('billRestaurantOrder', { id: order.id, discount_type: dType, discount_value: Number(dValue) || 0, gst_on: gstOn, charges, payment, ...guest,
      split: payment === 'part' ? split.map((x) => ({ method: x.method, amount: Number(x.amount) || 0 })) : undefined });
    setBusy(false);
    if (!r) return;
    if (printIt) { const o = await fetchOrder(order.id); if (o) printBill(o, o, settings, tables); }
    onDone();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Bill for ${orderPlace(order, tables)}`} className="w-full max-w-4xl max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl text-slate-900 dark:text-white">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-slate-100 dark:border-white/10">
          <Receipt size={18} aria-hidden="true" />
          <h2 className="text-[18px] font-black">Bill · {orderPlace(order, tables)}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className={`ml-auto ${iconBtn}`}><X size={17} /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 md:grid-cols-[1fr_380px]">
          {/* order summary */}
          <div className="p-5 space-y-3">
            <table className="w-full text-[14px]">
              <thead><tr className="text-left text-[12px] uppercase tracking-wide text-slate-500"><th className="pb-2 font-bold">Item</th><th className="pb-2 font-bold text-right">Qty</th><th className="pb-2 font-bold text-right">Price</th><th className="pb-2 font-bold text-right">Total</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {lines.map((i) => (
                  <tr key={`${i.name}|${i.price}`}><td className="py-2 font-bold">{i.name}<span className="ml-1 text-[11px] font-normal text-slate-400">GST {Number(i.gst)}%</span></td><td className="py-2 text-right">{i.qty}</td><td className="py-2 text-right">{rupees(i.price)}</td><td className="py-2 text-right font-bold">{rupees(i.qty * i.price)}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div><label htmlFor="bill-name" className={label}>Guest name</label><input id="bill-name" value={guest.customer_name} onChange={(e) => setGuest({ ...guest, customer_name: e.target.value })} maxLength={80} className={field} /></div>
              <div><label htmlFor="bill-phone" className={label}>Phone</label><input id="bill-phone" type="tel" value={guest.customer_phone} onChange={(e) => setGuest({ ...guest, customer_phone: e.target.value })} maxLength={20} className={field} /></div>
            </div>
          </div>

          {/* calculation */}
          <div className="p-5 space-y-3 border-t md:border-t-0 md:border-l border-slate-100 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02]">
            <Row k="Subtotal" v={rupees(bill.subtotal)} />
            <div>
              <p className={label}>Discount</p>
              <div className="flex gap-2">
                <input type="number" min="0" value={dValue} onChange={(e) => setDValue(e.target.value)} placeholder="0" aria-label="Discount" className={`${field} min-w-0 flex-1`} />
                <div role="radiogroup" aria-label="Discount in" className="flex gap-1">
                  <button type="button" role="radio" aria-checked={dType === 'pct'} className={seg(dType === 'pct')} onClick={() => setDType('pct')}>%</button>
                  <button type="button" role="radio" aria-checked={dType === 'amt'} className={seg(dType === 'amt')} onClick={() => setDType('amt')}>₹</button>
                </div>
              </div>
              {bill.discount > 0 && <p className="mt-1 text-[12px] text-emerald-700 dark:text-emerald-300 font-bold">− {rupees(bill.discount)}</p>}
            </div>

            <div className="space-y-2">
              {charges.map((c, n) => (
                <div key={n} className="flex gap-1.5">
                  <input value={c.name} onChange={(e) => setCharges(charges.map((x, j) => (j === n ? { ...x, name: e.target.value } : x)))} maxLength={40} placeholder="Packing, service…" aria-label="Charge name" className={`${field} min-w-0 flex-1`} />
                  <input type="number" min="0" value={c.value} onChange={(e) => setCharges(charges.map((x, j) => (j === n ? { ...x, value: e.target.value } : x)))} aria-label="Charge" className={field} style={{ width: 84, flex: 'none' }} />
                  <button type="button" className={seg(c.type === 'pct')} onClick={() => setCharges(charges.map((x, j) => (j === n ? { ...x, type: x.type === 'pct' ? 'amt' : 'pct' } : x)))} aria-label="Switch between % and ₹">{c.type === 'pct' ? '%' : '₹'}</button>
                  <button type="button" className={`${iconBtn} h-10`} aria-label="Remove charge" onClick={() => setCharges(charges.filter((_, j) => j !== n))}><Trash2 size={15} /></button>
                </div>
              ))}
              {charges.length < 6 && <button type="button" className={quietBtn} onClick={() => setCharges([...charges, { name: '', type: 'amt', value: '' }])}><Plus size={14} /> Add charge</button>}
            </div>

            <label className="flex items-center gap-2 text-[14px] font-bold cursor-pointer">
              <input type="checkbox" checked={gstOn} onChange={(e) => setGstOn(e.target.checked)} className="w-4 h-4 accent-brand-800" /> Add GST
            </label>
            {gstOn && !comp && (<><Row k="CGST" v={rupees(bill.cgst)} muted /><Row k="SGST" v={rupees(bill.sgst)} muted /></>)}
            {bill.charges.map((c, n) => <Row key={n} k={c.name} v={rupees(c.amount)} muted />)}
            {!!bill.round_off && <Row k="Round off" v={rupees(bill.round_off)} muted />}
            <div className="flex items-center pt-2 border-t border-slate-200 dark:border-white/10"><span className="text-[16px] font-black">Total</span><span className="ml-auto text-[24px] font-black">{rupees(bill.total)}</span></div>

            <div>
              <p className={label}>Payment</p>
              <div id="bill-pay" tabIndex={-1} role="radiogroup" aria-label="Payment" className="grid grid-cols-3 gap-1.5 focus:outline-none">
                {[...methods, ['part', 'Part'], ...(canDelete ? [['complimentary', 'Complimentary']] : []), ['due', 'Due']].map(([id, text]) => (
                  <button key={id} type="button" role="radio" aria-checked={payment === id} onClick={() => setPayment(id)} className={seg(payment === id)}>{text}</button>
                ))}
              </div>
              {payment === 'part' && (
                <div className="mt-2 space-y-1.5">
                  {split.map((x, n) => (
                    <div key={n} className="flex gap-1.5">
                      <select value={x.method} onChange={(e) => setSplit(split.map((y, j) => (j === n ? { ...y, method: e.target.value } : y)))} aria-label="Method" className={`${field} min-w-0 flex-1`}>
                        {methods.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                      </select>
                      <input type="number" min="0" value={x.amount} onChange={(e) => setSplit(split.map((y, j) => (j === n ? { ...y, amount: e.target.value } : y)))}
                        onFocus={() => { if (!x.amount && bill.total - splitSum > 0) setSplit(split.map((y, j) => (j === n ? { ...y, amount: String(Math.round((bill.total - splitSum) * 100) / 100) } : y))); }}
                        placeholder="₹" aria-label="Amount" className={field} style={{ width: 112, flex: 'none' }} />
                      {split.length > 2 && <button type="button" className={`${iconBtn} h-10`} aria-label="Remove part" onClick={() => setSplit(split.filter((_, j) => j !== n))}><Trash2 size={15} /></button>}
                    </div>
                  ))}
                  <div className="flex items-center">
                    {split.length < 4 && <button type="button" className={quietBtn} onClick={() => setSplit([...split, { method: PAYMENTS[0]?.[0] || 'cash', amount: '' }])}><Plus size={14} /> Add part</button>}
                    <span className={`ml-auto text-[12px] font-bold ${splitOk ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600'}`}>{splitOk ? 'Adds up' : `${rupees(bill.total - splitSum)} left`}</span>
                  </div>
                </div>
              )}
              {payment === 'wallet' && wallet < bill.total && <p className="mt-1 text-[12px] text-rose-600">The wallet has {rupees(wallet)}. Use Part to pay the rest another way.</p>}
              {payment === 'due' && !canDelete && !guest.customer_name.trim() && <p className="mt-1 text-[12px] text-rose-600">Add the guest’s name to leave the bill unpaid.</p>}
            </div>
            <button type="button" className={`w-full ${quietBtn} h-10`} title="Print the bill for the guest; the table shows Bill printed until it is settled"
              onClick={() => { printBill(draft, bill, settings, tables); call('markRestaurantPrinted', { id: order.id }, { quiet: true }); }}><Printer size={14} /> Print bill, settle later</button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy || !payment || !splitOk} onClick={() => confirm(false)} className={`${mainBtn} h-11`}>Save</button>
              <button type="button" disabled={busy || !payment || !splitOk} onClick={() => confirm(true)} className={`${mainBtn} h-11`}><Printer size={15} /> Save &amp; Print</button>
            </div>
            <p className="text-center text-[12px] text-slate-500">{!payment ? 'Choose how the guest paid' : payment === 'due' ? 'Saved as unpaid, under Pending payments' : comp ? 'On the house: the bill is ₹0' : `Settles ${rupees(bill.total)}`}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v, muted }) {
  return <div className={`flex items-center text-[14px] ${muted ? 'text-slate-600 dark:text-slate-300' : 'font-bold'}`}><span>{k}</span><span className="ml-auto">{v}</span></div>;
}
