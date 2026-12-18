import React, { useState } from 'react';
import { Utensils, Plus, Pencil, Trash2, Star, Search, Tags, ArrowUp, ArrowDown, Save, Layers, X } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, iconBtn, mainBtn, rupees, Empty, Modal } from '../ui';
import { VegMark } from './Pos';

const th = 'px-3 py-2.5 text-left text-[12px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap';
const td = 'px-3 py-2 text-[14px]';
export const newDish = (category = '') => ({ short_code: '', name: '', category, price: '', gst: 5, veg: true, available: true, favourite: false, variants: [], combo: [] });
const comboDish = (category = '') => ({ ...newDish(category), combo: [{ menu_id: '', qty: 1 }, { menu_id: '', qty: 1 }] });

/** Products: every dish (short code, category, price, GST %, available, favourite) and the categories they sit in. */
export default function Products({ data, call, canDelete }) {
  const { menu, categories } = data;
  const [view, setView] = useState('items');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [dish, setDish] = useState(null);
  const [category, setCategory] = useState(null);
  const s = q.trim().toLowerCase();
  const list = menu.filter((m) => (!cat || m.category === cat) && (!s || m.name.toLowerCase().includes(s) || String(m.short_code || '').toLowerCase().includes(s)));
  const save = (m, patch) => call('saveRestaurantMenuItem', { ...m, ...patch }, { quiet: true });
  const move = (i, d) => {
    const a = categories[i], b = categories[i + d];
    if (!a || !b) return;
    call('saveRestaurantCategory', { ...a, sort: b.sort === a.sort ? b.sort + d : b.sort }, { quiet: true })
      .then(() => call('saveRestaurantCategory', { ...b, sort: a.sort }, { quiet: true }));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="inline-flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/10">
          {[['items', `Products (${menu.length})`], ['cats', `Categories (${categories.length})`]].map(([id, t]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
              className={`h-8 px-3 rounded-lg text-[13px] font-bold cursor-pointer ${view === id ? 'bg-white dark:bg-[#2a2733] text-brand-800 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}>{t}</button>
          ))}
        </div>
        <span className="ml-auto" />
        {view === 'items' ? <>
          <button type="button" className={quietBtn} onClick={() => setDish(comboDish(cat || categories[0]?.name || 'Main course'))}><Layers size={15} /> Add combo</button>
          <button type="button" className={quietBtn} onClick={() => setDish(newDish(cat || categories[0]?.name || 'Main course'))}><Plus size={15} /> Add dish</button></>
          : <button type="button" className={quietBtn} onClick={() => setCategory({ name: '' })}><Plus size={15} /> Add category</button>}
      </div>

      {view === 'items' ? (<>
        <div className="flex flex-wrap gap-2">
          <label className="relative flex-1 min-w-[200px]"><span className="sr-only">Search dishes</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or short code" className={`${field} pl-9`} /></label>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category" className={field} style={{ width: 192, flex: 'none' }}><option value="">All categories</option>{categories.map((c) => <option key={c.id}>{c.name}</option>)}</select>
        </div>
        {!menu.length ? <Empty icon={Utensils} title="The menu is empty" text="Add your dishes with their prices and GST." action={<button type="button" className={quietBtn} onClick={() => setDish(newDish(categories[0]?.name || 'Main course'))}><Plus size={15} /> Add dish</button>} /> : (
          <div className={`${softCard} overflow-x-auto`}>
            <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
              <th className={th}>Code</th><th className={th}>Name</th><th className={th}>Category</th><th className={`${th} text-right`}>Price</th><th className={th}>GST</th><th className={th}>Available</th><th className={th} /></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {list.map((m) => (
                  <tr key={m.id}>
                    <td className={`${td} text-slate-500 whitespace-nowrap`}>
                      <button type="button" onClick={() => save(m, { favourite: !m.favourite })} aria-pressed={!!m.favourite} aria-label={`${m.favourite ? 'Remove' : 'Add'} ${m.name} ${m.favourite ? 'from' : 'to'} favourites`} className="mr-2 align-middle cursor-pointer">
                        <Star size={15} className={m.favourite ? 'text-amber-500 fill-amber-400' : 'text-slate-300 hover:text-amber-400'} /></button>{m.short_code || '—'}</td>
                    <td className={td}><span className="inline-flex items-center gap-2 font-bold"><VegMark veg={!!m.veg} /> {m.name}
                      {m.combo?.length > 0 && <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">Combo</span>}</span>
                      {m.variants?.length > 0 && <p className="text-[12px] text-slate-500">{m.variants.map((v) => `${v.name} ${rupees(v.price)}`).join(' · ')}</p>}
                      {m.combo?.length > 0 && <p className="text-[12px] text-slate-500">{m.combo.map((c) => `${c.qty} × ${menu.find((x) => x.id === Number(c.menu_id))?.name || '?'}`).join(', ')}</p>}</td>
                    <td className={td}><span className="text-[12px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10">{m.category}</span></td>
                    <td className={`${td} text-right font-black whitespace-nowrap`}>{rupees(m.price)}</td>
                    <td className={td}>{Number(m.gst)}%</td>
                    <td className={td}><label className="inline-flex items-center gap-2 cursor-pointer text-[13px] font-bold">
                      <input type="checkbox" checked={!!m.available} onChange={() => save(m, { available: !m.available })} className="w-4 h-4 accent-brand-800" />{m.available ? 'Yes' : <span className="text-rose-600">Sold out</span>}</label></td>
                    <td className={`${td} text-right whitespace-nowrap`}><div className="inline-flex gap-1">
                      <button type="button" className={iconBtn} title="Edit" aria-label={`Edit ${m.name}`} onClick={() => setDish({ ...m, veg: !!m.veg, available: !!m.available, favourite: !!m.favourite, variants: m.variants || [], combo: m.combo || [] })}><Pencil size={15} /></button>
                      {canDelete && <button type="button" className={iconBtn} title="Remove" aria-label={`Remove ${m.name}`} onClick={() => { if (window.confirm(`Remove ${m.name} from the menu?`)) call('deleteRestaurantMenuItem', { id: m.id }); }}><Trash2 size={15} /></button>}
                    </div></td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={7} className="p-6 text-center text-[14px] text-slate-500">No dish matches.</td></tr>}
              </tbody></table>
          </div>
        )}
      </>) : (categories.length ? (
        <ul className={`${softCard} divide-y divide-slate-100 dark:divide-white/10`}>
          {categories.map((c, i) => (
            <li key={c.id} className="flex items-center gap-2 px-4 py-2.5">
              <span className="flex-1 text-[15px] font-bold">{c.name}
                {data.stations?.length > 0 && <span className="ml-2 text-[12px] font-normal text-slate-500">{data.stations.find((st) => st.id === Number(c.station_id))?.name ? `→ ${data.stations.find((st) => st.id === Number(c.station_id)).name}` : '→ no station'}</span>}</span>
              <span className="text-[13px] text-slate-500 mr-2">{((n) => `${n} dish${n === 1 ? '' : 'es'}`)(menu.filter((m) => m.category === c.name).length)}</span>
              <button type="button" className={`${iconBtn} disabled:opacity-30`} disabled={!i} aria-label={`Move ${c.name} up`} onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
              <button type="button" className={`${iconBtn} disabled:opacity-30`} disabled={i === categories.length - 1} aria-label={`Move ${c.name} down`} onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
              <button type="button" className={iconBtn} aria-label={`Rename ${c.name}`} onClick={() => setCategory({ ...c })}><Pencil size={15} /></button>
              {canDelete && <button type="button" className={iconBtn} aria-label={`Remove ${c.name}`} onClick={() => { if (window.confirm(`Remove the category ${c.name}?`)) call('deleteRestaurantCategory', { id: c.id }); }}><Trash2 size={15} /></button>}
            </li>
          ))}
        </ul>
      ) : <Empty icon={Tags} title="No categories yet" text="Group dishes into Starters, Main course, Drinks…" />)}

      {dish && (
        <Modal title={dish.id ? dish.name : dish.combo.length ? 'Add a combo' : 'Add a dish'} wide={dish.combo.length > 0 || dish.variants.length > 0} onClose={() => setDish(null)}
          onSubmit={async () => { if (await call('saveRestaurantMenuItem', { ...dish, combo: dish.combo.filter((c) => c.menu_id) })) setDish(null); }}>
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <div><label htmlFor="rm-name" className={label}>Dish</label><input id="rm-name" autoFocus required value={dish.name} onChange={(e) => setDish({ ...dish, name: e.target.value })} maxLength={80} className={field} /></div>
            <div><label htmlFor="rm-code" className={label}>Short code</label><input id="rm-code" value={dish.short_code || ''} onChange={(e) => setDish({ ...dish, short_code: e.target.value })} maxLength={12} placeholder="61" className={field} /></div>
          </div>
          <div><label htmlFor="rm-cat" className={label}>Category</label>
            <input id="rm-cat" list="rm-cats" value={dish.category} onChange={(e) => setDish({ ...dish, category: e.target.value })} maxLength={40} className={field} />
            <datalist id="rm-cats">{categories.map((c) => <option key={c.id} value={c.name} />)}</datalist></div>
          <div className="grid grid-cols-2 gap-3">
            {dish.variants.length ? <div><p className={label}>Price</p><p className="h-10 leading-10 text-[13px] text-slate-500">Set for each size below</p></div>
              : <div><label htmlFor="rm-price" className={label}>{dish.combo.length ? 'Combo price (₹)' : 'Price (₹)'}</label><input id="rm-price" required type="number" min="0" step="0.01" value={dish.price} onChange={(e) => setDish({ ...dish, price: e.target.value })} className={field} /></div>}
            <div><label htmlFor="rm-gst" className={label}>GST %</label><select id="rm-gst" value={Number(dish.gst)} onChange={(e) => setDish({ ...dish, gst: e.target.value })} className={field}>{[0, 5, 12, 18, 28].map((g) => <option key={g} value={g}>{g}%</option>)}</select></div>
          </div>
          <div role="radiogroup" aria-label="Veg or non-veg" className="grid grid-cols-2 gap-2">
            {[[true, 'Veg'], [false, 'Non-veg']].map(([v, t]) => (
              <button key={t} type="button" role="radio" aria-checked={dish.veg === v} onClick={() => setDish({ ...dish, veg: v })}
                className={`h-10 rounded-lg border-2 text-[14px] font-bold cursor-pointer ${dish.veg === v ? 'border-brand-800 bg-brand-800/5 dark:border-fuchsia-300' : 'border-slate-200 dark:border-white/10'}`}>{t}</button>
            ))}
          </div>
          {dish.combo.length > 0 ? (
            <fieldset className="space-y-2">
              <legend className={label}>In this combo</legend>
              {dish.combo.map((c, n) => (
                <div key={n} className="flex gap-1.5">
                  <select value={c.menu_id} required={n < 2} aria-label={`Dish ${n + 1}`} onChange={(e) => setDish({ ...dish, combo: dish.combo.map((x, j) => (j === n ? { ...x, menu_id: e.target.value } : x)) })} className={`${field} min-w-0 flex-1`}>
                    <option value="">Choose a dish…</option>
                    {menu.filter((m) => m.id !== dish.id && !m.combo?.length).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  <input type="number" min="1" max="20" value={c.qty} aria-label="How many" onChange={(e) => setDish({ ...dish, combo: dish.combo.map((x, j) => (j === n ? { ...x, qty: e.target.value } : x)) })} className={field} style={{ width: 72, flex: 'none' }} />
                  {dish.combo.length > 2 && <button type="button" className={`${iconBtn} h-10`} aria-label="Remove from combo" onClick={() => setDish({ ...dish, combo: dish.combo.filter((_, j) => j !== n) })}><X size={15} /></button>}
                </div>
              ))}
              {dish.combo.length < 12 && <button type="button" className={quietBtn} onClick={() => setDish({ ...dish, combo: [...dish.combo, { menu_id: '', qty: 1 }] })}><Plus size={14} /> Add a dish</button>}
              <p className="text-[12px] text-slate-500">The kitchen sees what is in the combo. With no recipe of its own, a combo uses its dishes’ recipes for stock.</p>
            </fieldset>
          ) : (
            <fieldset className="space-y-2">
              <legend className={label}>Sizes <span className="font-normal text-slate-500">(optional: Half / Full, Small / Large…)</span></legend>
              {dish.variants.map((v, n) => (
                <div key={n} className="flex gap-1.5">
                  <input value={v.name} required maxLength={30} placeholder={n ? 'Full' : 'Half'} aria-label={`Size ${n + 1}`} onChange={(e) => setDish({ ...dish, variants: dish.variants.map((x, j) => (j === n ? { ...x, name: e.target.value } : x)) })} className={`${field} min-w-0 flex-1`} />
                  <input type="number" min="0" step="0.01" required value={v.price} placeholder="₹" aria-label={`Price of size ${n + 1}`} onChange={(e) => setDish({ ...dish, variants: dish.variants.map((x, j) => (j === n ? { ...x, price: e.target.value } : x)) })} className={field} style={{ width: 110, flex: 'none' }} />
                  <button type="button" className={`${iconBtn} h-10`} aria-label="Remove size" onClick={() => { const left = dish.variants.filter((_, j) => j !== n); setDish({ ...dish, variants: left.length === 1 ? [] : left, price: left.length === 1 ? left[0].price : dish.price }); }}><X size={15} /></button>
                </div>
              ))}
              {dish.variants.length < 8 && <button type="button" className={quietBtn} onClick={() => setDish({ ...dish, variants: dish.variants.length ? [...dish.variants, { name: '', price: '' }] : [{ name: 'Half', price: dish.price }, { name: 'Full', price: '' }] })}><Plus size={14} /> {dish.variants.length ? 'Add a size' : 'Add sizes'}</button>}
            </fieldset>
          )}
          <div className="flex gap-5">
            <label className="inline-flex items-center gap-2 text-[14px] font-bold cursor-pointer"><input type="checkbox" checked={dish.available} onChange={(e) => setDish({ ...dish, available: e.target.checked })} className="w-4 h-4 accent-brand-800" /> Available</label>
            <label className="inline-flex items-center gap-2 text-[14px] font-bold cursor-pointer"><input type="checkbox" checked={dish.favourite} onChange={(e) => setDish({ ...dish, favourite: e.target.checked })} className="w-4 h-4 accent-brand-800" /> Favourite</label>
          </div>
        </Modal>
      )}
      {category && (
        <Modal title={category.id ? `Edit ${category.name}` : 'Add a category'} onClose={() => setCategory(null)} onSubmit={async () => { if (await call('saveRestaurantCategory', category)) setCategory(null); }}>
          <div><label htmlFor="rc-name" className={label}>Name</label><input id="rc-name" autoFocus required value={category.name} onChange={(e) => setCategory({ ...category, name: e.target.value })} maxLength={40} className={field} /></div>
          {data.stations?.length > 0 && <div><label htmlFor="rc-station" className={label}>Kitchen station</label>
            <select id="rc-station" value={category.station_id || ''} onChange={(e) => setCategory({ ...category, station_id: e.target.value })} className={field}>
              <option value="">None (every station sees it)</option>{data.stations.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
            </select></div>}
        </Modal>
      )}
    </div>
  );
}

/** The outlet's details printed on every bill, and the default GST. */
export function Settings({ data, call, canDelete }) {
  const s = data.settings || {};
  const [f, setF] = useState({ name: s.name || '', address: s.address || '', phone: s.phone || '', gstin: s.gstin || '', fssai: s.fssai || '', cgst: s.cgst ?? 2.5, sgst: s.sgst ?? 2.5, gst_on: s.gst_on !== 0, footer: s.footer || '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const box = (id, text, k, extra = {}) => <div><label htmlFor={id} className={label}>{text}</label><input id={id} value={f[k]} onChange={set(k)} disabled={!canDelete} className={field} {...extra} /></div>;
  return (
    <form className={`${softCard} p-5 max-w-2xl space-y-3`} onSubmit={(e) => { e.preventDefault(); call('saveRestaurantSettings', f); }}>
      <h2 className="text-[16px] font-black">Outlet details</h2>
      <p className="text-[13px] text-slate-500 -mt-2">Printed at the top of every bill.{canDelete ? '' : ' Only an Admin or a Manager can change them.'}</p>
      {box('st-name', 'Restaurant name', 'name', { maxLength: 80 })}
      {box('st-addr', 'Address', 'address', { maxLength: 250 })}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{box('st-phone', 'Phone', 'phone', { maxLength: 30 })}{box('st-gstin', 'GSTIN', 'gstin', { maxLength: 20 })}{box('st-fssai', 'FSSAI licence', 'fssai', { maxLength: 20 })}</div>
      <label className="inline-flex items-center gap-2 text-[14px] font-bold cursor-pointer"><input type="checkbox" checked={f.gst_on} disabled={!canDelete} onChange={(e) => setF({ ...f, gst_on: e.target.checked })} className="w-4 h-4 accent-brand-800" /> Add GST to bills by default</label>
      <p className="text-[13px] text-slate-500 -mt-1">Each dish’s GST % is set under Products; it is split equally into CGST and SGST.</p>
      {box('st-footer', 'Bill footer', 'footer', { maxLength: 200, placeholder: 'Thank you! Visit again.' })}
      {canDelete && <button type="submit" className={mainBtn}><Save size={15} /> Save</button>}
    </form>
  );
}
