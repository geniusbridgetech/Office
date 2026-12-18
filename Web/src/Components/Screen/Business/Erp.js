import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Boxes, Plus, Pencil, Trash2, Truck, ShoppingCart, PackageCheck, AlertTriangle, ArrowDownUp, Search, X, IndianRupee, Building2, Phone, Mail } from 'lucide-react';
import PageHero, { heroMainBtn, heroQuietBtn, softCard } from '../../Utils/PageHero';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { getCurrentUserType } from '../../Utils/roles';
import { field, label, quietBtn, iconBtn, rupees, qty, niceDay, Tabs, Stat, Empty, Loading, Modal, makeRun } from './ui';

/**
 * ERP: stock, purchase orders and vendors (Api/Route/Api/Business/Erp.js).
 *   Stock     items with quantity on hand; low stock is marked; add or take away stock by hand
 *   Purchase  purchase orders to vendors; "Received" adds their quantities to stock
 *   Vendors   who the business buys from
 */
const PO = {
  ordered: ['Ordered', 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'],
  received: ['Received', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-500 dark:bg-white/10'],
};
const low = (i) => Number(i.reorder_level) > 0 && Number(i.qty) <= Number(i.reorder_level);
const newItem = () => ({ sku: '', name: '', unit: 'pcs', qty: '', reorder_level: '', cost: '' });
const newVendor = () => ({ name: '', contact: '', phone: '', email: '', gstin: '' });

export default function Erp() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('stock');
  const [item, setItem] = useState(null);
  const [vendor, setVendor] = useState(null);
  const [adjust, setAdjust] = useState(null);
  const [po, setPo] = useState(null);
  const [find, setFind] = useState('');
  const canDelete = [1, 3].includes(getCurrentUserType());
  const load = useCallback(async () => {
    const r = await api('getErp', {}).catch(() => null);
    if (r?.error === 'False') setData(r.data); else { setData({ vendors: [], items: [], purchases: [], moves: [] }); toast.error(r?.message || 'Could not load the ERP'); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  const run = makeRun(api, toast, load);

  const items = data?.items || [];
  const vendors = data?.vendors || [];
  const purchases = data?.purchases || [];
  const shownItems = useMemo(() => { const q = find.trim().toLowerCase(); return items.filter((i) => !q || `${i.name} ${i.sku || ''}`.toLowerCase().includes(q)); }, [items, find]);
  const stockValue = items.reduce((s, i) => s + Number(i.qty) * Number(i.cost), 0);
  const startPo = () => setPo({ vendor_id: vendors[0]?.id || '', note: '', lines: [{ item_id: items[0]?.id || '', qty: '', cost: items[0]?.cost || '' }] });

  return (
    <div className="w-full max-w-[1180px] mx-auto space-y-4">
      <PageHero icon={Boxes} title="ERP" text="Stock, purchase orders and vendors."
        actions={<>
          <button type="button" className={heroQuietBtn} onClick={() => setVendor(newVendor())}><Plus size={17} /> Add vendor</button>
          <button type="button" className={heroQuietBtn} onClick={() => setItem(newItem())}><Plus size={17} /> Add item</button>
          <button type="button" className={heroMainBtn} disabled={!vendors.length || !items.length} title={vendors.length && items.length ? undefined : 'Add a vendor and an item first'} onClick={startPo}><ShoppingCart size={17} /> New purchase</button>
        </>}>
        <Tabs value={tab} onChange={setTab} tabs={[['stock', 'Stock', items.length], ['purchase', 'Purchase', purchases.filter((p) => p.status === 'ordered').length], ['vendors', 'Vendors', vendors.length]]} />
      </PageHero>

      {!data ? <Loading /> : (<>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <Stat icon={Boxes} label="Stock items" value={items.length} tone="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" />
          <Stat icon={AlertTriangle} label="Low stock" value={items.filter(low).length} tone="bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" />
          <Stat icon={Truck} label="Orders on the way" value={purchases.filter((p) => p.status === 'ordered').length} tone="bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300" />
          <Stat icon={IndianRupee} label="Stock value" value={rupees(stockValue)} tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" />
        </div>

        {tab === 'stock' && (items.length ? (
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4">
            <section className={`${softCard} overflow-hidden`}>
              <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-white/10">
                <h2 className="text-[16px] font-black">Stock</h2>
                <label className="ml-auto relative w-60 max-w-full">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find an item or SKU" aria-label="Find an item or SKU" className={`${field} h-9 pl-9`} />
                </label>
              </div>
              <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[14px]">
                <thead><tr className="text-left text-[12px] uppercase tracking-wide text-slate-500 border-b border-slate-100 dark:border-white/10">
                  <th className="px-4 py-2 font-bold">Item</th><th className="px-2 py-2 font-bold text-right">In stock</th><th className="px-2 py-2 font-bold text-right">Reorder at</th><th className="px-2 py-2 font-bold text-right">Cost</th><th className="px-4 py-2" aria-label="Actions" />
                </tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                  {shownItems.map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-2.5"><p className="font-bold text-slate-900 dark:text-white">{i.name}</p>{i.sku && <p className="text-[12px] text-slate-500">{i.sku}</p>}</td>
                      <td className="px-2 py-2.5 text-right whitespace-nowrap"><span className={`font-black ${low(i) ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>{qty(i.qty)}</span> <span className="text-slate-500">{i.unit}</span>
                        {low(i) && <span className="ml-1.5 inline-flex items-center h-5 px-1.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-bold">Low</span>}</td>
                      <td className="px-2 py-2.5 text-right text-slate-600 dark:text-slate-300">{qty(i.reorder_level)}</td>
                      <td className="px-2 py-2.5 text-right text-slate-600 dark:text-slate-300">{rupees(i.cost)}</td>
                      <td className="px-4 py-2.5"><div className="flex justify-end gap-1">
                        <button type="button" className={quietBtn} onClick={() => setAdjust({ item: i, change: '', way: 'in', reason: '' })}><ArrowDownUp size={14} /> Adjust</button>
                        <button type="button" className={iconBtn} title="Edit" aria-label={`Edit ${i.name}`} onClick={() => setItem({ ...i })}><Pencil size={15} /></button>
                        {canDelete && <button type="button" className={iconBtn} title="Remove" aria-label={`Remove ${i.name}`} onClick={() => { if (window.confirm(`Remove ${i.name}?`)) run('deleteErpItem', { id: i.id }); }}><Trash2 size={15} /></button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              {!shownItems.length && <p className="px-4 py-8 text-center text-[14px] text-slate-500">No item matches.</p>}
            </section>
            <section className={`${softCard} overflow-hidden self-start`}>
              <h2 className="px-4 py-3 border-b border-slate-100 dark:border-white/10 text-[16px] font-black">Recent stock changes</h2>
              {data.moves.length ? (
                <ul className="divide-y divide-slate-100 dark:divide-white/10">
                  {data.moves.map((m) => (
                    <li key={m.id} className="px-4 py-2.5 flex items-center gap-2 text-[13px]">
                      <div className="flex-1 min-w-0"><p className="font-bold text-slate-900 dark:text-white truncate">{m.item_name}</p><p className="text-slate-500 truncate">{m.reason} · {niceDay(m.created_at)}</p></div>
                      <span className={`font-black ${Number(m.change_qty) > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{Number(m.change_qty) > 0 ? '+' : ''}{qty(m.change_qty)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-4 py-8 text-center text-[13px] text-slate-500">No changes yet.</p>}
            </section>
          </div>
        ) : <Empty icon={Boxes} title="No stock items yet" text="Add what you keep in stock, with the level to reorder at." action={<button type="button" className={quietBtn} onClick={() => setItem(newItem())}><Plus size={15} /> Add item</button>} />)}

        {tab === 'purchase' && (purchases.length ? (
          <div className="space-y-3">
            {purchases.map((p) => (
              <section key={p.id} className={`${softCard} p-4`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="text-[16px] font-black text-slate-900 dark:text-white">PO-{p.id}</span>
                  <span className="text-[14px] text-slate-600 dark:text-slate-300">{p.vendor_name || 'Vendor removed'}</span>
                  <span className="text-[13px] text-slate-500">{niceDay(p.created_at)}{p.received_at ? ` · received ${niceDay(p.received_at)}` : ''}</span>
                  <span className={`h-6 px-2.5 rounded-full text-[12px] font-bold leading-6 ${PO[p.status][1]}`}>{PO[p.status][0]}</span>
                  <span className="ml-auto text-[16px] font-black">{rupees(p.total)}</span>
                </div>
                <ul className="mt-2 text-[13px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                  {p.lines.map((l) => <li key={l.id}>{qty(l.qty)} {l.unit} {l.item_name} <span className="text-slate-400">@ {rupees(l.cost)}</span></li>)}
                </ul>
                {p.note && <p className="mt-1 text-[13px] text-slate-500">{p.note}</p>}
                {p.status === 'ordered' && (
                  <div className="mt-3 flex gap-2">
                    <button type="button" className={quietBtn} onClick={() => run('setErpPurchaseStatus', { id: p.id, status: 'received' })}><PackageCheck size={15} /> Received</button>
                    <button type="button" className={quietBtn} onClick={() => { if (window.confirm(`Cancel PO-${p.id}?`)) run('setErpPurchaseStatus', { id: p.id, status: 'cancelled' }); }}><X size={15} /> Cancel</button>
                  </div>
                )}
              </section>
            ))}
          </div>
        ) : <Empty icon={ShoppingCart} title="No purchase orders yet" text={vendors.length && items.length ? 'Use New purchase to order stock from a vendor.' : 'Add a vendor and a stock item first.'} />)}

        {tab === 'vendors' && (vendors.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
            {vendors.map((v) => (
              <div key={v.id} className={`${softCard} p-4`}>
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 flex items-center justify-center shrink-0"><Building2 size={18} /></span>
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-black text-slate-900 dark:text-white truncate">{v.name}</p>
                    <p className="text-[13px] text-slate-500 truncate">{v.contact || 'No contact person'}{v.gstin ? ` · GSTIN ${v.gstin}` : ''}</p>
                  </div>
                  <button type="button" className={iconBtn} title="Edit" aria-label={`Edit ${v.name}`} onClick={() => setVendor({ ...v })}><Pencil size={15} /></button>
                  {canDelete && <button type="button" className={iconBtn} title="Remove" aria-label={`Remove ${v.name}`} onClick={() => { if (window.confirm(`Remove ${v.name}?`)) run('deleteErpVendor', { id: v.id }); }}><Trash2 size={15} /></button>}
                </div>
                <div className="mt-3 space-y-1 text-[13px] text-slate-600 dark:text-slate-300">
                  {v.phone && <p className="flex items-center gap-2"><Phone size={13} className="text-slate-400" /> {v.phone}</p>}
                  {v.email && <p className="flex items-center gap-2 truncate"><Mail size={13} className="text-slate-400" /> {v.email}</p>}
                </div>
              </div>
            ))}
          </div>
        ) : <Empty icon={Truck} title="No vendors yet" text="Add the suppliers you buy from." action={<button type="button" className={quietBtn} onClick={() => setVendor(newVendor())}><Plus size={15} /> Add vendor</button>} />)}
      </>)}

      {item && (
        <Modal title={item.id ? item.name : 'Add a stock item'} onClose={() => setItem(null)} onSubmit={async () => { if (await run('saveErpItem', item)) setItem(null); }}>
          <div><label htmlFor="ei-name" className={label}>Item</label><input id="ei-name" autoFocus value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} maxLength={100} className={field} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="ei-sku" className={label}>SKU or code</label><input id="ei-sku" value={item.sku || ''} onChange={(e) => setItem({ ...item, sku: e.target.value })} maxLength={40} className={field} /></div>
            <div><label htmlFor="ei-unit" className={label}>Unit</label>
              <select id="ei-unit" value={item.unit} onChange={(e) => setItem({ ...item, unit: e.target.value })} className={field}>
                {['pcs', 'kg', 'g', 'litre', 'ml', 'box', 'pack', 'metre'].map((u) => <option key={u}>{u}</option>)}
              </select></div>
            {!item.id && <div><label htmlFor="ei-qty" className={label}>Opening stock</label><input id="ei-qty" type="number" min="0" step="any" value={item.qty} onChange={(e) => setItem({ ...item, qty: e.target.value })} className={field} /></div>}
            <div><label htmlFor="ei-reorder" className={label}>Reorder at</label><input id="ei-reorder" type="number" min="0" step="any" value={item.reorder_level} onChange={(e) => setItem({ ...item, reorder_level: e.target.value })} className={field} /></div>
            <div className={item.id ? '' : 'col-span-2'}><label htmlFor="ei-cost" className={label}>Cost per unit (₹)</label><input id="ei-cost" type="number" min="0" step="any" value={item.cost} onChange={(e) => setItem({ ...item, cost: e.target.value })} className={field} /></div>
          </div>
        </Modal>
      )}
      {adjust && (
        <Modal title={`Adjust ${adjust.item.name}`} submitText="Update stock" onClose={() => setAdjust(null)}
          onSubmit={async () => { const n = Math.abs(Number(adjust.change) || 0); if (await run('adjustErpStock', { item_id: adjust.item.id, change: adjust.way === 'in' ? n : -n, reason: adjust.reason })) setAdjust(null); }}>
          <p className="text-[14px] text-slate-600 dark:text-slate-300">In stock now: <b>{qty(adjust.item.qty)} {adjust.item.unit}</b></p>
          <div role="radiogroup" aria-label="Add or take away" className="grid grid-cols-2 gap-2">
            {[['in', 'Add stock'], ['out', 'Take away']].map(([w, t]) => (
              <button key={w} type="button" role="radio" aria-checked={adjust.way === w} onClick={() => setAdjust({ ...adjust, way: w })}
                className={`h-10 rounded-lg border-2 text-[14px] font-bold cursor-pointer ${adjust.way === w ? 'border-brand-800 bg-brand-800/5 dark:border-fuchsia-300' : 'border-slate-200 dark:border-white/10'}`}>{t}</button>
            ))}
          </div>
          <div><label htmlFor="ea-qty" className={label}>How many ({adjust.item.unit})</label><input id="ea-qty" autoFocus type="number" min="0" step="any" value={adjust.change} onChange={(e) => setAdjust({ ...adjust, change: e.target.value })} className={field} /></div>
          <div><label htmlFor="ea-reason" className={label}>Why</label><input id="ea-reason" value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} maxLength={120} placeholder="Used, damaged, stock count…" className={field} /></div>
        </Modal>
      )}
      {vendor && (
        <Modal title={vendor.id ? vendor.name : 'Add a vendor'} onClose={() => setVendor(null)} onSubmit={async () => { if (await run('saveErpVendor', vendor)) setVendor(null); }}>
          <div><label htmlFor="ev-name" className={label}>Company</label><input id="ev-name" autoFocus value={vendor.name} onChange={(e) => setVendor({ ...vendor, name: e.target.value })} maxLength={100} className={field} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="ev-contact" className={label}>Contact person</label><input id="ev-contact" value={vendor.contact || ''} onChange={(e) => setVendor({ ...vendor, contact: e.target.value })} maxLength={100} className={field} /></div>
            <div><label htmlFor="ev-phone" className={label}>Phone</label><input id="ev-phone" type="tel" value={vendor.phone || ''} onChange={(e) => setVendor({ ...vendor, phone: e.target.value })} maxLength={30} className={field} /></div>
            <div><label htmlFor="ev-email" className={label}>Email</label><input id="ev-email" type="email" value={vendor.email || ''} onChange={(e) => setVendor({ ...vendor, email: e.target.value })} maxLength={150} className={field} /></div>
            <div><label htmlFor="ev-gstin" className={label}>GSTIN</label><input id="ev-gstin" value={vendor.gstin || ''} onChange={(e) => setVendor({ ...vendor, gstin: e.target.value })} maxLength={20} className={field} /></div>
          </div>
        </Modal>
      )}
      {po && (
        <Modal wide title="New purchase order" submitText="Create purchase order" onClose={() => setPo(null)}
          onSubmit={async () => { if (await run('saveErpPurchase', po)) { setPo(null); setTab('purchase'); } }}>
          <div><label htmlFor="ep-vendor" className={label}>Vendor</label>
            <select id="ep-vendor" value={po.vendor_id} onChange={(e) => setPo({ ...po, vendor_id: Number(e.target.value) })} className={field}>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select></div>
          <div>
            <p className={label}>Items</p>
            <div className="space-y-2">
              {po.lines.map((l, n) => {
                const set = (patch) => setPo({ ...po, lines: po.lines.map((x, k) => (k === n ? { ...x, ...patch } : x)) });
                return (
                  <div key={n} className="grid grid-cols-[1fr_100px_120px_32px] gap-2 items-center">
                    <select aria-label={`Item ${n + 1}`} value={l.item_id} onChange={(e) => { const it = items.find((x) => x.id === Number(e.target.value)); set({ item_id: Number(e.target.value), cost: it?.cost ?? l.cost }); }} className={field}>
                      {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                    </select>
                    <input aria-label={`Quantity ${n + 1}`} type="number" min="0" step="any" placeholder="Qty" value={l.qty} onChange={(e) => set({ qty: e.target.value })} className={field} />
                    <input aria-label={`Cost ${n + 1}`} type="number" min="0" step="any" placeholder="₹ each" value={l.cost} onChange={(e) => set({ cost: e.target.value })} className={field} />
                    <button type="button" className={iconBtn} aria-label={`Remove line ${n + 1}`} disabled={po.lines.length === 1} onClick={() => setPo({ ...po, lines: po.lines.filter((_, k) => k !== n) })}><X size={15} /></button>
                  </div>
                );
              })}
            </div>
            <button type="button" className={`mt-2 ${quietBtn}`} onClick={() => setPo({ ...po, lines: [...po.lines, { item_id: items[0]?.id || '', qty: '', cost: items[0]?.cost || '' }] })}><Plus size={14} /> Add line</button>
            <p className="mt-2 text-right text-[15px] font-black">Total {rupees(po.lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0))}</p>
          </div>
          <div><label htmlFor="ep-note" className={label}>Note</label><input id="ep-note" value={po.note} onChange={(e) => setPo({ ...po, note: e.target.value })} maxLength={255} className={field} /></div>
        </Modal>
      )}
    </div>
  );
}
