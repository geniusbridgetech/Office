import React, { useCallback, useEffect, useState } from 'react';
import { Wallet, Plus, Pencil, Trash2 } from 'lucide-react';
import { softCard } from '../../../Utils/PageHero';
import { field, label, quietBtn, iconBtn, rupees, niceDay, isoDay, addDays, Empty, Loading, Modal, Stat } from '../ui';
import { PAYMENTS, payName } from './common';

const th = 'px-3 py-2.5 text-left text-[12px] font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap';
const td = 'px-3 py-2.5 text-[14px]';
const SUGGEST = ['Vegetables', 'Milk & dairy', 'Gas', 'Electricity', 'Staff salary', 'Staff food', 'Rent', 'Cleaning', 'Repairs', 'Transport', 'Packing material', 'Other'];

/** The outlet's daily spends: what, how much, paid how (cash expenses come off the cash at Day end). */
export default function Expenses({ call, version, canDelete }) {
  const [range, setRange] = useState({ from: isoDay(), to: isoDay() });
  const [d, setD] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(async () => { const r = await call('getRestaurantExpenses', range, { quiet: true, noReload: true }); setD(r ? r.data : { rows: [], categories: [] }); }, [call, range]);
  useEffect(() => { load(); }, [load, version]);
  const quick = [['Today', 0, 0], ['Yesterday', -1, -1], ['7 days', -6, 0], ['30 days', -29, 0]];
  const rows = d?.rows || [];
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  const byCat = [...rows.reduce((m, r) => m.set(r.category, (m.get(r.category) || 0) + Number(r.amount)), new Map()).entries()].sort((a, b) => b[1] - a[1]);
  const cash = rows.filter((r) => r.method === 'cash').reduce((s, r) => s + Number(r.amount), 0);
  const save = async () => { if (await call('saveRestaurantExpense', edit, { noReload: true })) { setEdit(null); load(); } };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        {quick.map(([t, a, b]) => { const on = range.from === addDays(isoDay(), a) && range.to === addDays(isoDay(), b); return <button key={t} type="button" aria-pressed={on} onClick={() => setRange({ from: addDays(isoDay(), a), to: addDays(isoDay(), b) })} className={`${quietBtn} ${on ? 'bg-brand-800 text-white border-brand-800 hover:bg-brand-900' : ''}`}>{t}</button>; })}
        <div><label htmlFor="ex-from" className={label}>From</label><input id="ex-from" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={field} style={{ width: 144, flex: 'none' }} /></div>
        <div><label htmlFor="ex-to" className={label}>To</label><input id="ex-to" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className={field} style={{ width: 144, flex: 'none' }} /></div>
        <button type="button" className={`ml-auto ${quietBtn} h-10`} onClick={() => setEdit({ day: isoDay(), category: '', amount: '', method: 'cash', paid_to: '', note: '' })}><Plus size={15} /> Add expense</button>
      </div>
      {!d ? <Loading /> : (<>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <Stat icon={Wallet} label="Spent" value={rupees(total)} tone="bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300" />
          <Stat icon={Wallet} label="Paid in cash" value={rupees(cash)} />
          <Stat icon={Wallet} label="Entries" value={rows.length} />
        </div>
        {byCat.length > 0 && <p className="text-[13px] text-slate-600 dark:text-slate-300">{byCat.map(([c, v]) => `${c}: ${rupees(v)}`).join(' · ')}</p>}
        {!rows.length ? <Empty icon={Wallet} title="No expenses" text="Add what the outlet spends each day: vegetables, gas, salaries…" /> : (
          <div className={`${softCard} overflow-x-auto`}>
            <table className="w-full"><thead className="border-b border-slate-100 dark:border-white/10"><tr>
              <th className={th}>Day</th><th className={th}>For</th><th className={th}>Paid to</th><th className={th}>Paid by</th><th className={`${th} text-right`}>Amount</th><th className={th}>Note</th><th className={th} /></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className={`${td} whitespace-nowrap text-slate-600 dark:text-slate-300`}>{niceDay(r.day)}</td>
                    <td className={`${td} font-bold`}>{r.category}</td>
                    <td className={td}>{r.paid_to || '—'}</td>
                    <td className={td}>{payName(r.method)}</td>
                    <td className={`${td} text-right font-black whitespace-nowrap`}>{rupees(r.amount)}</td>
                    <td className={`${td} text-slate-500 max-w-[260px] truncate`} title={r.note || ''}>{r.note || ''}{r.by_name ? <span className="block text-[11px]">by {r.by_name}</span> : null}</td>
                    <td className={`${td} text-right whitespace-nowrap`}><div className="inline-flex gap-1">
                      <button type="button" className={iconBtn} aria-label={`Edit ${r.category} expense`} onClick={() => setEdit({ ...r, paid_to: r.paid_to || '', note: r.note || '' })}><Pencil size={14} /></button>
                      {canDelete && <button type="button" className={iconBtn} aria-label={`Remove ${r.category} expense`} onClick={async () => { if (window.confirm(`Remove ${r.category}, ${rupees(r.amount)}?`) && await call('deleteRestaurantExpense', { id: r.id }, { noReload: true })) load(); }}><Trash2 size={14} /></button>}
                    </div></td>
                  </tr>
                ))}
              </tbody></table>
          </div>
        )}
      </>)}
      {edit && (
        <Modal title={edit.id ? 'Edit expense' : 'Add an expense'} onClose={() => setEdit(null)} onSubmit={save}>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="ex-day" className={label}>Day</label><input id="ex-day" type="date" required value={edit.day} onChange={(e) => setEdit({ ...edit, day: e.target.value })} className={field} /></div>
            <div><label htmlFor="ex-amt" className={label}>Amount (₹)</label><input id="ex-amt" type="number" min="1" step="0.01" required autoFocus value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} className={field} /></div>
          </div>
          <div><label htmlFor="ex-cat" className={label}>Spent on</label><input id="ex-cat" list="ex-cats" required maxLength={40} value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} className={field} />
            <datalist id="ex-cats">{[...new Set([...(d?.categories || []), ...SUGGEST])].map((c) => <option key={c} value={c} />)}</datalist></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="ex-to2" className={label}>Paid to</label><input id="ex-to2" maxLength={80} value={edit.paid_to} onChange={(e) => setEdit({ ...edit, paid_to: e.target.value })} className={field} /></div>
            <div><label htmlFor="ex-method" className={label}>Paid by</label><select id="ex-method" value={edit.method} onChange={(e) => setEdit({ ...edit, method: e.target.value })} className={field}>{PAYMENTS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></div>
          </div>
          <div><label htmlFor="ex-note" className={label}>Note</label><input id="ex-note" maxLength={200} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} className={field} /></div>
        </Modal>
      )}
    </div>
  );
}
