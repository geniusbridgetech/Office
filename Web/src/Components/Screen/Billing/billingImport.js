/**
 * Reads bills out of an Excel workbook (exceljs) for Billing → Import from Excel.
 * Each sheet needs a header row with "Bill No", "Name", "Date" and "Amount" (and if it has them "Details", "USD",
 * "Exchange Rate", "Remark"). Only rows with a bill number like GBT-2026-0001 are taken; credit rows without a
 * bill number and the expense (debit) part of the sheet are left out. The server fills any gaps.
 */
const cellValue = (v) => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if (v.result !== undefined) return cellValue(v.result);
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.text !== undefined) return v.text;
    if (v.error) return null;
    return null;
  }
  return v;
};
const text = (v) => {
  const x = cellValue(v);
  if (x === null) return '';
  if (x instanceof Date) return x.toISOString().slice(0, 10);
  return String(x).replace(/\s+/g, ' ').trim();
};
const pad = (n) => String(n).padStart(2, '0');
/** Excel dates arrive as Date (UTC midnight), as day numbers, or as text like 23/01/2026. */
const isoDate = (v) => {
  const x = cellValue(v);
  if (x instanceof Date && !Number.isNaN(x.getTime())) return x.toISOString().slice(0, 10);
  if (typeof x === 'number' && x > 20000 && x < 80000) return new Date(Math.round((x - 25569) * 86400000)).toISOString().slice(0, 10);
  const s = String(x ?? '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return null;
};
const numberOf = (v) => {
  const x = cellValue(v);
  if (typeof x === 'number') return x;
  const n = Number(String(x ?? '').replace(/[,₹$\s]/g, ''));
  return Number.isFinite(n) && String(x ?? '').trim() !== '' ? n : null;
};
const HEADS = {
  invoice_no: /^bill\s*no/i, name: /^name/i, date: /^date/i, details: /^details/i,
  usd: /^usd/i, rate: /^exchange/i, inr: /^(inr\s*)?amount/i, remark: /^remark/i,
};
export const BILL_NO = /^[A-Za-z]{2,10}-\d{2,4}(-\d{2,4})?-\d{1,6}$/;

/** workbook → [{ sheet, row, invoice_no, name, date, details, usd, rate, inr, remark }] */
export function rowsFromWorkbook(wb) {
  const out = [];
  wb.eachSheet((ws) => {
    let cols = null;
    ws.eachRow({ includeEmpty: false }, (r, i) => {
      const vals = r.values || [];
      if (!cols) {
        const found = {};
        vals.forEach((v, c) => {
          const t = text(v);
          for (const [k, re] of Object.entries(HEADS)) if (found[k] === undefined && re.test(t)) found[k] = c;
        });
        if (found.invoice_no !== undefined && found.date !== undefined && found.inr !== undefined) cols = found;
        return;
      }
      const no = text(vals[cols.invoice_no]);
      if (!BILL_NO.test(no)) return;
      out.push({
        sheet: ws.name, row: i, invoice_no: no,
        name: cols.name !== undefined ? text(vals[cols.name]) : '',
        date: isoDate(vals[cols.date]),
        details: cols.details !== undefined ? text(vals[cols.details]) : '',
        usd: cols.usd !== undefined ? numberOf(vals[cols.usd]) : null,
        rate: cols.rate !== undefined ? numberOf(vals[cols.rate]) : null,
        inr: numberOf(vals[cols.inr]),
        remark: cols.remark !== undefined ? text(vals[cols.remark]) : '',
      });
    });
  });
  return out;
}

/** What the person sees before importing. */
export function summarise(rows) {
  const sheets = {};
  let noName = 0, noUsd = 0;
  for (const r of rows) {
    sheets[r.sheet] = (sheets[r.sheet] || 0) + 1;
    if (!r.name || r.name.length < 2 || r.name === '-') noName++;
    if (!(r.usd > 0) || !(r.rate > 0)) noUsd++;
  }
  const total = rows.reduce((n, r) => n + (Number(r.inr) || 0), 0);
  return { count: rows.length, sheets, noName, noUsd, total };
}
