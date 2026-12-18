import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Wallet, Plus, Upload, Download, Search, Loader2, X, Pencil, Trash2, Check, ClipboardPaste, Sparkles, ArrowRight, SlidersHorizontal, UserRound, CalendarRange } from 'lucide-react';
import { api, downloadBlob } from '../Office/officeCommon';
import PageHero, { heroMainBtn, heroQuietBtn, heroIconBtn } from '../../Utils/PageHero';
import { useToast } from '../../context/ToastContext';
import { useKeepUnsaved, useResumeUnsaved, dropUnsaved, UnsavedNote } from '../../Utils/keepUnsaved';

/**
 * Expenses (Admin only), laid out like the expense sheet: SR, Name, Date, Details, USD, Exchange Rate, INR Amount,
 * Remark (+ Category). Filter by month, category and text; totals per month and category; paste rows from the sheet.
 */
const field = 'w-full h-8 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** 1234567.8 → "12,34,567.80" */
const inr = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const [i, f] = Math.abs(v).toFixed(2).split('.');
  const rest = i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${v < 0 ? '-' : ''}${rest ? `${rest},` : ''}${i.slice(-3)}.${f}`;
};
const niceDate = (s) => { const d = new Date(`${s}T00:00:00`); return isNaN(d) ? s : `${pad(d.getDate())}-${d.toLocaleDateString('en-US', { month: 'short' })}-${d.getFullYear()}`; };
const monthName = (m) => { const [y, mo] = m.split('-'); return new Date(+y, +mo - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); };
const lastDay = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-${pad(new Date(y, mo, 0).getDate())}`; };

