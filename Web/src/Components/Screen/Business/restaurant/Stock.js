import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Package, Plus, Pencil, Trash2, Search, ArrowDownToLine, Trash, ClipboardCheck, ChefHat, X, AlertTriangle } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, iconBtn, rupees, niceDay, niceTime, isoDay, addDays, Empty, Loading, Modal, Stat } from '../ui';
import { pill, PAYMENTS } from './common';
import { VegMark } from './Pos';

const th = 'px-3 py-2.5 text-left text-[12px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap';
const td = 'px-3 py-2 text-[14px] whitespace-nowrap';
/** 1.5 → "1.5", 0.125 → "0.125" (stock keeps three decimals) */
export const amt = (n) => (Math.round((Number(n) || 0) * 1000) / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const isLow = (s) => Number(s.stock) < 0 || (Number(s.min_stock) > 0 && Number(s.stock) <= Number(s.min_stock));
const KIND = {
  opening: ['Opening', 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'],
  purchase: ['Stock in', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'],
  sale: ['Used in sale', 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'],
  wastage: ['Wastage', 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'],
  count: ['Count', 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'],
};
const ENTRY = {
  purchase: { title: 'Stock in', text: 'Stock received from a supplier. A cost per unit updates the item’s cost. The supplier’s bill shows under Purchases with what is still to pay.', submit: 'Add to stock' },
  wastage: { title: 'Wastage', text: 'Spoilt, spilt or thrown away. It comes off stock.', submit: 'Write off' },
  count: { title: 'Stock count', text: 'Enter what is on the shelf. Items left blank are not changed.', submit: 'Correct stock' },
};

/**
 * Stock: raw materials, each dish's recipe and every movement. A saved bill takes the raw materials
 * of its dishes off stock by recipe (Api/Route/Api/Business/RestaurantStock.js).
 */
export default function Stock({ data, call, canDelete, version }) {
  const [stock, setStock] = useState(null);
  const [view, setView] = useState('items');
  const [item, setItem] = useState(null);
  const [entry, setEntry] = useState(null);
  const [recipe, setRecipe] = useState(null);
  const load = useCallback(async () => {
    const r = await call('getRestaurantStock', {}, { quiet: true, noReload: true });
    setStock(r ? r.data : { items: [], recipes: [], suppliers: [], units: ['kg'] });
  }, [call]);
  useEffect(() => { load(); }, [load, version]);
  /** Saves, then reloads the stock list (and the screen, for the tab's low-stock count). */
  const save = async (endpoint, body) => { const r = await call(endpoint, body); if (r) await load(); return r; };

  if (!stock) return <Loading />;
  const { items } = stock;
  const newEntry = (kind, only) => setEntry({
    kind, supplier: '', note: '', bill_no: '', bill_day: isoDay(), paid: '', paid_method: PAYMENTS[0]?.[0] || 'cash',
    lines: kind === 'count' ? items.map((s) => ({ stock_id: s.id, qty: '' }))
      : [{ stock_id: only?.id || '', qty: '', cost: only && kind === 'purchase' ? String(Number(only.cost) || '') : '' }],
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="inline-flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/10">
          {[['items', `Raw materials (${items.length})`], ['recipes', 'Recipes'], ['moves', 'Stock report']].map(([id, t]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
              className={`h-8 px-3 rounded-lg text-[13px] font-bold cursor-pointer ${view === id ? 'bg-white dark:bg-[#2a2733] text-brand-800 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>{t}</button>
          ))}
        </div>
        <span className="ml-auto" />
        {items.length > 0 && <>
          <button type="button" className={quietBtn} onClick={() => newEntry('purchase')}><ArrowDownToLine size={15} /> Stock in</button>
          <button type="button" className={quietBtn} onClick={() => newEntry('wastage')}><Trash size={15} /> Wastage</button>
          {canDelete && <button type="button" className={quietBtn} onClick={() => newEntry('count')}><ClipboardCheck size={15} /> Stock count</button>}
        </>}
        <button type="button" className={quietBtn} onClick={() => setItem({ name: '', unit: 'kg', category: '', stock: '', min_stock: '', cost: '' })}><Plus size={15} /> Add item</button>
      </div>

      {view === 'items' && <Items stock={stock} canDelete={canDelete} onEdit={setItem} onEntry={newEntry}
        onRemove={(s) => { if (window.confirm(`Remove ${s.name}? Its recipe lines and stock history go too.`)) save('deleteRestaurantStockItem', { id: s.id }); }} onAdd={() => setItem({ name: '', unit: 'kg', category: '', stock: '', min_stock: '', cost: '' })} />}
      {view === 'recipes' && <Recipes data={data} stock={stock} onEdit={setRecipe} />}
      {view === 'moves' && <Moves call={call} stock={stock} version={version} />}

      {item && (
        <Modal title={item.id ? item.name : 'Add a raw material'} onClose={() => setItem(null)} onSubmit={async () => { if (await save('saveRestaurantStockItem', item)) setItem(null); }}>
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <div><label htmlFor="si-name" className={label}>Name</label><input id="si-name" autoFocus required maxLength={60} value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} placeholder="Paneer" className={field} /></div>
            <div><label htmlFor="si-unit" className={label}>Unit</label><select id="si-unit" value={item.unit} onChange={(e) => setItem({ ...item, unit: e.target.value })} className={field}>{stock.units.map((u) => <option key={u}>{u}</option>)}</select></div>
          </div>
          <div><label htmlFor="si-cat" className={label}>Group</label><input id="si-cat" list="si-cats" maxLength={40} value={item.category || ''} onChange={(e) => setItem({ ...item, category: e.target.value })} placeholder="Dairy, Vegetables, Spices…" className={field} />
            <datalist id="si-cats">{[...new Set(items.map((s) => s.category).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist></div>
          <div className={`grid ${item.id ? 'grid-cols-2' : 'grid-cols-3'} gap-3`}>
            {!item.id && <div><label htmlFor="si-stock" className={label}>Opening stock</label><input id="si-stock" type="number" min="0" step="any" value={item.stock} onChange={(e) => setItem({ ...item, stock: e.target.value })} className={field} /></div>}
            <div><label htmlFor="si-min" className={label}>Low below</label><input id="si-min" type="number" min="0" step="any" value={item.min_stock} onChange={(e) => setItem({ ...item, min_stock: e.target.value })} className={field} /></div>
            <div><label htmlFor="si-cost" className={label}>Cost / {item.unit} (₹)</label><input id="si-cost" type="number" min="0" step="0.01" value={item.cost} onChange={(e) => setItem({ ...item, cost: e.target.value })} className={field} /></div>
          </div>
          {item.id && <p className="text-[13px] text-slate-500">Stock in hand: <b>{amt(item.stock)} {item.unit}</b>. Change it with Stock in, Wastage or a Stock count.</p>}
        </Modal>
      )}
      {entry && <EntryModal entry={entry} setEntry={setEntry} stock={stock} onSave={async (body) => { if (await save('saveRestaurantStockEntry', body)) setEntry(null); }} />}
      {recipe && <RecipeModal dish={recipe} stock={stock} onClose={() => setRecipe(null)} onSave={async (lines) => { if (await save('saveRestaurantRecipe', { menu_id: recipe.id, lines })) setRecipe(null); }} />}
    </div>
  );
}

function Items({ stock, canDelete, onEdit, onEntry, onRemove, onAdd }) {
  const [q, setQ] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const { items } = stock;
  if (!items.length) return <Empty icon={Package} title="No raw materials yet" text="Add what your kitchen buys (paneer, milk, rice…), then give each dish a recipe. Every bill takes them off stock." action={<button type="button" className={quietBtn} onClick={onAdd}><Plus size={15} /> Add item</button>} />;
  const low = items.filter(isLow);
  const value = items.reduce((s, i) => s + Math.max(0, Number(i.stock)) * Number(i.cost), 0);
  const s = q.trim().toLowerCase();
  const list = items.filter((i) => (!lowOnly || isLow(i)) && (!s || i.name.toLowerCase().includes(s) || String(i.category || '').toLowerCase().includes(s)));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Stat icon={Package} label="Raw materials" value={items.length} />
        <Stat icon={AlertTriangle} label="Low or out" value={low.length} tone={low.length ? 'text-rose-700 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300' : undefined} />
        <Stat icon={ArrowDownToLine} label="Stock value" value={rupees(value)} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative flex-1 min-w-[200px]"><span className="sr-only">Search raw materials</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or group" className={`${field} pl-9`} /></label>
        <label className="inline-flex items-center gap-2 text-[14px] font-bold cursor-pointer"><input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} className="w-4 h-4 accent-brand-800" /> Low stock only</label>
      </div>
      <div className={`${softCard} overflow-x-auto`}>
        <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
          <th className={th}>Item</th><th className={th}>Group</th><th className={`${th} text-right`}>In stock</th><th className={`${th} text-right`}>Low below</th><th className={`${th} text-right`}>Cost</th><th className={`${th} text-right`}>Value</th><th className={th}>Used in</th><th className={th} /></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/10">
            {list.map((i) => (
              <tr key={i.id}>
                <td className={`${td} font-bold`}>{i.name}</td>
                <td className={td}>{i.category ? <span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10">{i.category}</span> : <span className="text-slate-400">—</span>}</td>
                <td className={`${td} text-right`}><span className={`font-black ${isLow(i) ? 'text-rose-600' : ''}`}>{amt(i.stock)} {i.unit}</span>
                  {isLow(i) && <span className={`ml-2 ${pill} bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300`}>{Number(i.stock) <= 0 ? 'Out' : 'Low'}</span>}</td>
                <td className={`${td} text-right text-slate-500`}>{Number(i.min_stock) ? `${amt(i.min_stock)} ${i.unit}` : '—'}</td>
                <td className={`${td} text-right`}>{Number(i.cost) ? `${rupees(i.cost)}/${i.unit}` : '—'}</td>
                <td className={`${td} text-right font-bold`}>{rupees(Math.max(0, Number(i.stock)) * Number(i.cost))}</td>
                <td className={`${td} text-slate-500`}>{Number(i.dishes) ? `${i.dishes} dish${Number(i.dishes) === 1 ? '' : 'es'}` : 'No recipe'}</td>
                <td className={`${td} text-right`}><div className="inline-flex gap-1">
                  <button type="button" className={iconBtn} title="Stock in" aria-label={`Stock in ${i.name}`} onClick={() => onEntry('purchase', i)}><ArrowDownToLine size={15} /></button>
                  <button type="button" className={iconBtn} title="Edit" aria-label={`Edit ${i.name}`} onClick={() => onEdit({ ...i, cost: String(Number(i.cost)), min_stock: String(Number(i.min_stock)) })}><Pencil size={15} /></button>
                  {canDelete && <button type="button" className={iconBtn} title="Remove" aria-label={`Remove ${i.name}`} onClick={() => onRemove(i)}><Trash2 size={15} /></button>}
                </div></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8} className="p-6 text-center text-[14px] text-slate-500">{lowOnly ? 'Nothing is running low.' : 'No item matches.'}</td></tr>}
          </tbody></table>
      </div>
    </div>
  );
}

/** Food cost of one plate from its recipe lines. */
const plateCost = (lines, byId) => lines.reduce((s, l) => s + Number(l.qty) * Number(byId.get(Number(l.stock_id))?.cost || 0), 0);

function Recipes({ data, stock, onEdit }) {
  const [q, setQ] = useState('');
  const [missing, setMissing] = useState(false);
  const byId = useMemo(() => new Map(stock.items.map((s) => [s.id, s])), [stock.items]);
  const byDish = useMemo(() => stock.recipes.reduce((m, r) => m.set(r.menu_id, [...(m.get(r.menu_id) || []), r]), new Map()), [stock.recipes]);
  if (!data.menu.length) return <Empty icon={ChefHat} title="The menu is empty" text="Add dishes under Products first." />;
  const s = q.trim().toLowerCase();
  const list = data.menu.filter((m) => (!missing || !byDish.has(m.id)) && (!s || m.name.toLowerCase().includes(s) || String(m.short_code || '').toLowerCase().includes(s)));
  const withRecipe = data.menu.filter((m) => byDish.has(m.id)).length;
  return (
    <div className="space-y-3">
      <p className="text-[14px] text-slate-600 dark:text-slate-300"><b>{withRecipe}</b> of <b>{data.menu.length}</b> dishes have a recipe. Only dishes with a recipe take stock off when billed.</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative flex-1 min-w-[200px]"><span className="sr-only">Search dishes</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes" className={`${field} pl-9`} /></label>
        <label className="inline-flex items-center gap-2 text-[14px] font-bold cursor-pointer"><input type="checkbox" checked={missing} onChange={(e) => setMissing(e.target.checked)} className="w-4 h-4 accent-brand-800" /> Without a recipe</label>
      </div>
      <div className={`${softCard} overflow-x-auto`}>
        <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
          <th className={th}>Dish</th><th className={th}>Recipe (one plate)</th><th className={`${th} text-right`}>Price</th><th className={`${th} text-right`}>Food cost</th><th className={`${th} text-right`}>Cost %</th><th className={th} /></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/10">
            {list.map((m) => {
              const lines = byDish.get(m.id) || [];
              const cost = plateCost(lines, byId);
              const pct = Number(m.price) ? Math.round(cost / Number(m.price) * 100) : 0;
              return (
                <tr key={m.id}>
                  <td className={td}><span className="inline-flex items-center gap-2 font-bold"><VegMark veg={!!m.veg} /> {m.name}</span></td>
                  <td className={`${td} whitespace-normal text-[13px] text-slate-600 dark:text-slate-300 max-w-[420px]`}>
                    {lines.length ? lines.map((l) => { const it = byId.get(l.stock_id); return it ? `${it.name} ${amt(l.qty)} ${it.unit}` : null; }).filter(Boolean).join(' · ') : <span className="text-slate-400">No recipe</span>}</td>
                  <td className={`${td} text-right`}>{rupees(m.price)}</td>
                  <td className={`${td} text-right font-bold`}>{lines.length ? rupees(cost) : '—'}</td>
                  <td className={`${td} text-right`}>{lines.length && Number(m.price) ? <span className={`font-bold ${pct > 40 ? 'text-rose-600' : pct > 30 ? 'text-amber-600' : 'text-emerald-600'}`}>{pct}%</span> : '—'}</td>
                  <td className={`${td} text-right`}><button type="button" className={quietBtn} onClick={() => onEdit(m)}>{lines.length ? 'Edit recipe' : 'Add recipe'}</button></td>
                </tr>
              );
            })}
            {!list.length && <tr><td colSpan={6} className="p-6 text-center text-[14px] text-slate-500">{missing ? 'Every dish has a recipe.' : 'No dish matches.'}</td></tr>}
          </tbody></table>
      </div>
    </div>
  );
}

function RecipeModal({ dish, stock, onClose, onSave }) {
  const byId = useMemo(() => new Map(stock.items.map((s) => [s.id, s])), [stock.items]);
  const [lines, setLines] = useState(() => {
    const have = stock.recipes.filter((r) => r.menu_id === dish.id).map((r) => ({ stock_id: String(r.stock_id), qty: String(Number(r.qty)) }));
    return have.length ? have : [{ stock_id: '', qty: '' }];
  });
  const [busy, setBusy] = useState(false);
  const set = (i, patch) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const cost = plateCost(lines.filter((l) => l.stock_id && Number(l.qty) > 0), byId);
  const used = new Set(lines.map((l) => l.stock_id));
  return (
    <Modal wide title={`Recipe · ${dish.name}`} busy={busy} submitText="Save recipe" onClose={onClose} onSubmit={async () => {
      setBusy(true); await onSave(lines.filter((l) => l.stock_id && Number(l.qty) > 0).map((l) => ({ stock_id: Number(l.stock_id), qty: Number(l.qty) }))); setBusy(false);
    }}>
      <p className="text-[13px] text-slate-500 -mt-2">What one plate uses. When a bill is saved, these come off stock for every plate sold.</p>
      {!stock.items.length ? <p className="text-[14px] text-rose-600 font-bold">Add raw materials first, under Raw materials.</p> : (
        <div className="space-y-2">
          {lines.map((l, i) => {
            const it = byId.get(Number(l.stock_id));
            return (
              <div key={i} className="flex items-center gap-2">
                <select aria-label={`Raw material ${i + 1}`} value={l.stock_id} onChange={(e) => set(i, { stock_id: e.target.value })} className={`${field} min-w-0 flex-1`}>
                  <option value="">Choose an item…</option>
                  {stock.items.map((s) => <option key={s.id} value={s.id} disabled={used.has(String(s.id)) && String(s.id) !== l.stock_id}>{s.name} ({s.unit})</option>)}
                </select>
                <input aria-label={`Quantity ${i + 1}`} type="number" min="0" step="any" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} placeholder="0.15" className={field} style={{ width: 110, flex: 'none' }} />
                <span className="text-[13px] font-bold text-slate-500" style={{ width: 52, flex: 'none' }}>{it?.unit || ''}</span>
                <span className="text-[13px] text-right text-slate-600 dark:text-slate-300" style={{ width: 70, flex: 'none' }}>{it && Number(l.qty) ? rupees(Number(l.qty) * Number(it.cost)) : ''}</span>
                <button type="button" className={iconBtn} aria-label={`Remove line ${i + 1}`} onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [{ stock_id: '', qty: '' }])}><X size={15} /></button>
              </div>
            );
          })}
          <button type="button" className={quietBtn} onClick={() => setLines([...lines, { stock_id: '', qty: '' }])}><Plus size={15} /> Add ingredient</button>
          <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-white/10 text-[14px]">
            <span>Food cost per plate</span>
            <span className="font-black">{rupees(cost)}{Number(dish.price) ? <span className="ml-2 font-bold text-slate-500">({Math.round(cost / Number(dish.price) * 100)}% of {rupees(dish.price)})</span> : null}</span>
          </div>
        </div>
      )}
    </Modal>
  );
}

function EntryModal({ entry, setEntry, stock, onSave }) {
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map(stock.items.map((s) => [s.id, s])), [stock.items]);
  const meta = ENTRY[entry.kind];
  const set = (i, patch) => setEntry({ ...entry, lines: entry.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const used = new Set(entry.lines.map((l) => String(l.stock_id)));
  const total = entry.lines.reduce((s, l) => s + (Number(l.qty) || 0) * (entry.kind === 'purchase' ? (Number(l.cost) || Number(byId.get(Number(l.stock_id))?.cost) || 0) : Number(byId.get(Number(l.stock_id))?.cost || 0)), 0);
  const submit = async () => {
    setBusy(true);
    await onSave({ kind: entry.kind, supplier: entry.supplier, note: entry.note, bill_no: entry.bill_no, bill_day: entry.bill_day, paid: Number(entry.paid) || 0, paid_method: entry.paid_method, lines: entry.lines.filter((l) => l.stock_id).map((l) => ({ stock_id: Number(l.stock_id), qty: l.qty === '' ? '' : Number(l.qty), cost: Number(l.cost) || 0 })) });
    setBusy(false);
  };
  return (
    <Modal wide title={meta.title} busy={busy} submitText={meta.submit} onClose={() => setEntry(null)} onSubmit={submit}>
      <p className="text-[13px] text-slate-500 -mt-2">{meta.text}</p>
      {entry.kind === 'count' ? (
        <div className="max-h-[50vh] overflow-y-auto -mx-1 px-1">
          <table className="w-full"><thead><tr><th className={th}>Item</th><th className={`${th} text-right`}>System</th><th className={th}>On the shelf</th><th className={`${th} text-right`}>Difference</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/10">
              {entry.lines.map((l, i) => {
                const it = byId.get(l.stock_id);
                if (!it) return null;
                const diff = l.qty === '' ? null : Number(l.qty) - Number(it.stock);
                return (
                  <tr key={l.stock_id}>
                    <td className={`${td} font-bold`}>{it.name}</td>
                    <td className={`${td} text-right text-slate-500`}>{amt(it.stock)} {it.unit}</td>
                    <td className={td}><input aria-label={`${it.name} on the shelf`} type="number" min="0" step="any" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} className={field} style={{ width: 120 }} /></td>
                    <td className={`${td} text-right font-bold ${diff === null || Math.abs(diff) < 0.0005 ? 'text-slate-400' : diff < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {diff === null ? '—' : `${diff > 0 ? '+' : ''}${amt(diff)} ${it.unit}`}</td>
                  </tr>
                );
              })}
            </tbody></table>
        </div>
      ) : (
        <div className="space-y-2">
          {entry.lines.map((l, i) => {
            const it = byId.get(Number(l.stock_id));
            return (
              <div key={i} className="flex items-center gap-2">
                <select aria-label={`Item ${i + 1}`} value={l.stock_id} onChange={(e) => { const s = byId.get(Number(e.target.value)); set(i, { stock_id: e.target.value, cost: entry.kind === 'purchase' && s && !l.cost ? String(Number(s.cost) || '') : l.cost }); }} className={`${field} min-w-0 flex-1`}>
                  <option value="">Choose an item…</option>
                  {stock.items.map((s) => <option key={s.id} value={s.id} disabled={used.has(String(s.id)) && String(s.id) !== String(l.stock_id)}>{s.name} · {amt(s.stock)} {s.unit}</option>)}
                </select>
                <input aria-label={`Quantity ${i + 1}`} type="number" min="0" step="any" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} placeholder="Qty" className={field} style={{ width: 100, flex: 'none' }} />
                <span className="text-[13px] font-bold text-slate-500" style={{ width: 48, flex: 'none' }}>{it?.unit || ''}</span>
                {entry.kind === 'purchase' && <input aria-label={`Cost per unit ${i + 1}`} type="number" min="0" step="0.01" value={l.cost} onChange={(e) => set(i, { cost: e.target.value })} placeholder="₹ / unit" className={field} style={{ width: 100, flex: 'none' }} />}
                <button type="button" className={iconBtn} aria-label={`Remove line ${i + 1}`} onClick={() => setEntry({ ...entry, lines: entry.lines.length > 1 ? entry.lines.filter((_, j) => j !== i) : [{ stock_id: '', qty: '', cost: '' }] })}><X size={15} /></button>
              </div>
            );
          })}
          <button type="button" className={quietBtn} onClick={() => setEntry({ ...entry, lines: [...entry.lines, { stock_id: '', qty: '', cost: '' }] })}><Plus size={15} /> Add item</button>
          {entry.kind === 'purchase' && (<>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_150px_150px] gap-3">
              <div><label htmlFor="se-sup" className={label}>Supplier</label><input id="se-sup" list="se-sups" maxLength={80} value={entry.supplier} onChange={(e) => setEntry({ ...entry, supplier: e.target.value })} className={field} />
                <datalist id="se-sups">{stock.suppliers.map((s) => <option key={s} value={s} />)}</datalist></div>
              <div><label htmlFor="se-bill" className={label}>Their bill no.</label><input id="se-bill" maxLength={40} value={entry.bill_no} onChange={(e) => setEntry({ ...entry, bill_no: e.target.value })} className={field} /></div>
              <div><label htmlFor="se-day" className={label}>Bill date</label><input id="se-day" type="date" value={entry.bill_day} onChange={(e) => setEntry({ ...entry, bill_day: e.target.value })} className={field} /></div>
            </div>
          </>)}
          <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-white/10 text-[14px]"><span>{entry.kind === 'purchase' ? 'Purchase value' : 'Value written off'}</span><span className="font-black">{rupees(total)}</span></div>
          {entry.kind === 'purchase' && (
            <div className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
              <div><label htmlFor="se-paid" className={label}>Paid now (₹)</label><input id="se-paid" type="number" min="0" step="0.01" value={entry.paid} onChange={(e) => setEntry({ ...entry, paid: e.target.value })} placeholder="0 = pay later" className={field} /></div>
              <div><label htmlFor="se-pm" className={label}>Paid by</label><select id="se-pm" value={entry.paid_method} onChange={(e) => setEntry({ ...entry, paid_method: e.target.value })} className={field}>{PAYMENTS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></div>
              <button type="button" className={`${quietBtn} h-10`} onClick={() => setEntry({ ...entry, paid: String(Math.round(total * 100) / 100) })}>Paid in full</button>
            </div>
          )}
        </div>
      )}
      <div><label htmlFor="se-note" className={label}>Note</label><input id="se-note" maxLength={200} value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} placeholder={entry.kind === 'purchase' ? '' : entry.kind === 'wastage' ? 'Why' : 'Month-end count'} className={field} /></div>
    </Modal>
  );
}

function Moves({ call, stock, version }) {
  const today = isoDay();
  const [f, setF] = useState({ from: addDays(today, -6), to: today, stock_id: '', kind: '' });
  const [res, setRes] = useState(null);
  const load = useCallback(async () => {
    const r = await call('getRestaurantStockMoves', f, { quiet: true, noReload: true });
    setRes(r ? r.data : { moves: [], summary: [] });
  }, [call, f]);
  useEffect(() => { load(); }, [load, version]);
  const quick = [['Today', 0, 0], ['Yesterday', -1, -1], ['7 days', -6, 0], ['30 days', -29, 0]];
  const shown = res?.summary.filter((s) => Number(s.opening) || Number(s.purchased) || Number(s.used) || Number(s.wasted) || Number(s.counted) || Number(s.closing)) || [];
  const usedValue = shown.reduce((s, r) => s + Number(r.used_value), 0);
  return (
    <div className="space-y-3">
      <div className={`${softCard} p-3 flex flex-wrap items-end gap-2`}>
        {quick.map(([t, a, b]) => { const on = f.from === addDays(today, a) && f.to === addDays(today, b); return (
          <button key={t} type="button" onClick={() => setF({ ...f, from: addDays(today, a), to: addDays(today, b) })} className={`${quietBtn} ${on ? '!bg-brand-800 !text-white !border-brand-800' : ''}`}>{t}</button>); })}
        <div><label htmlFor="sm-from" className={label}>From</label><input id="sm-from" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={field} style={{ width: 150 }} /></div>
        <div><label htmlFor="sm-to" className={label}>To</label><input id="sm-to" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={field} style={{ width: 150 }} /></div>
        <div><label htmlFor="sm-item" className={label}>Item</label><select id="sm-item" value={f.stock_id} onChange={(e) => setF({ ...f, stock_id: e.target.value })} className={field} style={{ width: 170 }}><option value="">All items</option>{stock.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label htmlFor="sm-kind" className={label}>Entry</label><select id="sm-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={field} style={{ width: 150 }}><option value="">All entries</option>{Object.entries(KIND).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></div>
      </div>
      {!res ? <Loading /> : (<>
        <div className={`${softCard} overflow-x-auto`}>
          <div className="px-4 pt-3 flex items-baseline gap-2"><h3 className="text-[15px] font-black">Consumption</h3><span className="text-[13px] text-slate-500">{niceDay(res.from)}{res.to !== res.from ? ` – ${niceDay(res.to)}` : ''} · used in sales {rupees(usedValue)}</span></div>
          <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
            <th className={th}>Item</th><th className={`${th} text-right`}>Opening</th><th className={`${th} text-right`}>Stock in</th><th className={`${th} text-right`}>Used</th><th className={`${th} text-right`}>Wastage</th><th className={`${th} text-right`}>Count +/−</th><th className={`${th} text-right`}>Closing</th><th className={`${th} text-right`}>Used value</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/10">
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className={`${td} font-bold`}>{r.name}</td>
                  <td className={`${td} text-right text-slate-500`}>{amt(r.opening)}</td>
                  <td className={`${td} text-right text-emerald-700 dark:text-emerald-300`}>{Number(r.purchased) ? `+${amt(r.purchased)}` : '—'}</td>
                  <td className={`${td} text-right`}>{Number(r.used) ? amt(r.used) : '—'}</td>
                  <td className={`${td} text-right text-rose-600`}>{Number(r.wasted) ? amt(r.wasted) : '—'}</td>
                  <td className={`${td} text-right`}>{Number(r.counted) ? `${Number(r.counted) > 0 ? '+' : ''}${amt(r.counted)}` : '—'}</td>
                  <td className={`${td} text-right font-black ${Number(r.closing) < 0 ? 'text-rose-600' : ''}`}>{amt(r.closing)} {r.unit}</td>
                  <td className={`${td} text-right`}>{Number(r.used_value) ? rupees(r.used_value) : '—'}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={8} className="p-6 text-center text-[14px] text-slate-500">No stock moved in these days.</td></tr>}
            </tbody></table>
        </div>
        {res.moves.length > 0 && (
          <div className={`${softCard} overflow-x-auto`}>
            <h3 className="px-4 pt-3 text-[15px] font-black">Entries</h3>
            <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
              <th className={th}>When</th><th className={th}>Item</th><th className={th}>Entry</th><th className={`${th} text-right`}>Qty</th><th className={`${th} text-right`}>Balance</th><th className={th}>Details</th><th className={th}>By</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {res.moves.map((m) => (
                  <tr key={m.id}>
                    <td className={`${td} text-slate-500`}>{niceDay(m.created_at)} · {niceTime(m.created_at)}</td>
                    <td className={`${td} font-bold`}>{m.name}</td>
                    <td className={td}><span className={`${pill} ${KIND[m.kind][1]}`}>{KIND[m.kind][0]}</span></td>
                    <td className={`${td} text-right font-bold ${Number(m.qty) < 0 ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-300'}`}>{Number(m.qty) > 0 ? '+' : ''}{amt(m.qty)} {m.unit}</td>
                    <td className={`${td} text-right`}>{amt(m.balance)} {m.unit}</td>
                    <td className={`${td} text-slate-600 dark:text-slate-300 max-w-[260px] truncate`}>{[m.supplier, m.note, m.kind === 'purchase' && Number(m.cost) ? `${rupees(m.cost)}/${m.unit}` : null].filter(Boolean).join(' · ') || '—'}</td>
                    <td className={`${td} text-slate-500`}>{m.by_name || '—'}</td>
                  </tr>
                ))}
              </tbody></table>
          </div>
        )}
      </>)}
    </div>
  );
}
