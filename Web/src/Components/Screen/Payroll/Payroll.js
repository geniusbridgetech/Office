import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Banknote, Settings2, Loader2, X, Check, Pencil, FileText, Printer, Lock, Unlock, BadgeIndianRupee, Wallet, CalendarDays, Info } from 'lucide-react';
import { api } from '../Office/officeCommon';
import PageHero, { heroMainBtn, heroQuietBtn } from '../../Utils/PageHero';
import { getCurrentUserType } from '../../Utils/roles';
import { useToast } from '../../context/ToastContext';
import { inr } from '../Billing/invoiceHtml';
import { payslipHtml, printPayslip, roleOf } from './payslipHtml';

/**
 * Payroll (Admin only): pay slips from working days.
 * Each month: paid days = days in month − LOP (absent, unpaid leave, half days, unmarked working days);
 * weekly offs, holidays and paid leave stay paid. Adjust a person, finalise (frozen), print the slip, mark paid.
 */
const field = 'w-full h-8 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[13px] text-slate-900 dark:text-white outline-none focus:border-[#2563c9] focus:ring-2 focus:ring-[#2563c9]/25 disabled:opacity-60';
const card = 'rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-[#1e1c26] shadow-[0_1px_2px_rgba(0,0,0,0.04)]';
const lbl = 'block text-[11.5px] font-bold text-slate-600 dark:text-slate-300 mb-1';
const btn = 'h-8 px-3 rounded-md border border-slate-300 dark:border-slate-600 text-[13px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50';
const primary = 'h-8 px-3 rounded-md bg-brand-800 hover:bg-brand-900 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60';
const pad = (n) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const dd = (n) => (Number.isInteger(Number(n)) ? String(n) : Number(n).toFixed(1));
const STATUS = {
  NEW: ['Not saved', 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'],
  DRAFT: ['Draft', 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'],
  FINAL: ['Final', 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'],
  PAID: ['Paid', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'],
};
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function Modal({ title, icon: Icon = Banknote, onClose, busy, children, footer, wide, onSubmit }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);
  const Tag = onSubmit ? 'form' : 'div';
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-3" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <Tag onSubmit={onSubmit} role="dialog" aria-modal="true" aria-label={title} className={`w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} max-h-[94vh] flex flex-col rounded-2xl bg-white dark:bg-[#1e1c26] border border-slate-200 dark:border-slate-700 shadow-2xl`}>
        <div className="flex items-center gap-2 px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="w-9 h-9 rounded-lg bg-brand-800 text-white flex items-center justify-center"><Icon size={17} /></span>
          <h2 className="flex-1 text-[17px] font-black text-slate-900 dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"><X size={17} /></button>
        </div>
        <div className="px-5 py-4 overflow-y-auto min-h-0">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">{footer}</div>}
      </Tag>
    </div>,
    document.body
  );
}

/** Company rules: per-day divisor, weekly offs, unmarked days, professional tax. */
function SettingsBox({ settings, onClose, onSaved }) {
  const toast = useToast();
  const [s, setS] = useState(settings);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await api('savePayrollSettings', s);
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success(r.message); onSaved(); onClose();
  };
  const toggleDay = (i) => setS({ ...s, week_offs: s.week_offs.includes(i) ? s.week_offs.filter((x) => x !== i) : [...s.week_offs, i].sort() });
  return (
    <Modal title="Payroll settings" icon={Settings2} onClose={onClose} busy={busy} onSubmit={save}
      footer={<><span className="flex-1" /><button type="button" onClick={onClose} className={btn}>Cancel</button><button type="submit" disabled={busy} className={primary}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</button></>}>
      <div className="space-y-4">
        <div>
          <label htmlFor="ps-div" className={lbl}>Pay per day = monthly gross ÷</label>
          <select id="ps-div" className={field} value={s.divisor} onChange={(e) => setS({ ...s, divisor: e.target.value })}>
            <option value="MONTH">Days in the month (28 – 31)</option>
            <option value="30">30 (fixed)</option>
            <option value="26">26 (working days, Sundays excluded)</option>
          </select>
          <p className="mt-1 text-[12px] text-slate-500">Use the same method as written in the appointment letter.</p>
        </div>
        <div>
          <span className={lbl}>Weekly off (paid)</span>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => (
              <button key={d} type="button" aria-pressed={s.week_offs.includes(i)} onClick={() => toggleDay(i)}
                className={`h-8 px-3 rounded-md border text-[13px] font-bold cursor-pointer ${s.week_offs.includes(i) ? 'bg-brand-800 border-brand-800 text-white' : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'}`}>{d}</button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="ps-un" className={lbl}>A passed working day with no attendance</label>
          <select id="ps-un" className={field} value={s.unmarked} onChange={(e) => setS({ ...s, unmarked: e.target.value })}>
            <option value="LOP">Loss of pay (absent)</option>
            <option value="PRESENT">Count as present</option>
          </select>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-slate-700 p-3 space-y-2">
          <label className="flex items-center gap-2 text-[13px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
            <input type="checkbox" className="keep-size w-4 h-4" checked={s.pt_enabled} onChange={(e) => setS({ ...s, pt_enabled: e.target.checked })} /> Professional tax (Gujarat)
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="ps-pta" className={lbl}>Amount a month (₹)</label><input id="ps-pta" type="number" min="0" className={`${field} text-right`} disabled={!s.pt_enabled} value={s.pt_amount} onChange={(e) => setS({ ...s, pt_amount: e.target.value })} /></div>
            <div><label htmlFor="ps-ptl" className={lbl}>When earned gross is at least (₹)</label><input id="ps-ptl" type="number" min="0" className={`${field} text-right`} disabled={!s.pt_enabled} value={s.pt_limit} onChange={(e) => setS({ ...s, pt_limit: e.target.value })} /></div>
          </div>
        </div>
        {/* Admin only: let HR open Payroll (HR never sees these settings) */}
        <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-slate-700 p-3">
          <label className="flex items-center gap-2 text-[13px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
            <input type="checkbox" className="keep-size w-4 h-4" checked={!!s.hr_access} onChange={(e) => setS({ ...s, hr_access: e.target.checked })} /> Show Payroll to HR
          </label>
          <p className="mt-1 text-[12px] text-slate-500">{s.hr_access ? 'On: HR can open Payroll, edit pay slips and mark them paid.' : 'Off: only Admin can open Payroll.'}</p>
        </div>
      </div>
    </Modal>
  );
}

/** Monthly salary of one person (the user_salary record, also used by the Users screen). */
function SalaryBox({ row, onClose, onSaved }) {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('getUserSalary', { user_id: row.user.id }).then((r) => setS(r?.error === 'False' ? (r.data || {}) : {}));
  }, [row.user.id]);
  const set = (k) => (e) => setS({ ...s, [k]: e.target.value });
  const n = (k) => Number(s?.[k]) || 0;
  const gross = n('base_salary') + n('hra') + n('da') + n('special_allowance');
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    // send the whole record back so fields this box does not show (UPI, notes…) are kept
    const r = await api('saveUserSalary', { ...s, user_id: row.user.id, net_salary: Math.max(0, gross + n('bonus') - n('pf_deduction') - n('tax_deduction') - n('other_deductions')) });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success('Salary saved'); onSaved(); onClose();
  };
  const F = (k, l, type = 'number') => (
    <div><label htmlFor={`sal-${k}`} className={lbl}>{l}</label>
      <input id={`sal-${k}`} type={type} min="0" step="0.01" className={`${field} ${type === 'number' ? 'text-right' : ''}`} value={s?.[k] ?? ''} onChange={set(k)} /></div>
  );
  return (
    <Modal title={`Monthly salary – ${row.user.name}`} icon={Wallet} onClose={onClose} busy={busy} onSubmit={save}
      footer={<><span className="flex-1 text-[14px] font-black text-slate-900 dark:text-white tabular-nums">Gross ₹ {inr(gross)} / month</span><button type="button" onClick={onClose} className={btn}>Cancel</button><button type="submit" disabled={busy || !s} className={primary}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</button></>}>
      {!s ? <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p> : (
        <div className="space-y-3">
          <p className="text-[12px] font-black uppercase tracking-wide text-slate-500">Earnings (full month)</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{F('base_salary', 'Basic (₹)')}{F('hra', 'HRA (₹)')}{F('da', 'DA (₹)')}{F('special_allowance', 'Special (₹)')}</div>
          <p className="text-[12px] font-black uppercase tracking-wide text-slate-500 pt-1">Every month</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{F('bonus', 'Bonus (₹)')}{F('pf_deduction', 'PF (₹)')}{F('tax_deduction', 'TDS (₹)')}{F('other_deductions', 'Other cut (₹)')}</div>
          <p className="text-[12px] font-black uppercase tracking-wide text-slate-500 pt-1">On the slip</p>
          <div className="grid grid-cols-2 gap-3">{F('bank_name', 'Bank', 'text')}{F('bank_account', 'Account no.', 'text')}{F('bank_ifsc', 'IFSC', 'text')}{F('pan_no', 'PAN', 'text')}</div>
        </div>
      )}
    </Modal>
  );
}

