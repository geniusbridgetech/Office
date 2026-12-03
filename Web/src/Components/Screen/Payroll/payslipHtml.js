/**
 * The printed pay slip (same look as the GBT tax invoice): company, employee, working days, earnings vs deductions,
 * net pay in figures and words, and the company stamp. Used for the preview (iframe) and Print / Save as PDF.
 */
import { inr, inWords } from '../Billing/invoiceHtml';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const asset = (p) => { try { return new URL(p, document.baseURI).href; } catch { return p; } };
const ROLE = { 1: 'Admin', 2: 'HR', 3: 'Manager', 4: 'Recruiter' };
export const roleOf = (u) => (Number(u?.type) === 4 && String(u?.team || '').toUpperCase() === 'SALES' ? 'Sales' : ROLE[Number(u?.type)] || 'Staff');
const days = (n) => (Number.isInteger(Number(n)) ? String(n) : Number(n).toFixed(1));
/** "000123456789" → "XXXXXXXX6789" */
const mask = (a) => { const s = String(a || ''); return s.length > 4 ? `${'X'.repeat(s.length - 4)}${s.slice(-4)}` : s; };

export function payslipHtml(slip, company) {
  const c = company || {};
  const u = slip.user || {};
  const e = slip.earnings || {};
  const d = slip.deductions || {};
  const k = slip.counts || {};
  const earnRows = [
    ['Basic', e.basic], ['HRA', e.hra], ['Dearness allowance', e.da], ['Special allowance', e.special], ['Bonus', e.bonus], ['Incentive', e.incentive],
  ].filter(([, v], i) => i < 1 || Number(v) > 0);
  const dedRows = [
    ['Provident fund (PF)', d.pf], ['Professional tax', d.pt], ['TDS (income tax)', d.tds], ['Other deductions', d.other], ['Salary advance', d.advance],
  ].filter(([, v]) => Number(v) > 0);
  const n = Math.max(earnRows.length, dedRows.length, 1);
  const lines = Array.from({ length: n }, (_, i) => {
    const a = earnRows[i], b = dedRows[i];
    return `<tr><td>${a ? esc(a[0]) : ''}</td><td class="r">${a ? inr(a[1]) : ''}</td><td>${b ? esc(b[0]) : ''}</td><td class="r">${b ? inr(b[1]) : ''}</td></tr>`;
  }).join('');
  const watermark = slip.status === 'PAID' || slip.status === 'FINAL' ? '' : 'DRAFT';
  const dayCells = [
    ['Days in month', k.days ?? slip.month?.days], ['Weekly offs', k.week_off], ['Holidays', k.holiday], ['Paid leave', k.paid_leave],
    ['Days worked', k.worked], ['LOP days', slip.lop_days], ['Paid days', slip.paid_days],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>Pay slip – ${esc(u.name)} – ${esc(slip.month?.label)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937; font-size: 12.5px; background: #fff; }
  .page { max-width: 780px; margin: 0 auto; padding: 18px 8px; position: relative; }
  h1 { text-align: center; font-size: 20px; margin: 0 0 12px; color: #374151; }
  table { width: 100%; border-collapse: collapse; }
  .box { border: 1.5px solid #3f3f55; }
  .head td { vertical-align: top; padding: 8px 10px; }
  .co { font-size: 22px; font-weight: 800; color: #3f3f55; margin: 0 0 6px; }
  .lbl { background: #f3f4f6; font-weight: 700; padding: 5px 8px; border-bottom: 1.5px solid #3f3f55; }
  .info td { padding: 4px 8px; width: 25%; }
  .info td:nth-child(odd) { color: #4b5563; }
  .info td:nth-child(even) { font-weight: 700; }
  .days th, .days td { border: 1.5px solid #3f3f55; padding: 5px 6px; text-align: center; }
  .days th { background: #f3f4f6; font-size: 11.5px; }
  .days td { font-weight: 700; font-size: 13px; }
  .pay th { background: #f3f4f6; text-align: left; padding: 6px 8px; border: 1.5px solid #3f3f55; }
  .pay td { padding: 5px 8px; border-left: 1.5px solid #3f3f55; border-right: 1.5px solid #3f3f55; }
  .pay tfoot td { border: 1.5px solid #3f3f55; font-weight: 800; background: #fafafa; }
  .r { text-align: right; }
  .gap { height: 12px; }
  .net { font-size: 16px; font-weight: 900; }
  .sign { text-align: center; padding: 10px 8px; }
  .sign img { width: 92px; height: auto; display: block; margin: 0 auto 8px; }
  .wm { position: absolute; top: 40%; left: 0; right: 0; text-align: center; font-size: 90px; font-weight: 900; color: rgba(220, 38, 38, .12); transform: rotate(-18deg); pointer-events: none; }
  .note { margin-top: 10px; font-size: 11px; color: #6b7280; }
</style></head><body><div class="page">
${watermark ? `<div class="wm">${watermark}</div>` : ''}
<table class="box head"><tr>
  <td style="width:170px;vertical-align:middle"><img src="${asset('billing/gbt-logo.png')}" alt="Genius Bridge" style="width:150px;height:auto"></td>
  <td><p class="co">${esc(c.company_name)}</p><div>${esc(c.address)}</div>
    <div style="margin-top:4px">${c.phone ? `Phone: <b>${esc(c.phone)}</b> &nbsp; ` : ''}${c.email ? `Email: <b>${esc(c.email)}</b>` : ''}</div></td>
</tr></table>
<div class="gap"></div>
<h1>Pay slip for ${esc(slip.month?.label)}</h1>
<table class="box"><tr><td style="padding:0">
  <div class="lbl">Employee details</div>
  <table class="info">
    <tr><td>Name</td><td>${esc(u.name)}</td><td>Employee code</td><td>${esc(u.username)}</td></tr>
    <tr><td>Role</td><td>${esc(roleOf(u))}${u.department ? ` · ${esc(u.department)}` : ''}</td><td>PAN</td><td>${esc(u.pan || '-')}</td></tr>
    <tr><td>Bank</td><td>${esc(u.bank || '-')}</td><td>Account / IFSC</td><td>${u.account ? `${esc(mask(u.account))}${u.ifsc ? ` / ${esc(u.ifsc)}` : ''}` : '-'}</td></tr>
    ${slip.paid_on ? `<tr><td>Paid on</td><td>${esc(String(slip.paid_on).split('-').reverse().join('/'))}</td><td></td><td></td></tr>` : ''}
  </table>
</td></tr></table>
<div class="gap"></div>
<table class="days"><tr>${dayCells.map(([l]) => `<th>${l}</th>`).join('')}</tr><tr>${dayCells.map(([, v]) => `<td>${days(v || 0)}</td>`).join('')}</tr></table>
<div class="gap"></div>
<table class="pay">
  <thead><tr><th>Earnings</th><th class="r" style="width:130px">Amount (₹)</th><th>Deductions</th><th class="r" style="width:130px">Amount (₹)</th></tr></thead>
  <tbody>${lines}</tbody>
  <tfoot><tr><td>Total earnings</td><td class="r">${inr(slip.total_earnings)}</td><td>Total deductions</td><td class="r">${inr(slip.total_deductions)}</td></tr></tfoot>
</table>
<table class="box" style="border-top:0"><tr>
  <td style="padding:8px 10px" class="net">Net pay: ₹ ${inr(slip.net_pay)}</td>
</tr><tr><td style="padding:0 10px 8px">${inWords(slip.net_pay)}</td></tr></table>
<div class="gap"></div>
<table class="box"><tr>
  <td style="width:55%;vertical-align:top;border-right:1.5px solid #3f3f55;padding:0">
    <div class="lbl">How the pay is worked out</div>
    <div style="padding:6px 8px;line-height:1.7">Monthly gross: <b>₹ ${inr(slip.monthly_gross)}</b><br>
      Pay per day: ₹ ${inr(slip.monthly_gross)} ÷ ${esc(slip.divisor)} = <b>₹ ${inr(slip.per_day)}</b><br>
      Loss of pay: ${days(slip.lop_days || 0)} day${Number(slip.lop_days) === 1 ? '' : 's'} × ₹ ${inr(slip.per_day)} = <b>₹ ${inr(slip.lop_amount)}</b><br>
      Weekly offs, holidays and paid leave are paid.</div>
  </td>
  <td style="vertical-align:top;padding:0">
    <div class="lbl">For ${esc(c.company_name)}:</div>
    <div class="sign"><img src="${asset('billing/gbt-stamp.png')}" alt="Company stamp">Authorized Signatory</div>
  </td>
</tr></table>
${slip.note ? `<p class="note">Note: ${esc(slip.note)}</p>` : ''}
<p class="note">This is a computer-generated pay slip.</p>
</div></body></html>`;
}

/** Print (or Save as PDF) in a hidden frame: works in the desktop app, which has no pop-up windows. */
export function printPayslip(slip, company) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open(); doc.write(payslipHtml(slip, company)); doc.close();
  const go = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } finally { setTimeout(() => frame.remove(), 1500); } };
  const imgs = [...doc.images];
  Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = r; im.onerror = r; })))).then(() => setTimeout(go, 50));
}
