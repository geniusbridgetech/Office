import React, { useCallback, useEffect, useState } from 'react';
import { ShoppingBag, Plus, Printer, Eye, Search, Wallet, History as HistoryIcon, X, Trash2, Contact, WalletCards } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, iconBtn, mainBtn, rupees, niceDay, niceTime, isoDay, addDays, Empty, Loading, Modal } from '../ui';
import { STATUS, TYPE_NAME, PAYMENTS, pill, ago, payName, orderPlace, printBill } from './common';

const th = 'px-3 py-2.5 text-left text-[12px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap';
const td = 'px-3 py-2.5 text-[14px] whitespace-nowrap';

/** Running pick-up and delivery orders. */
export function Takeaway({ data, onOpen, onNew }) {
  const list = data.orders.filter((o) => o.type !== 'dine_in');
  return (
    <div className="space-y-3">
      <div className="flex"><button type="button" className={`ml-auto ${quietBtn}`} onClick={onNew}><Plus size={15} /> New pick up / delivery</button></div>
      {!list.length ? <Empty icon={ShoppingBag} title="No pick up or delivery orders running" text="Take one from Billing: choose Delivery or Pick up." /> : (
        <div className={`${softCard} overflow-x-auto`}>
          <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr><th className={th}>Order</th><th className={th}>Type</th><th className={th}>Customer</th><th className={th}>Items</th><th className={`${th} text-right`}>Amount</th><th className={th}>Since</th><th className={th} /></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/10">
              {list.map((o) => {
                const ready = o.items.length && o.items.every((i) => ['ready', 'served'].includes(i.kitchen_status));
                return (
                  <tr key={o.id}>
                    <td className={`${td} font-black`}>#{o.id}</td>
                    <td className={td}><span className={`${pill} ${o.type === 'delivery' ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300' : 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'}`}>{TYPE_NAME[o.type]}</span></td>
                    <td className={td}><p className="font-bold">{o.customer_name || '—'}</p><p className="text-[12px] text-slate-500 max-w-[220px] truncate">{[o.customer_phone, o.customer_address].filter(Boolean).join(' · ')}</p></td>
                    <td className={td}>{o.items.reduce((s, i) => s + i.qty, 0)}{ready ? <span className={`ml-2 ${pill} bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300`}>Ready</span> : null}</td>
                    <td className={`${td} text-right font-black`}>{rupees(o.subtotal)}</td>
                    <td className={`${td} text-slate-500`}>{ago(o.created_at)}</td>
                    <td className={td}><button type="button" className={quietBtn} onClick={() => onOpen(o.id)}>Open</button></td>
                  </tr>
                );
              })}
            </tbody></table>
        </div>
      )}
    </div>
  );
}

