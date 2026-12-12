import { rupees } from '../ui';

/** Shared bits of the restaurant screens: labels, bill sums (same as the server's) and printing. */
/**
 * Payment methods the outlet takes, as [code, name], kept up to date from the server (Outlet → Payment methods).
 * PAYMENTS is the active ones (what a bill can be paid with); payName knows the switched-off ones too, for old bills.
 */
export let PAYMENTS = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['zomato', 'Zomato'], ['swiggy', 'Swiggy'], ['other', 'Other']];
let ALL_PAYMENTS = PAYMENTS;
export const setPayments = (rows) => {
  if (!Array.isArray(rows) || !rows.length) return;
  ALL_PAYMENTS = rows.map((r) => [r.code, r.name]);
  PAYMENTS = rows.filter((r) => Number(r.active)).map((r) => [r.code, r.name]);
};
export const payName = (p) => (ALL_PAYMENTS.find(([id]) => id === p)?.[1]) || ({ part: 'Part payment', complimentary: 'On the house', wallet: 'Wallet' }[p]) || (p === 'due' || !p ? 'Unpaid' : p);
export const TYPE_NAME = { dine_in: 'Dine in', takeaway: 'Pick up', delivery: 'Delivery' };
export const STATUS = {
  open: ['Running', 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300'],
  due: ['Unpaid', 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'],
  paid: ['Paid', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300'],
};
export const KITCHEN = {
  new: ['New', 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'],
  cooking: ['Cooking', 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'],
  ready: ['Ready', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'],
  served: ['Served', 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300'],
};
export const pill = 'h-6 px-2 rounded-full text-[11px] font-bold leading-6 whitespace-nowrap';
export const ago = (s) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(String(s).replace(' ', 'T')).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
/** Where an order is: "Table T1", or "Takeaway · Asha". */
export const orderPlace = (o, tables = []) => (o.type === 'dine_in'
  ? `Table ${o.table_name || tables.find((t) => t.id === o.table_id)?.name || '?'}`
  : `${TYPE_NAME[o.type] || 'Takeaway'}${o.token ? ` #${o.token}` : ''}${o.customer_name ? ` · ${o.customer_name}` : ''}`);

/** The kitchen station a dish goes to (by its menu category), or 0 when it has none. */
export const stationOf = (item, categories = []) => Number(categories.find((c) => c.name === item.category)?.station_id) || 0;

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
/** The bill: subtotal, discount, charges, CGST + SGST by each dish's GST %, rounded to the rupee (as Api/…/Restaurant.js billFor). */
export function billFor(items, { discount_type, discount_value, charges, gst_on }) {
  const subtotal = r2(items.reduce((s, i) => s + Number(i.price) * Number(i.qty), 0));
  const dv = Math.max(0, Number(discount_value) || 0);
  const discount = r2(Math.min(subtotal, discount_type === 'pct' ? subtotal * Math.min(dv, 100) / 100 : dv));
  const share = subtotal ? (subtotal - discount) / subtotal : 0;
  const tax = gst_on ? items.reduce((s, i) => s + Number(i.price) * Number(i.qty) * share * Number(i.gst || 0) / 100, 0) : 0;
  const cgst = r2(tax / 2), sgst = r2(tax / 2);
  const list = (charges || []).filter((c) => c.name && Number(c.value))
    .map((c) => ({ ...c, amount: r2(c.type === 'pct' ? (subtotal - discount) * Math.min(Number(c.value), 100) / 100 : Number(c.value)) }));
  const charges_total = r2(list.reduce((s, c) => s + c.amount, 0));
  const exact = subtotal - discount + charges_total + cgst + sgst;
  const total = Math.round(exact);
  return { subtotal, discount, charges: list, charges_total, cgst, sgst, round_off: r2(total - exact), total };
}

/* ---------------------------------------------------------------- printing (80 mm receipt) */

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const when = (s) => { const d = s ? new Date(String(s).replace(' ', 'T')) : new Date(); return isNaN(d) ? '' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:80mm auto;margin:4mm}*{box-sizing:border-box}body{font:12px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#000;margin:0;width:72mm}
h1{font-size:16px;margin:0;text-align:center}.c{text-align:center}.r{text-align:right}.b{font-weight:700}.big{font-size:15px}
hr{border:0;border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:1px 0}.small{font-size:11px}
</style></head><body>${body}</body></html>`;

function printHtml(html) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } finally { setTimeout(() => frame.remove(), 1500); } }, 60);
}

/**
 * A KOT for the kitchen: the order's place, the KOT number and its dishes (no prices).
 * With kitchen stations, one slip for each station that has dishes on it (each on its own page), so each counter gets its own.
 */
export function printKot(order, kot, tables, { stations = [], categories = [] } = {}) {
  const items = order.items.filter((i) => i.kot_id === kot.id);
  const groups = stations.length
    ? [...stations.map((st) => [st.name, items.filter((i) => stationOf(i, categories) === st.id)]), ['', items.filter((i) => !stationOf(i, categories))]].filter(([, list]) => list.length)
    : [['', items]];
  printHtml(page(`KOT ${kot.id}`, groups.map(([station, list], n) => `<div style="${n < groups.length - 1 ? 'page-break-after:always' : ''}">
    <h1>KOT #${kot.id}</h1>${station ? `<p class="c b">${esc(station)}</p>` : ''}<p class="c b big">${esc(orderPlace(order, tables))}</p><p class="c small">${esc(when(kot.created_at))}${order.waiter ? ` · ${esc(order.waiter)}` : ''}</p><hr>
    <table>${list.map((i) => `<tr><td class="b big" style="width:14mm">${i.qty} ×</td><td class="big">${esc(i.name)}${i.includes ? `<div class="small">(${esc(i.includes)})</div>` : ''}${i.note ? `<div class="small">› ${esc(i.note)}</div>` : ''}</td></tr>`).join('')}</table>
    ${kot.note ? `<hr><p class="b">Note: ${esc(kot.note)}</p>` : ''}</div>`).join('')));
}

/** Any small report on the receipt printer: a title, then label / value rows (a row of null is a dashed line). */
export function printSlip(title, rows, settings = {}) {
  printHtml(page(title, `<h1>${esc(settings.name || 'Restaurant')}</h1><p class="c b">${esc(title)}</p><hr>
    <table>${rows.map((r) => (r ? `<tr class="${r[2] || ''}"><td>${esc(r[0])}</td><td class="r">${esc(r[1])}</td></tr>` : '<tr><td colspan="2"><hr></td></tr>')).join('')}</table>
    <hr><p class="c small">Printed ${esc(when())}</p>`));
}

/** The guest's bill (GST invoice). `bill` has the sums from billFor or a billed order. */
export function printBill(order, bill, settings = {}, tables) {
  const items = [...order.items.reduce((m, i) => { const k = `${i.name}|${i.price}`; const x = m.get(k) || { ...i, qty: 0 }; x.qty += Number(i.qty); return m.set(k, x); }, new Map()).values()];
  const row = (a, b, cls = '') => `<tr class="${cls}"><td>${a}</td><td class="r">${b}</td></tr>`;
  const s = settings || {};
  printHtml(page(`Bill ${order.bill_no || ''}`, `
    <h1>${esc(s.name || 'Restaurant')}</h1>
    ${s.address ? `<p class="c small">${esc(s.address)}</p>` : ''}${s.phone ? `<p class="c small">Ph: ${esc(s.phone)}</p>` : ''}
    ${s.gstin ? `<p class="c small">GSTIN: ${esc(s.gstin)}</p>` : ''}${s.fssai ? `<p class="c small">FSSAI: ${esc(s.fssai)}</p>` : ''}<hr>
    <p class="c b">${bill.cgst || bill.sgst ? 'TAX INVOICE' : 'BILL'}</p>
    <table class="small">${row(`Bill: <b>${order.bill_no ? `#${order.bill_no}` : 'Draft'}</b>`, esc(when(order.billed_at)))}${row(esc(orderPlace(order, tables)), order.guests ? `${order.guests} guests` : '')}
    ${order.customer_name || order.customer_phone ? row(esc([order.customer_name, order.customer_phone].filter(Boolean).join(' · ')), '') : ''}
    ${order.customer_address ? row(`<span class="small">${esc(order.customer_address)}</span>`, '') : ''}</table><hr>
    <table><tr class="b"><td>Item</td><td class="r">Qty</td><td class="r">Rate</td><td class="r">Amt</td></tr>
    ${items.map((i) => `<tr><td>${esc(i.name)}</td><td class="r">${i.qty}</td><td class="r">${Number(i.price)}</td><td class="r">${r2(i.qty * i.price)}</td></tr>`).join('')}</table><hr>
    <table>${row('Subtotal', rupees(bill.subtotal))}
    ${Number(bill.discount) ? row('Discount', `− ${rupees(bill.discount)}`) : ''}
    ${(bill.charges || []).map((c) => row(esc(c.name), rupees(c.amount))).join('')}
    ${Number(bill.cgst) ? row('CGST', rupees(bill.cgst)) + row('SGST', rupees(bill.sgst)) : ''}
    ${Number(bill.round_off) ? row('Round off', `${bill.round_off < 0 ? '− ' : '+ '}${rupees(Math.abs(bill.round_off))}`) : ''}
    ${row('TOTAL', rupees(bill.total), 'b big')}</table><hr>
    ${order.payment === 'part' && Array.isArray(order.payment_split) ? `<p class="c">Paid: ${order.payment_split.map((p) => `${esc(payName(p.method))} ${rupees(p.amount)}`).join(' + ')}</p>`
      : order.payment ? `<p class="c">${order.payment === 'complimentary' ? 'Complimentary' : `Paid by ${esc(payName(order.payment))}`}</p>` : order.status === 'due' ? '<p class="c b">PAYMENT DUE</p>' : ''}
    <p class="c">${esc(s.footer || 'Thank you! Visit again.')}</p>`));
}