/** One person's month: LOP days, extra pay and cuts for this month only. */
function AdjustBox({ row, ym, onClose, onSaved }) {
  const toast = useToast();
  const a = row.adjust || {};
  const [f, setF] = useState({
    lop_days: a.lop_days ?? '', bonus: a.bonus ?? '', incentive: a.incentive ?? '', advance: a.advance ?? '',
    pf: a.pf ?? '', pt: a.pt ?? '', tds: a.tds ?? '', other: a.other ?? '', note: a.note || '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e, final) => {
    e?.preventDefault();
    setBusy(true);
    const r = await api('savePayslip', { user_id: row.user.id, year: ym.y, month: ym.m, adjust: f });
    if (r?.error === 'False' && final) {
      const r2 = await api('savePayslip', { user_id: row.user.id, year: ym.y, month: ym.m, status: 'FINAL' });
      setBusy(false);
      if (r2?.error !== 'False') { toast.error(r2?.message || 'Could not finalise'); onSaved(); return; }
      toast.success(r2.message); onSaved(); onClose(); return;
    }
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not save'); return; }
    toast.success('Saved'); onSaved(); onClose();
  };
  const c = row.counts || {};
  const auto = (v) => <span className="font-normal text-slate-400"> · auto {inr(v)}</span>;
  const F = (k, l, hint) => (
    <div><label htmlFor={`adj-${k}`} className={lbl}>{l}{hint}</label>
      <input id={`adj-${k}`} type="number" min="0" step={k === 'lop_days' ? '0.5' : '0.01'} placeholder="auto" className={`${field} text-right`} value={f[k]} onChange={set(k)} /></div>
  );
  return (
    <Modal title={`${row.user.name} – ${row.month.label}`} icon={Pencil} onClose={onClose} busy={busy} onSubmit={(e) => save(e, false)}
      footer={<><span className="flex-1 text-[12px] text-slate-500">Leave a box empty to use the automatic amount.</span><button type="button" onClick={onClose} className={btn}>Cancel</button><button type="submit" disabled={busy} className={btn}>Save draft</button><button type="button" disabled={busy || !row.has_salary} onClick={(e) => save(e, true)} className={primary}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />} Save and finalise</button></>}>
      <div className="space-y-3">
        <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-slate-700 p-3 text-[12.5px] text-slate-700 dark:text-slate-200 leading-relaxed">
          <b>From attendance:</b> {c.days} days · {dd(c.week_off)} weekly off · {dd(c.holiday)} holiday · {dd(c.paid_leave)} paid leave · {dd(c.worked)} worked
          {c.absent ? ` · ${c.absent} absent` : ''}{c.half_day ? ` · ${c.half_day} half day` : ''}{c.unpaid_leave ? ` · ${c.unpaid_leave} unpaid leave` : ''}{c.unmarked ? ` · ${c.unmarked} not marked` : ''}{c.future ? ` · ${c.future} still to come` : ''}
          <br /><b>LOP {dd(c.lop)} days</b> → paid days {dd(c.days - c.lop)}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {F('lop_days', 'LOP days', <span className="font-normal text-slate-400"> · auto {dd(c.lop)}</span>)}
          {F('bonus', 'Bonus (₹)', a.bonus === undefined && auto(row.earnings.bonus))}{F('incentive', 'Incentive (₹)')}{F('advance', 'Advance cut (₹)')}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {F('pf', 'PF (₹)', a.pf === undefined && auto(row.deductions.pf))}
          {F('pt', 'Prof. tax (₹)', a.pt === undefined && auto(row.deductions.pt))}
          {F('tds', 'TDS (₹)', a.tds === undefined && auto(row.deductions.tds))}
          {F('other', 'Other cut (₹)', a.other === undefined && auto(row.deductions.other))}
        </div>
        <div><label htmlFor="adj-note" className={lbl}>Note on the slip (optional)</label><input id="adj-note" maxLength={300} className={field} value={f.note} onChange={set('note')} /></div>
      </div>
    </Modal>
  );
}

