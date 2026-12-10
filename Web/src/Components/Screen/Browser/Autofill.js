import React, { useEffect, useState } from 'react';
import { KeyRound, CreditCard, MapPin, IdCard, Briefcase, Pencil, Trash2, Plus } from 'lucide-react';
import { Shell, small, PasswordsPane } from './BrowserTools';

/**
 * "Passwords and autofill" of the work browser, like Chrome's: saved passwords, payment cards, contact info,
 * identity documents and travel numbers. Each browser profile has its own. Everything stays on this computer
 * (locked with the computer's key store); websites get a value only when the person picks it from the list
 * under a field.
 */
const api = () => (typeof window !== 'undefined' ? window.electronAPI : null);
const thisYear = new Date().getFullYear();

const PAGES = [
  { id: 'passwords', label: 'Passwords', icon: KeyRound },
  {
    id: 'card', label: 'Payments', icon: CreditCard, one: 'card', add: 'Add card',
    empty: 'No cards yet', hint: 'Add a card and pick it on a website’s payment form. The security code (CVV) is never saved: you type it each time.',
    fields: [
      { key: 'number', label: 'Card number', mode: 'numeric', need: true, wide: true },
      { key: 'name', label: 'Name on card', wide: true },
      { key: 'month', label: 'Expiry month', options: ['', ...Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))] },
      { key: 'year', label: 'Expiry year', options: ['', ...Array.from({ length: 16 }, (_, i) => String(thisYear + i))] },
      { key: 'nickname', label: 'Nickname (optional)', wide: true },
    ],
  },
  {
    id: 'contact', label: 'Contact info', icon: MapPin, one: 'contact info', add: 'Add contact info',
    empty: 'No contact info yet', hint: 'Add your name, address and phone once. Sign-up and delivery forms are then filled with one click.',
    fields: [
      { key: 'name', label: 'Full name', wide: true },
      { key: 'company', label: 'Company', wide: true },
      { key: 'email', label: 'Email', mode: 'email' },
      { key: 'phone', label: 'Phone', mode: 'tel' },
      { key: 'line1', label: 'Address line 1', wide: true },
      { key: 'line2', label: 'Address line 2', wide: true },
      { key: 'city', label: 'City' },
      { key: 'state', label: 'State' },
      { key: 'zip', label: 'PIN / ZIP code' },
      { key: 'country', label: 'Country' },
    ],
  },
  {
    id: 'id', label: 'Identity docs', icon: IdCard, one: 'document', add: 'Add document',
    empty: 'No identity documents yet', hint: 'Keep a passport, driving licence or ID number here and fill it on forms that ask for it.',
    fields: [
      { key: 'type', label: 'Document', options: ['Passport', 'Driving licence', 'National ID', 'Other'] },
      { key: 'number', label: 'Number', need: true },
      { key: 'name', label: 'Name on document', wide: true },
      { key: 'country', label: 'Country' },
      { key: 'issued', label: 'Issued on', type: 'date' },
      { key: 'expires', label: 'Expires on', type: 'date' },
    ],
  },
  {
    id: 'travel', label: 'Travel', icon: Briefcase, one: 'travel number', add: 'Add travel number',
    empty: 'No travel numbers yet', hint: 'Frequent flyer, known traveller and vehicle numbers, ready for booking forms.',
    fields: [
      { key: 'type', label: 'Kind', options: ['Frequent flyer', 'Known traveller number', 'Redress number', 'Vehicle'] },
      { key: 'number', label: 'Number', need: true },
      { key: 'name', label: 'Airline, programme or vehicle', wide: true },
    ],
  },
];

const input = 'w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#15131c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#6d28d9]';
const round = 'w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10';