/** "02-Apr-2026", "2/4/2026", "2026-04-02" → "2026-04-02" */
const parseDate = (s) => {
  const t = String(s || '').trim();
  let m = /^(\d{1,2})[-/ ]([A-Za-z]{3,4})[-/ ](\d{2,4})$/.exec(t);
  if (m && MON[m[2].toLowerCase()]) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(MON[m[2].toLowerCase()])}-${pad(m[1])}`;
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);   // day/month/year (India)
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return null;
};
const num = (s) => { const t = String(s ?? '').replace(/[₹$,\s]/g, ''); return t === '' || t === '-' ? '' : (Number.isFinite(Number(t)) ? Number(t) : ''); };
/**
 * Rows pasted from the sheet: SR | Name | Date | Details | USD | Exchange Rate | INR Amount | Remark.
 * Heading lines and empty rows are skipped. A blank Details takes the Details of the row above (merged cells).
 */
export const parseSheet = (text, fillDetails = true) => {
  const out = [];
  let lastDetails = '';
  for (const line of String(text || '').split(/\r?\n/)) {
    const c = line.split('\t').map((x) => x.trim());
    if (!/^\d+$/.test(c[0] || '')) continue;               // SR must be a number (skips the headings)
    const date = parseDate(c[2]);
    const amount = num(c[6]);
    if (!c[1] && !date && amount === '') continue;          // an empty numbered row
    let details = (c[3] || '').trim();
    if (details) lastDetails = details; else if (fillDetails) details = lastDetails;
    out.push({ sr: c[0], paid_to: c[1] || '', date, details, usd: num(c[4]), rate: num(c[5]), amount_inr: amount, remark: c[7] && c[7] !== '-' ? c[7] : '' });
  }
  return out;
};

function ImportBox({ onClose, onDone }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [fill, setFill] = useState(true);
  const [tidy, setTidy] = useState(true);
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => parseSheet(text, fill), [text, fill]);
  const bad = rows.filter((r) => !r.date || !(Number(r.amount_inr) > 0 || (Number(r.usd) > 0 && Number(r.rate) > 0)));
  const total = rows.reduce((n, r) => n + (Number(r.amount_inr) || (Number(r.usd) || 0) * (Number(r.rate) || 0)), 0);
  const go = async () => {
    setBusy(true);
    const r = await api('importExpenses', { rows: rows.filter((x) => !bad.includes(x)), tidy });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not import'); return; }
    toast.success(r.message); onDone(); onClose();
  };
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Import from the expense sheet" className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-700">
          <ClipboardPaste size={17} className="text-brand-800 dark:text-purple-300" />
          <h2 className="flex-1 text-[16px] font-black text-slate-900 dark:text-white">Import from the expense sheet</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={17} /></button>
        </div>
        <div className="p-4 space-y-2 overflow-y-auto">
          <p className="text-[12.5px] text-slate-600 dark:text-slate-300">In Excel or Google Sheets, select the rows (with or without the headings) and paste here. Columns: <b>SR · Name · Date · Details · USD · Exchange Rate · INR Amount · Remark</b>. Rows already saved are skipped.</p>
          <textarea aria-label="Pasted rows" rows={6} className={`${field} h-auto py-1.5 font-mono text-[12px]`} value={text} onChange={(e) => setText(e.target.value)} placeholder={'1\tBHARGAV JAYANTILAL VANA\t02-Apr-2026\tTea expenses\t-\t-\t5,000.00\t-'} />
          <label className="flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-slate-200 cursor-pointer"><input type="checkbox" checked={tidy} onChange={(e) => setTidy(e.target.checked)} className="w-4 h-4 accent-brand-800" /> Write Details in accounting style (e.g. “Teaexpenses” → “Tea Expenses”, bank card text → “Card payment (Visa) – … · Ref …”)</label>
          <label className="flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-slate-200 cursor-pointer"><input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} className="w-4 h-4 accent-brand-800" /> Empty Details take the Details of the row above (merged cells in the sheet)</label>
          {rows.length > 0 && (
            <>
              <p className="text-[13px] font-bold text-slate-800 dark:text-slate-100">{rows.length} rows · ₹ {inr(total)}{bad.length ? <span className="text-rose-600"> · {bad.length} cannot be read and will be left out</span> : null}</p>
              <div className="max-h-[300px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-[12px]">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-[#16151c]"><tr className="text-left text-slate-500"><th className="px-2 py-1">SR</th><th className="px-2 py-1">Name</th><th className="px-2 py-1">Date</th><th className="px-2 py-1">Details</th><th className="px-2 py-1 text-right">USD</th><th className="px-2 py-1 text-right">Rate</th><th className="px-2 py-1 text-right">INR</th></tr></thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className={`border-t border-slate-100 dark:border-slate-800 ${bad.includes(r) ? 'bg-rose-50 dark:bg-rose-950/30' : ''}`}>
                        <td className="px-2 py-1 text-slate-500">{r.sr}</td><td className="px-2 py-1 font-bold">{r.paid_to || <span className="text-amber-700">(no name)</span>}</td><td className="px-2 py-1 whitespace-nowrap">{r.date ? niceDate(r.date) : <span className="text-rose-600">bad date</span>}</td>
                        <td className="px-2 py-1">{r.details}</td><td className="px-2 py-1 text-right">{r.usd === '' ? '-' : r.usd}</td><td className="px-2 py-1 text-right">{r.rate === '' ? '-' : r.rate}</td><td className="px-2 py-1 text-right tabular-nums">{r.amount_inr === '' ? '-' : inr(r.amount_inr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-slate-300 dark:border-slate-600 text-[13px] font-bold cursor-pointer">Cancel</button>
          <button type="button" onClick={go} disabled={busy || !(rows.length - bad.length)} className="h-8 px-4 rounded-md bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">{busy && <Loader2 size={13} className="animate-spin" />} Import {rows.length - bad.length || ''} rows</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Add or change one expense (pop-up). */
function ExpenseForm({ form, setForm, categories, busy, onSave, onClose }) {
  // a new expense is kept on this device until it is added
  const keep = useKeepUnsaved({ id: 'expense-new', label: 'Expense', path: '/Expenses', value: form, setValue: setForm, active: !form.id, summary: form.paid_to, ignore: ['date'] });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const foreign = Number(form.usd) > 0 && Number(form.rate) > 0;
  const amount = foreign ? Math.round(Number(form.usd) * Number(form.rate) * 100) / 100 : Number(form.amount_inr) || 0;
  const lbl = 'block text-[11.5px] font-bold text-slate-600 dark:text-slate-300 mb-1';
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form onSubmit={onSave} role="dialog" aria-modal="true" aria-label={form.id ? 'Change expense' : 'Add expense'} className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl">
        <div className="flex items-center gap-2 px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="w-9 h-9 rounded-lg bg-brand-800 text-white flex items-center justify-center"><Wallet size={17} /></span>
          <h2 className="flex-1 text-[17px] font-black text-slate-900 dark:text-white">{form.id ? 'Change expense' : 'Add expense'}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={17} /></button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <UnsavedNote keep={keep} what="expense" />
          <div className="grid grid-cols-[1fr_150px] gap-3">
            <div><label htmlFor="ex-name" className={lbl}>Name (paid to)</label><input id="ex-name" autoFocus className={field} value={form.paid_to} maxLength={255} onChange={set('paid_to')} placeholder="e.g. SHYAM GRINDING WORKS" /></div>
            <div><label htmlFor="ex-date" className={lbl}>Date</label><input id="ex-date" type="date" className={field} value={form.date} onChange={set('date')} /></div>
          </div>
          <div><label htmlFor="ex-det" className={lbl}>Details</label><input id="ex-det" className={field} value={form.details} maxLength={500} onChange={set('details')} placeholder="e.g. Office Rent – November 2026" /></div>
          <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-slate-700 p-3 space-y-2">
            <div className="grid grid-cols-3 gap-3">
              <div><label htmlFor="ex-inr" className={lbl}>INR amount (₹)</label><input id="ex-inr" type="number" step="0.01" min="0" className={`${field} text-right`} value={foreign ? amount : (form.amount_inr ?? '')} onChange={set('amount_inr')} disabled={foreign} /></div>
              <div><label htmlFor="ex-usd" className={lbl}>USD (if paid in $)</label><input id="ex-usd" type="number" step="0.01" min="0" className={`${field} text-right`} value={form.usd ?? ''} onChange={set('usd')} placeholder="-" /></div>
              <div><label htmlFor="ex-rate" className={lbl}>Exchange rate</label><input id="ex-rate" type="number" step="any" min="0" className={`${field} text-right`} value={form.rate ?? ''} onChange={set('rate')} placeholder="-" /></div>
            </div>
            <p className="text-[12px] text-slate-500">{foreign ? <>₹ worked out from USD × rate: <b className="text-slate-900 dark:text-white">₹ {inr(amount)}</b></> : 'Paid in rupees: fill the INR amount. Paid in dollars: fill USD and the exchange rate instead.'}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="ex-cat" className={lbl}>Category</label>
              <select id="ex-cat" className={field} value={form.category} onChange={set('category')}>
                <option value="">Auto (from name and details)</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div><label htmlFor="ex-rem" className={lbl}>Remark (optional)</label><input id="ex-rem" className={field} value={form.remark} maxLength={500} onChange={set('remark')} /></div>
          </div>
        </div>
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <span className="flex-1 text-[14px] font-black text-slate-900 dark:text-white tabular-nums">{amount > 0 ? `₹ ${inr(amount)}` : ''}</span>
          <button type="button" onClick={onClose} disabled={busy} className="h-9 px-4 rounded-md border border-slate-300 dark:border-slate-600 text-[13px] font-bold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="h-9 px-5 rounded-md bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} {form.id ? 'Save' : 'Add expense'}</button>
        </div>
      </form>
    </div>,
    document.body
  );
}

function TidyBox({ onClose, onDone }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('tidyExpenses', { apply: false }).then((r) => setD(r?.error === 'False' ? r.data : { changes: [], error: r?.message })); }, []);
  const apply = async () => {
    setBusy(true);
    const r = await api('tidyExpenses', { apply: true });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not tidy'); return; }
    toast.success(r.message); onDone(); onClose();
  };
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Tidy details" className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-700">
          <Sparkles size={17} className="text-brand-800 dark:text-purple-300" />
          <h2 className="flex-1 text-[16px] font-black text-slate-900 dark:text-white">Tidy details (accounting style)</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={17} /></button>
        </div>
        <div className="p-4 overflow-y-auto">
          {!d ? <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Checking…</p>
            : d.error ? <p role="alert" className="text-rose-700 font-bold">{d.error}</p>
              : !d.changes.length ? <p className="text-[14px] text-slate-600 dark:text-slate-300">All details are already in accounting style.</p> : (
                <>
                  <p className="text-[13px] text-slate-600 dark:text-slate-300 mb-2"><b>{d.changes.length}</b> details will change. Reference numbers are kept.</p>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-[12.5px]">
                    {d.changes.map((c) => (
                      <li key={c.id} className="py-1.5 grid grid-cols-[140px_1fr_16px_1fr] gap-2 items-center">
                        <b className="truncate text-slate-800 dark:text-slate-100" title={c.name}>{c.name}</b>
                        <span className="text-slate-500 line-through break-all">{c.before || '(empty)'}</span>
                        <ArrowRight size={13} className="text-slate-400" />
                        <span className="font-bold text-emerald-800 dark:text-emerald-300 break-words">{c.after}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
        </div>
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-slate-300 dark:border-slate-600 text-[13px] font-bold cursor-pointer">Cancel</button>
          <button type="button" onClick={apply} disabled={busy || !d?.changes?.length} className="h-8 px-4 rounded-md bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">{busy && <Loader2 size={13} className="animate-spin" />} Change {d?.changes?.length || ''} details</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function Expenses() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [month, setMonth] = useState('ALL');
  const [category, setCategory] = useState('');
  // Advanced filter: one name, and a date range (instead of a month)
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [showAdv, setShowAdv] = useState(false);
  const [nameQ, setNameQ] = useState('');
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);   // { id?, date, paid_to, details, category, usd, rate, amount_inr, remark }
  const [importing, setImporting] = useState(false);
  const [tidying, setTidying] = useState(false);
  // The table box ends just above the bottom of the window, so the Total bar is always in view
  const tableBox = useRef(null);
  const [boxH, setBoxH] = useState(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = tableBox.current;
      if (!el) return;
      const main = el.closest('main');
      const bottom = main ? main.getBoundingClientRect().bottom : window.innerHeight;
      const top = el.getBoundingClientRect().top + (main ? main.scrollTop : 0) - (main ? main.scrollTop : 0);
      setBoxH(Math.max(260, Math.floor(bottom - top - 28)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const range = from || to;
    const r = await api('getExpenses', {
      from: range ? from : month === 'ALL' ? '' : `${month}-01`, to: range ? to : month === 'ALL' ? '' : lastDay(month), category, q, paid_to: name,
    });
    setD(r?.error === 'False' ? r.data : { error: r?.message || 'Could not load the expenses' });
  }, [month, category, q, name, from, to]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);

  const save = async (e) => {
    e?.preventDefault();
    setBusy(true);
    const r = await api('saveExpense', form);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    if (!form.id) dropUnsaved('expense-new');
    toast.success(r.message); setForm(null); load();
  };
  const remove = async (x) => {
    if (!window.confirm(`Delete ${x.paid_to} · ₹ ${inr(x.amount_inr)} on ${niceDate(x.date)}?`)) return;
    const r = await api('deleteExpense', { id: x.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not delete'); return; }
    toast.success('Deleted'); load();
  };
  const exportCsv = () => {
    const q2 = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['SR No', 'Name', 'Date', 'Details', 'USD', 'Exchange Rate', 'INR Amount', 'Remark', 'Category'].map(q2).join(',')];
    (d?.expenses || []).forEach((x, i) => lines.push([i + 1, x.paid_to, niceDate(x.date), x.details, x.usd ?? '-', x.rate ?? '-', x.amount_inr.toFixed(2), x.remark || '-', x.category].map(q2).join(',')));
    downloadBlob(new Blob([`﻿${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' }), `expenses-${month === 'ALL' ? 'all' : month}.csv`);
  };
  const newExpense = () => setForm({ date: todayIso(), paid_to: '', details: '', category: '', usd: '', rate: '', amount_inr: '', remark: '' });
  useResumeUnsaved('expense-new', newExpense);
  const maxCat = Math.max(1, ...(d?.categories || []).map((c) => c.total));

  return (
    <div className="w-full space-y-4">
      {/* the purple card: title, the buttons, and one tile per month (tap a month to see only it) */}
      <PageHero icon={Wallet} eyebrow="Company payments" title="Expenses"
        text={d && !d.error ? `${d.expenses.length} ${d.expenses.length === 1 ? 'payment' : 'payments'} shown · ₹ ${inr(d.total)}` : 'Every payment the company makes, with totals by month and category.'}
        actions={(
          <span className="hidden lg:flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setTidying(true)} disabled={!d?.expenses?.length} title="Write the details in accounting style" className={heroQuietBtn}><Sparkles size={16} /> Tidy details</button>
            <button type="button" onClick={() => setImporting(true)} className={heroQuietBtn}><Upload size={16} /> Import from sheet</button>
            <button type="button" onClick={exportCsv} disabled={!d?.expenses?.length} className={heroQuietBtn}><Download size={16} /> Export</button>
            <button type="button" onClick={newExpense} className={heroMainBtn}><Plus size={17} /> Add expense</button>
          </span>
        )}>
        <div className="lg:hidden mb-3 flex gap-2">
          <button type="button" onClick={newExpense} className={`${heroMainBtn} flex-1`}><Plus size={17} /> Add expense</button>
          <button type="button" onClick={() => setImporting(true)} aria-label="Import from sheet" title="Import from sheet" className={heroIconBtn}><Upload size={17} /></button>
          <button type="button" onClick={exportCsv} disabled={!d?.expenses?.length} aria-label="Export" title="Export" className={`${heroIconBtn} disabled:opacity-50`}><Download size={17} /></button>
        </div>
        {d?.months?.length > 0 ? (
          <div className="flex gap-2 overflow-x-auto no-scrollbar" role="tablist" aria-label="Month">
            {[{ month: 'ALL', total: d.months.reduce((n, m) => n + m.total, 0) }, ...[...d.months].reverse()].map((m) => {
              const on = month === m.month && !(from || to);
              return (
                <button key={m.month} type="button" role="tab" aria-selected={on} onClick={() => { setMonth(m.month); setFrom(''); setTo(''); }}
                  className={`shrink-0 min-w-[124px] rounded-2xl px-3.5 py-2.5 text-left cursor-pointer ${on ? 'bg-white text-brand-800' : 'bg-white/10 hover:bg-white/15 text-white'}`}>
                  <span className="block text-[12.5px] font-bold opacity-80 whitespace-nowrap">{m.month === 'ALL' ? 'All months' : monthName(m.month)}</span>
                  <span className="block text-[17px] font-black tabular-nums whitespace-nowrap">₹ {inr(m.total)}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-[14px] text-white/75">Add your first payment, or paste your sheet with “Import from sheet”.</p>
        )}
      </PageHero>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_280px] gap-3 items-start">
        <div className={`${card} overflow-hidden min-w-0`}>
          <div className="p-2.5 flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800">
            <label className="relative flex-1 min-w-[200px]">
              <span className="sr-only">Search expenses</span>
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, details, remark…" className={`${field} pl-8`} />
            </label>
            <select aria-label="Category" className={`${field.replace('w-full ', '')} flex-1 sm:flex-none sm:w-48`} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {(d?.all_categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button type="button" onClick={() => setShowAdv(!showAdv)} aria-expanded={showAdv} className={`h-8 px-2.5 rounded-md border text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${showAdv || name || from || to ? 'border-brand-800 text-brand-800 bg-purple-50 dark:bg-purple-950/40 dark:text-purple-200' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'}`}>
              <SlidersHorizontal size={14} /> Advanced filter{(name ? 1 : 0) + (from || to ? 1 : 0) ? ` (${(name ? 1 : 0) + (from || to ? 1 : 0)})` : ''}
            </button>
            {d && !d.error && <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">{d.expenses.length} rows · <span className="text-slate-900 dark:text-white">₹ {inr(d.total)}</span></span>}
          </div>
          {showAdv && d && !d.error && (
            <div className="px-2.5 py-2 flex flex-wrap items-end gap-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-white/5">
              <div className="min-w-[260px] flex-1">
                <label htmlFor="ex-f-name" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-0.5">Name</label>
                <select id="ex-f-name" className={field} value={name} onChange={(e) => setName(e.target.value)}>
                  <option value="">All names</option>
                  {(d.names || []).map((n) => <option key={n.name} value={n.name}>{n.name} · ₹ {inr(n.total)} ({n.count})</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="ex-f-from" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-0.5">From</label>
                <input id="ex-f-from" type="date" className={`${field.replace('w-full ', '')} w-40`} value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div>
                <label htmlFor="ex-f-to" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-0.5">To</label>
                <input id="ex-f-to" type="date" className={`${field.replace('w-full ', '')} w-40`} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
              </div>
              {(name || from || to || category || q) && <button type="button" onClick={() => { setName(''); setFrom(''); setTo(''); setCategory(''); setQ(''); setMonth('ALL'); }} className="h-8 px-2.5 rounded-md text-[13px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 cursor-pointer"><X size={13} /> Clear all filters</button>}
            </div>
          )}
          {name && d && !d.error && (
            <div className="px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-purple-200 dark:border-purple-900/50 bg-purple-50 dark:bg-purple-950/30">
              <span className="flex items-center gap-2 text-[14px] font-black text-slate-900 dark:text-white"><UserRound size={16} className="text-brand-800 dark:text-purple-300" /> {name}</span>
              <span className="text-[13px] text-slate-700 dark:text-slate-200"><b className="text-[15px] text-brand-800 dark:text-purple-200 tabular-nums">₹ {inr(d.total)}</b> in {d.expenses.length} payment{d.expenses.length === 1 ? '' : 's'}</span>
              {d.expenses.length > 0 && <span className="text-[12.5px] text-slate-500 inline-flex items-center gap-1"><CalendarRange size={13} /> {niceDate(d.expenses[0].date)} – {niceDate(d.expenses[d.expenses.length - 1].date)}{(from || to || month !== 'ALL') ? '' : ' (all time)'}</span>}
              <button type="button" onClick={() => setName('')} className="ml-auto h-7 px-2 rounded-md text-[12.5px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"><X size={13} /> Show all names</button>
            </div>
          )}
          {!d ? <p className="p-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>
            : d.error ? <p role="alert" className="p-6 text-[14px] font-bold text-rose-700">{d.error}</p> : (
              <>
              {/* phones: one card per payment, tap to change it */}
              <ul className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {d.expenses.map((x) => (
                  <li key={x.id} className="flex items-stretch">
                    <button type="button" onClick={() => setForm({ ...x, usd: x.usd ?? '', rate: x.rate ?? '', amount_inr: x.amount_inr })} className="flex-1 min-w-0 text-left px-3 py-2.5 flex items-start gap-3 active:bg-slate-50 dark:active:bg-white/5 cursor-pointer">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14.5px] font-bold text-slate-900 dark:text-white truncate">{x.paid_to}</span>
                        <span className="flex items-center gap-1.5 text-[12px] text-slate-500 mt-0.5">
                          {niceDate(x.date)}
                          <span className="h-5 px-1.5 rounded bg-slate-100 dark:bg-white/10 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center">{x.category}</span>
                        </span>
                        {x.details && <span className="block text-[12.5px] text-slate-600 dark:text-slate-300 truncate mt-0.5">{x.details}</span>}
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[15px] font-black text-slate-900 dark:text-white tabular-nums">₹{inr(x.amount_inr).replace(/\.00$/, '')}</span>
                        {x.usd != null && <span className="block text-[11.5px] text-slate-500 tabular-nums">${x.usd}{x.rate ? ` @ ${x.rate}` : ''}</span>}
                      </span>
                    </button>
                    <button type="button" onClick={() => remove(x)} aria-label={`Delete ${x.paid_to}`} className="w-11 shrink-0 text-rose-500 inline-flex items-center justify-center active:bg-rose-50 dark:active:bg-rose-950/40 cursor-pointer"><Trash2 size={16} /></button>
                  </li>
                ))}
                {!d.expenses.length && <li className="p-8 text-center text-[13.5px] text-slate-500">No expenses here yet. Press “Add expense”.</li>}
              </ul>
              {d.expenses.length > 0 && (
                <div className="sm:hidden px-3 py-2.5 bg-brand-800 text-white flex items-center justify-between">
                  <span className="text-[13px] font-bold">Total · {d.expenses.length} rows</span>
                  <span className="text-[15px] font-black tabular-nums">₹{inr(d.total)}</span>
                </div>
              )}
              <div ref={tableBox} className="hidden sm:block overflow-x-auto overflow-y-auto" style={{ maxHeight: boxH || '70vh' }}>
                <table className="w-full text-[12.5px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#16151c]">
                    <tr className="text-left text-[10.5px] uppercase tracking-wide text-slate-500">
                      <th className="px-2 py-1.5 font-bold w-10">SR</th><th className="px-2 py-1.5 font-bold">Name</th><th className="px-2 py-1.5 font-bold w-[110px]">Date</th><th className="px-2 py-1.5 font-bold">Details</th>
                      <th className="px-2 py-1.5 font-bold text-right w-[80px]">USD</th><th className="px-2 py-1.5 font-bold text-right w-[90px]">Exch. rate</th><th className="px-2 py-1.5 font-bold text-right w-[130px] whitespace-nowrap">INR amount</th>
                      <th className="px-2 py-1.5 font-bold">Remark</th><th className="px-2 py-1.5 font-bold w-[130px]">Category</th><th className="w-[60px]" />
                    </tr>
                  </thead>
                  <tbody>
                    {d.expenses.map((x, i) => (
                      <tr key={x.id} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-white/5 group">
                        <td className="px-2 py-1.5 text-slate-500">{i + 1}</td>
                        <td className="px-2 py-1.5 font-bold text-slate-900 dark:text-white whitespace-nowrap max-w-[220px] truncate" title={x.paid_to}>{x.paid_to}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{niceDate(x.date)}</td>
                        <td className="px-2 py-1.5 text-slate-700 dark:text-slate-200 max-w-[260px] truncate" title={x.details}>{x.details || '—'}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{x.usd ?? '-'}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{x.rate ?? '-'}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums font-black text-slate-900 dark:text-white">{inr(x.amount_inr)}</td>
                        <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300 max-w-[160px] truncate" title={x.remark}>{x.remark || '-'}</td>
                        <td className="px-2 py-1.5"><span className="h-5 px-1.5 rounded bg-slate-100 dark:bg-white/10 text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center whitespace-nowrap">{x.category}</span></td>
                        <td className="px-1 py-1.5 whitespace-nowrap opacity-60 group-hover:opacity-100">
                          <button type="button" onClick={() => setForm({ ...x, usd: x.usd ?? '', rate: x.rate ?? '', amount_inr: x.amount_inr })} aria-label={`Change ${x.paid_to}`} className="w-7 h-7 rounded text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"><Pencil size={13} /></button>
                          <button type="button" onClick={() => remove(x)} aria-label={`Delete ${x.paid_to}`} className="w-7 h-7 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center justify-center cursor-pointer"><Trash2 size={13} /></button>
                        </td>
                      </tr>
                    ))}
                    {!d.expenses.length && <tr><td colSpan={10} className="p-8 text-center text-[13.5px] text-slate-500">No expenses here yet. Press “Add expense”, or “Import from sheet” to paste your sheet.</td></tr>}
                  </tbody>
                  {d.expenses.length > 0 && (
                    <tfoot className="sticky bottom-0 z-10">
                      <tr className="bg-brand-800 text-white">
                        <td colSpan={6} className="px-3 py-2 text-[13px] font-bold">Total · {d.expenses.length} rows</td>
                        <td className="px-2 py-2 text-right text-[14px] font-black tabular-nums whitespace-nowrap">₹ {inr(d.total)}</td>
                        <td colSpan={3} />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
              </>
            )}
        </div>

        <div className="space-y-3 min-w-0">
        {/* by category */}
        {d?.categories?.length > 0 && (
          <section className={`${card} p-3`}>
            <h2 className="text-[13px] font-black text-slate-900 dark:text-white mb-2">By category{month !== 'ALL' ? ` · ${monthName(month)}` : ''}</h2>
            <ul className="space-y-1.5">
              {d.categories.map((c) => (
                <li key={c.category}>
                  <button type="button" onClick={() => setCategory(category === c.category ? '' : c.category)} className={`w-full text-left rounded-md px-1.5 py-1 cursor-pointer ${category === c.category ? 'bg-purple-50 dark:bg-purple-950/40' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                    <span className="flex justify-between text-[12.5px]"><b className="text-slate-800 dark:text-slate-100">{c.category}</b><span className="tabular-nums font-bold">₹ {inr(c.total)}</span></span>
                    <span className="mt-0.5 block h-1.5 rounded-full bg-slate-100 dark:bg-white/10"><span className="block h-1.5 rounded-full bg-brand-800 dark:bg-purple-400" style={{ width: `${Math.max(3, (c.total / maxCat) * 100)}%` }} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {d?.names?.length > 0 && (
          <section className={`${card} p-3`}>
            <h2 className="text-[13px] font-black text-slate-900 dark:text-white mb-2">By name</h2>
            <input aria-label="Find a name" value={nameQ} onChange={(e) => setNameQ(e.target.value)} placeholder="Find a name…" className={`${field} mb-2`} />
            <ul className="space-y-0.5 max-h-[360px] overflow-y-auto">
              {d.names.filter((n) => !nameQ.trim() || n.name.toLowerCase().includes(nameQ.trim().toLowerCase())).map((n) => (
                <li key={n.name}>
                  <button type="button" onClick={() => { setName(name === n.name ? '' : n.name); setShowAdv(true); }} className={`w-full text-left rounded-md px-1.5 py-1 flex items-center gap-2 text-[12.5px] cursor-pointer ${name === n.name ? 'bg-purple-50 dark:bg-purple-950/40' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                    <span className="flex-1 min-w-0 truncate font-bold text-slate-800 dark:text-slate-100" title={n.name}>{n.name}</span>
                    <span className="text-[11px] text-slate-500">{n.count}×</span>
                    <span className="tabular-nums font-bold whitespace-nowrap">₹ {inr(n.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        </div>
      </div>

      {importing && <ImportBox onClose={() => setImporting(false)} onDone={load} />}
      {tidying && <TidyBox onClose={() => setTidying(false)} onDone={load} />}
      {form && <ExpenseForm form={form} setForm={setForm} categories={d?.all_categories || []} busy={busy} onSave={save} onClose={() => setForm(null)} />}
    </div>
  );
}