/** The printable slip, with Print and Mark paid. */
function SlipBox({ row, company, onClose, onChanged }) {
  const toast = useToast();
  const [paidOn, setPaidOn] = useState(todayIso());
  const [addExp, setAddExp] = useState(true);
  const [busy, setBusy] = useState(false);
  const html = useMemo(() => payslipHtml(row, company), [row, company]);
  const markPaid = async () => {
    setBusy(true);
    const r = await api('markPayslipPaid', { id: row.id, paid_on: paidOn, add_expense: addExp });
    setBusy(false);
    if (r?.error !== 'False') { toast.error(r?.message || 'Could not mark paid'); return; }
    toast.success(r.message); onChanged(); onClose();
  };
  return (
    <Modal wide title={`Pay slip – ${row.user.name} – ${row.month.label}`} icon={FileText} onClose={onClose} busy={busy}
      footer={<>
        {row.status === 'FINAL' ? (
          <div className="flex-1 flex flex-wrap items-center gap-2">
            <label htmlFor="slip-paid" className="text-[12.5px] font-bold text-slate-600 dark:text-slate-300">Paid on</label>
            <input id="slip-paid" type="date" className={`${field} w-40`} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            <label className="flex items-center gap-1.5 text-[12.5px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"><input type="checkbox" className="keep-size w-4 h-4" checked={addExp} onChange={(e) => setAddExp(e.target.checked)} /> Add to Expenses</label>
            <button type="button" disabled={busy} onClick={markPaid} className={`${primary} !bg-emerald-700 hover:!bg-emerald-800`}>{busy ? <Loader2 size={14} className="animate-spin" /> : <BadgeIndianRupee size={14} />} Mark paid</button>
          </div>
        ) : <span className="flex-1 text-[12.5px] text-slate-500">{row.status === 'PAID' ? `Paid on ${String(row.paid_on || '').split('-').reverse().join('/')}` : 'Finalise to remove the DRAFT mark and mark it paid.'}</span>}
        <button type="button" onClick={() => printPayslip(row, company)} className={primary}><Printer size={14} /> Print / PDF</button>
      </>}>
      <iframe title="Pay slip preview" srcDoc={html} className="w-full h-[68vh] rounded-lg border border-slate-200 dark:border-slate-700 bg-white" />
    </Modal>
  );
}

