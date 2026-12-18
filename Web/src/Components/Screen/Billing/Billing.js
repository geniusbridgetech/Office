import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Receipt, Plus, Settings, Upload, CalendarDays, FileSpreadsheet, Search, Loader2, X, Printer, Trash2, CheckCircle2, Send, Ban, RotateCcw, Save, IndianRupee, FileText, Hourglass,
} from 'lucide-react';
import { api } from '../Office/officeCommon';
import PageHero, { heroMainBtn, heroQuietBtn } from '../../Utils/PageHero';
import { useToast } from '../../context/ToastContext';
import { invoiceHtml, printInvoice, inr, usd as usdFmt } from './invoiceHtml';
import { rowsFromWorkbook, summarise } from './billingImport';
import { readUnsaved as readKept, dropUnsaved as dropKept, putUnsaved as putKept, useResumeUnsaved } from '../../Utils/keepUnsaved';

/**
 * Billing (Admin only): tax invoices with GBT's details, logo and stamp. Create, preview, print / save as PDF,
 * issue, mark paid, cancel. Company and bank details live in Billing settings.
 */
const field = 'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25';
const label = 'block text-[12px] font-bold text-slate-600 dark:text-slate-300 mb-1';
// compact form styles for the invoice editor
const sField = 'w-full h-8 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25 disabled:bg-slate-50 dark:disabled:bg-white/5';
const sLabel = 'block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-0.5';
const sHead = 'text-[11px] font-black uppercase tracking-wide text-slate-500';
const STATUS = {
  DRAFT: { label: 'Draft', tone: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200' },
  ISSUED: { label: 'Issued · unpaid', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200' },
  PAID: { label: 'Paid', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
  CANCELLED: { label: 'Cancelled', tone: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200' },
};
/** $1–500 is the registration fee; above $500 is the placement / staffing service. */
const serviceFor = (usd, s) => {
  const n = Number(usd) || 0;
  if (!(n > 0)) return null;
  return n <= 500 ? (s?.registration_service || 'Registration Fee') : (s?.default_service || 'Staffing Service');
};
const todayIso = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const niceDate = (s) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const Pill = ({ s }) => <span className={`h-6 px-2 rounded-full text-[11.5px] font-bold inline-flex items-center whitespace-nowrap ${(STATUS[s] || STATUS.DRAFT).tone}`}>{(STATUS[s] || STATUS.DRAFT).label}</span>;

/* ------------------------------------------------------------------ settings */
function SettingsBox({ onClose, onSaved }) {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('getBillingSettings', {}).then((r) => (r?.error === 'False' ? setS(r.data) : toast.error(r?.message || 'Could not load'))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await api('saveBillingSettings', s);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved(r.data); onClose();
  };
  const F = ({ k, l, wide }) => <div className={wide ? 'sm:col-span-2' : ''}><label htmlFor={`bs-${k}`} className={label}>{l}</label><input id={`bs-${k}`} className={field} value={s[k] ?? ''} onChange={set(k)} /></div>;
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form onSubmit={save} role="dialog" aria-modal="true" aria-label="Billing settings" className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <h2 className="flex-1 text-[18px] font-black text-slate-900 dark:text-white">Billing settings</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
        </div>
        {!s ? <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p> : (
          <>
            <p className="text-[12.5px] text-slate-500 mb-3">Printed on every invoice. An issued invoice keeps the details it was issued with.</p>
            <h3 className="text-[13px] font-black uppercase tracking-wide text-slate-500 mb-2">Company</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {F({ k: 'company_name', l: 'Company name', wide: true })}
              {F({ k: 'address', l: 'Address', wide: true })}
              {F({ k: 'phone', l: 'Phone' })}{F({ k: 'email', l: 'Email' })}
              {F({ k: 'gstin', l: 'GSTIN' })}{F({ k: 'state', l: 'State' })}
              {F({ k: 'lut_no', l: 'LUT number' })}<div />
              {F({ k: 'registration_service', l: 'Service for $1–500' })}{F({ k: 'default_service', l: 'Service above $500' })}
            </div>
            <h3 className="mt-4 text-[13px] font-black uppercase tracking-wide text-slate-500 mb-2">Bank</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {F({ k: 'bank_name', l: 'Bank name' })}{F({ k: 'account_no', l: 'Account number' })}
              {F({ k: 'ifsc', l: 'IFSC code' })}{F({ k: 'account_holder', l: "Account holder's name" })}
            </div>
            <p className="mt-2 text-[13px] text-slate-500">To let candidates pay online by bank (ACH) or card instead of sending these details, connect Stripe in <a href="#/Payments" className="font-bold text-[#2563c9] hover:underline">Stripe payments</a>.</p>
            <h3 className="mt-4 text-[13px] font-black uppercase tracking-wide text-slate-500 mb-2">Invoice numbers</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {F({ k: 'prefix', l: 'Prefix' })}
              <div><label htmlFor="bs-next" className={label}>Next number</label><input id="bs-next" type="number" min="1" className={field} value={s.next_number ?? 1} onChange={set('next_number')} /></div>
            </div>
            <p className="mt-1.5 text-[12.5px] text-slate-500">The next invoice will be <b>{`${s.prefix || 'GBT'}-${new Date().getFullYear()}-${String(Math.max(1, Number(s.next_number) || 1)).padStart(4, '0')}`}</b></p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="h-10 px-5 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy && <Loader2 size={14} className="animate-spin" />} Save</button>
            </div>
          </>
        )}
      </form>
    </div>,
    document.body
  );
}

/* The new invoice being typed is kept on this device until it is saved, so closing it or going to another
   screen never loses the work: Billing shows a line to continue it, and New invoice opens where it stopped. */
const UNSAVED_ID = 'invoice-new';
const readUnsaved = () => { const u = readKept(UNSAVED_ID); return u?.value ? { inv: u.value, at: u.at } : null; };
const dropUnsaved = () => dropKept(UNSAVED_ID);
const hasWork = (inv) => !!(inv && (String(inv.bill_to_name || '').trim() || String(inv.bill_to_address || '').trim() || String(inv.notes || '').trim()
  || (inv.items || []).some((it) => String(it.inr || '').trim() || String(it.service || '').trim())));
// kept with every other unsaved form (Utils/keepUnsaved.js): the bar at the bottom offers Continue
const keepUnsaved = (inv) => {
  if (!hasWork(inv)) { dropUnsaved(); return; }
  const paid = (inv.items || []).reduce((t, it) => t + (Number(it.inr) || 0), 0);
  putKept(UNSAVED_ID, { id: UNSAVED_ID, label: 'Invoice', path: '/Billing', at: Date.now(), value: inv,
    summary: [inv.bill_to_name, paid ? `₹${inr(paid)}` : ''].filter(Boolean).join(' · ') });
};

const LINE_GRID = 'grid grid-cols-[116px_104px_84px_80px_minmax(110px,1fr)_22px] gap-1.5';

/** Bill-to name with suggestions: names billed before, and picking one fills their address and email too. */
function NameField({ value, people, onChange, onPick }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const typed = String(value || '').trim().toLowerCase();
  const matches = typed ? people.filter((p) => p.name.toLowerCase().includes(typed) && p.name.toLowerCase() !== typed).slice(0, 6) : [];
  const pick = (p) => { onPick(p); setOpen(false); };
  return (
    <div className="relative">
      <label htmlFor="in-name" className={sLabel}>Name (and title)</label>
      <input id="in-name" className={sField} value={value} maxLength={255} autoComplete="off" spellCheck={false} role="combobox" aria-expanded={open && matches.length > 0} aria-controls="in-name-list"
        placeholder="e.g. Joelle Tchuenbou - Project Manager/Scrum Master"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(0); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!open || !matches.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((hi + 1) % matches.length); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((hi - 1 + matches.length) % matches.length); }
          else if (e.key === 'Enter') { e.preventDefault(); pick(matches[hi]); }
          else if (e.key === 'Escape') setOpen(false);
        }} />
      {open && matches.length > 0 && (
        <ul id="in-name-list" role="listbox" className="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] shadow-xl py-1">
          {matches.map((p, i) => (
            <li key={p.name} role="option" aria-selected={i === hi}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setHi(i)}
                className={`w-full text-left px-3 py-1.5 cursor-pointer ${i === hi ? 'bg-brand-50 dark:bg-white/10' : ''}`}>
                <span className="block text-[13px] font-bold text-slate-900 dark:text-white truncate">{p.name}</span>
                <span className="block text-[11.5px] text-slate-500 truncate">{p.address || 'No address'}{p.email ? ` · ${p.email}` : ''} · {p.count} {p.count === 1 ? 'bill' : 'bills'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ editor */
function Editor({ id, settings, onClose, onChanged, people = [] }) {
  const toast = useToast();
  const [inv, setInv] = useState(null);
  const [busy, setBusy] = useState('');
  const [restored, setRestored] = useState(false);
  const blank = useCallback(() => ({
    invoice_no: '', invoice_date: todayIso(), bill_to_name: '', bill_to_address: '', bill_to_email: '', notes: '', status: 'DRAFT',
    items: [{ date: todayIso(), service: '', inr: '', rate: '' }],
  }), [settings]);
  // a new invoice opens where the last unsaved one stopped
  const fresh = useCallback(() => { const u = readUnsaved(); setRestored(!!u); return u ? u.inv : blank(); }, [blank]);
  const load = useCallback(async (theId) => {
    if (!theId) { setInv(fresh()); return; }
    const r = await api('getInvoice', { id: theId });
    // each line is edited as the ₹ amount paid and the rate (older lines: their saved ₹ amount)
    if (r?.error === 'False') setInv({ ...r.data, items: (r.data.items || []).map((it) => ({ ...it, inr: it.inr ?? it.amount ?? '' })) });
    else { toast.error(r?.message || 'Could not open'); onClose(); }
  }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(id); }, [id, load]);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  // keep the new invoice on this device while it is typed (until it is saved)
  useEffect(() => { if (inv && !inv.id) keepUnsaved(inv); }, [inv]);
  const draft = !inv?.id || inv.status === 'DRAFT';
  const company = inv?.company || settings;
  // USD = amount paid ÷ rate; the amount stays exactly as typed
  const items = useMemo(() => (inv?.items || []).map((it) => {
    const paid = Number(it.inr) || 0, rate = Number(it.rate) || 0;
    const usd = paid > 0 && rate > 0 ? Math.round((paid / rate) * 100) / 100 : (it.inr === undefined ? Number(it.usd) || 0 : 0);
    return { ...it, usd, amount: it.inr === undefined ? Math.round(usd * rate * 100) / 100 : Math.round(paid * 100) / 100 };
  }), [inv]);
  const preview = useMemo(() => (inv && company ? invoiceHtml({ ...inv, items, invoice_no: inv.invoice_no || settings?.next_invoice_no || '' }, company) : ''), [inv, items, company, settings]);
  const set = (k) => (e) => setInv({ ...inv, [k]: e.target.value });
  // names the amount may replace (incl. the old long name), so a line typed by hand is never overwritten
  const auto = [settings?.registration_service || 'Registration Fee', settings?.default_service || 'Staffing Service', 'Candidate Placement / Staffing Service', 'Registration Fee', 'Staffing Service', ''];
  const setItem = (i, k, v) => setInv({
    ...inv,
    items: inv.items.map((it, j) => {
      if (j !== i) return it;
      const next = { ...it, [k]: v };
      if (k === 'rate') { delete next.rate_auto; delete next.rate_for; }   // typed by hand: kept as it is
      // the USD (amount ÷ rate) decides the service ($1–500 registration fee, above $500 staffing), unless a custom one was typed
      const paid = Number(next.inr) || 0, rate = Number(next.rate) || 0;
      if ((k === 'inr' || k === 'rate') && paid > 0 && rate > 0 && auto.includes(String(it.service || '').trim())) next.service = serviceFor(paid / rate, settings) ?? it.service;
      return next;
    }),
  });

  // The rate fills itself from the date: the official RBI reference rate (FBIL) of that day, or of the last working
  // day before it (weekends, holidays, today before 1:30 pm). A rate typed by hand is never replaced.
  const rates = useRef(new Map());      // date → { rate, rate_date } | { error }
  const [rateNote, setRateNote] = useState({});
  useEffect(() => {
    if (!inv || !draft) return;
    const want = [...new Set(inv.items
      .filter((it) => /^\d{4}-\d{2}-\d{2}$/.test(it.date || '') && (String(it.rate || '') === '' || (it.rate_auto && it.rate_for !== it.date)))
      .map((it) => it.date))];
    want.forEach(async (date) => {
      if (!rates.current.has(date)) {
        rates.current.set(date, { loading: true });
        const res = await api('getUsdRate', { date });
        rates.current.set(date, res?.error === 'False' ? res.data : { error: res?.message || 'Could not get the rate' });
      } else if (rates.current.get(date).loading) return;
      const got = rates.current.get(date);
      if (got.error) { setRateNote((n) => ({ ...n, [date]: got.error })); return; }
      setInv((cur) => (!cur ? cur : {
        ...cur,
        items: cur.items.map((it) => {
          if (it.date !== date || !(String(it.rate || '') === '' || (it.rate_auto && it.rate_for !== it.date))) return it;
          const next = { ...it, rate: String(got.rate), rate_auto: got.rate_date, rate_for: date };
          const paid = Number(next.inr) || 0;
          if (paid > 0 && auto.includes(String(it.service || '').trim())) next.service = serviceFor(paid / got.rate, settings) ?? it.service;
          return next;
        }),
      }));
    });
  }, [inv, draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  const save = async (andIssue) => {
    setBusy(andIssue ? 'issue' : 'save');
    const r = await api('saveInvoice', { ...inv, items: items.map(({ date, service, inr: paid, rate, usd }) => ({ date, service, inr: paid, rate, usd })) });
    if (r?.error !== 'False') { setBusy(''); toast.error(r?.message || 'Could not save'); return; }
    let saved = r.data;
    if (!inv.id) { dropUnsaved(); setRestored(false); }
    if (andIssue) {
      const s = await api('setInvoiceStatus', { id: saved.id, status: 'ISSUED' });
      if (s?.error !== 'False') toast.error(s?.message || 'Saved, but could not issue'); else toast.success(`Invoice ${saved.invoice_no} issued`);
    } else toast.success(r.message);
    setBusy('');
    onChanged();
    await load(saved.id);
  };
  const status = async (st) => {
    if (st === 'CANCELLED' && !window.confirm(`Cancel invoice ${inv.invoice_no}? It stays in the list, marked cancelled.`)) return;
    setBusy(st);
    const r = await api('setInvoiceStatus', { id: inv.id, status: st });
    setBusy('');
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not change'); return; }
    toast.success(r.message); onChanged(); load(inv.id);
  };
  const remove = async () => {
    if (!window.confirm(`Delete draft ${inv.invoice_no}?`)) return;
    const r = await api('deleteInvoice', { id: inv.id });
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not delete'); return; }
    toast.success(r.message); onChanged(); onClose();
  };
  const totalUsd = items.reduce((n, i) => n + (Number(i.usd) || 0), 0);
  const totalInr = items.reduce((n, i) => n + i.amount, 0);

  return createPortal(
    <div className="fixed inset-0 z-[900] flex bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={inv?.invoice_no ? `Invoice ${inv.invoice_no}` : 'New invoice'} className="m-auto w-full max-w-[1400px] h-[94vh] rounded-2xl bg-[#f8f8f8] dark:bg-[#16151c] shadow-2xl flex flex-col overflow-hidden">
        <header className="flex flex-wrap items-center gap-2 px-4 py-3 bg-white dark:bg-[#1e1c26] border-b border-slate-200 dark:border-slate-700">
          <span className="w-9 h-9 rounded-lg bg-brand-800 text-white flex items-center justify-center"><Receipt size={18} /></span>
          <h2 className="text-[17px] font-black text-slate-900 dark:text-white mr-1">{inv?.id ? `Invoice ${inv.invoice_no}` : 'New invoice'}</h2>
          {inv?.id && <Pill s={inv.status} />}
          <span className="flex-1" />
          {inv && (
            <>
              <button type="button" onClick={() => printInvoice({ ...inv, items, invoice_no: inv.invoice_no || settings?.next_invoice_no }, company)} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer" title="Print, or choose “Save as PDF”"><Printer size={15} /> Print / PDF</button>
              {draft && <button type="button" disabled={!!busy} onClick={() => save(false)} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer disabled:opacity-60">{busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save draft</button>}
              {draft && <button type="button" disabled={!!busy} onClick={() => save(true)} className="h-9 px-3 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy === 'issue' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Save and issue</button>}
              {inv.status === 'ISSUED' && <button type="button" disabled={!!busy} onClick={() => status('PAID')} className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><CheckCircle2 size={15} /> Mark paid</button>}
              {inv.status === 'PAID' && <button type="button" disabled={!!busy} onClick={() => status('ISSUED')} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><RotateCcw size={15} /> Not paid</button>}
              {['ISSUED'].includes(inv.status) && <button type="button" disabled={!!busy} onClick={() => status('DRAFT')} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer" title="Back to draft to change it"><RotateCcw size={15} /> Edit again</button>}
              {inv.id && ['DRAFT', 'ISSUED'].includes(inv.status) && <button type="button" disabled={!!busy} onClick={() => status('CANCELLED')} className="h-9 px-3 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Ban size={15} /> Cancel</button>}
              {inv.id && inv.status === 'DRAFT' && <button type="button" onClick={remove} aria-label="Delete draft" title="Delete draft" className="w-9 h-9 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"><Trash2 size={16} /></button>}
            </>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
        </header>
        {restored && inv && !inv.id && (
          <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 text-[13px] text-amber-900 dark:text-amber-200">
            <RotateCcw size={14} className="shrink-0" />
            <span className="flex-1 min-w-0 truncate">Your unsaved invoice is back, just as you left it.</span>
            <button type="button" onClick={() => { dropUnsaved(); setRestored(false); setInv(blank()); }} className="h-7 px-2.5 rounded-md border border-amber-300 dark:border-amber-800 font-bold whitespace-nowrap cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/40">Start blank</button>
          </div>
        )}
        {!inv ? <div className="flex-1 flex items-center justify-center text-slate-500"><Loader2 className="animate-spin" /></div> : (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(520px,620px)_1fr]">
            {/* form (compact) */}
            <fieldset disabled={!draft} className="min-h-0 overflow-y-auto p-3 space-y-3 border-r border-slate-200 dark:border-slate-700">
              {!draft && <p className="rounded-md bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1.5 text-[12px] text-amber-900 dark:text-amber-200">This invoice is {inv.status.toLowerCase()}. {inv.status === 'ISSUED' ? 'Press “Edit again” to change it.' : inv.status === 'PAID' ? 'Press “Not paid”, then “Edit again”, to change it.' : ''}</p>}
              <div className="grid grid-cols-2 gap-2">
                <div><label htmlFor="in-no" className={sLabel}>Invoice number</label><input id="in-no" className={sField} value={inv.invoice_no || ''} onChange={set('invoice_no')} placeholder={settings?.next_invoice_no || 'Given when saved'} /></div>
                <div><label htmlFor="in-date" className={sLabel}>Invoice date</label><input id="in-date" type="date" className={sField} value={inv.invoice_date} onChange={set('invoice_date')} /></div>
              </div>
              <div className="space-y-2">
                <h3 className={sHead}>Bill to</h3>
                <NameField value={inv.bill_to_name} people={people} onChange={(v) => setInv({ ...inv, bill_to_name: v })}
                  onPick={(p) => setInv({ ...inv, bill_to_name: p.name, bill_to_address: p.address || inv.bill_to_address, bill_to_email: p.email || inv.bill_to_email })} />
                <div className="grid grid-cols-[3fr_2fr] gap-2">
                  <div><label htmlFor="in-addr" className={sLabel}>Address</label><input id="in-addr" className={sField} value={inv.bill_to_address} maxLength={600} onChange={set('bill_to_address')} placeholder="Street, city, state" /></div>
                  <div><label htmlFor="in-email" className={sLabel}>Email (optional)</label><input id="in-email" type="email" className={sField} value={inv.bill_to_email} maxLength={190} onChange={set('bill_to_email')} /></div>
                </div>
              </div>
              <div className="space-y-1.5">
                <h3 className={sHead}>Lines</h3>
                <div className={`${LINE_GRID} text-[10.5px] font-bold uppercase tracking-wide text-slate-500 px-0.5`}>
                  <span>Date</span><span>Amount paid ₹</span><span>Rate ₹</span><span className="text-right">USD</span><span>Service</span><span />
                </div>
                {inv.items.map((it, i) => (
                  <div key={i} className={`${LINE_GRID} items-center ${it.rate_auto || (!String(it.rate || '') && rateNote[it.date]) ? 'pb-3' : ''}`}>
                    <input aria-label={`Date, line ${i + 1}`} type="date" className={sField} value={it.date} onChange={(e) => setItem(i, 'date', e.target.value)} />
                    <input id={`inr-${i}`} aria-label={`Amount paid in rupees, line ${i + 1}`} type="number" step="0.01" min="0" className={sField} value={it.inr ?? ''} onChange={(e) => setItem(i, 'inr', e.target.value)} placeholder="₹ paid" />
                    <div className="relative">
                      <input id={`rate-${i}`} aria-label={`Exchange rate, line ${i + 1}`} type="number" step="any" min="0" className={sField} value={it.rate} onChange={(e) => setItem(i, 'rate', e.target.value)}
                        placeholder={it.date && !String(it.rate || '') && !rateNote[it.date] ? 'Getting…' : '₹ per $1'}
                        title={it.rate_auto ? `RBI reference rate (FBIL) of ${dayLabel(it.rate_auto)}${it.rate_auto !== it.date ? `: no rate was published for ${dayLabel(it.date)}` : ''}. Type to change it.` : (rateNote[it.date] || 'Rupees per 1 US dollar')} />
                      {(it.rate_auto || (!String(it.rate || '') && rateNote[it.date])) && (
                        <span className={`absolute left-1 -bottom-3.5 text-[9.5px] font-bold whitespace-nowrap ${it.rate_auto ? 'text-ok-700 dark:text-ok-400' : 'text-amber-600'}`}>
                          {it.rate_auto ? `RBI · ${dayLabel(it.rate_auto)}` : 'Type the rate'}
                        </span>
                      )}
                    </div>
                    <span className="text-right text-[12.5px] font-black text-slate-900 dark:text-white tabular-nums truncate" title={`$${usdFmt(items[i]?.usd || 0)} = ₹ paid ÷ rate`}>${usdFmt(items[i]?.usd || 0)}</span>
                    <input aria-label={`Service, line ${i + 1}`} className={sField} value={it.service} maxLength={200} onChange={(e) => setItem(i, 'service', e.target.value)} placeholder="From the amount" title="$1–500: Registration Fee · above $500: Staffing Service" />
                    {inv.items.length > 1 ? <button type="button" onClick={() => setInv({ ...inv, items: inv.items.filter((_, j) => j !== i) })} aria-label={`Remove line ${i + 1}`} className="w-6 h-6 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"><Trash2 size={13} /></button> : <span />}
                  </div>
                ))}
                {draft && inv.items.length < 30 && <button type="button" onClick={() => setInv({ ...inv, items: [...inv.items, (() => { const last = inv.items[inv.items.length - 1] || {}; return { date: inv.invoice_date, service: '', inr: '', rate: last.rate || '', ...(last.rate_auto ? { rate_auto: last.rate_auto, rate_for: last.rate_for } : {}) }; })()] })} className="h-7 px-2.5 rounded-md border border-dashed border-slate-300 dark:border-slate-600 text-[12px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"><Plus size={13} /> Add line</button>}
                <div className="flex items-center justify-between rounded-lg bg-brand-800 text-white px-3 h-10">
                  <span className="text-[13px] font-bold">Total paid <span className="font-normal text-white/75">· ${usdFmt(totalUsd)}</span></span>
                  <span className="text-[16px] font-black tabular-nums">₹ {inr(totalInr)}</span>
                </div>
              </div>
              <div><label htmlFor="in-notes" className={sLabel}>Note on the invoice (optional)</label><input id="in-notes" className={sField} value={inv.notes} maxLength={1000} onChange={set('notes')} /></div>
            </fieldset>
            {/* live preview */}
            <div className="min-h-0 bg-slate-200/70 dark:bg-black/30 p-4 overflow-hidden flex flex-col">
              <p className="text-[12px] font-bold text-slate-600 dark:text-slate-300 mb-2">Preview</p>
              <iframe title="Invoice preview" srcDoc={preview} className="flex-1 w-full rounded-lg bg-white shadow" />
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/* ------------------------------------------------------------------ import from Excel */
function ImportBox({ onClose, onDone }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState(null);
  const [status, setStatus] = useState('PAID');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const sum = useMemo(() => (rows ? summarise(rows) : null), [rows]);
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setFile(f); setRows(null); setResult(null); setBusy(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await f.arrayBuffer());
      setRows(rowsFromWorkbook(wb));
    } catch {
      toast.error('Could not read this file. Save it as .xlsx and try again.');
      setFile(null);
    }
    setBusy(false);
  };
  const run = async () => {
    setBusy(true);
    const r = await api('importInvoices', { rows, status });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not import'); return; }
    toast.success(r.message); setResult(r.data); onDone();
  };
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Import invoices from Excel" className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl p-5">
        <div className="flex items-center gap-2 mb-2">
          <h2 className="flex-1 text-[18px] font-black text-slate-900 dark:text-white">Import from Excel</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
        </div>
        <p className="text-[13px] text-slate-600 dark:text-slate-400 mb-3">Each sheet needs the columns <b>Bill No</b>, <b>Name</b>, <b>Date</b> and <b>Amount</b> (also read: Details, USD, Exchange Rate, Remark). Only rows with a bill number are imported. A bill number is never added twice: when it repeats (in the file, or already in Billing), a missing or unknown name and a blank address are filled from the repeat.</p>
        <label className="flex items-center gap-3 p-3 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 hover:border-[#2563c9] cursor-pointer">
          <FileSpreadsheet size={22} className="text-emerald-600 shrink-0" />
          <span className="min-w-0 flex-1 text-[14px] font-bold text-slate-800 dark:text-slate-100 truncate">{file ? file.name : 'Choose an .xlsx file'}</span>
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={pick} disabled={busy} />
        </label>
        {busy && !rows && <p className="mt-3 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Reading…</p>}
        {sum && !result && (
          sum.count === 0 ? <p role="alert" className="mt-3 text-[14px] font-bold text-rose-700">No bills found. Check the sheet has a “Bill No” column with numbers like GBT-2026-0001.</p> : (
            <div className="mt-3 space-y-2 text-[13.5px] text-slate-700 dark:text-slate-200">
              <p><b>{sum.count}</b> bills found, ₹{inr(sum.total).replace(/\.00$/, '')} in all ({Object.entries(sum.sheets).map(([k, v]) => `${k}: ${v}`).join(', ')}).</p>
              {(sum.noName > 0 || sum.noUsd > 0) && (
                <ul className="list-disc pl-5 text-[12.5px] text-amber-800 dark:text-amber-300">
                  {sum.noName > 0 && <li>{sum.noName} have no name: saved as “Unknown payer”, with the bank reference in the notes.</li>}
                  {sum.noUsd > 0 && <li>{sum.noUsd} have no USD amount or rate: USD is worked out from ₹ with the rate of the nearest dated bill, and noted on the invoice.</li>}
                </ul>
              )}
              <label className="block"><span className={label}>Save them as</span>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className={field}>
                  <option value="PAID">Paid (on the bill date)</option><option value="ISSUED">Issued, not paid</option><option value="DRAFT">Draft</option>
                </select>
              </label>
              <button type="button" onClick={run} disabled={busy} className="w-full h-10 rounded-lg bg-brand-800 hover:bg-brand-900 disabled:opacity-60 text-white text-[14px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} Import {sum.count} bills
              </button>
            </div>
          ))}
        {result && (
          <div className="mt-3 text-[13.5px] text-slate-700 dark:text-slate-200">
            <p className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"><CheckCircle2 size={16} /> {result.added} imported{result.updated ? `, ${result.updated} completed with a name or address` : ''}{result.skipped.length ? `, ${result.skipped.length} not added again` : ''}.</p>
            {result.skipped.length > 0 && (
              <ul className="mt-2 max-h-48 overflow-y-auto text-[12.5px] divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
                {result.skipped.map((k, i) => <li key={i} className="px-2.5 py-1.5"><span className="font-mono">{k.invoice_no}</span>{k.row ? ` (${k.row})` : ''}: {k.reason}</li>)}
              </ul>
            )}
            <button type="button" onClick={onClose} className="mt-3 w-full h-10 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold cursor-pointer">Done</button>
          </div>
        )}
      </div>
    </div>, document.body);
}

/* ------------------------------------------------------------------ page */
export default function Billing() {
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [from, setFrom] = useState('');         // date range: '' = no limit on that side
  const [to, setTo] = useState('');
  useResumeUnsaved(UNSAVED_ID, () => setOpen('new'));   // Continue in the unsaved bar
  const [open, setOpen] = useState(null);       // invoice id, or 'new'
  const [showSettings, setShowSettings] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api('getInvoices', {}), api('getBillingSettings', {})]);
    setData(a?.error === 'False' ? a.data : { invoices: [], error: a?.message || 'Could not load the invoices' });
    if (b?.error === 'False') setSettings(b.data);
  }, []);
  useEffect(() => { load(); }, [load]);
  // the chosen date narrows everything: the list, the status counts and the money totals
  const ofDay = useMemo(() => (data?.invoices || []).filter((i) => {
    const d = String(i.invoice_date || '').slice(0, 10);
    return (!from || d >= from) && (!to || d <= to);
  }), [data, from, to]);
  const ranged = !!(from || to);
  const rangeText = from && to ? (from === to ? niceDate(from) : `${niceDate(from)} – ${niceDate(to)}`) : from ? `from ${niceDate(from)}` : `up to ${niceDate(to)}`;
  // everyone billed before (newest bill first): name → their latest address and email
  const people = useMemo(() => {
    const m = new Map();
    for (const i of data?.invoices || []) {
      const name = String(i.bill_to_name || '').trim();
      if (!name) continue;
      const k = name.toLowerCase();
      if (!m.has(k)) m.set(k, { name, address: i.bill_to_address || '', email: i.bill_to_email || '', count: 0 });
      const p = m.get(k); p.count += 1;
      if (!p.address && i.bill_to_address) p.address = i.bill_to_address;
      if (!p.email && i.bill_to_email) p.email = i.bill_to_email;
    }
    return [...m.values()];
  }, [data]);
  const list = useMemo(() => ofDay.filter((i) => (filter === 'ALL' || i.status === filter)
    && (!q.trim() || [i.invoice_no, i.bill_to_name, i.bill_to_email].some((v) => String(v || '').toLowerCase().includes(q.trim().toLowerCase())))), [ofDay, q, filter]);

  const countOf = (st) => ofDay.filter((i) => st === 'ALL' || i.status === st).length;
  const sumOf = (st) => Math.round(ofDay.filter((i) => i.status === st).reduce((n, i) => n + (Number(i.total_inr) || 0), 0) * 100) / 100;
  const totals = ranged ? { paid: sumOf('PAID'), issued: sumOf('ISSUED'), draft: sumOf('DRAFT') } : data?.totals;

  return (
    // Desktop: the heading, totals and search stay in place; only the invoice list scrolls
    <div className="w-full space-y-4 sm:flex-1 sm:min-h-0 sm:flex sm:flex-col">
      {/* the purple card: title, the three buttons, and the money totals */}
      <PageHero icon={Receipt} eyebrow="Tax invoices" title="Billing" className="shrink-0"
        text="Invoices with the company details, logo and stamp. Print or save as PDF."
        actions={(
          <span className="hidden lg:flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowImport(true)} className={heroQuietBtn}><Upload size={16} /> Import from Excel</button>
            <button type="button" onClick={() => setShowSettings(true)} className={heroQuietBtn}><Settings size={16} /> Settings</button>
            <button type="button" onClick={() => setOpen('new')} className={heroMainBtn}><Plus size={17} /> New invoice</button>
          </span>
        )}>
        <div className="lg:hidden mb-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setOpen('new')} className={`${heroMainBtn} flex-1`}><Plus size={17} /> New invoice</button>
          <button type="button" onClick={() => setShowImport(true)} className={`${heroQuietBtn} flex-1`}><Upload size={16} /> Import</button>
          <button type="button" onClick={() => setShowSettings(true)} className={`${heroQuietBtn} flex-1`}><Settings size={16} /> Settings</button>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {[[CheckCircle2, 'Paid', totals?.paid, 'PAID', 'bg-emerald-400/20 text-emerald-200'], [Hourglass, 'Not paid', totals?.issued, 'ISSUED', 'bg-amber-400/20 text-amber-200'], [FileText, 'Drafts', totals?.draft, 'DRAFT', 'bg-white/15 text-white']].map(([I, l, v, key, tone]) => (
            <button key={l} type="button" onClick={() => setFilter(filter === key ? 'ALL' : key)} aria-pressed={filter === key} title={`Show ${l.toLowerCase()} invoices`}
              className={`min-w-0 rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3 text-left cursor-pointer ${filter === key ? 'bg-white/25 ring-2 ring-white/60' : 'bg-white/10 hover:bg-white/15'}`}>
              <span className={`hidden sm:flex w-11 h-11 rounded-xl items-center justify-center shrink-0 ${tone}`}><I size={20} /></span>
              <span className="min-w-0">
                <span className="block text-[12px] sm:text-[13px] font-bold text-white/75 truncate">{l} · {countOf(key)}</span>
                <span className="block text-[16px] sm:text-[24px] font-black tabular-nums leading-tight truncate">₹{inr(v || 0).replace(/\.00$/, '')}</span>
              </span>
            </button>
          ))}
        </div>
      </PageHero>

      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden sm:flex-1 sm:min-h-0 sm:flex sm:flex-col">
        <div className="p-3 flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800">
          <label className="relative flex-1 min-w-[200px]">
            <span className="sr-only">Search invoices</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search invoice number or name…" className={`${field} pl-9`} />
          </label>
          {/* only the bills between two dates */}
          <div className={`h-10 pl-3 pr-1 rounded-lg border inline-flex items-center gap-1.5 shrink-0 max-w-full ${ranged ? 'border-brand-700 ring-2 ring-brand-700/20 bg-brand-50/60 dark:bg-white/5' : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]'}`}>
            <CalendarDays size={16} className={ranged ? 'text-brand-800 dark:text-brand-200' : 'text-slate-400'} aria-hidden="true" />
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date"
              className="h-9 w-[124px] bg-transparent text-[13.5px] text-slate-900 dark:text-white outline-none" />
            <span className="text-[13px] text-slate-400" aria-hidden="true">to</span>
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date"
              className="h-9 w-[124px] bg-transparent text-[13.5px] text-slate-900 dark:text-white outline-none" />
            {ranged ? (
              <button type="button" onClick={() => { setFrom(''); setTo(''); }} aria-label="Show every date" title="Show every date" className="w-8 h-8 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"><X size={15} /></button>
            ) : (
              <button type="button" onClick={() => { setFrom(todayIso()); setTo(todayIso()); }} className="h-8 px-2.5 rounded-md text-[13px] font-bold text-brand-800 dark:text-brand-200 hover:bg-brand-50 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer">Today</button>
            )}
          </div>
          <div className="flex gap-1 overflow-x-auto max-w-full no-scrollbar" role="tablist" aria-label="Status">
            {['ALL', 'DRAFT', 'ISSUED', 'PAID', 'CANCELLED'].map((s) => (
              <button key={s} type="button" role="tab" aria-selected={filter === s} onClick={() => setFilter(s)}
                className={`shrink-0 h-9 px-3 rounded-full text-[13.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${filter === s ? 'bg-brand-800 text-white' : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15'}`}>
                {s === 'ALL' ? 'All' : STATUS[s].label.split(' ·')[0]}
                <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11.5px] inline-flex items-center justify-center tabular-nums ${filter === s ? 'bg-white/20' : 'bg-white dark:bg-white/10'}`}>{countOf(s)}</span>
              </button>
            ))}
          </div>
        </div>
        {!data ? <p className="p-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>
          : data.error ? <p role="alert" className="p-6 text-[14px] font-bold text-rose-700">{data.error}</p>
            : !list.length ? (
              <div className="px-6 py-14 flex flex-col items-center text-center">
                <span className="w-16 h-16 rounded-3xl bg-brand-50 dark:bg-white/10 text-brand-800 dark:text-brand-200 flex items-center justify-center" aria-hidden="true"><Receipt size={30} /></span>
                <p className="mt-4 text-[18px] font-black text-slate-900 dark:text-white">{data.invoices.length ? (ranged && !ofDay.length ? `No bills ${from && to && from === to ? 'on' : ''} ${rangeText}`.replace('  ', ' ') : 'No invoice matches') : 'No invoices yet'}</p>
                <p className="mt-1 text-[14px] text-slate-500 max-w-sm">{data.invoices.length ? (ranged && !ofDay.length ? 'Pick other dates, or press × to see every date.' : 'Try another name, number, status or date.') : 'Make your first tax invoice, or bring your old ones in from an Excel sheet.'}</p>
                {!data.invoices.length && (
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={() => setOpen('new')} className="h-11 px-5 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-[15px] font-black inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"><Plus size={17} /> New invoice</button>
                    <button type="button" onClick={() => setShowImport(true)} className="h-11 px-4 rounded-xl border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 whitespace-nowrap hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><Upload size={16} /> Import from Excel</button>
                  </div>
                )}
              </div>
            ) : (
              <>
              <ul className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {list.map((i) => (
                  <li key={i.id}>
                    <button type="button" onClick={() => setOpen(i.id)} className="w-full text-left px-3 py-3 flex items-center gap-3 active:bg-slate-50 dark:active:bg-white/5 cursor-pointer">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-bold text-slate-900 dark:text-white truncate">{i.bill_to_name}</span>
                        <span className="block text-[12.5px] text-slate-500"><span className="font-mono text-[#2563c9] dark:text-sky-300">{i.invoice_no}</span> · {niceDate(i.invoice_date)}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[15px] font-black text-slate-900 dark:text-white tabular-nums">₹{inr(i.total_inr).replace(/\.00$/, '')}</span>
                        <span className="block mt-0.5"><Pill s={i.status} /></span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="hidden sm:block overflow-auto custom-scrollbar sm:flex-1 sm:min-h-0">
                <table className="w-full text-[14px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#262431]">
                    <tr className="text-left text-[11.5px] uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-2 font-bold">Invoice</th><th className="px-3 py-2 font-bold">Date</th><th className="px-3 py-2 font-bold">Bill to</th>
                      <th className="px-3 py-2 font-bold text-right">USD</th><th className="px-3 py-2 font-bold text-right">Amount (₹)</th><th className="px-4 py-2 font-bold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((i) => (
                      <tr key={i.id} onClick={() => setOpen(i.id)} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer">
                        <td className="px-4 py-2.5"><button type="button" className="font-mono font-bold text-[#2563c9] dark:text-sky-300 hover:underline cursor-pointer">{i.invoice_no}</button></td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{niceDate(i.invoice_date)}</td>
                        <td className="px-3 py-2.5"><span className="block font-bold text-slate-900 dark:text-white truncate max-w-[340px]">{i.bill_to_name}</span></td>
                        <td className="px-3 py-2.5 text-right tabular-nums">${usdFmt(i.total_usd)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-black text-slate-900 dark:text-white"><IndianRupee size={12} className="inline -mt-0.5" />{inr(i.total_inr)}</td>
                        <td className="px-4 py-2.5"><Pill s={i.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
      </div>

      {open && <Editor id={open === 'new' ? null : open} settings={settings} people={people} onClose={() => setOpen(null)} onChanged={load} />}
      {showImport && <ImportBox onClose={() => setShowImport(false)} onDone={load} />}
      {showSettings && <SettingsBox onClose={() => setShowSettings(false)} onSaved={(s) => setSettings(s)} />}
    </div>
  );
}