function ItemsPane({ page, partition }) {
  const [data, setData] = useState({ available: true, items: [] });
  const [form, setForm] = useState(null);   // { id, fields } while adding or changing one
  const [note, setNote] = useState('');
  const load = () => api()?.workBrowserAutofill?.(partition).then((d) => { if (d) setData(d); }).catch(() => {});
  useEffect(() => { setForm(null); setNote(''); load(); }, [partition, page.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = data.items.filter((x) => x.kind === page.id);
  const blank = () => Object.fromEntries(page.fields.map((f) => [f.key, f.key === 'type' ? f.options[0] : '']));
  const edit = async (x) => {
    setNote('');
    const f = await api()?.workBrowserAutofillDo?.('get', x.id, partition).catch(() => null);
    if (!f) { setNote('It could not be opened.'); return; }
    setForm({ id: x.id, fields: { ...blank(), ...f } });
  };
  const remove = async (x) => { await api()?.workBrowserAutofillDo?.('delete', x.id, partition).catch(() => {}); load(); };
  const save = async (e) => {
    e.preventDefault();
    setNote('');
    const ok = await api()?.workBrowserAutofillDo?.('save', { id: form.id || '', kind: page.id, fields: form.fields }, partition).catch(() => null);
    if (!ok) { setNote(page.id === 'card' ? 'Check the card number and try again.' : 'It could not be saved. Fill in the number or name and try again.'); return; }
    setForm(null);
    load();
  };
  const Icon = page.icon;

  if (form) {
    return (
      <form onSubmit={save} className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4">
          <p className="text-[15px] font-black text-slate-900 dark:text-white mb-3">{form.id ? `Change ${page.one}` : page.add}</p>
          {note && <p role="alert" className="mb-3 px-3 py-2 rounded-xl text-[13px] font-semibold bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">{note}</p>}
          <div className="grid grid-cols-2 gap-3">
            {page.fields.map((f) => (
              <label key={f.key} className={f.wide ? 'col-span-2' : 'col-span-2 sm:col-span-1'}>
                <span className="block mb-1 text-[12.5px] font-bold text-slate-600 dark:text-slate-300">{f.label}</span>
                {f.options
                  ? <select className={`${input} cursor-pointer`} value={form.fields[f.key] || ''} onChange={(e) => setForm((s) => ({ ...s, fields: { ...s.fields, [f.key]: e.target.value } }))}>{f.options.map((o) => <option key={o} value={o}>{o || 'Choose'}</option>)}</select>
                  : <input className={input} type={f.type || 'text'} inputMode={f.mode} required={!!f.need} maxLength={200} autoComplete="off" value={form.fields[f.key] || ''} onChange={(e) => setForm((s) => ({ ...s, fields: { ...s.fields, [f.key]: e.target.value } }))} />}
              </label>
            ))}
          </div>
        </div>
        <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2">
          <button type="button" className="h-10 px-4 rounded-full border border-slate-200 dark:border-slate-600 text-[14px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer whitespace-nowrap" onClick={() => { setForm(null); setNote(''); }}>Cancel</button>
          <button type="submit" className="h-10 px-5 rounded-full bg-brand-800 hover:bg-[#4b3199] text-white text-[14px] font-black cursor-pointer whitespace-nowrap">Save</button>
        </div>
      </form>
    );
  }

  return (
    <>
      {note && <p role="alert" className="px-5 py-2 text-[13px] font-semibold bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200">{note}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-2.5">
        {!data.available && <p role="alert" className="px-3 py-2 rounded-xl text-[13px] font-semibold bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-100">This computer has no secure key store, so nothing can be saved here.</p>}
        {!items.length && (
          <div className="py-8 text-center">
            <span className="mx-auto w-14 h-14 rounded-2xl bg-violet-50 dark:bg-violet-500/15 text-brand-800 dark:text-violet-200 flex items-center justify-center"><Icon size={26} /></span>
            <p className="mt-3 text-[15px] font-bold text-slate-800 dark:text-slate-100">{page.empty}</p>
            <p className="text-[13px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">{page.hint}</p>
          </div>
        )}
        {items.map((x) => (
          <div key={x.id} className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 flex items-center gap-3">
            <span className="w-10 h-10 shrink-0 rounded-xl bg-violet-50 text-brand-800 dark:bg-violet-500/15 dark:text-violet-200 flex items-center justify-center"><Icon size={18} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-bold text-slate-900 dark:text-white truncate">{x.title}</p>
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate">{x.sub || ' '}</p>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button type="button" className={round} onClick={() => edit(x)} aria-label={`Change ${x.title}`} title="Change"><Pencil size={15} /></button>
              <button type="button" className={`${round} hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15`} onClick={() => remove(x)} aria-label={`Delete ${x.title}`} title="Delete"><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
      </div>
      <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
        <p className="text-[12.5px] text-slate-500 dark:text-slate-400">Kept on this computer only. Not sent to GBT Office or to your company.</p>
        <button type="button" disabled={!data.available} className={`${small} shrink-0`} onClick={() => { setNote(''); setForm({ id: '', fields: blank() }); }}><Plus size={14} /> {page.add}</button>
      </div>
    </>
  );
}

export default function AutofillBox({ open, onClose, partition, profileName }) {
  const [tab, setTab] = useState('passwords');
  useEffect(() => { if (open) setTab('passwords'); }, [open]);
  if (!open) return null;
  const page = PAGES.find((p) => p.id === tab) || PAGES[0];
  return (
    <Shell label="Passwords and autofill" icon={KeyRound} title="Passwords and autofill" sub={`For the ${profileName} profile`} onClose={onClose} width={780}>
      <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
        <nav aria-label="Passwords and autofill" className="shrink-0 sm:w-[190px] flex sm:flex-col gap-1 p-2 sm:p-3 overflow-x-auto sm:overflow-visible border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-slate-700">
          {PAGES.map((p) => (
            <button key={p.id} type="button" onClick={() => setTab(p.id)} aria-current={p.id === tab ? 'page' : undefined}
              className={`h-10 px-3 rounded-xl flex items-center gap-2.5 text-[14px] font-bold whitespace-nowrap cursor-pointer shrink-0 ${p.id === tab ? 'bg-brand-800 text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-violet-50 dark:hover:bg-white/5'}`}>
              <p.icon size={17} /> {p.label}
            </button>
          ))}
        </nav>
        <div className="flex-1 min-w-0 min-h-[340px] flex flex-col">
          {page.id === 'passwords' ? <PasswordsPane partition={partition} /> : <ItemsPane key={page.id} page={page} partition={partition} />}
        </div>
      </div>
    </Shell>
  );
}