export default function Payroll() {
  const toast = useToast();
  const [ym, setYm] = useState(lastMonth());
  const [d, setD] = useState(null);
  const [company, setCompany] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [salaryOf, setSalaryOf] = useState(null);
  const [adjustOf, setAdjustOf] = useState(null);
  const [slipOf, setSlipOf] = useState(null);
  const [busy, setBusy] = useState(false);
  const [y, m] = ym.split('-').map(Number);
  // The table box ends just above the bottom of the window (like Expenses): the header and the Total row stay in view
  const tableBox = useRef(null);
  const [boxH, setBoxH] = useState(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = tableBox.current;
      if (!el) return;
      const main = el.closest('main');
      const bottom = main ? main.getBoundingClientRect().bottom : window.innerHeight;
      const h = Math.max(260, Math.floor(bottom - el.getBoundingClientRect().top - 24));
      setBoxH((old) => (old === h ? old : h));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });

  const load = useCallback(async () => {
    const r = await api('getPayroll', { year: y, month: m });
    setD(r?.error === 'False' ? r.data : { error: r?.message || 'Could not load payroll' });
    if (r?.error === 'False' && r.data?.company) setCompany((c) => c || r.data.company);
  }, [y, m]);
  useEffect(() => { setD(null); load(); }, [load]);
  // Admin reads the company details from Billing; for HR they come with the payroll itself
  useEffect(() => { if (Number(getCurrentUserType()) === 1) api('getBillingSettings', {}).then((r) => r?.error === 'False' && setCompany(r.data)); }, []);

  const finaliseAll = async () => {
    const open = (d?.rows || []).filter((r) => r.status !== 'FINAL' && r.status !== 'PAID' && r.has_salary).length;
    if (!open) { toast.error('Nothing to finalise'); return; }
    if (!window.confirm(`Finalise ${open} pay slip${open === 1 ? '' : 's'} for ${d.month.label}? Final slips are frozen (reopen one to change it).`)) return;
    setBusy(true);
    const r = await api('finalisePayrollMonth', { year: y, month: m });
    setBusy(false);
    r?.error === 'False' ? toast.success(r.message) : toast.error(r?.message || 'Could not finalise');
    load();
  };
  const finaliseOne = async (row) => {
    const r = await api('savePayslip', { user_id: row.user.id, year: y, month: m, status: 'FINAL' });
    r?.error === 'False' ? toast.success(r.message) : toast.error(r?.message || 'Could not finalise');
    load();
  };
  const reopen = async (row) => {
    const r = await api('reopenPayslip', { id: row.id });
    r?.error === 'False' ? toast.success('Reopened as draft') : toast.error(r?.message || 'Could not reopen');
    load();
  };

  const rows = d?.rows || [];
  const withSalary = rows.filter((r) => r.has_salary);
  const counts = rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {});
  const divisorText = d?.settings ? (d.settings.divisor === 'MONTH' ? 'days in month' : d.settings.divisor) : '';

  const monthPick = (
    <label className="flex items-center">
      <span className="sr-only">Month</span>
      <input type="month" className="keep-size h-11 w-40 px-3 rounded-xl bg-white/10 border border-white/15 text-[15px] font-bold text-white outline-none focus:border-white/50 [color-scheme:dark]" value={ym} max={`${new Date().getFullYear()}-${pad(new Date().getMonth() + 1)}`} onChange={(e) => e.target.value && setYm(e.target.value)} />
    </label>
  );

  return (
    <div className="w-full space-y-4">
      {/* the purple card: the month, the buttons and the month's totals */}
      <PageHero icon={Banknote} eyebrow={d?.month?.label || 'Pay slips'} title="Payroll"
        text="Pay slips from working days: weekly offs, holidays and paid leave are paid; LOP days are cut."
        actions={(
          <span className="hidden lg:flex flex-wrap items-center gap-2">
            {monthPick}
            {d?.can_settings !== false && <button type="button" onClick={() => setShowSettings(true)} disabled={!d?.settings} className={heroQuietBtn}><Settings2 size={16} /> Settings</button>}
            <button type="button" onClick={finaliseAll} disabled={busy || !withSalary.length} className={heroMainBtn}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />} Finalise all</button>
          </span>
        )}>
        <div className="lg:hidden mb-3 flex flex-wrap items-center gap-2">
          {monthPick}
          {d?.can_settings !== false && <button type="button" onClick={() => setShowSettings(true)} disabled={!d?.settings} className={heroQuietBtn}><Settings2 size={16} /> Settings</button>}
          <button type="button" onClick={finaliseAll} disabled={busy || !withSalary.length} className={`${heroMainBtn} flex-1`}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />} Finalise all</button>
        </div>
        {d && !d.error && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
            {[
              [Wallet, 'Net pay', `₹ ${inr(d.totals.net)}`, `${withSalary.length} of ${rows.length} with a salary`],
              [BadgeIndianRupee, 'Earnings', `₹ ${inr(d.totals.gross)}`, `Deductions ₹ ${inr(d.totals.deductions)}`],
              [CalendarDays, 'LOP days', dd(d.totals.lop), `Pay per day = gross ÷ ${divisorText}`],
              [FileText, 'Slips', `${counts.PAID || 0} paid · ${counts.FINAL || 0} final`, `${(counts.DRAFT || 0) + (counts.NEW || 0)} still open`],
            ].map(([I, a, b, c]) => (
              <div key={a} className="min-w-0 rounded-2xl bg-white/10 px-3.5 py-3 flex items-center gap-3">
                <span className="hidden sm:flex w-11 h-11 rounded-xl bg-white/15 items-center justify-center shrink-0"><I size={20} aria-hidden="true" /></span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-bold text-white/75">{a}</span>
                  <span className="block text-[19px] sm:text-[22px] font-black tabular-nums leading-tight whitespace-nowrap truncate">{b}</span>
                  <span className="block text-[12px] text-white/70 truncate">{c}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </PageHero>

      <div className={`${card} overflow-hidden`}>
        {!d ? <p className="p-4 text-sm text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading…</p>
          : d.error ? <p className="p-4 text-sm text-red-600">{d.error}</p>
            : !rows.length ? <p className="p-4 text-sm text-slate-500">No active staff (HR, Managers, Recruiters, Sales).</p> : (
              <>
              {/* phones: one card per person */}
              <ul className="sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((r) => {
                  const locked = r.status === 'FINAL' || r.status === 'PAID';
                  const [st, stCls] = STATUS[r.status] || STATUS.NEW;
                  return (
                    <li key={r.user.id} className="px-3 py-3">
                      <div className="flex items-start gap-2">
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-bold text-slate-900 dark:text-white truncate">{r.user.name}</span>
                          <span className="block text-[12px] text-slate-500 truncate">{roleOf(r.user)} · {r.user.username}</span>
                        </span>
                        <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11.5px] font-bold ${stCls}`}>{st}</span>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-[12px]">
                        <span className="rounded-lg bg-slate-50 dark:bg-white/5 px-2 py-1.5"><span className="block text-slate-500">Paid days</span><b className="text-[14px] text-slate-900 dark:text-white tabular-nums">{dd(r.paid_days)}<span className="font-normal text-slate-500">/{r.month.days}</span></b></span>
                        <span className="rounded-lg bg-slate-50 dark:bg-white/5 px-2 py-1.5"><span className="block text-slate-500">LOP</span><b className={`text-[14px] tabular-nums ${r.lop_days ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'}`}>{dd(r.lop_days)}</b></span>
                        <span className="rounded-lg bg-purple-50 dark:bg-purple-950/40 px-2 py-1.5"><span className="block text-slate-500">Net pay</span><b className="text-[14px] text-slate-900 dark:text-white tabular-nums">{r.has_salary ? `₹${inr(r.net_pay).replace(/\.00$/, '')}` : '—'}</b></span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {!locked && <button type="button" onClick={() => setSalaryOf(r)} className={`${btn} h-9 px-3 text-[13px]`}>{r.has_salary ? `Salary ₹${inr(r.monthly_gross).replace(/\.00$/, '')}` : 'Set salary'}</button>}
                        {r.has_salary && !locked && <button type="button" onClick={() => setAdjustOf(r)} className={`${btn} h-9 px-3 text-[13px]`}><Pencil size={13} /> Adjust</button>}
                        {r.has_salary && !locked && <button type="button" onClick={() => finaliseOne(r)} className={`${btn} h-9 px-3 text-[13px]`}><Lock size={13} /> Finalise</button>}
                        {r.status === 'FINAL' && <button type="button" onClick={() => reopen(r)} className={`${btn} h-9 px-3 text-[13px]`}><Unlock size={13} /> Reopen</button>}
                        {r.has_salary && <button type="button" onClick={() => setSlipOf(r)} className={`${primary} h-9 px-3 text-[13px] ml-auto`}><FileText size={13} /> Slip</button>}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="sm:hidden px-3 py-2.5 bg-brand-800 text-white flex items-center justify-between">
                <span className="text-[13px] font-bold">Total · {withSalary.length} with a salary</span>
                <span className="text-[15px] font-black tabular-nums">₹{inr(d.totals.net)}</span>
              </div>
              <div ref={tableBox} className="hidden sm:block overflow-auto overscroll-contain" style={{ maxHeight: boxH || '65vh' }}>
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#16151c] text-[11.5px] font-bold text-slate-600 dark:text-slate-300 text-left shadow-[0_1px_0_rgba(0,0,0,0.08)]">
                    <tr>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2 text-right">Monthly gross</th>
                      <th className="px-3 py-2">Days</th>
                      <th className="px-3 py-2 text-right">LOP</th>
                      <th className="px-3 py-2 text-right">Earned</th>
                      <th className="px-3 py-2 text-right">Deductions</th>
                      <th className="px-3 py-2 text-right">Net pay</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((r) => {
                      const locked = r.status === 'FINAL' || r.status === 'PAID';
                      const c = r.counts || {};
                      const [st, stCls] = STATUS[r.status] || STATUS.NEW;
                      return (
                        <tr key={r.user.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                          <td className="px-3 py-2">
                            <p className="font-bold text-slate-900 dark:text-white">{r.user.name}</p>
                            <p className="text-[11.5px] text-slate-500">{roleOf(r.user)} · {r.user.username}</p>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                            {r.has_salary ? `₹ ${inr(r.monthly_gross)}` : <span className="text-slate-400">not set</span>}
                            {!locked && <button type="button" onClick={() => setSalaryOf(r)} className="ml-1.5 text-[12px] font-bold text-[#2563c9] hover:underline cursor-pointer">{r.has_salary ? 'Edit' : 'Set salary'}</button>}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap" title={`Weekly off ${dd(c.week_off)} · Holiday ${dd(c.holiday)} · Paid leave ${dd(c.paid_leave)} · Worked ${dd(c.worked)} · Absent ${c.absent || 0} · Half day ${c.half_day || 0} · Unpaid leave ${c.unpaid_leave || 0} · Not marked ${c.unmarked || 0}`}>
                            <span className="font-bold text-slate-900 dark:text-white tabular-nums">{dd(r.paid_days)}</span><span className="text-slate-500"> / {r.month.days} paid</span>
                            <Info size={12} className="inline ml-1 text-slate-400" />
                          </td>
                          <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${r.lop_days ? 'text-red-600 dark:text-red-400 font-bold' : 'text-slate-500'}`}>
                            {dd(r.lop_days)}{r.lop_edited && <span className="ml-1 text-[10.5px] font-bold text-amber-600" title={`Changed by hand (auto ${dd(c.lop)})`}>edited</span>}
                            {r.lop_amount > 0 && <p className="text-[11px] font-normal text-slate-500">− ₹ {inr(r.lop_amount)}</p>}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">₹ {inr(r.total_earnings)}</td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">₹ {inr(r.total_deductions)}</td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap font-black text-slate-900 dark:text-white">₹ {inr(r.net_pay)}</td>
                          <td className="px-3 py-2"><span className={`inline-block px-2 py-0.5 rounded-full text-[11.5px] font-bold ${stCls}`}>{st}</span></td>
                          <td className="px-3 py-2">
                            {!r.has_salary ? <p className="text-right text-[12px] text-slate-500">Set the salary first</p> : (
                            <div className="flex justify-end gap-1">
                              {!locked && <button type="button" onClick={() => setAdjustOf(r)} disabled={!r.has_salary} className={`${btn} h-7 px-2 text-[12px]`} title="LOP, bonus, incentive, advance"><Pencil size={13} /> Adjust</button>}
                              {!locked && <button type="button" onClick={() => finaliseOne(r)} disabled={!r.has_salary} className={`${btn} h-7 px-2 text-[12px]`}><Lock size={13} /> Finalise</button>}
                              {r.status === 'FINAL' && <button type="button" onClick={() => reopen(r)} className={`${btn} h-7 px-2 text-[12px]`}><Unlock size={13} /> Reopen</button>}
                              <button type="button" onClick={() => setSlipOf(r)} disabled={!r.has_salary} className={`${primary} h-7 px-2 text-[12px]`}><FileText size={13} /> Slip</button>
                            </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="sticky bottom-0 z-10">
                    <tr className="bg-brand-800 text-white">
                      <td colSpan={3} className="px-3 py-2 text-[13px] font-bold whitespace-nowrap">Total · {withSalary.length} with a salary</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold">{dd(d.totals.lop)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap">₹ {inr(d.totals.gross)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold whitespace-nowrap">₹ {inr(d.totals.deductions)}</td>
                      <td className="px-3 py-2 text-right text-[14px] font-black tabular-nums whitespace-nowrap">₹ {inr(d.totals.net)}</td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
              </>
            )}
      </div>

      {showSettings && d?.settings && <SettingsBox settings={d.settings} onClose={() => setShowSettings(false)} onSaved={load} />}
      {salaryOf && <SalaryBox row={salaryOf} onClose={() => setSalaryOf(null)} onSaved={load} />}
      {adjustOf && <AdjustBox row={adjustOf} ym={{ y, m }} onClose={() => setAdjustOf(null)} onSaved={load} />}
      {slipOf && <SlipBox row={slipOf} company={company} onClose={() => setSlipOf(null)} onChanged={load} />}
    </div>
  );
}