/** Bills saved as unpaid; settle each when the guest pays. */
export function Pending({ call, fetchOrder, settings, tables, version }) {
  const [rows, setRows] = useState(null);
  const [settle, setSettle] = useState(null);
  const load = useCallback(async () => { const r = await call('getRestaurantHistory', { status: 'due' }, { quiet: true, noReload: true }); setRows(r ? r.data : []); }, [call]);
  useEffect(() => { load(); }, [load, version]);
  if (!rows) return <Loading />;
  if (!rows.length) return <Empty icon={Wallet} title="No pending payments" text="Bills saved as Due show here until they are paid." />;
  const total = rows.reduce((s, r) => s + Number(r.total), 0);
  return (
    <div className="space-y-3">
      <p className="text-[14px] text-slate-600 dark:text-slate-300"><b>{rows.length}</b> unpaid bill{rows.length === 1 ? '' : 's'} · <b>{rupees(total)}</b> to collect</p>
      <BillTable rows={rows} tables={tables} fetchOrder={fetchOrder} settings={settings} action={(r) => <button type="button" className={quietBtn} onClick={() => setSettle({ ...r, payment: PAYMENTS[0]?.[0] || 'cash', split: [{ method: PAYMENTS[0]?.[0] || 'cash', amount: '' }, { method: PAYMENTS[1]?.[0] || 'cash', amount: '' }] })}>Receive</button>} />
      {settle && (
        <Modal title={`Receive ${rupees(settle.total)} · Bill #${settle.bill_no}`} submitText="Mark paid" onClose={() => setSettle(null)} onSubmit={async () => {
          const body = { id: settle.id, payment: settle.payment, split: settle.payment === 'part' ? settle.split.map((x) => ({ method: x.method, amount: Number(x.amount) || 0 })) : undefined };
          if (await call('settleRestaurantBill', body)) { setSettle(null); load(); }
        }}>
          <div><p className={label}>Paid by</p>
            <div role="radiogroup" className="grid grid-cols-3 gap-1.5">
              {[...PAYMENTS, ...(settle.customer_phone ? [['wallet', 'Wallet']] : []), ['part', 'Part']].map(([id, text]) => <button key={id} type="button" role="radio" aria-checked={settle.payment === id} onClick={() => setSettle({ ...settle, payment: id })}
                className={`h-10 rounded-lg text-[13px] font-bold border cursor-pointer ${settle.payment === id ? 'bg-brand-800 text-white border-brand-800' : 'border-slate-200 dark:border-white/15'}`}>{text}</button>)}
            </div></div>
          {settle.payment === 'part' && settle.split.map((x, n) => (
            <div key={n} className="flex gap-1.5">
              <select value={x.method} aria-label="Method" onChange={(e) => setSettle({ ...settle, split: settle.split.map((y, j) => (j === n ? { ...y, method: e.target.value } : y)) })} className={`${field} min-w-0 flex-1`}>{[...PAYMENTS, ...(settle.customer_phone ? [['wallet', 'Wallet']] : [])].map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
              <input type="number" min="0" value={x.amount} aria-label="Amount" onChange={(e) => setSettle({ ...settle, split: settle.split.map((y, j) => (j === n ? { ...y, amount: e.target.value } : y)) })} className={field} style={{ width: 112, flex: 'none' }} />
              {settle.split.length > 2 && <button type="button" className={`${iconBtn} h-10`} aria-label="Remove part" onClick={() => setSettle({ ...settle, split: settle.split.filter((_, j) => j !== n) })}><Trash2 size={15} /></button>}
            </div>
          ))}
          {settle.payment === 'part' && settle.split.length < 4 && <button type="button" className={quietBtn} onClick={() => setSettle({ ...settle, split: [...settle.split, { method: 'card', amount: '' }] })}><Plus size={14} /> Add part</button>}
        </Modal>
      )}
    </div>
  );
}

/** Every order between two days, with filters; view or reprint a bill. */
export function History({ call, fetchOrder, settings, tables, version, initialQ }) {
  const [f, setF] = useState(() => (initialQ ? { from: addDays(isoDay(), -364), to: isoDay(), type: '', status: '', payment: '', q: initialQ } : { from: isoDay(), to: isoDay(), type: '', status: '', payment: '', q: '' }));
  const [rows, setRows] = useState(null);
  const load = useCallback(async () => { const r = await call('getRestaurantHistory', f, { quiet: true, noReload: true }); setRows(r ? r.data : []); }, [call, f]);
  useEffect(() => { const t = setTimeout(load, f.q ? 300 : 0); return () => clearTimeout(t); }, [load, version, f.q]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const quick = [['Today', 0, 0], ['Yesterday', -1, -1], ['7 days', -6, 0], ['30 days', -29, 0]];
  const billed = (rows || []).filter((r) => ['paid', 'due'].includes(r.status));
  return (
    <div className="space-y-3">
      <div className={`${softCard} p-3 flex flex-wrap items-end gap-2`}>
        <div className="flex gap-1">{quick.map(([t, a, b]) => { const on = f.from === addDays(isoDay(), a) && f.to === addDays(isoDay(), b); return <button key={t} type="button" aria-pressed={on} onClick={() => setF({ ...f, from: addDays(isoDay(), a), to: addDays(isoDay(), b) })} className={`${quietBtn} ${on ? 'bg-brand-800 text-white border-brand-800 hover:bg-brand-900' : ''}`}>{t}</button>; })}</div>
        <div><label htmlFor="h-from" className={label}>From</label><input id="h-from" type="date" value={f.from} onChange={set('from')} className={field} style={{ width: 144, flex: 'none' }} /></div>
        <div><label htmlFor="h-to" className={label}>To</label><input id="h-to" type="date" value={f.to} onChange={set('to')} className={field} style={{ width: 144, flex: 'none' }} /></div>
        <div><label htmlFor="h-type" className={label}>Type</label><select id="h-type" value={f.type} onChange={set('type')} className={field} style={{ width: 128, flex: 'none' }}><option value="">All</option>{Object.entries(TYPE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label htmlFor="h-status" className={label}>Status</label><select id="h-status" value={f.status} onChange={set('status')} className={field} style={{ width: 128, flex: 'none' }}><option value="">All</option>{Object.entries(STATUS).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label htmlFor="h-pay" className={label}>Payment</label><select id="h-pay" value={f.payment} onChange={set('payment')} className={field} style={{ width: 144, flex: 'none' }}><option value="">All</option>{[...PAYMENTS, ['wallet', 'Wallet'], ['part', 'Part payment'], ['complimentary', 'Complimentary']].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <label className="relative flex-1 min-w-[180px]"><span className="sr-only">Search</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={f.q} onChange={set('q')} placeholder="Bill no., name, phone, table" className={`${field} pl-9`} /></label>
      </div>
      {!rows ? <Loading /> : !rows.length ? <Empty icon={HistoryIcon} title="No orders" text="Nothing matches these filters." /> : (<>
        <p className="text-[14px] text-slate-600 dark:text-slate-300"><b>{rows.length}</b> orders · <b>{billed.length}</b> billed · <b>{rupees(billed.reduce((s, r) => s + Number(r.total), 0))}</b></p>
        <BillTable rows={rows} tables={tables} fetchOrder={fetchOrder} settings={settings} />
      </>)}
    </div>
  );
}

/** Customers from their bills, by mobile number: visits, spend, last visit, unpaid. */
export function Customers({ call, version, onHistory }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [wallet, setWallet] = useState(null); // { phone, name } of the wallet open in the pop-up
  const load = useCallback(async () => { const r = await call('getRestaurantCustomers', { q }, { quiet: true, noReload: true }); setRows(r ? r.data : []); }, [call, q]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, version, q]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <label className="relative flex-1 max-w-md"><span className="sr-only">Search customers</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or mobile" className={`${field} pl-9`} /></label>
        <button type="button" className={`ml-auto ${quietBtn} h-10`} onClick={() => setWallet({ phone: '', name: '' })}><WalletCards size={15} /> Add money to a wallet</button>
      </div>
      {!rows ? <Loading /> : !rows.length ? <Empty icon={Contact} title="No customers yet" text="Add the guest’s mobile on an order; they show here after their first bill." /> : (
        <div className={`${softCard} overflow-x-auto`}>
          <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
            <th className={th}>Customer</th><th className={th}>Mobile</th><th className={`${th} text-right`}>Visits</th><th className={`${th} text-right`}>Spent</th><th className={`${th} text-right`}>Avg bill</th><th className={`${th} text-right`}>Wallet</th><th className={th}>Last visit</th><th className={th} /></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/10">
              {rows.map((c) => (
                <tr key={c.phone}>
                  <td className={td}><p className="font-bold">{c.name || '—'}</p>{c.address && <p className="text-[12px] text-slate-500 max-w-[260px] truncate">{c.address}</p>}</td>
                  <td className={td}>{c.phone}</td>
                  <td className={`${td} text-right`}>{c.visits}</td>
                  <td className={`${td} text-right font-black`}>{rupees(c.spent)}{Number(c.due) > 0 && <span className="block text-[11px] font-bold text-rose-600">{rupees(c.due)} unpaid</span>}</td>
                  <td className={`${td} text-right`}>{rupees(Number(c.spent) / Math.max(1, Number(c.visits)))}</td>
                  <td className={`${td} text-right font-bold ${Number(c.wallet) > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400'}`}>{Number(c.wallet) ? rupees(c.wallet) : '—'}</td>
                  <td className={`${td} text-slate-600 dark:text-slate-300`}>{niceDay(c.last_visit)}</td>
                  <td className={`${td} text-right`}><div className="inline-flex gap-1">
                    <button type="button" className={quietBtn} onClick={() => setWallet({ phone: c.phone, name: c.name || '' })}>Wallet</button>
                    <button type="button" className={quietBtn} onClick={() => onHistory(c.phone)}>Bills</button></div></td>
                </tr>
              ))}
            </tbody></table>
        </div>
      )}
      {wallet && <WalletModal call={call} start={wallet} onClose={() => { setWallet(null); load(); }} />}
    </div>
  );
}

/** A customer's wallet: the balance, every top-up and bill paid from it, and adding (or giving back) money. */
function WalletModal({ call, start, onClose }) {
  const [phone, setPhone] = useState(start.phone);
  const [name, setName] = useState(start.name);
  const [w, setW] = useState(null);
  const [f, setF] = useState({ amount: '', method: PAYMENTS[0]?.[0] || 'cash', note: '', back: false });
  const load = useCallback(async (p) => {
    if (String(p).replace(/\D/g, '').length < 6) { setW(null); return; }
    const r = await call('getRestaurantWallet', { phone: p }, { quiet: true, noReload: true });
    setW(r ? r.data : null);
  }, [call]);
  useEffect(() => { const t = setTimeout(() => load(phone), 300); return () => clearTimeout(t); }, [phone, load]);
  const save = async () => {
    const amount = Number(f.amount) || 0;
    if (!amount) return;
    const r = await call('addRestaurantWallet', { phone, name, amount: f.back ? -amount : amount, method: f.method, note: f.note }, { noReload: true });
    if (r) { setF({ ...f, amount: '', note: '' }); load(phone); }
  };
  return (
    <Modal title="Customer wallet" onClose={onClose} onSubmit={save} submitText={f.back ? 'Give money back' : 'Add money'} wide>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label htmlFor="wl-phone" className={label}>Mobile</label><input id="wl-phone" type="tel" required autoFocus={!start.phone} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} className={field} /></div>
        <div><label htmlFor="wl-name" className={label}>Name</label><input id="wl-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} /></div>
      </div>
      {w && <p className="text-[15px]">Balance: <b className={w.balance > 0 ? 'text-emerald-700 dark:text-emerald-300' : ''}>{rupees(w.balance)}</b></p>}
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr] gap-3">
        <div><label htmlFor="wl-amt" className={label}>Amount (₹)</label><input id="wl-amt" type="number" min="1" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={field} /></div>
        <div><label htmlFor="wl-method" className={label}>{f.back ? 'Given back by' : 'Paid by'}</label>
          <select id="wl-method" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} className={field}>{PAYMENTS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></div>
      </div>
      <div><label htmlFor="wl-note" className={label}>Note</label><input id="wl-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={200} placeholder="Advance for the party on Sunday…" className={field} /></div>
      <label className="inline-flex items-center gap-2 text-[13px] font-bold cursor-pointer"><input type="checkbox" checked={f.back} onChange={(e) => setF({ ...f, back: e.target.checked })} className="w-4 h-4 accent-brand-800" /> Give money back from the wallet (Managers)</label>
      {w?.rows?.length > 0 && (
        <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-white/10 border-t border-slate-100 dark:border-white/10">
          {w.rows.map((x) => (
            <li key={x.id} className="py-1.5 flex items-center gap-2 text-[13px]">
              <span className="text-slate-500 w-28 shrink-0">{niceDay(x.created_at)} {niceTime(x.created_at)}</span>
              <span className="flex-1 truncate">{x.note || (x.bill_no ? `Bill #${x.bill_no}` : '')}{x.method ? ` · ${payName(x.method)}` : ''}</span>
              <span className={`font-black ${Number(x.amount) > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600'}`}>{Number(x.amount) > 0 ? '+' : '−'} {rupees(Math.abs(x.amount))}</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function BillTable({ rows, tables, fetchOrder, settings, action }) {
  const [view, setView] = useState(null);
  const print = async (id) => { const o = await fetchOrder(id); if (o) printBill(o, o, settings, tables); };
  return (
    <div className={`${softCard} overflow-x-auto`}>
      <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
        <th className={th}>Bill</th><th className={th}>Date</th><th className={th}>Order</th><th className={th}>Items</th><th className={`${th} text-right`}>Amount</th><th className={th}>Status</th><th className={th}>Payment</th><th className={th} /></tr></thead>
        <tbody className="divide-y divide-slate-100 dark:divide-white/10">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={`${td} font-black`}>{r.bill_no ? `#${r.bill_no}` : <span className="text-slate-400 font-normal">—</span>}</td>
              <td className={`${td} text-slate-600 dark:text-slate-300`}>{niceDay(r.billed_at || r.created_at)} · {niceTime(r.billed_at || r.created_at)}</td>
              <td className={td}><p className="font-bold">{orderPlace(r, tables)}</p>{r.customer_phone && <p className="text-[12px] text-slate-500">{r.customer_phone}</p>}</td>
              <td className={td}>{Number(r.items)}</td>
              <td className={`${td} text-right font-black`}>{rupees(r.total)}</td>
              <td className={td}><span className={`${pill} ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span></td>
              <td className={td}>{r.status === 'paid' ? payName(r.payment) : '—'}</td>
              <td className={`${td} text-right`}>
                <div className="inline-flex gap-1">
                  {action?.(r)}
                  <button type="button" className={iconBtn} title="View" aria-label={`View order ${r.id}`} onClick={async () => setView(await fetchOrder(r.id))}><Eye size={15} /></button>
                  {r.bill_no && <button type="button" className={iconBtn} title="Print bill" aria-label={`Print bill ${r.bill_no}`} onClick={() => print(r.id)}><Printer size={15} /></button>}
                </div>
              </td>
            </tr>
          ))}
        </tbody></table>
      {view && <OrderView order={view} tables={tables} settings={settings} onClose={() => setView(null)} />}
    </div>
  );
}

function OrderView({ order: o, tables, settings, onClose }) {
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc); }, [onClose]);
  const line = (k, v, b) => <div className={`flex text-[14px] ${b ? 'font-black text-[16px]' : ''}`}><span>{k}</span><span className="ml-auto">{v}</span></div>;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Order ${o.id}`} className="w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl bg-white dark:bg-[#1e1c26] shadow-2xl p-5 text-slate-900 dark:text-white space-y-3">
        <div className="flex items-center gap-2"><h2 className="text-[18px] font-black">{o.bill_no ? `Bill #${o.bill_no}` : `Order ${o.id}`}</h2><span className={`${pill} ${STATUS[o.status][1]}`}>{STATUS[o.status][0]}</span>
          <button type="button" onClick={onClose} aria-label="Close" className={`ml-auto ${iconBtn}`}><X size={17} /></button></div>
        <p className="text-[13px] text-slate-500">{orderPlace(o, tables)} · {niceDay(o.created_at)} {niceTime(o.created_at)}{o.waiter ? ` · ${o.waiter}` : ''}{o.customer_phone ? ` · ${o.customer_phone}` : ''}</p>
        {o.customer_address && <p className="text-[13px] text-slate-500">{o.customer_address}</p>}
        <ul className="divide-y divide-slate-100 dark:divide-white/10">{o.items.map((i) => <li key={i.id} className="py-1.5 flex text-[14px]"><span className="flex-1">{i.qty} × {i.name}</span><span className="font-bold">{rupees(i.qty * i.price)}</span></li>)}</ul>
        <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-white/10">
          {line('Subtotal', rupees(o.subtotal))}
          {Number(o.discount) > 0 && line('Discount', `− ${rupees(o.discount)}`)}
          {(o.charges || []).map((c, n) => <React.Fragment key={n}>{line(c.name, rupees(c.amount))}</React.Fragment>)}
          {Number(o.cgst) > 0 && <>{line('CGST', rupees(o.cgst))}{line('SGST', rupees(o.sgst))}</>}
          {Number(o.round_off) !== 0 && line('Round off', rupees(o.round_off))}
          {line('Total', rupees(o.total), true)}
          {o.status === 'paid' && <p className="text-[13px] text-slate-500">{o.payment === 'part' && Array.isArray(o.payment_split) ? o.payment_split.map((p) => `${payName(p.method)} ${rupees(p.amount)}`).join(' + ') : payName(o.payment)}{o.paid_at ? ` · ${niceDay(o.paid_at)} ${niceTime(o.paid_at)}` : ''}</p>}
          {o.notes && <p className="text-[13px] text-slate-500">Notes: {o.notes}</p>}
        </div>
        {o.bill_no && <button type="button" className={`w-full ${mainBtn}`} onClick={() => printBill(o, o, settings, tables)}><Printer size={15} /> Print bill</button>}
      </div>
    </div>
  );
}
