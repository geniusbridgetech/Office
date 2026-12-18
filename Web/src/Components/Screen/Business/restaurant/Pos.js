import React, { useEffect, useMemo, useState } from 'react';
import { Search, Star, Plus, Minus, Trash2, Send, ShoppingBag, Armchair, X, PenLine, Bike, Printer, PauseCircle, Layers } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, mainBtn, quietBtn, iconBtn, rupees, Modal } from '../ui';
import { printKot, orderPlace } from './common';

export const VegMark = ({ veg }) => (
  <span className={`w-3.5 h-3.5 rounded-[3px] border-2 flex items-center justify-center shrink-0 ${veg ? 'border-emerald-600' : 'border-rose-700'}`} title={veg ? 'Veg' : 'Non-veg'} aria-label={veg ? 'Veg' : 'Non-veg'}>
    <span className={`w-1.5 h-1.5 rounded-full ${veg ? 'bg-emerald-600' : 'bg-rose-700'}`} />
  </span>
);

/** Up to three orders put on hold on this device (H1–H3), so the counter can take the next guest and come back. */
const HOLD_KEY = 'rest.hold';
const readHolds = () => { try { const h = JSON.parse(localStorage.getItem(HOLD_KEY) || '[]'); return [0, 1, 2].map((i) => h[i] || null); } catch { return [null, null, null]; } };

/**
 * Take an order: pick dishes from the menu (by category, favourites or search by name / short code),
 * then send them to the kitchen as a KOT, on a table (dine in) or as a takeaway.
 * A dish with sizes asks which one; a combo shows what is in it. The order can be put on hold (H1–H3).
 * `target` comes from "Add items" on a running order: { order_id } or { table_id }.
 */
