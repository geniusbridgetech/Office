import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Receipt, Plus, Settings, Upload, FileSpreadsheet, Search, Loader2, X, Printer, Trash2, CheckCircle2, Send, Ban, RotateCcw, Save, IndianRupee, FileText, Hourglass,
} from 'lucide-react';
import { api } from '../Office/officeCommon';
import { useToast } from '../../context/ToastContext';
import { invoiceHtml, printInvoice, inr, usd as usdFmt } from './invoiceHtml';
import { rowsFromWorkbook, summarise } from './billingImport';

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
            <div className="grid sm:grid-cols-2 gap-3">
              {F({ k: 'company_name', l: 'Company name', wide: true })}
              {F({ k: 'address', l: 'Address', wide: true })}
              {F({ k: 'phone', l: 'Phone' })}{F({ k: 'email', l: 'Email' })}
              {F({ k: 'gstin', l: 'GSTIN' })}{F({ k: 'state', l: 'State' })}
              {F({ k: 'lut_no', l: 'LUT number' })}<div />
              {F({ k: 'registration_service', l: 'Service for $1–500' })}{F({ k: 'default_service', l: 'Service above $500' })}
            </div>
            <h3 className="mt-4 text-[13px] font-black uppercase tracking-wide text-slate-500 mb-2">Bank</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {F({ k: 'bank_name', l: 'Bank name' })}{F({ k: 'account_no', l: 'Account number' })}
              {F({ k: 'ifsc', l: 'IFSC code' })}{F({ k: 'account_holder', l: "Account holder's name" })}
            </div>
            <h3 className="mt-4 text-[13px] font-black uppercase tracking-wide text-slate-500 mb-2">Invoice numbers</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {F({ k: 'prefix', l: 'Prefix' })}
              <div><label htmlFor="bs-next" className={label}>Next number</label><input id="bs-next" type="number" min="1" className={field} value={s.next_number ?? 1} onChange={set('next_number')} /></div>
            </div>
            <p className="mt-1.5 text-[12.5px] text-slate-500">The next invoice will be <b>{`${s.prefix || 'GBT'}-${new Date().getFullYear()}-${String(Math.max(1, Number(s.next_number) || 1)).padStart(4, '0')}`}</b></p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="h-10 px-5 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy && <Loader2 size={14} className="animate-spin" />} Save</button>
            </div>
          </>
        )}
      </form>
    </div>,
    document.body
  );
}

