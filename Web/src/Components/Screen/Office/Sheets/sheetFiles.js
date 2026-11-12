import { key, parseKey, colName, makeWorkbook, formatValue, isErr, parseInput } from './engine';
import { downloadBlob, safeName } from '../officeCommon';

/** Opening and downloading spreadsheets: .xlsx (Excel), .csv / .tsv. */

const EPOCH = Date.UTC(1899, 11, 30);
const utcSerial = (d) => (d.getTime() - EPOCH) / 86400000;
const argb = (c) => (c && /^[0-9A-F]{8}$/i.test(c.argb || '') ? `#${c.argb.slice(2)}` : null);
const toArgb = (hex) => (hex && /^#[0-9a-f]{6}$/i.test(hex) ? `FF${hex.slice(1).toUpperCase()}` : undefined);
const newId = () => `s${Math.random().toString(36).slice(2, 8)}`;

const loadExcel = async () => (await import('exceljs')).default;

const numFmtToStyle = (f) => {
  if (!f || f === 'General') return {};
  const s = String(f);
  const dec = ((s.split('.')[1] || '').match(/0/g) || []).length;
  if (/%/.test(s)) return { fmt: 'percent', dec };
  if (/[dmy]/i.test(s.replace(/"[^"]*"/g, '')) && !/[#0]/.test(s.replace(/"[^"]*"/g, '').replace(/yy|mm|dd/gi, ''))) return /[hs]/i.test(s) ? { fmt: 'datetime' } : { fmt: 'date', pattern: s.replace(/\\/g, '').replace(/;@$/, '') };
  if (/h+:mm/i.test(s)) return { fmt: 'time' };
  if (/[$₹€£]/.test(s)) return { fmt: 'currency', dec, cur: s.includes('₹') ? 'INR' : s.includes('€') ? 'EUR' : s.includes('£') ? 'GBP' : 'USD' };
  if (s === '@') return { fmt: 'text' };
  if (/E\+/i.test(s)) return { fmt: 'scientific', dec };
  if (/[#0]/.test(s)) return { fmt: 'number', dec };
  return {};
};
const styleToNumFmt = (s) => {
  const d = (n) => (n > 0 ? `.${'0'.repeat(n)}` : '');
  switch (s?.fmt) {
    case 'number': return `#,##0${d(s.dec ?? 2)}`;
    case 'currency': return `"${{ INR: '₹', EUR: '€', GBP: '£' }[s.cur] || '$'}"#,##0${d(s.dec ?? 2)}`;
    case 'accounting': return `"$"#,##0${d(s.dec ?? 2)};("$"#,##0${d(s.dec ?? 2)})`;
    case 'percent': return `0${d(s.dec ?? 2)}%`;
    case 'scientific': return `0${d(s.dec ?? 2)}E+00`;
    case 'date': return s.pattern || 'yyyy-mm-dd';
    case 'time': return 'h:mm AM/PM';
    case 'datetime': return 'yyyy-mm-dd h:mm';
    case 'text': return '@';
    default: return s?.dec != null ? `0${d(s.dec)}` : undefined;
  }
};

export async function importXlsx(buffer) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const sheets = [];
  wb.worksheets.forEach((ws) => {
    if (ws.state === 'veryHidden') return;
    const cells = {};
    const colW = {};
    const rowH = {};
    let count = 0;
    ws.eachRow({ includeEmpty: false }, (row, rn) => {
      if (row.height && Math.abs(row.height - 15) > 1) rowH[rn - 1] = Math.round(row.height * 1.33);
      row.eachCell({ includeEmpty: false }, (cell, cn) => {
        if (count++ > 400000) return;
        const k = key(rn - 1, cn - 1);
        let v = cell.value;
        let raw = null;
        const st = {};
        if (cell.formula) raw = `=${cell.formula}`;
        else if (v instanceof Date) { raw = String(utcSerial(v)); st.fmt = 'date'; }
        else if (v && typeof v === 'object') {
          if (v.richText) raw = v.richText.map((t) => t.text).join('');
          else if (v.hyperlink) { raw = v.text?.richText ? v.text.richText.map((t) => t.text).join('') : String(v.text ?? v.hyperlink); st.link = v.hyperlink; }
          else if (v.error) raw = v.error;
          else if ('result' in v) { v = v.result; raw = v instanceof Date ? String(utcSerial(v)) : v == null ? '' : String(v); }
        } else if (v != null) raw = typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
        if (raw == null || raw === '') return;
        const f = cell.font || {};
        if (f.bold) st.b = 1; if (f.italic) st.i = 1; if (f.underline) st.u = 1; if (f.strike) st.st = 1;
        const fc = argb(f.color); if (fc && fc !== '#000000') st.c = fc;
        if (f.size && f.size !== 11) st.fs = f.size;
        if (f.name && !/^(Calibri|Arial)$/i.test(f.name)) st.ff = f.name;
        if (cell.fill?.type === 'pattern' && cell.fill.pattern === 'solid') { const bg = argb(cell.fill.fgColor); if (bg && bg !== '#FFFFFF') st.bg = bg; }
        const al = cell.alignment || {};
        if (['left', 'center', 'right'].includes(al.horizontal)) st.al = al.horizontal;
        if (['top', 'middle', 'bottom'].includes(al.vertical)) st.va = al.vertical;
        if (al.wrapText) st.wrap = 1;
        Object.assign(st, numFmtToStyle(cell.numFmt));
        const b = cell.border || {};
        const bd = {}; ['top', 'right', 'bottom', 'left'].forEach((s) => { if (b[s]?.style) bd[s[0]] = 1; });
        if (Object.keys(bd).length) st.bd = bd;
        // Text that looks like a number but was text in Excel stays text
        if (typeof cell.value === 'string' && typeof parseInput(raw).value === 'number' && !st.fmt) st.fmt = 'text';
        cells[k] = Object.keys(st).length ? { v: raw, s: st } : { v: raw };
      });
    });
    (ws.columns || []).forEach((c, i) => { if (c?.width && Math.abs(c.width - 8.43) > 0.5) colW[i] = Math.round(c.width * 7 + 5); });
    const merges = [];
    Object.values(ws._merges || {}).forEach((m) => { const mm = m?.model; if (mm) merges.push({ r: mm.top - 1, c: mm.left - 1, rs: mm.bottom - mm.top + 1, cs: mm.right - mm.left + 1 }); });
    const frozen = ws.views?.[0]?.state === 'frozen' ? { r: ws.views[0].ySplit || 0, c: ws.views[0].xSplit || 0 } : undefined;
    sheets.push({ id: newId(), name: ws.name.slice(0, 100), cells, colW, rowH, ...(merges.length ? { merges } : {}), ...(frozen ? { frozen } : {}) });
  });
  if (!sheets.length) throw new Error('This workbook has no sheets');
  return { sheets, active: sheets[0].id };
}

export async function exportXlsx(content, title) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GBT Office';
  const calc = makeWorkbook(content);
  for (const sh of content.sheets) {
    const ws = wb.addWorksheet(sh.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet', sh.frozen ? { views: [{ state: 'frozen', xSplit: sh.frozen.c || 0, ySplit: sh.frozen.r || 0 }] } : {});
    for (const [k, cell] of Object.entries(sh.cells || {})) {
      const c = ws.getCell(k);
      const raw = cell.v;
      const s = cell.s || {};
      if (typeof raw === 'string' && raw.startsWith('=')) {
        const r = calc.value(sh.id, k);
        c.value = { formula: raw.slice(1), result: isErr(r) ? { error: r.code } : r ?? undefined };
      } else if (s.fmt === 'text') c.value = String(raw);
      else {
        const p = parseInput(raw).value;
        c.value = s.link ? { text: String(raw), hyperlink: s.link } : p;
      }
      const font = {};
      if (s.b) font.bold = true; if (s.i) font.italic = true; if (s.u) font.underline = true; if (s.st) font.strike = true;
      if (s.c) font.color = { argb: toArgb(s.c) }; if (s.fs) font.size = s.fs; if (s.ff) font.name = s.ff;
      if (Object.keys(font).length) c.font = font;
      if (s.bg) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toArgb(s.bg) } };
      if (s.al || s.va || s.wrap) c.alignment = { horizontal: s.al, vertical: s.va, wrapText: !!s.wrap };
      const nf = styleToNumFmt(s); if (nf) c.numFmt = nf;
      if (s.bd) { const side = { style: 'thin', color: { argb: 'FF000000' } }; c.border = { top: s.bd.t ? side : undefined, right: s.bd.r ? side : undefined, bottom: s.bd.b ? side : undefined, left: s.bd.l ? side : undefined }; }
    }
    Object.entries(sh.colW || {}).forEach(([i, w]) => { ws.getColumn(Number(i) + 1).width = Math.max(2, (w - 5) / 7); });
    Object.entries(sh.rowH || {}).forEach(([i, h]) => { ws.getRow(Number(i) + 1).height = h / 1.33; });
    (sh.merges || []).forEach((m) => { try { ws.mergeCells(m.r + 1, m.c + 1, m.r + m.rs, m.c + m.cs); } catch { /* overlapping */ } });
  }
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeName(title)}.xlsx`);
}

/* ---------------- CSV ---------------- */
export const parseCsv = (text, sep) => {
  const t = String(text).replace(/^﻿/, '');
  const d = sep || (t.split('\n')[0].split('\t').length > t.split('\n')[0].split(',').length ? '\t' : ',');
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"' && cur === '') q = true;
    else if (ch === d) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
};

export const csvToContent = (text, name = 'Sheet1') => {
  const cells = {};
  parseCsv(text).forEach((row, r) => row.forEach((v, c) => { if (v !== '') cells[key(r, c)] = { v }; }));
  const id = newId();
  return { sheets: [{ id, name, cells, colW: {}, rowH: {} }], active: id };
};

const csvCell = (s) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export const sheetToCsv = (content, sheetId) => {
  const sh = content.sheets.find((s) => s.id === sheetId) || content.sheets[0];
  const calc = makeWorkbook(content);
  let maxR = -1; let maxC = -1;
  Object.keys(sh.cells || {}).forEach((k) => { const p = parseKey(k); if (p) { maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); } });
  const lines = [];
  for (let r = 0; r <= maxR; r++) {
    const vals = [];
    for (let c = 0; c <= maxC; c++) { const k = key(r, c); vals.push(csvCell(sh.cells[k] ? formatValue(calc.value(sh.id, k), { ...(sh.cells[k].s || {}), ...(sh.cells[k].s?.fmt === 'number' ? { fmt: 'general' } : {}) }) : '')); }
    lines.push(vals.join(','));
  }
  return lines.join('\r\n');
};

export const exportCsv = (content, sheetId, title) => {
  const sh = content.sheets.find((s) => s.id === sheetId) || content.sheets[0];
  downloadBlob(new Blob(['﻿' + sheetToCsv(content, sheetId)], { type: 'text/csv;charset=utf-8' }), `${safeName(title)}${content.sheets.length > 1 ? ` - ${safeName(sh.name)}` : ''}.csv`);
};

export const importSheetFile = async (file) => {
  const n = file.name.toLowerCase();
  if (n.endsWith('.csv') || n.endsWith('.tsv') || n.endsWith('.txt')) return csvToContent(await file.text(), file.name.replace(/\.[^.]+$/, '').slice(0, 100));
  if (n.endsWith('.xlsx') || n.endsWith('.xlsm')) return importXlsx(await file.arrayBuffer());
  if (n.endsWith('.xls')) throw new Error('Old .xls files can’t be opened. In Excel, save it as .xlsx first.');
  throw new Error('Choose an .xlsx, .csv or .tsv file');
};

export const downloadSheet = async (file, fmt, activeId) => {
  if (fmt === 'csv') exportCsv(file.content, activeId || file.content.active, file.title);
  else await exportXlsx(file.content, file.title);
};

export { colName };