export default function Pos({ data, call, target, setTarget, onBill }) {
  const { menu, categories, tables, orders } = data;
  const [cat, setCat] = useState(menu.some((m) => m.favourite) ? '★' : '');
  const [q, setQ] = useState('');
  const [cart, setCart] = useState([]); // [{ key, menu_id | custom, name, price, gst, qty, note }]
  const [type, setType] = useState('dine_in');
  const [tableId, setTableId] = useState('');
  const [guest, setGuest] = useState({ customer_name: '', customer_phone: '', customer_address: '' });
  const [notes, setNotes] = useState('');
  const [custom, setCustom] = useState(null);
  const [sizeOf, setSizeOf] = useState(null); // a dish with sizes, waiting for one to be chosen
  const [holds, setHolds] = useState(readHolds);
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { localStorage.setItem(HOLD_KEY, JSON.stringify(holds)); } catch { /* storage blocked */ } }, [holds]);

  // a running order picked from Tables / Takeaway
  const running = target?.order_id ? orders.find((o) => o.id === target.order_id) : null;
  const tId = target?.table_id || (type === 'dine_in' ? Number(tableId) : 0);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return menu.filter((m) => (s ? m.name.toLowerCase().includes(s) || String(m.short_code || '').toLowerCase() === s
      : cat === '★' ? m.favourite : cat ? m.category === cat : true));
  }, [menu, q, cat]);
  const counts = useMemo(() => menu.reduce((c, m) => ({ ...c, [m.category]: (c[m.category] || 0) + 1 }), {}), [menu]);

  const sizes = (m) => (Array.isArray(m.variants) ? m.variants : []);
  const qtyOf = (id) => cart.filter((c) => c.menu_id === id).reduce((s, c) => s + c.qty, 0);
  const add = (m, n = 1, v = null) => setCart((c) => {
    const key = v ? `m${m.id}:${v.name}` : `m${m.id}`;
    const i = c.findIndex((x) => x.key === key);
    if (i < 0) return n > 0 ? [...c, { key, menu_id: m.id, variant: v?.name || null, name: v ? `${m.name} (${v.name})` : m.name, price: Number(v ? v.price : m.price), gst: Number(m.gst), qty: n }] : c;
    const qty = c[i].qty + n;
    return qty > 0 ? c.map((x, j) => (j === i ? { ...x, qty } : x)) : c.filter((_, j) => j !== i);
  });
  const pick = (m) => (sizes(m).length ? setSizeOf(m) : add(m));
  const comboText = (m) => (Array.isArray(m.combo) && m.combo.length ? m.combo.map((c) => `${c.qty} × ${menu.find((x) => x.id === Number(c.menu_id))?.name || '?'}`).join(', ') : '');

  /** H1–H3: an empty slot takes the current order; a full one brings its order back (swapping with the current one). */
  const hold = (n) => {
    const slot = holds[n];
    const now = cart.length ? { cart, type, tableId, guest, notes, at: Date.now() } : null;
    if (!slot && !now) return;
    setHolds((h) => h.map((x, i) => (i === n ? now : x)));
    if (slot) { setCart(slot.cart || []); setType(slot.type || 'dine_in'); setTableId(slot.tableId || ''); setGuest(slot.guest || { customer_name: '', customer_phone: '', customer_address: '' }); setNotes(slot.notes || ''); }
    else { setCart([]); setNotes(''); setGuest({ customer_name: '', customer_phone: '', customer_address: '' }); setTableId(''); }
  };
  const bump = (key, n) => setCart((c) => c.map((x) => (x.key === key ? { ...x, qty: x.qty + n } : x)).filter((x) => x.qty > 0));
  const total = cart.reduce((s, x) => s + x.qty * x.price, 0);

  const freeTables = tables.filter((t) => t.active);
  const busyTable = (id) => orders.some((o) => o.table_id === id && o.status === 'open');

  const send = async (thenBill, printIt) => {
    if (!cart.length) return;
    if (!running && (target?.table_id || type === 'dine_in') && !tId) { document.getElementById('pos-table')?.focus(); return; }
    if (!running && !target?.table_id && type === 'delivery' && !guest.customer_address.trim()) { document.getElementById('pos-addr')?.focus(); return; }
    setBusy(true);
    const payload = {
      items: cart.map((x) => (x.custom ? { custom: true, name: x.name, price: x.price, gst: x.gst, qty: x.qty, note: x.note } : { menu_id: x.menu_id, variant: x.variant, qty: x.qty, note: x.note })),
      notes,
      ...(running ? { order_id: running.id } : target?.table_id || type === 'dine_in' ? { type: 'dine_in', table_id: tId } : { type, ...guest }),
    };
    const r = await call('addRestaurantOrderItems', payload, { noReload: true });
    setBusy(false);
    if (!r) return;
    const fresh = await r.reload();
    const order = fresh?.orders?.find((o) => o.id === r.data.order_id);
    if (printIt && order) { const kot = order.kots.find((k) => k.id === r.data.kot_id); if (kot) printKot(order, kot, tables, data); }
    setCart([]); setNotes(''); setGuest({ customer_name: '', customer_phone: '', customer_address: '' }); setTableId(''); setTarget(null);
    if (thenBill && order) onBill(order.id);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr_340px] gap-3 items-start">
      {/* categories */}
      <nav aria-label="Menu categories" className={`${softCard} p-2 lg:sticky lg:top-3 flex lg:flex-col gap-1 overflow-x-auto lg:max-h-[calc(100vh-150px)] lg:overflow-y-auto`}>
        {[['', 'All items', menu.length], ...(menu.some((m) => m.favourite) ? [['★', 'Favourites', menu.filter((m) => m.favourite).length]] : []),
          ...categories.map((c) => [c.name, c.name, counts[c.name] || 0])].map(([id, text, n]) => (
          <button key={id || 'all'} type="button" onClick={() => { setCat(id); setQ(''); }} aria-pressed={!q && cat === id}
            className={`shrink-0 text-left px-3 py-2 rounded-lg cursor-pointer ${!q && cat === id ? 'bg-brand-800 text-white' : 'hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200'}`}>
            <span className="block text-[13px] font-bold whitespace-nowrap">{text}</span>
            <span className={`block text-[11px] ${!q && cat === id ? 'text-white/75' : 'text-slate-500'}`}>{n} items</span>
          </button>
        ))}
      </nav>

      {/* dishes */}
      <section aria-label="Dishes" className="space-y-3 min-w-0">
        <div className="flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Search dishes</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or short code…" className={`${field} pl-9`} />
          </label>
          <button type="button" className={`${quietBtn} h-10`} onClick={() => setCustom({ name: '', price: '', gst: 5, qty: 1 })}><PenLine size={15} /> Custom item</button>
        </div>
        {list.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-2">
            {list.map((m) => {
              const n = qtyOf(m.id);
              return (
                <div key={m.id} className={`${softCard} p-3 flex flex-col gap-2 ${!m.available ? 'opacity-55' : n ? 'ring-2 ring-brand-800/50 dark:ring-fuchsia-300/50' : ''}`}>
                  <div className="flex items-start gap-1.5">
                    <span className="mt-0.5"><VegMark veg={!!m.veg} /></span>
                    <p className="flex-1 text-[14px] font-bold leading-snug text-slate-900 dark:text-white">{m.name}</p>
                    {!!m.favourite && <Star size={14} className="text-amber-500 fill-amber-400 shrink-0" aria-label="Favourite" />}
                  </div>
                  {comboText(m) && <p className="-mt-1 text-[11px] text-slate-500 leading-snug inline-flex gap-1"><Layers size={12} className="shrink-0 mt-0.5" aria-hidden="true" />{comboText(m)}</p>}
                  {sizes(m).length > 0 && <p className="-mt-1 text-[11px] text-slate-500">{sizes(m).map((v) => v.name).join(' · ')}</p>}
                  <div className="mt-auto flex items-center gap-1">
                    <span className="text-[15px] font-black text-slate-900 dark:text-white">{sizes(m).length ? `from ${rupees(Math.min(...sizes(m).map((v) => Number(v.price))))}` : rupees(m.price)}</span>
                    {m.short_code && <span className="text-[11px] text-slate-400">#{m.short_code}</span>}
                    <span className="ml-auto" />
                    {!m.available ? <span className="text-[12px] font-bold text-rose-600">Sold out</span> : sizes(m).length ? (
                      <button type="button" className={quietBtn} onClick={() => pick(m)} aria-label={`Add ${m.name}, choose a size`}>{n ? `${n} · Add` : 'Add'}</button>
                    ) : n ? (<>
                      <button type="button" className={`${iconBtn} border border-slate-200 dark:border-white/15`} aria-label={`One less ${m.name}`} onClick={() => add(m, -1)}><Minus size={14} /></button>
                      <span className="w-6 text-center text-[14px] font-black" aria-live="polite">{n}</span>
                      <button type="button" className={`${iconBtn} border border-slate-200 dark:border-white/15`} aria-label={`One more ${m.name}`} onClick={() => add(m)}><Plus size={14} /></button>
                    </>) : <button type="button" className={quietBtn} onClick={() => pick(m)} aria-label={`Add ${m.name}`}>Add</button>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : <p className={`${softCard} p-8 text-center text-[14px] text-slate-500`}>{menu.length ? 'No dish matches.' : 'The menu is empty. Add dishes under Products.'}</p>}
      </section>

      {/* the cart */}
      <aside aria-label="New order" className={`${softCard} p-4 space-y-3 lg:sticky lg:top-3`}>
        {running || target?.table_id ? (
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/30 text-orange-800 dark:text-orange-200">
            <Armchair size={16} aria-hidden="true" />
            <p className="text-[13px] font-bold flex-1">Adding to {running ? orderPlace(running, tables) : `Table ${tables.find((t) => t.id === target.table_id)?.name}`}</p>
            <button type="button" className={iconBtn} aria-label="Start a new order instead" onClick={() => setTarget(null)}><X size={15} /></button>
          </div>
        ) : (<>
          <div role="radiogroup" aria-label="Order type" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/10">
            {[['dine_in', 'Dine in', Armchair], ['delivery', 'Delivery', Bike], ['takeaway', 'Pick up', ShoppingBag]].map(([id, text, Icon]) => (
              <button key={id} type="button" role="radio" aria-checked={type === id} onClick={() => setType(id)}
                className={`h-9 rounded-lg text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${type === id ? 'bg-white dark:bg-[#2a2733] text-brand-800 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}><Icon size={15} /> {text}</button>
            ))}
          </div>
          {type === 'dine_in' ? (
            <div><label htmlFor="pos-table" className={label}>Table</label>
              <select id="pos-table" value={tableId} onChange={(e) => setTableId(e.target.value)} className={field}>
                <option value="">Choose a table…</option>
                {freeTables.map((t) => <option key={t.id} value={t.id}>{t.name}{busyTable(t.id) ? ' · running (adds to it)' : ''}{t.area ? ` · ${t.area}` : ''}</option>)}
              </select></div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div><label htmlFor="pos-phone" className={label}>Mobile</label><input id="pos-phone" type="tel" value={guest.customer_phone} onChange={(e) => setGuest({ ...guest, customer_phone: e.target.value })}
                onBlur={async () => {
                  // a returning customer: fill in their name and address
                  const phone = guest.customer_phone.trim();
                  if (phone.length < 6 || (guest.customer_name && guest.customer_address)) return;
                  const r = await call('getRestaurantCustomers', { phone }, { quiet: true, noReload: true });
                  if (r?.data) setGuest((g) => ({ ...g, customer_name: g.customer_name || r.data.name || '', customer_address: g.customer_address || r.data.address || '' }));
                }} maxLength={20} className={field} /></div>
              <div><label htmlFor="pos-name" className={label}>Name</label><input id="pos-name" value={guest.customer_name} onChange={(e) => setGuest({ ...guest, customer_name: e.target.value })} maxLength={80} className={field} /></div>
              {type === 'delivery' && <div className="col-span-2"><label htmlFor="pos-addr" className={label}>Delivery address</label>
                <textarea id="pos-addr" rows={2} value={guest.customer_address} onChange={(e) => setGuest({ ...guest, customer_address: e.target.value })} maxLength={250} className={`${field} h-auto py-2`} /></div>}
            </div>
          )}
        </>)}

        {!running && !target?.table_id && (
          <div className="flex items-center gap-1.5" role="group" aria-label="Orders on hold">
            <PauseCircle size={15} className="text-slate-400" aria-hidden="true" />
            {holds.map((h, n) => (
              <button key={n} type="button" onClick={() => hold(n)} disabled={!h && !cart.length}
                title={h ? `Bring back the order on hold (${h.cart.reduce((s, x) => s + x.qty, 0)} items)${cart.length ? '; this order goes on hold instead' : ''}` : cart.length ? 'Put this order on hold' : 'Empty'}
                aria-label={h ? `Bring back hold ${n + 1}` : `Hold this order in slot ${n + 1}`}
                className={`h-8 min-w-[44px] px-2 rounded-lg text-[12px] font-black border cursor-pointer disabled:cursor-default disabled:opacity-40 ${h ? 'bg-amber-100 border-amber-300 text-amber-900 dark:bg-amber-900/40 dark:border-amber-700 dark:text-amber-100' : 'border-dashed border-slate-300 dark:border-white/20 text-slate-500'}`}>
                H{n + 1}{h ? ` · ${h.cart.reduce((s, x) => s + x.qty, 0)}` : ''}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center"><p className="text-[13px] font-bold text-slate-800 dark:text-slate-200">{cart.length ? `${cart.reduce((s, x) => s + x.qty, 0)} items` : 'No items yet'}</p>
          {cart.length > 0 && <button type="button" className="ml-auto text-[12px] font-bold text-rose-600 inline-flex items-center gap-1 cursor-pointer" onClick={() => setCart([])}><Trash2 size={13} /> Clear</button>}</div>
        <ul className="space-y-2 max-h-[38vh] overflow-y-auto">
          {cart.map((x) => (
            <li key={x.key} className="rounded-lg border border-slate-200 dark:border-white/10 p-2">
              <div className="flex items-center gap-1">
                <div className="flex-1 min-w-0"><p className="text-[13px] font-bold truncate">{x.name}</p><p className="text-[12px] text-slate-500">{x.qty} × {rupees(x.price)}</p></div>
                <button type="button" className={iconBtn} aria-label={`One less ${x.name}`} onClick={() => bump(x.key, -1)}><Minus size={14} /></button>
                <span className="w-5 text-center text-[13px] font-black">{x.qty}</span>
                <button type="button" className={iconBtn} aria-label={`One more ${x.name}`} onClick={() => bump(x.key, 1)}><Plus size={14} /></button>
              </div>
              <input value={x.note || ''} onChange={(e) => setCart((c) => c.map((y) => (y.key === x.key ? { ...y, note: e.target.value } : y)))} maxLength={120}
                placeholder="Note for the kitchen (less spicy…)" aria-label={`Note for ${x.name}`} className="mt-1 w-full h-8 px-2 rounded-md bg-slate-50 dark:bg-white/5 text-[12px] focus:outline-none focus:ring-2 focus:ring-brand-800/30" />
            </li>
          ))}
        </ul>
        <div><label htmlFor="pos-notes" className={label}>Order note</label>
          <input id="pos-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} placeholder="Printed on the KOT" className={field} /></div>
        <div className="flex items-center text-[15px]"><span className="font-bold">Total</span><span className="ml-auto text-[18px] font-black">{rupees(total)}</span></div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy || !cart.length} onClick={() => send(false, false)} className={mainBtn}><Send size={15} /> KOT</button>
          <button type="button" disabled={busy || !cart.length} onClick={() => send(false, true)} className={mainBtn}><Printer size={15} /> KOT &amp; Print</button>
        </div>
        {!running && type !== 'dine_in' && !data.me?.captain && <button type="button" disabled={busy || !cart.length} onClick={() => send(true, false)} className={`w-full ${quietBtn} h-10`}>KOT &amp; bill now</button>}
      </aside>

      {sizeOf && (
        <Modal title={`${sizeOf.name}: choose a size`} onClose={() => setSizeOf(null)} submitText="Done" onSubmit={() => setSizeOf(null)}>
          <div className="grid grid-cols-2 gap-2">
            {sizes(sizeOf).map((v) => {
              const inCart = cart.find((c) => c.key === `m${sizeOf.id}:${v.name}`)?.qty || 0;
              return (
                <div key={v.name} className={`rounded-xl border-2 p-3 ${inCart ? 'border-brand-800 dark:border-fuchsia-300' : 'border-slate-200 dark:border-white/10'}`}>
                  <p className="text-[14px] font-bold">{v.name}</p>
                  <p className="text-[15px] font-black">{rupees(v.price)}</p>
                  <div className="mt-2 flex items-center gap-1">
                    {inCart ? (<>
                      <button type="button" className={`${iconBtn} border border-slate-200 dark:border-white/15`} aria-label={`One less ${v.name}`} onClick={() => add(sizeOf, -1, v)}><Minus size={14} /></button>
                      <span className="w-6 text-center text-[14px] font-black">{inCart}</span>
                      <button type="button" className={`${iconBtn} border border-slate-200 dark:border-white/15`} aria-label={`One more ${v.name}`} onClick={() => add(sizeOf, 1, v)}><Plus size={14} /></button>
                    </>) : <button type="button" className={quietBtn} onClick={() => add(sizeOf, 1, v)}>Add</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </Modal>
      )}

      {custom && (
        <Modal title="Custom item" onClose={() => setCustom(null)} submitText="Add to order" onSubmit={() => {
          if (!custom.name.trim() || !(Number(custom.price) >= 0)) return;
          setCart((c) => [...c, { key: `c${Date.now()}`, custom: true, name: custom.name.trim(), price: Number(custom.price) || 0, gst: Number(custom.gst) || 0, qty: Math.max(1, Number(custom.qty) || 1) }]);
          setCustom(null);
        }}>
          <div><label htmlFor="ci-name" className={label}>Item</label><input id="ci-name" autoFocus required value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} maxLength={80} className={field} /></div>
          <div className="grid grid-cols-3 gap-3">
            <div><label htmlFor="ci-price" className={label}>Price (₹)</label><input id="ci-price" required type="number" min="0" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })} className={field} /></div>
            <div><label htmlFor="ci-gst" className={label}>GST %</label><select id="ci-gst" value={custom.gst} onChange={(e) => setCustom({ ...custom, gst: e.target.value })} className={field}>{[0, 5, 12, 18, 28].map((g) => <option key={g}>{g}</option>)}</select></div>
            <div><label htmlFor="ci-qty" className={label}>Qty</label><input id="ci-qty" type="number" min="1" max="99" value={custom.qty} onChange={(e) => setCustom({ ...custom, qty: e.target.value })} className={field} /></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
