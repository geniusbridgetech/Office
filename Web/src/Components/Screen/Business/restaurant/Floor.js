import React, { useEffect, useState } from 'react';
import { Armchair, Plus, Pencil, Trash2, Users, Clock3, X, Minus, Printer, ShoppingCart, Receipt, ArrowRightLeft, Ban, Combine } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, mainBtn, iconBtn, rupees, niceTime, Empty, Modal } from '../ui';
import { KITCHEN, pill, ago, orderPlace, printKot } from './common';

/** The floor: every table as a card, Free / Running / Off, with a filter; a running table opens its order. */
export default function Floor({ data, call, canDelete, onOpen, onTakeOrder }) {
  const { tables, orders } = data;
  const [filter, setFilter] = useState('all');
  const [edit, setEdit] = useState(null);
  const orderOf = (id) => orders.find((o) => o.table_id === id);
  const shown = tables.filter((t) => {
    const o = orderOf(t.id);
    return filter === 'all' ? true : filter === 'free' ? t.active && !o : filter === 'running' ? !!o : !t.active;
  });
  const n = { all: tables.length, free: tables.filter((t) => t.active && !orderOf(t.id)).length, running: tables.filter((t) => orderOf(t.id)).length, off: tables.filter((t) => !t.active).length };
  const areas = [...new Set(shown.map((t) => t.area || ''))].sort((x, y) => (!x) - (!y) || x.localeCompare(y));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Show tables" className="inline-flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/10">
          {[['all', 'All'], ['free', 'Free'], ['running', 'Running'], ['off', 'Switched off']].map(([id, text]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id} onClick={() => setFilter(id)}
              className={`h-8 px-3 rounded-lg text-[13px] font-bold cursor-pointer ${filter === id ? 'bg-white dark:bg-[#2a2733] text-brand-800 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>{text} <span className="text-slate-400">{n[id]}</span></button>
          ))}
        </div>
        {!data.me?.captain && <button type="button" className={`ml-auto ${quietBtn}`} onClick={() => setEdit({ name: '', seats: 4, area: '', active: true })}><Plus size={15} /> Add table</button>}
      </div>

      {!tables.length ? <Empty icon={Armchair} title="No tables yet" text="Add your tables to take dine-in orders." action={<button type="button" className={quietBtn} onClick={() => setEdit({ name: '', seats: 4, area: '', active: true })}><Plus size={15} /> Add table</button>} />
        : !shown.length ? <p className={`${softCard} p-8 text-center text-[14px] text-slate-500`}>No tables here.</p>
        : areas.map((area) => (
          <section key={area || 'none'} aria-label={area || 'Tables'}>
            {areas.length > 1 && <p className="mb-2 text-[12px] font-bold uppercase tracking-wide text-slate-500">{area || 'Other'}</p>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
              {shown.filter((t) => (t.area || '') === area).map((t) => {
                const o = orderOf(t.id);
                const ready = o?.items.filter((i) => i.kitchen_status === 'ready').length || 0;
                const printed = !!o?.printed_at;
                const tone = !t.active ? 'opacity-60' : printed ? 'border-sky-300 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/20' : o ? 'border-orange-300 dark:border-orange-800 bg-orange-50/60 dark:bg-orange-950/20' : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/10';
                return (
                  <div key={t.id} className={`rounded-2xl border-2 p-3.5 ${tone}`}>
                    <button type="button" disabled={!t.active} onClick={() => (o ? onOpen(o.id) : onTakeOrder(t.id))} className="w-full text-left cursor-pointer disabled:cursor-default" aria-label={o ? `Open table ${t.name}'s order` : `Take an order on table ${t.name}`}>
                      <div className="flex items-start gap-2">
                        <p className="text-[22px] font-black leading-none text-slate-900 dark:text-white">{t.name}</p>
                        <span className={`ml-auto ${pill} ${!t.active ? 'bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300' : printed ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200' : o ? 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'}`}>{!t.active ? 'Off' : printed ? 'Bill printed' : o ? 'Running' : 'Free'}</span>
                      </div>
                      <p className="mt-1 text-[12px] text-slate-500 inline-flex items-center gap-1"><Users size={12} aria-hidden="true" /> {o?.guests ? `${o.guests} of ${t.seats}` : `${t.seats} seats`}</p>
                      <p className="mt-2 text-[17px] font-black text-slate-900 dark:text-white min-h-[24px]">{o ? rupees(o.subtotal) : ''}</p>
                      <p className="text-[12px] text-slate-500 min-h-[18px] inline-flex items-center gap-1">{o && <><Clock3 size={12} aria-hidden="true" /> {ago(o.created_at)}{o.waiter ? ` · ${o.waiter}` : ''}</>}</p>
                      <p className="text-[12px] font-bold text-emerald-700 dark:text-emerald-300 min-h-[18px]">{ready ? `${ready} ready to serve` : ''}</p>
                    </button>
                    {!data.me?.captain && <div className="mt-1 flex items-center gap-1">
                      <label className="inline-flex items-center gap-1.5 text-[12px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer" title={o ? 'Bill the running order first' : ''}>
                        <input type="checkbox" checked={!!t.active} disabled={!!o} onChange={() => call('saveRestaurantTable', { ...t, active: !t.active }, { quiet: true })} className="w-4 h-4 accent-brand-800" /> In use
                      </label>
                      <button type="button" className={`ml-auto ${iconBtn}`} title="Edit" aria-label={`Edit table ${t.name}`} onClick={() => setEdit({ ...t, active: !!t.active })}><Pencil size={14} /></button>
                      {canDelete && !o && <button type="button" className={iconBtn} title="Remove" aria-label={`Remove table ${t.name}`}
                        onClick={() => { if (window.confirm(`Remove table ${t.name}?`)) call('deleteRestaurantTable', { id: t.id }); }}><Trash2 size={14} /></button>}
                    </div>}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

      {edit && (
        <Modal title={edit.id ? `Table ${edit.name}` : 'Add a table'} onClose={() => setEdit(null)} onSubmit={async () => { if (await call('saveRestaurantTable', edit)) setEdit(null); }}>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="rt-name" className={label}>Name or number</label><input id="rt-name" autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={30} placeholder="T1" className={field} /></div>
            <div><label htmlFor="rt-seats" className={label}>Seats</label><input id="rt-seats" type="number" min="1" max="40" value={edit.seats} onChange={(e) => setEdit({ ...edit, seats: e.target.value })} className={field} /></div>
          </div>
          <div><label htmlFor="rt-area" className={label}>Area</label><input id="rt-area" value={edit.area || ''} onChange={(e) => setEdit({ ...edit, area: e.target.value })} maxLength={40} placeholder="Indoor, terrace, AC hall…" className={field} /></div>
        </Modal>
      )}
    </div>
  );
}

/**
 * A running order (dine in or takeaway) in a side panel: guest details, the dishes (change how many),
 * KOT history (reprint), move to another table, add items, bill, cancel.
 */
export function OrderPanel({ order, data, call, canDelete, onClose, onAddItems, onBill }) {
  const { tables, orders } = data;
  const [tab, setTab] = useState('items');
  const [details, setDetails] = useState(null);
  const [moving, setMoving] = useState(false);
  const [merging, setMerging] = useState(false);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !details) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose, details]);
  const freeTables = tables.filter((t) => t.active && !orders.some((o) => o.table_id === t.id));
  const otherRunning = orders.filter((o) => o.type === 'dine_in' && o.id !== order.id);
  const cancel = async () => {
    const reason = window.prompt(`Cancel ${orderPlace(order, tables)}'s order? Give a reason:`);
    if (reason === null) return;
    if (await call('closeRestaurantOrder', { id: order.id, status: 'cancelled', reason })) onClose();
  };

  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-black/40" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={orderPlace(order, tables)} className="w-full max-w-md h-full flex flex-col bg-white dark:bg-[#1e1c26] shadow-2xl text-slate-900 dark:text-white">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-slate-100 dark:border-white/10">
          <div className="min-w-0"><h2 className="text-[18px] font-black truncate">{orderPlace(order, tables)}</h2>
            <p className="text-[12px] text-slate-500">Order {order.id} · since {niceTime(order.created_at)} ({ago(order.created_at)})</p></div>
          <button type="button" onClick={onClose} aria-label="Close" className={`ml-auto ${iconBtn}`}><X size={17} /></button>
        </div>

        <div className="px-5 py-3 border-b border-slate-100 dark:border-white/10 flex items-center gap-2">
          <div className="flex-1 min-w-0 text-[13px]">
            <p className="font-bold truncate">{order.customer_name || 'Guest'}{order.guests ? ` (${order.guests})` : ''}</p>
            <p className="text-slate-500 truncate">{[order.customer_phone, order.waiter && `Waiter: ${order.waiter}`].filter(Boolean).join(' · ') || 'No details yet'}</p>
            {order.customer_address && <p className="text-slate-500 truncate" title={order.customer_address}>{order.customer_address}</p>}
          </div>
          <button type="button" className={quietBtn} onClick={() => setDetails({ customer_name: order.customer_name || '', customer_phone: order.customer_phone || '', customer_address: order.customer_address || '', guests: order.guests || '', waiter: order.waiter || '', notes: order.notes || '' })}><Pencil size={14} /> Details</button>
        </div>

        <div role="tablist" className="px-5 pt-3 flex gap-4 border-b border-slate-100 dark:border-white/10">
          {[['items', `Items (${order.items.length})`], ['kots', `KOTs (${order.kots.length})`]].map(([id, text]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={`pb-2 text-[13px] font-bold border-b-2 cursor-pointer ${tab === id ? 'border-brand-800 text-brand-800 dark:border-fuchsia-300 dark:text-fuchsia-200' : 'border-transparent text-slate-500'}`}>{text}</button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {tab === 'items' ? (order.items.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-white/10">
              {order.items.map((i) => {
                const canLess = i.kitchen_status === 'new' || canDelete;
                return (
                  <li key={i.id} className="py-2.5 flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-bold truncate">{i.name}</p>
                      <p className="text-[12px] text-slate-500">{rupees(i.price)} · KOT {i.kot_id || '–'}{i.note ? ` · ${i.note}` : ''}</p>
                      {i.includes && <p className="text-[12px] text-slate-500 truncate" title={i.includes}>{i.includes}</p>}
                    </div>
                    <span className={`${pill} ${KITCHEN[i.kitchen_status][1]}`}>{KITCHEN[i.kitchen_status][0]}</span>
                    <button type="button" disabled={!canLess} className={`${iconBtn} disabled:opacity-30`} aria-label={`One less ${i.name}`} onClick={() => call('setRestaurantItemQty', { id: i.id, qty: i.qty - 1 }, { quiet: true })}>{i.qty > 1 ? <Minus size={14} /> : <Trash2 size={14} />}</button>
                    <span className="w-5 text-center text-[14px] font-black">{i.qty}</span>
                    <button type="button" className={iconBtn} aria-label={`One more ${i.name}`} title={i.kitchen_status === 'new' ? '' : 'Sends one more to the kitchen on a new KOT'}
                      onClick={() => (i.kitchen_status === 'new'
                        ? call('setRestaurantItemQty', { id: i.id, qty: i.qty + 1 }, { quiet: true })
                        : call('addRestaurantOrderItems', { order_id: order.id, items: [i.menu_id ? { menu_id: i.menu_id, qty: 1, note: i.note } : { custom: true, name: i.name, price: i.price, gst: i.gst, qty: 1 }] }))}><Plus size={14} /></button>
                    <span className="w-16 text-right text-[14px] font-bold">{rupees(i.price * i.qty)}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="py-6 text-center text-[14px] text-slate-500">No dishes on this order.</p>) : (
            <ul className="space-y-2">
              {order.kots.map((k) => {
                const its = order.items.filter((i) => i.kot_id === k.id);
                return (
                  <li key={k.id} className="rounded-xl border border-slate-200 dark:border-white/10 p-3">
                    <div className="flex items-center gap-2"><p className="text-[14px] font-black">KOT #{k.id}</p><span className="text-[12px] text-slate-500">{niceTime(k.created_at)}</span>
                      <button type="button" className={`ml-auto ${quietBtn}`} onClick={() => printKot(order, k, tables, data)}><Printer size={14} /> Reprint</button></div>
                    <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-300">{its.map((i) => `${i.qty} × ${i.name}`).join(', ') || 'All dishes removed'}</p>
                    {k.note && <p className="text-[12px] text-slate-500">Note: {k.note}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 dark:border-white/10 space-y-2">
          <div className="flex items-center text-[15px]"><span className="font-bold">Subtotal</span><span className="ml-auto text-[20px] font-black">{rupees(order.subtotal)}</span></div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${quietBtn} h-10`} onClick={() => onAddItems(order)}><ShoppingCart size={15} /> Add items</button>
            {order.type === 'dine_in'
              ? <button type="button" className={`${quietBtn} h-10`} onClick={() => setMoving(true)} disabled={!freeTables.length}><ArrowRightLeft size={15} /> Move table</button>
              : canDelete ? <button type="button" className={`${quietBtn} h-10 text-rose-600`} onClick={cancel}><Ban size={15} /> Cancel order</button> : <span />}
          </div>
          {order.type === 'dine_in' && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={`${quietBtn} h-9`} disabled={!otherRunning.length} title={otherRunning.length ? '' : 'No other running table'} onClick={() => setMerging(true)}><Combine size={14} /> Merge table</button>
              {canDelete ? <button type="button" className={`${quietBtn} h-9 text-rose-600`} onClick={cancel}><Ban size={14} /> Cancel order</button> : <span />}
            </div>
          )}
          {data.me?.captain ? <p className="text-center text-[12px] text-slate-500">A Manager or the cashier bills this order.</p>
            : <button type="button" disabled={!order.items.length} className={`w-full ${mainBtn}`} onClick={() => onBill(order.id)}><Receipt size={16} /> Proceed to billing</button>}
        </div>
      </div>

      {details && (
        <Modal title="Guest details" onClose={() => setDetails(null)} onSubmit={async () => { if (await call('saveRestaurantOrderDetails', { id: order.id, ...details })) setDetails(null); }}>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="od-name" className={label}>Name</label><input id="od-name" autoFocus value={details.customer_name} onChange={(e) => setDetails({ ...details, customer_name: e.target.value })} maxLength={80} className={field} /></div>
            <div><label htmlFor="od-phone" className={label}>Phone</label><input id="od-phone" type="tel" value={details.customer_phone} onChange={(e) => setDetails({ ...details, customer_phone: e.target.value })} maxLength={20} className={field} /></div>
            <div><label htmlFor="od-guests" className={label}>Guests</label><input id="od-guests" type="number" min="1" max="99" value={details.guests} onChange={(e) => setDetails({ ...details, guests: e.target.value })} className={field} /></div>
            <div><label htmlFor="od-waiter" className={label}>Waiter</label><input id="od-waiter" value={details.waiter} onChange={(e) => setDetails({ ...details, waiter: e.target.value })} maxLength={60} className={field} /></div>
          </div>
          {order.type === 'delivery' && <div><label htmlFor="od-addr" className={label}>Delivery address</label><input id="od-addr" value={details.customer_address} onChange={(e) => setDetails({ ...details, customer_address: e.target.value })} maxLength={250} className={field} /></div>}
          <div><label htmlFor="od-notes" className={label}>Notes</label><input id="od-notes" value={details.notes} onChange={(e) => setDetails({ ...details, notes: e.target.value })} maxLength={200} className={field} /></div>
        </Modal>
      )}
      {merging && (
        <Modal title={`Merge ${orderPlace(order, tables)} into…`} submitText="Merge" onClose={() => setMerging(false)} onSubmit={async () => {
          const into = Number(document.getElementById('mg-table').value);
          if (into && await call('mergeRestaurantOrders', { id: order.id, into_id: into })) { setMerging(false); onClose(); }
        }}>
          <div><label htmlFor="mg-table" className={label}>Running table</label>
            <select id="mg-table" className={field}>{otherRunning.map((o) => <option key={o.id} value={o.id}>{orderPlace(o, tables)} · {rupees(o.subtotal)}</option>)}</select></div>
          <p className="text-[13px] text-slate-500">Dishes and KOTs move to that table, which gets one bill. This table is freed.</p>
        </Modal>
      )}
      {moving && (
        <Modal title="Move to another table" submitText="Move" onClose={() => setMoving(false)} onSubmit={async () => {
          const to = Number(document.getElementById('mv-table').value);
          if (to && await call('moveRestaurantOrder', { id: order.id, table_id: to })) setMoving(false);
        }}>
          <div><label htmlFor="mv-table" className={label}>Free table</label>
            <select id="mv-table" className={field}>{freeTables.map((t) => <option key={t.id} value={t.id}>{t.name}{t.area ? ` · ${t.area}` : ''}</option>)}</select></div>
        </Modal>
      )}
    </div>
  );
}
