/**
 * The printed tax invoice (the same layout as GBT's own invoice), as a complete HTML page.
 * Used for the preview (in an iframe) and for printing / Save as PDF.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 158695.68 → "1,58,695.68" (Indian grouping) */
export const inr = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const [i, f] = Math.abs(v).toFixed(2).split('.');
  const last3 = i.slice(-3);
  const rest = i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${v < 0 ? '-' : ''}${rest ? `${rest},` : ''}${last3}.${f}`;
};
export const usd = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const three = (n) => `${n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' : ''}` : ''}${n % 100 ? two(n % 100) : ''}`;
/** 158695.68 → "One Lakh Fifty Eight Thousand Six Hundred Ninety Five Rupees and Sixty Eight Paisa only" */
export const inWords = (amount) => {
  const v = Math.round((Number(amount) || 0) * 100);
  let r = Math.floor(v / 100);
  const p = v % 100;
  const parts = [];
  const crore = Math.floor(r / 10000000); r %= 10000000;
  const lakh = Math.floor(r / 100000); r %= 100000;
  const thousand = Math.floor(r / 1000); r %= 1000;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (r) parts.push(three(r));
  const rupees = parts.length ? `${parts.join(' ')} Rupees` : 'Zero Rupees';
  return `${rupees}${p ? ` and ${two(p)} Paisa` : ''} only`;
};
const dmy = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const dMonY = (s) => { const d = new Date(`${String(s).slice(0, 10)}T00:00:00`); return isNaN(d) ? '' : `${String(d.getDate()).padStart(2, '0')}-${d.toLocaleDateString('en-US', { month: 'short' })}-${d.getFullYear()}`; };
const asset = (p) => { try { return new URL(p, document.baseURI).href; } catch { return p; } };

export function invoiceHtml(inv, company) {
  const c = company || {};
  const items = inv.items || [];
  const total = items.reduce((n, i) => n + (Number(i.amount) || Math.round((Number(i.usd) || 0) * (Number(i.rate) || 0) * 100) / 100), 0);
  const watermark = inv.status === 'DRAFT' ? 'DRAFT' : inv.status === 'CANCELLED' ? 'CANCELLED' : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(inv.invoice_no || 'Invoice')}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937; font-size: 12.5px; background: #fff; }
  .page { max-width: 780px; margin: 0 auto; padding: 18px 8px; position: relative; }
  h1 { text-align: center; font-size: 22px; margin: 0 0 14px; color: #374151; }
  table { width: 100%; border-collapse: collapse; }
  .box { border: 1.5px solid #3f3f55; }
  .head td { vertical-align: top; padding: 8px 10px; }
  .co { font-size: 24px; font-weight: 800; color: #3f3f55; letter-spacing: .2px; margin: 0 0 6px; }
  .muted { color: #374151; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 18px; margin-top: 4px; }
  .lbl { background: #f3f4f6; font-weight: 700; padding: 5px 8px; border-bottom: 1.5px solid #3f3f55; }
  .cell { padding: 6px 8px; }
  .lines th { background: #f3f4f6; text-align: left; padding: 6px 8px; border: 1.5px solid #3f3f55; font-weight: 700; }
  .lines td { padding: 6px 8px; border: 1.5px solid #3f3f55; }
  .r { text-align: right; }
  .tot td { padding: 6px 8px; border-left: 1.5px solid #3f3f55; border-right: 1.5px solid #3f3f55; }
  .gap { height: 14px; }
  .sign { text-align: center; padding: 10px 8px; }
  .sign img { width: 92px; height: auto; display: block; margin: 0 auto 8px; }
  .wm { position: absolute; top: 40%; left: 0; right: 0; text-align: center; font-size: 90px; font-weight: 900; color: rgba(220, 38, 38, .12); transform: rotate(-18deg); pointer-events: none; }
  .note { margin-top: 10px; font-size: 11.5px; color: #4b5563; }
</style></head><body><div class="page">
${watermark ? `<div class="wm">${watermark}</div>` : ''}
<h1>Tax Invoice</h1>
<table class="box head"><tr>
  <td style="width:170px;vertical-align:middle"><img src="${asset('billing/gbt-logo.png')}" alt="Genius Bridge" style="width:150px;height:auto"></td>
  <td>
    <p class="co">${esc(c.company_name)}</p>
    <div class="muted">${esc(c.address)}</div>
    <div class="grid2">
      <div>Phone: <b>${esc(c.phone)}</b></div><div>Email: <b>${esc(c.email)}</b></div>
      <div>GSTIN: <b>${esc(c.gstin)}</b></div><div>State: <b>${esc(c.state)}</b></div>
      ${c.lut_no ? `<div>LUT NO: <b>${esc(c.lut_no)}</b></div>` : ''}
    </div>
  </td>
</tr></table>
<table class="box" style="border-top:0"><tr>
  <td style="width:50%;vertical-align:top;border-right:1.5px solid #3f3f55;padding:0">
    <div class="lbl">Bill To:</div>
    <div class="cell"><b>${esc(inv.bill_to_name)}</b>${inv.bill_to_address ? `<br>${esc(inv.bill_to_address).replace(/\n/g, '<br>')}` : ''}${inv.bill_to_email ? `<br>${esc(inv.bill_to_email)}` : ''}</div>
  </td>
  <td style="vertical-align:top;padding:0">
    <div class="lbl">Invoice Details:</div>
    <div class="cell">Invoice No.: <b>${esc(inv.invoice_no || '(given when saved)')}</b><br>Date: <b>${dmy(inv.invoice_date)}</b></div>
  </td>
</tr></table>
<div class="gap"></div>
<table class="lines">
  <thead><tr><th style="width:38px">#</th><th style="width:110px">Date</th><th>Service</th><th style="width:100px">USD</th><th style="width:110px">Exchange Rate</th><th class="r" style="width:140px">Amount(₹)</th></tr></thead>
  <tbody>
    ${items.map((it, i) => `<tr><td>${i + 1}</td><td>${dMonY(it.date)}</td><td><b>${esc(it.service)}</b></td><td>${usd(it.usd)}</td><td>${esc(it.rate)}</td><td class="r">₹ ${inr(it.amount ?? (Number(it.usd) || 0) * (Number(it.rate) || 0))}</td></tr>`).join('')}
  </tbody>
</table>
<table class="tot">
  <tr><td style="border-bottom:1.5px solid #3f3f55">Sub Total</td><td style="border-bottom:1.5px solid #3f3f55;text-align:center;border-left:0;border-right:0">:</td><td class="r" style="border-bottom:1.5px solid #3f3f55">₹ ${inr(total)}</td></tr>
  <tr><td style="border-bottom:1.5px solid #3f3f55"><b>Total</b></td><td style="border-bottom:1.5px solid #3f3f55;text-align:center;border-left:0;border-right:0">:</td><td class="r" style="border-bottom:1.5px solid #3f3f55"><b>₹ ${inr(total)}</b></td></tr>
</table>
<table class="box" style="border-top:0"><tr><td style="padding:0"><div class="lbl">Invoice Amount in Words:</div><div class="cell">${inWords(total)}</div></td></tr></table>
<div class="gap"></div>
<table class="box"><tr>
  <td style="width:50%;vertical-align:top;border-right:1.5px solid #3f3f55;padding:0">
    <div class="lbl">Bank Details:</div>
    <div class="cell" style="line-height:1.8">Name : <b>${esc(c.bank_name)}</b><br>Account No. : <b>${esc(c.account_no)}</b><br>IFSC code : <b>${esc(c.ifsc)}</b><br>Account holder's name : <b>${esc(c.account_holder)}</b></div>
  </td>
  <td style="vertical-align:top;padding:0">
    <div class="lbl">For ${esc(c.company_name)}:</div>
    <div class="sign"><img src="${asset('billing/gbt-stamp.png')}" alt="Company stamp">Authorized Signatory</div>
  </td>
</tr></table>
${inv.notes ? `<p class="note">${esc(inv.notes).replace(/\n/g, '<br>')}</p>` : ''}
</div></body></html>`;
}

/** Print (or Save as PDF) in a hidden frame: works in the desktop app, which has no pop-up windows. */
export function printInvoice(inv, company) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open(); doc.write(invoiceHtml(inv, company)); doc.close();
  const go = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } finally { setTimeout(() => frame.remove(), 1500); } };
  // wait for the logo and stamp so they are on the paper
  const imgs = [...doc.images];
  Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = r; im.onerror = r; })))).then(() => setTimeout(go, 50));
}