/* ------------------------------------------------------------------ editor */
function Editor({ id, settings, onClose, onChanged }) {
  const toast = useToast();
  const [inv, setInv] = useState(null);
  const [busy, setBusy] = useState('');
  const fresh = useCallback(() => ({
    invoice_no: '', invoice_date: todayIso(), bill_to_name: '', bill_to_address: '', bill_to_email: '', notes: '', status: 'DRAFT',
    items: [{ date: todayIso(), service: '', usd: '', rate: '' }],
  }), [settings]);
  const load = useCallback(async (theId) => {
    if (!theId) { setInv(fresh()); return; }
    const r = await api('getInvoice', { id: theId });
    if (r?.error === 'False') setInv(r.data); else { toast.error(r?.message || 'Could not open'); onClose(); }
  }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(id); }, [id, load]);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  const draft = !inv?.id || inv.status === 'DRAFT';
  const company = inv?.company || settings;
  const items = useMemo(() => (inv?.items || []).map((it) => ({ ...it, amount: Math.round((Number(it.usd) || 0) * (Number(it.rate) || 0) * 100) / 100 })), [inv]);
  const preview = useMemo(() => (inv && company ? invoiceHtml({ ...inv, items, invoice_no: inv.invoice_no || settings?.next_invoice_no || '' }, company) : ''), [inv, items, company, settings]);
  const set = (k) => (e) => setInv({ ...inv, [k]: e.target.value });
  // names the amount may replace (incl. the old long name), so a line typed by hand is never overwritten
  const auto = [settings?.registration_service || 'Registration Fee', settings?.default_service || 'Staffing Service', 'Candidate Placement / Staffing Service', 'Registration Fee', 'Staffing Service', ''];
  const setItem = (i, k, v) => setInv({
    ...inv,
    items: inv.items.map((it, j) => {
      if (j !== i) return it;
      const next = { ...it, [k]: v };
      // the amount decides the service ($1–500 registration fee, above $500 staffing), unless a custom one was typed
      if (k === 'usd' && auto.includes(String(it.service || '').trim())) next.service = serviceFor(v, settings) ?? it.service;
      return next;
    }),
  });

  const save = async (andIssue) => {
    setBusy(andIssue ? 'issue' : 'save');
    const r = await api('saveInvoice', inv);
    if (r?.error !== 'False') { setBusy(''); toast.error(r?.message || 'Could not save'); return; }
    let saved = r.data;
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
          <span className="w-9 h-9 rounded-lg bg-[#3c267e] text-white flex items-center justify-center"><Receipt size={18} /></span>
          <h2 className="text-[17px] font-black text-slate-900 dark:text-white mr-1">{inv?.id ? `Invoice ${inv.invoice_no}` : 'New invoice'}</h2>
          {inv?.id && <Pill s={inv.status} />}
          <span className="flex-1" />
          {inv && (
            <>
              <button type="button" onClick={() => printInvoice({ ...inv, items, invoice_no: inv.invoice_no || settings?.next_invoice_no }, company)} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer" title="Print, or choose “Save as PDF”"><Printer size={15} /> Print / PDF</button>
              {draft && <button type="button" disabled={!!busy} onClick={() => save(false)} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer disabled:opacity-60">{busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save draft</button>}
              {draft && <button type="button" disabled={!!busy} onClick={() => save(true)} className="h-9 px-3 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">{busy === 'issue' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Save and issue</button>}
              {inv.status === 'ISSUED' && <button type="button" disabled={!!busy} onClick={() => status('PAID')} className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><CheckCircle2 size={15} /> Mark paid</button>}
              {inv.status === 'PAID' && <button type="button" disabled={!!busy} onClick={() => status('ISSUED')} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><RotateCcw size={15} /> Not paid</button>}
              {['ISSUED'].includes(inv.status) && <button type="button" disabled={!!busy} onClick={() => status('DRAFT')} className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer" title="Back to draft to change it"><RotateCcw size={15} /> Edit again</button>}
              {inv.id && ['DRAFT', 'ISSUED'].includes(inv.status) && <button type="button" disabled={!!busy} onClick={() => status('CANCELLED')} className="h-9 px-3 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Ban size={15} /> Cancel</button>}
              {inv.id && inv.status === 'DRAFT' && <button type="button" onClick={remove} aria-label="Delete draft" title="Delete draft" className="w-9 h-9 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"><Trash2 size={16} /></button>}
            </>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={18} /></button>
        </header>
        {!inv ? <div className="flex-1 flex items-center justify-center text-slate-500"><Loader2 className="animate-spin" /></div> : (
          <div className="flex-1 min-h-0 grid lg:grid-cols-[minmax(520px,620px)_1fr]">
            {/* form (compact) */}
            <fieldset disabled={!draft} className="min-h-0 overflow-y-auto p-3 space-y-3 border-r border-slate-200 dark:border-slate-700">
              {!draft && <p className="rounded-md bg-amber-50 dark:bg-amber-950/30 px-2.5 py-1.5 text-[12px] text-amber-900 dark:text-amber-200">This invoice is {inv.status.toLowerCase()}. {inv.status === 'ISSUED' ? 'Press “Edit again” to change it.' : inv.status === 'PAID' ? 'Press “Not paid”, then “Edit again”, to change it.' : ''}</p>}
              <div className="grid grid-cols-2 gap-2">
                <div><label htmlFor="in-no" className={sLabel}>Invoice number</label><input id="in-no" className={sField} value={inv.invoice_no || ''} onChange={set('invoice_no')} placeholder={settings?.next_invoice_no || 'Given when saved'} /></div>
                <div><label htmlFor="in-date" className={sLabel}>Invoice date</label><input id="in-date" type="date" className={sField} value={inv.invoice_date} onChange={set('invoice_date')} /></div>
              </div>
              <div className="space-y-2">
                <h3 className={sHead}>Bill to</h3>
                <div><label htmlFor="in-name" className={sLabel}>Name (and title)</label><input id="in-name" className={sField} value={inv.bill_to_name} maxLength={255} onChange={set('bill_to_name')} placeholder="e.g. Joelle Tchuenbou - Project Manager/Scrum Master" /></div>
                <div className="grid grid-cols-[3fr_2fr] gap-2">
                  <div><label htmlFor="in-addr" className={sLabel}>Address</label><input id="in-addr" className={sField} value={inv.bill_to_address} maxLength={600} onChange={set('bill_to_address')} placeholder="Street, city, state" /></div>
                  <div><label htmlFor="in-email" className={sLabel}>Email (optional)</label><input id="in-email" type="email" className={sField} value={inv.bill_to_email} maxLength={190} onChange={set('bill_to_email')} /></div>
                </div>
              </div>
              <div className="space-y-1.5">
                <h3 className={sHead}>Lines</h3>
                <div className="grid grid-cols-[116px_minmax(130px,1fr)_86px_98px_88px_22px] gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500 px-0.5">
                  <span>Date</span><span>Service</span><span>USD</span><span>Rate ₹</span><span className="text-right">Amount</span><span />
                </div>
                {inv.items.map((it, i) => (
                  <div key={i} className="grid grid-cols-[116px_minmax(130px,1fr)_86px_98px_88px_22px] gap-1.5 items-center">
                    <input aria-label={`Date, line ${i + 1}`} type="date" className={sField} value={it.date} onChange={(e) => setItem(i, 'date', e.target.value)} />
                    <input aria-label={`Service, line ${i + 1}`} className={sField} value={it.service} maxLength={200} onChange={(e) => setItem(i, 'service', e.target.value)} placeholder="From the amount" title="$1–500: Registration Fee · above $500: Staffing Service" />
                    <input id={`usd-${i}`} aria-label={`USD, line ${i + 1}`} type="number" step="0.01" min="0" className={sField} value={it.usd} onChange={(e) => setItem(i, 'usd', e.target.value)} />
                    <input id={`rate-${i}`} aria-label={`Exchange rate, line ${i + 1}`} type="number" step="any" min="0" className={sField} value={it.rate} onChange={(e) => setItem(i, 'rate', e.target.value)} />
                    <span className="text-right text-[12.5px] font-black text-slate-900 dark:text-white tabular-nums truncate" title={`₹ ${inr(items[i]?.amount)}`}>₹{inr(items[i]?.amount)}</span>
                    {inv.items.length > 1 ? <button type="button" onClick={() => setInv({ ...inv, items: inv.items.filter((_, j) => j !== i) })} aria-label={`Remove line ${i + 1}`} className="w-6 h-6 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"><Trash2 size={13} /></button> : <span />}
                  </div>
                ))}
                {draft && inv.items.length < 30 && <button type="button" onClick={() => setInv({ ...inv, items: [...inv.items, { date: inv.invoice_date, service: '', usd: '', rate: inv.items[inv.items.length - 1]?.rate || '' }] })} className="h-7 px-2.5 rounded-md border border-dashed border-slate-300 dark:border-slate-600 text-[12px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"><Plus size={13} /> Add line</button>}
                <div className="flex items-center justify-between rounded-lg bg-[#3c267e] text-white px-3 h-10">
                  <span className="text-[13px] font-bold">Total · ${usdFmt(totalUsd)}</span>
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
        <p className="text-[13px] text-slate-600 dark:text-slate-400 mb-3">Each sheet needs the columns <b>Bill No</b>, <b>Name</b>, <b>Date</b> and <b>Amount</b> (also read: Details, USD, Exchange Rate, Remark). Only rows with a bill number are imported. Bill numbers already in Billing are skipped.</p>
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
              <button type="button" onClick={run} disabled={busy} className="w-full h-10 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] disabled:opacity-60 text-white text-[14px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} Import {sum.count} bills
              </button>
            </div>
          ))}
        {result && (
          <div className="mt-3 text-[13.5px] text-slate-700 dark:text-slate-200">
            <p className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"><CheckCircle2 size={16} /> {result.added} imported{result.skipped.length ? `, ${result.skipped.length} skipped` : ''}.</p>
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
  const [open, setOpen] = useState(null);       // invoice id, or 'new'
  const [showSettings, setShowSettings] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api('getInvoices', {}), api('getBillingSettings', {})]);
    setData(a?.error === 'False' ? a.data : { invoices: [], error: a?.message || 'Could not load the invoices' });
    if (b?.error === 'False') setSettings(b.data);
  }, []);
  useEffect(() => { load(); }, [load]);
  const list = useMemo(() => (data?.invoices || []).filter((i) => (filter === 'ALL' || i.status === filter)
    && (!q.trim() || [i.invoice_no, i.bill_to_name, i.bill_to_email].some((v) => String(v || '').toLowerCase().includes(q.trim().toLowerCase())))), [data, q, filter]);

  return (
    // Desktop: the heading, totals and search stay in place; only the invoice list scrolls
    <div className="w-full space-y-4 sm:flex-1 sm:min-h-0 sm:flex sm:flex-col">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-11 h-11 rounded-xl bg-[#3c267e] text-white hidden sm:flex items-center justify-center"><Receipt size={22} /></span>
        <div className="flex-1 min-w-[200px] hidden sm:block">
          <h1 className="text-[24px] leading-tight font-black text-slate-900 dark:text-white">Billing</h1>
          <p className="text-[14px] text-slate-600 dark:text-slate-400">Tax invoices with the company details, logo and stamp. Print or save as PDF.</p>
        </div>
        <button type="button" onClick={() => setShowImport(true)} className="flex-1 sm:flex-none justify-center h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><Upload size={16} /> Import from Excel</button>
        <button type="button" onClick={() => setShowSettings(true)} className="flex-1 sm:flex-none justify-center h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[14px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"><Settings size={16} /> Billing settings</button>
        <button type="button" onClick={() => setOpen('new')} className="flex-1 sm:flex-none justify-center h-10 px-4 rounded-lg bg-[#3c267e] hover:bg-[#2f1f63] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer"><Plus size={16} /> New invoice</button>
      </div>

      {data?.totals && (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {[[CheckCircle2, 'Paid', data.totals.paid, 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'], [Hourglass, 'Issued, not paid', data.totals.issued, 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'], [FileText, 'Drafts', data.totals.draft, 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200']].map(([I, l, v, tone]) => (
            <div key={l} className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-2.5 sm:p-3 flex items-center gap-3">
              <span className={`hidden sm:flex w-10 h-10 rounded-lg items-center justify-center ${tone}`}><I size={19} /></span>
              <span className="min-w-0"><span className="block text-[11px] sm:text-[12.5px] font-bold text-slate-500 truncate">{l.replace('Issued, not paid', 'Not paid')}</span><span className="block text-[14px] sm:text-[22px] font-black text-slate-900 dark:text-white tabular-nums leading-tight truncate">₹{inr(v).replace(/\.00$/, '')}</span></span>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] overflow-hidden sm:flex-1 sm:min-h-0 sm:flex sm:flex-col">
        <div className="p-3 flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800">
          <label className="relative flex-1 min-w-[200px]">
            <span className="sr-only">Search invoices</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search invoice number or name…" className={`${field} pl-9`} />
          </label>
          <div className="flex gap-1 overflow-x-auto max-w-full no-scrollbar" role="tablist" aria-label="Status">
            {['ALL', 'DRAFT', 'ISSUED', 'PAID', 'CANCELLED'].map((s) => (
              <button key={s} type="button" role="tab" aria-selected={filter === s} onClick={() => setFilter(s)}
                className={`shrink-0 h-9 px-3 rounded-lg text-[13px] font-bold cursor-pointer ${filter === s ? 'bg-[#3c267e] text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'}`}>{s === 'ALL' ? 'All' : STATUS[s].label.split(' ·')[0]}</button>
            ))}
          </div>
        </div>
        {!data ? <p className="p-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>
          : data.error ? <p role="alert" className="p-6 text-[14px] font-bold text-rose-700">{data.error}</p>
            : !list.length ? <p className="p-8 text-center text-[14px] text-slate-500">{data.invoices.length ? 'No invoice matches.' : 'No invoices yet. Press “New invoice”.'}</p> : (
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

      {open && <Editor id={open === 'new' ? null : open} settings={settings} onClose={() => setOpen(null)} onChanged={load} />}
      {showImport && <ImportBox onClose={() => setShowImport(false)} onDone={load} />}
      {showSettings && <SettingsBox onClose={() => setShowSettings(false)} onSaved={(s) => setSettings(s)} />}
    </div>
  );
}
