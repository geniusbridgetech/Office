import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Undo2, Redo2, Printer, Bold, Italic, Strikethrough, Underline, AlignLeft, AlignCenter, AlignRight, WrapText, Baseline, PaintBucket,
  Percent, DollarSign, Sigma, Plus, ChevronDown, Menu as MenuIcon, Grid3x3, Merge, Search, X, Loader2, Link2, ArrowUpAZ, ArrowDownZA,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, Eraser, Trash2, Copy, Scissors, ClipboardPaste, Pencil,
  ArrowLeft, ArrowRight, Download, FileSpreadsheet, Snowflake, Share2, FunctionSquare,
} from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import {
  api, createOfficeFile, copyOfficeFile, useOfficeFile, Floating, TitleBar, MenuBarButton, Menu, ShareDialog, Modal, Btn, cx, iconBtn, presenceColor, myId, kindInfo, SaveState,
} from '../officeCommon';
import {
  key, parseKey, colName, normRange, rangeKey, makeWorkbook, formatValue, isErr, parseInput, shiftFormula, adjustFormulaForStructure,
  sheetRef, FUNCTION_NAMES, colIndex,
} from './engine';
import { exportXlsx, exportCsv, importSheetFile, parseCsv } from './sheetFiles';

const DEF_W = 100;
const DEF_H = 23;
const HEAD_W = 46;
const HEAD_H = 24;
const MIN_ROWS = 1000;
const MIN_COLS = 26;
const FONTS = ['Lato', 'Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Trebuchet MS'];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36];
const COLORS = ['#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff', '#e11d48', '#e8912d', '#f59e0b', '#12a150', '#0891b2', '#2563c9', '#3c267e', '#7c3aed', '#db2777',
  '#fce8e6', '#fef3e2', '#fef7e0', '#e6f4ea', '#e8f0fe', '#f3e8fd', '#fbe9f1', '#d9ead3', '#cfe2f3', '#fff2cc'];
const NUM_FORMATS = [
  ['general', 'Automatic', '1000.12'], ['text', 'Plain text', ''], ['number', 'Number', '1,000.12'], ['percent', 'Percent', '10.12%'],
  ['scientific', 'Scientific', '1.01E+03'], ['accounting', 'Accounting', '$ (1,000.12)'], ['currency', 'Currency', '$1,000.12'],
  ['currency:INR', 'Currency (₹)', '₹1,000.12'], ['date', 'Date', '2026-09-26'], ['time', 'Time', '3:59 PM'], ['datetime', 'Date time', '2026-09-26 3:59 PM'],
];

let clip = null; // the last copy/cut made in any sheet: { tsv, cells: [[cell]], cut, sheetId, rect }

const isUrl = (s) => typeof s === 'string' && /^(https?:\/\/|www\.)\S+$/i.test(s.trim());
const cleanCell = (cell) => {
  if (!cell) return null;
  const s = cell.s && Object.fromEntries(Object.entries(cell.s).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 0 && v !== false));
  const hasV = cell.v !== undefined && cell.v !== null && cell.v !== '';
  if (!hasV && (!s || !Object.keys(s).length)) return null;
  const out = {};
  if (hasV) out.v = cell.v;
  if (s && Object.keys(s).length) out.s = s;
  return out;
};
const measure = (() => { let ctx; return (text, font) => { ctx = ctx || document.createElement('canvas').getContext('2d'); ctx.font = font; return ctx.measureText(text).width; }; })();

function prefix(count, sizes, def, z) {
  const a = new Array(count + 1);
  a[0] = 0;
  for (let i = 0; i < count; i++) a[i + 1] = a[i] + Math.round((sizes?.[i] ?? def) * z);
  return a;
}
const findIndex = (pos, x) => { let lo = 0; let hi = pos.length - 2; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pos[mid] <= x) lo = mid; else hi = mid - 1; } return lo; };

/* ====================================================================== */
export default function SheetEditor({ id }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [wb, setWb] = useState(null);
  const wbRef = useRef(null); wbRef.current = wb;
  const [active, setActive] = useState(null);
  const [sel, setSel] = useState({ a: { r: 0, c: 0 }, f: { r: 0, c: 0 } });
  const [edit, setEdit] = useState(null); // { r, c, value, bar, caret }
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const [view, setView] = useState({ w: 800, h: 500 });
  const [zoom, setZoom] = useState(1);
  const [showFormulas, setShowFormulas] = useState(false);
  const [grid, setGrid] = useState(true);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [tabMenu, setTabMenu] = useState(null);
  const [renamingTab, setRenamingTab] = useState(null);
  const [findOpen, setFindOpen] = useState(false);
  const [share, setShare] = useState(false);
  const [fill, setFill] = useState(null);
  const [pop, setPop] = useState(null); // which toolbar popover is open
  const [linkDlg, setLinkDlg] = useState(null);
  const undo = useRef([]); const redo = useRef([]);
  const scrollRef = useRef(null);
  const focusRef = useRef(null);
  const editorRef = useRef(null);
  const drag = useRef(null);
  const importRef = useRef(null);

  const live = useOfficeFile(id, {
    onRemote: (p) => {
      if (p.patch) {
        setWb((cur) => {
          if (!cur) return cur;
          const next = { ...cur, sheets: cur.sheets.map((s) => ({ ...s })) };
          for (const op of p.patch.ops || []) {
            const sh = next.sheets.find((s) => s.id === op.sheet);
            if (!sh) continue;
            if (op.cells) { sh.cells = { ...sh.cells }; for (const [k, v] of Object.entries(op.cells)) { if (v == null) delete sh.cells[k]; else sh.cells[k] = v; } }
            if (op.colW) sh.colW = { ...(sh.colW || {}), ...op.colW };
            if (op.rowH) sh.rowH = { ...(sh.rowH || {}), ...op.rowH };
          }
          return next;
        });
      } else if (p.content) {
        setWb(p.content);
        undo.current = []; redo.current = [];
      }
    },
  });
  const { file, canEdit } = live;
  live.onConflict((data) => {
    if (data?.content) setWb(data.content);
    toast.warning('Someone changed this spreadsheet at the same moment. Their version is loaded; please redo your last change.');
  });

  useEffect(() => {
    if (file?.content && !wbRef.current) {
      setWb(file.content);
      setActive(file.content.active || file.content.sheets[0]?.id);
    }
  }, [file]);
  useEffect(() => { if (wb && !wb.sheets.some((s) => s.id === active)) setActive(wb.sheets[0]?.id); }, [wb, active]);

  const sheet = wb?.sheets.find((s) => s.id === active) || wb?.sheets[0];
  const calc = useMemo(() => (wb ? makeWorkbook(wb) : null), [wb]);
  const EMPTY = useMemo(() => ({}), []);
  const cells = sheet?.cells || EMPTY;

  // Size of the grid
  const used = useMemo(() => {
    let r = 0; let c = 0;
    for (const k of Object.keys(cells)) { const p = parseKey(k); if (p) { if (p.r > r) r = p.r; if (p.c > c) c = p.c; } }
    return { r, c };
  }, [cells]);
  const [extraRows, setExtraRows] = useState(0);
  const ROWS = Math.max(MIN_ROWS, used.r + 200) + extraRows;
  const COLS = Math.max(MIN_COLS, used.c + 6);
  const colPos = useMemo(() => prefix(COLS, sheet?.colW, DEF_W, zoom), [COLS, sheet?.colW, zoom]);
  const rowPos = useMemo(() => prefix(ROWS, sheet?.rowH, DEF_H, zoom), [ROWS, sheet?.rowH, zoom]);
  const fr = Math.min(sheet?.frozen?.r || 0, ROWS - 1);
  const fc = Math.min(sheet?.frozen?.c || 0, COLS - 1);
  const headW = Math.round(HEAD_W * Math.max(zoom, 0.8));
  const headH = Math.round(HEAD_H * zoom);
  const frozenW = colPos[fc];
  const frozenH = rowPos[fr];
  const paneW = Math.max(0, view.w - headW - frozenW);
  const paneH = Math.max(0, view.h - headH - frozenH);
  const totalW = headW + colPos[COLS] + 40;
  const totalH = headH + rowPos[ROWS] + 40;

  const merges = useMemo(() => sheet?.merges || [], [sheet?.merges]);
  const mergeAt = useMemo(() => {
    const m = new Map();
    merges.forEach((g) => { for (let r = g.r; r < g.r + g.rs; r++) for (let c = g.c; c < g.c + g.cs; c++) m.set(`${r},${c}`, g); });
    return m;
  }, [merges]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [wb != null]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el || onScroll.raf) return;
    onScroll.raf = requestAnimationFrame(() => {
      onScroll.raf = 0;
      setScroll({ top: el.scrollTop, left: el.scrollLeft });
      if (el.scrollTop + el.clientHeight > el.scrollHeight - 300) setExtraRows((n) => (ROWS < 50000 ? n + 500 : n));
    });
  };

  const rng = normRange(sel.a, sel.f);
  const activeCell = sel.f && edit ? { r: edit.r, c: edit.c } : sel.a;
  const activeKey = key(activeCell.r, activeCell.c);

  /* ----------------------------------------------------------- values */
  const valueOf = useCallback((r, c) => (calc && sheet ? calc.value(sheet.id, key(r, c)) : null), [calc, sheet]);
  const displayOf = (r, c) => {
    const cell = cells[key(r, c)];
    if (!cell) return '';
    if (showFormulas && typeof cell.v === 'string' && cell.v.startsWith('=')) return cell.v;
    return formatValue(valueOf(r, c), cell.s || {});
  };

  /* ----------------------------------------------------------- changes */
  const pushUndo = (entry) => { undo.current.push(entry); if (undo.current.length > 200) undo.current.shift(); redo.current = []; };

  /** changes: { A1: cell|null }. Saves as a patch and records undo. */
  const applyCells = useCallback((changes, { sheetId, record = true, colW, rowH } = {}) => {
    const cur = wbRef.current;
    if (!cur || !canEdit) return;
    const sid = sheetId || sheet.id;
    const sh = cur.sheets.find((s) => s.id === sid);
    const before = {}; const after = {};
    const nextCells = { ...sh.cells };
    for (const [k, v] of Object.entries(changes)) {
      const nv = cleanCell(v);
      const ov = sh.cells[k] || null;
      if (JSON.stringify(nv) === JSON.stringify(ov)) continue;
      before[k] = ov; after[k] = nv;
      if (nv) nextCells[k] = nv; else delete nextCells[k];
    }
    const hasCells = Object.keys(after).length > 0;
    if (!hasCells && !colW && !rowH) return;
    const nextSheet = { ...sh, cells: nextCells };
    const op = { sheet: sid };
    if (hasCells) op.cells = after;
    if (colW) { op.colW = colW; nextSheet.colW = { ...(sh.colW || {}), ...colW }; }
    if (rowH) { op.rowH = rowH; nextSheet.rowH = { ...(sh.rowH || {}), ...rowH }; }
    const next = { ...cur, sheets: cur.sheets.map((s) => (s.id === sid ? nextSheet : s)) };
    wbRef.current = next;
    setWb(next);
    if (record) pushUndo({ type: 'cells', sheet: sid, before, after, colWBefore: colW && Object.fromEntries(Object.keys(colW).map((i) => [i, sh.colW?.[i] ?? DEF_W])), colW, rowHBefore: rowH && Object.fromEntries(Object.keys(rowH).map((i) => [i, sh.rowH?.[i] ?? DEF_H])), rowH });
    live.savePatch([op]);
  }, [canEdit, sheet, live]);

  /** Whole-workbook change (rows/columns/sheets). */
  const applyWorkbook = useCallback((next, { record = true } = {}) => {
    if (!canEdit) return;
    const prev = wbRef.current;
    wbRef.current = next;
    setWb(next);
    if (record) pushUndo({ type: 'full', before: prev, after: next });
    live.saveFull(next, 300);
  }, [canEdit, live]);

  const doUndo = (isRedo = false) => {
    const from = isRedo ? redo.current : undo.current;
    const to = isRedo ? undo.current : redo.current;
    const e = from.pop();
    if (!e) return;
    to.push(e);
    if (e.type === 'full') { applyWorkbook(isRedo ? e.after : e.before, { record: false }); return; }
    applyCells(isRedo ? e.after : e.before, { sheetId: e.sheet, record: false, colW: isRedo ? e.colW : e.colWBefore, rowH: isRedo ? e.rowH : e.rowHBefore });
    if (e.sheet !== active) setActive(e.sheet);
  };

  /* ----------------------------------------------------------- selection helpers */
  const eachInRange = (fn, r = rng, limit = 200000) => {
    let n = 0;
    for (let rr = r.r1; rr <= Math.min(r.r2, ROWS - 1); rr++) for (let cc = r.c1; cc <= Math.min(r.c2, COLS - 1); cc++) { if (n++ > limit) return; fn(rr, cc, key(rr, cc)); }
  };
  const styleOfActive = cells[key(sel.a.r, sel.a.c)]?.s || {};

  const setStyle = (patch) => {
    if (!canEdit) return;
    const ch = {};
    const big = (rng.r2 - rng.r1 + 1) * (rng.c2 - rng.c1 + 1) > 20000;
    const target = big ? { ...rng, r2: Math.min(rng.r2, Math.max(used.r, rng.r1 + 199)) } : rng;
    eachInRange((r, c, k) => {
      const cell = cells[k] || {};
      const s = { ...(cell.s || {}) };
      for (const [p, v] of Object.entries(patch)) { if (v === undefined || v === null) delete s[p]; else s[p] = v; }
      ch[k] = { ...cell, s };
    }, target);
    applyCells(ch);
  };
  const toggleStyle = (p) => setStyle({ [p]: styleOfActive[p] ? undefined : 1 });

  const scrollIntoView = useCallback((r, c) => {
    const el = scrollRef.current;
    if (!el) return;
    if (c >= fc) {
      const x1 = colPos[c] - frozenW; const x2 = colPos[c + 1] - frozenW;
      if (x1 < el.scrollLeft) el.scrollLeft = x1;
      else if (x2 > el.scrollLeft + paneW) el.scrollLeft = x2 - paneW + 2;
    }
    if (r >= fr) {
      const y1 = rowPos[r] - frozenH; const y2 = rowPos[r + 1] - frozenH;
      if (y1 < el.scrollTop) el.scrollTop = y1;
      else if (y2 > el.scrollTop + paneH) el.scrollTop = y2 - paneH + 2;
    }
  }, [colPos, rowPos, fc, fr, frozenW, frozenH, paneW, paneH]);

  const select = (a, f = a, { scrollTo = true } = {}) => {
    const g = mergeAt.get(`${a.r},${a.c}`);
    let aa = a; let ff = f;
    if (g && a.r === f.r && a.c === f.c) { aa = { r: g.r, c: g.c }; ff = { r: g.r + g.rs - 1, c: g.c + g.cs - 1 }; }
    setSel({ a: aa, f: ff });
    if (scrollTo) scrollIntoView(f.r, f.c);
    live.sendCursor({ sheet: sheet?.id, cell: key(aa.r, aa.c), range: rangeKey(aa, ff) });
  };

  const focusGrid = () => { focusRef.current?.focus({ preventScroll: true }); setTimeout(() => { if (!editorRef.current || document.activeElement !== editorRef.current) focusRef.current?.focus({ preventScroll: true }); }, 0); };

  /* ----------------------------------------------------------- editing */
  const startEdit = (initial, opts = {}) => {
    if (!canEdit) { toast.info('You can only view this spreadsheet'); return; }
    const raw = cells[key(sel.a.r, sel.a.c)]?.v ?? '';
    const value = initial ?? String(raw);
    setEdit({ r: sel.a.r, c: sel.a.c, value, bar: !!opts.bar, caret: value.length, origin: { ...sel.a } });
  };
  const committing = useRef(false);
  const tabStart = useRef(null);
  const commitEdit = (move) => {
    if (!edit || committing.current) return;
    committing.current = true;
    queueMicrotask(() => { committing.current = false; });
    const k = key(edit.r, edit.c);
    const cell = cells[k] || {};
    let v = edit.value;
    // close open parentheses like the big spreadsheets do
    if (v.startsWith('=')) { const open = (v.match(/\(/g) || []).length - (v.match(/\)/g) || []).length; if (open > 0) v += ')'.repeat(open); v = v.replace(/^=\s*/, '=').replace(/([a-z][a-z0-9.]*)\(/gi, (m, n) => (FUNCTION_NAMES.includes(n.toUpperCase()) ? `${n.toUpperCase()}(` : m)).replace(/\b([a-z]{1,3})(\d+)\b/g, (m, c, r) => `${c.toUpperCase()}${r}`); }
    const s = { ...(cell.s || {}) };
    if (!v.startsWith('=') && !s.fmt) {
      const p = parseInput(v);
      if (p.fmt) { s.fmt = p.fmt; if (p.cur && p.cur !== '$') s.cur = { '₹': 'INR', '€': 'EUR', '£': 'GBP' }[p.cur]; }
    }
    if (isUrl(v) && !s.link) s.link = /^www\./i.test(v) ? `https://${v}` : v;
    if (!isUrl(v) && s.link && cell.v !== v) delete s.link;
    if (v !== String(cell.v ?? '') || JSON.stringify(s) !== JSON.stringify(cell.s || {})) applyCells({ [k]: { ...cell, v, s } });
    focusRef.current?.focus({ preventScroll: true });
    setEdit(null);
    const { r, c } = edit;
    // Tab, Tab, Enter goes back to the column where the Tabs started (like Excel)
    if (move === 'right') tabStart.current = tabStart.current ?? c; else if (move !== 'down') tabStart.current = null;
    if (move === 'down') { const back = tabStart.current; tabStart.current = null; select({ r: Math.min(r + (mergeAt.get(`${r},${c}`)?.rs || 1), ROWS - 1), c: back ?? c }); }
    else if (move === 'up') select({ r: Math.max(r - 1, 0), c });
    else if (move === 'right') select({ r, c: Math.min(c + 1, COLS - 1) });
    else if (move === 'left') select({ r, c: Math.max(c - 1, 0) });
    else select({ r, c }, { r, c }, { scrollTo: false });
    focusGrid();
  };
  const cancelEdit = () => { setEdit(null); focusGrid(); };

  // While typing a formula, clicking cells adds references
  const wantsRef = (e) => {
    if (!e || !e.value.startsWith('=')) return false;
    const pos = editorRef.current?.selectionStart ?? e.value.length;
    return /[=+\-*/^(,:&<>]\s*$/.test(e.value.slice(0, pos)) || e.refInsert;
  };
  const insertRef = (a, f) => {
    setEdit((e) => {
      if (!e) return e;
      const ref = (sheet.id !== e.sheet && e.sheet ? '' : '') + rangeKey(a, f);
      const prefixRef = e.sheetOther ? `${sheetRef(sheet.name)}!` : '';
      const ins = e.refInsert || { at: editorRef.current?.selectionStart ?? e.value.length, len: 0 };
      const text = prefixRef + ref;
      const value = e.value.slice(0, ins.at) + text + e.value.slice(ins.at + ins.len);
      setTimeout(() => { const el = editorRef.current; if (el) { el.focus(); el.setSelectionRange(ins.at + text.length, ins.at + text.length); } }, 0);
      return { ...e, value, refInsert: { at: ins.at, len: text.length } };
    });
  };

  /* ----------------------------------------------------------- mouse */
  const cellFromEvent = (ev) => {
    const t = ev.target.closest?.('[data-r]');
    if (!t) return null;
    return { r: +t.dataset.r, c: +t.dataset.c };
  };
  const onCellDown = (ev) => {
    if (ev.button === 2) {
      const p = cellFromEvent(ev);
      if (p && !(p.r >= rng.r1 && p.r <= rng.r2 && p.c >= rng.c1 && p.c <= rng.c2)) select(p, p, { scrollTo: false });
      return;
    }
    const p = cellFromEvent(ev);
    if (!p) return;
    if (edit && wantsRef(edit)) {
      ev.preventDefault();
      drag.current = { mode: 'ref', a: p };
      insertRef(p, p);
      return;
    }
    if (edit) commitEdit();
    // Ctrl/Cmd click on a link opens it
    const cell = cells[key(p.r, p.c)];
    if ((ev.metaKey || ev.ctrlKey) && cell?.s?.link) { window.open(cell.s.link, '_blank', 'noopener'); return; }
    tabStart.current = null;
    if (ev.shiftKey) setSel((s) => ({ a: s.a, f: p }));
    else select(p, p, { scrollTo: false });
    drag.current = { mode: 'sel', a: ev.shiftKey ? sel.a : p };
    focusGrid();
  };
  const onCellMove = (ev) => {
    const d = drag.current;
    if (!d) return;
    const p = cellFromEvent(ev);
    if (!p) return;
    if (d.mode === 'sel') setSel({ a: d.a, f: p });
    else if (d.mode === 'ref') insertRef(d.a, p);
    else if (d.mode === 'fill') setFill((f) => ({ ...f, to: p }));
  };
  useEffect(() => {
    const up = () => {
      const d = drag.current;
      drag.current = null;
      if (d?.mode === 'fill') doFill();
      if (d?.mode === 'sel') live.sendCursor({ sheet: sheet?.id, cell: key(sel.a.r, sel.a.c), range: rangeKey(sel.a, sel.f) });
    };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  });

  const headerDown = (ev, axis, i) => {
    if (edit) commitEdit();
    if (axis === 'c') {
      if (ev.shiftKey) setSel((s) => ({ a: { r: 0, c: s.a.c }, f: { r: ROWS - 1, c: i } }));
      else setSel({ a: { r: 0, c: i }, f: { r: ROWS - 1, c: i } });
    } else if (ev.shiftKey) setSel((s) => ({ a: { r: s.a.r, c: 0 }, f: { r: i, c: COLS - 1 } }));
    else setSel({ a: { r: i, c: 0 }, f: { r: i, c: COLS - 1 } });
    focusGrid();
  };

  const startResize = (ev, axis, i) => {
    ev.preventDefault(); ev.stopPropagation();
    if (!canEdit) return;
    const start = axis === 'c' ? ev.clientX : ev.clientY;
    const orig = axis === 'c' ? (sheet.colW?.[i] ?? DEF_W) : (sheet.rowH?.[i] ?? DEF_H);
    const guide = document.createElement('div');
    guide.className = 'fixed z-[2000] bg-[#2563c9]';
    Object.assign(guide.style, axis === 'c' ? { top: '0', bottom: '0', width: '2px', left: `${ev.clientX}px` } : { left: '0', right: '0', height: '2px', top: `${ev.clientY}px` });
    document.body.appendChild(guide);
    let size = orig;
    const move = (e) => {
      const d = ((axis === 'c' ? e.clientX : e.clientY) - start) / zoom;
      size = Math.max(axis === 'c' ? 24 : 16, Math.round(orig + d));
      if (axis === 'c') guide.style.left = `${e.clientX}px`; else guide.style.top = `${e.clientY}px`;
    };
    const up = () => {
      window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); guide.remove();
      if (size === orig) return;
      // resizing a selected column/row resizes every selected one
      const whole = axis === 'c' ? rng.r1 === 0 && rng.r2 === ROWS - 1 && i >= rng.c1 && i <= rng.c2 : rng.c1 === 0 && rng.c2 === COLS - 1 && i >= rng.r1 && i <= rng.r2;
      const idx = whole ? Array.from({ length: (axis === 'c' ? rng.c2 - rng.c1 : rng.r2 - rng.r1) + 1 }, (_, n) => (axis === 'c' ? rng.c1 : rng.r1) + n) : [i];
      const m = Object.fromEntries(idx.map((x) => [x, size]));
      if (axis === 'c') applyCells({}, { colW: m }); else applyCells({}, { rowH: m });
    };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };
  const autoFit = (c) => {
    if (!canEdit) return;
    let w = 40;
    for (const [k, cell] of Object.entries(cells)) {
      const p = parseKey(k);
      if (p?.c !== c) continue;
      const s = cell.s || {};
      const font = `${s.b ? 'bold ' : ''}${s.i ? 'italic ' : ''}${s.fs || 11}pt ${s.ff || 'Lato'}`;
      w = Math.max(w, measure(formatValue(calc.value(sheet.id, k), s), font) * 0.98 + 14);
    }
    applyCells({}, { colW: { [c]: Math.min(600, Math.ceil(w)) } });
  };

  /* ----------------------------------------------------------- fill handle */
  const doFill = () => {
    setFill((f) => {
      if (!f?.to) return null;
      const src = f.src;
      const to = f.to;
      const down = to.r > src.r2; const up = to.r < src.r1; const right = to.c > src.c2; const left = to.c < src.c1;
      const vertical = (down || up) && !(Math.abs(to.c - src.c2) > Math.abs(to.r - src.r2) && (right || left));
      const ch = {};
      if (vertical && (down || up)) {
        const n = src.r2 - src.r1 + 1;
        for (let c = src.c1; c <= src.c2; c++) {
          const seq = []; for (let r = src.r1; r <= src.r2; r++) seq.push({ cell: cells[key(r, c)], v: valueOf(r, c), r });
          const numeric = seq.length >= 2 && seq.every((x) => typeof x.v === 'number' && !(typeof x.cell?.v === 'string' && x.cell.v.startsWith('=')));
          const step = numeric ? (seq[seq.length - 1].v - seq[0].v) / (seq.length - 1) : 0;
          const targets = down ? range(src.r2 + 1, to.r) : range(to.r, src.r1 - 1).reverse();
          targets.forEach((r, i) => {
            const idx = down ? i % n : (n - 1 - (i % n));
            const s = seq[idx];
            if (!s.cell) { ch[key(r, c)] = null; return; }
            if (numeric) ch[key(r, c)] = { ...s.cell, v: String(+(seq[down ? n - 1 : 0].v + step * (down ? i + 1 : -(i + 1))).toFixed(10)) };
            else ch[key(r, c)] = { ...s.cell, v: shiftFormula(s.cell.v, r - s.r, 0) };
          });
        }
      } else if (right || left) {
        const n = src.c2 - src.c1 + 1;
        for (let r = src.r1; r <= src.r2; r++) {
          const seq = []; for (let c = src.c1; c <= src.c2; c++) seq.push({ cell: cells[key(r, c)], v: valueOf(r, c), c });
          const numeric = seq.length >= 2 && seq.every((x) => typeof x.v === 'number' && !(typeof x.cell?.v === 'string' && x.cell.v.startsWith('=')));
          const step = numeric ? (seq[seq.length - 1].v - seq[0].v) / (seq.length - 1) : 0;
          const targets = right ? range(src.c2 + 1, to.c) : range(to.c, src.c1 - 1).reverse();
          targets.forEach((c, i) => {
            const s = seq[right ? i % n : (n - 1 - (i % n))];
            if (!s.cell) { ch[key(r, c)] = null; return; }
            if (numeric) ch[key(r, c)] = { ...s.cell, v: String(+(seq[right ? n - 1 : 0].v + step * (right ? i + 1 : -(i + 1))).toFixed(10)) };
            else ch[key(r, c)] = { ...s.cell, v: shiftFormula(s.cell.v, 0, c - s.c) };
          });
        }
      }
      if (Object.keys(ch).length) {
        applyCells(ch);
        const nr = { r1: Math.min(src.r1, vertical ? to.r : src.r1), r2: Math.max(src.r2, vertical ? to.r : src.r2), c1: Math.min(src.c1, !vertical ? to.c : src.c1), c2: Math.max(src.c2, !vertical ? to.c : src.c2) };
        setSel({ a: { r: nr.r1, c: nr.c1 }, f: { r: nr.r2, c: nr.c2 } });
      }
      return null;
    });
  };
  const range = (a, b) => { const out = []; for (let i = a; i <= b; i++) out.push(i); return out; };

  /* ----------------------------------------------------------- clipboard */
  const copy = (ev, cut = false) => {
    const r = rng;
    const rowsN = Math.min(r.r2, Math.max(used.r, r.r1)) - r.r1 + 1;
    const colsN = Math.min(r.c2, Math.max(used.c, r.c1)) - r.c1 + 1;
    const data = []; const text = []; const html = [];
    for (let i = 0; i < rowsN; i++) {
      const row = []; const trow = []; const hrow = [];
      for (let j = 0; j < colsN; j++) {
        const k = key(r.r1 + i, r.c1 + j);
        row.push(cells[k] || null);
        const d = displayOf(r.r1 + i, r.c1 + j);
        trow.push(/[\t\n"]/.test(d) ? `"${d.replace(/"/g, '""')}"` : d);
        const s = cells[k]?.s || {};
        hrow.push(`<td style="${s.b ? 'font-weight:bold;' : ''}${s.i ? 'font-style:italic;' : ''}${s.c ? `color:${s.c};` : ''}${s.bg ? `background:${s.bg};` : ''}${s.al ? `text-align:${s.al};` : ''}">${d.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</td>`);
      }
      data.push(row); text.push(trow.join('\t')); html.push(`<tr>${hrow.join('')}</tr>`);
    }
    const tsv = text.join('\n');
    clip = { tsv, cells: data, cut, sheetId: sheet.id, rect: { r1: r.r1, c1: r.c1, r2: r.r1 + rowsN - 1, c2: r.c1 + colsN - 1 } };
    if (ev?.clipboardData) {
      ev.preventDefault();
      ev.clipboardData.setData('text/plain', tsv);
      ev.clipboardData.setData('text/html', `<table>${html.join('')}</table>`);
    } else navigator.clipboard?.writeText(tsv).catch(() => { });
    toast.info(cut ? 'Cut. Paste where you want to move it.' : `Copied ${rowsN * colsN === 1 ? 'cell' : `${rowsN} × ${colsN} cells`}`, { duration: 1500 });
  };
  const pasteGrid = (grid, { raw = true, valuesOnly = false, srcRect } = {}) => {
    if (!canEdit) return;
    const ch = {};
    const r0 = rng.r1; const c0 = rng.c1;
    // a single copied cell fills the whole selection
    const fillAll = grid.length === 1 && grid[0].length === 1 && (rng.r2 > rng.r1 || rng.c2 > rng.c1);
    const hR = fillAll ? rng.r2 - rng.r1 + 1 : grid.length;
    const hC = fillAll ? rng.c2 - rng.c1 + 1 : Math.max(...grid.map((g) => g.length));
    for (let i = 0; i < hR; i++) {
      for (let j = 0; j < hC; j++) {
        const src = fillAll ? grid[0][0] : grid[i]?.[j];
        const r = r0 + i; const c = c0 + j;
        if (r >= ROWS || c >= COLS + 50) continue;
        const k = key(r, c);
        if (!raw) { ch[k] = src == null || src === '' ? { ...(cells[k] || {}), v: undefined } : { ...(cells[k] || {}), v: String(src) }; continue; }
        if (!src) { ch[k] = null; continue; }
        if (valuesOnly) {
          const sr = srcRect ? srcRect.r1 + (fillAll ? 0 : i) : r; const sc = srcRect ? srcRect.c1 + (fillAll ? 0 : j) : c;
          const val = makeWorkbook(wbRef.current).value(clip.sheetId, key(sr, sc));
          ch[k] = { ...(cells[k] || {}), v: val == null || isErr(val) ? '' : String(val) };
        } else {
          const dr = srcRect ? r - (srcRect.r1 + (fillAll ? 0 : i)) : 0; const dc = srcRect ? c - (srcRect.c1 + (fillAll ? 0 : j)) : 0;
          ch[k] = clip?.cut ? { ...src } : { ...src, v: shiftFormula(src.v, dr + (fillAll ? i : 0), dc + (fillAll ? j : 0)) };
        }
      }
    }
    if (clip?.cut && raw && clip.sheetId === sheet.id) {
      // moving: clear the old place (where it is not overwritten)
      for (let r = clip.rect.r1; r <= clip.rect.r2; r++) for (let c = clip.rect.c1; c <= clip.rect.c2; c++) { const k = key(r, c); if (!(k in ch)) ch[k] = null; }
      clip = null;
    }
    applyCells(ch);
    setSel({ a: { r: r0, c: c0 }, f: { r: r0 + hR - 1, c: c0 + hC - 1 } });
  };
  const onPaste = (ev) => {
    if (edit) return;
    ev.preventDefault();
    const text = ev.clipboardData.getData('text/plain');
    const html = ev.clipboardData.getData('text/html');
    if (clip && text === clip.tsv) { pasteGrid(clip.cells, { srcRect: clip.rect }); return; }
    if (html && /<table/i.test(html)) {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const rows = [...doc.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td,th')].map((td) => td.innerText.trim()));
      if (rows.length) { pasteGrid(rows, { raw: false }); return; }
    }
    if (text) pasteGrid(parseCsv(text.replace(/\r?\n$/, ''), text.includes('\t') ? '\t' : '\t'), { raw: false });
  };
  const pasteFromMenu = async (valuesOnly = false) => {
    if (clip && (valuesOnly || !navigator.clipboard?.readText)) { pasteGrid(clip.cells, { srcRect: clip.rect, valuesOnly }); return; }
    try {
      const text = await navigator.clipboard.readText();
      if (clip && text === clip.tsv) pasteGrid(clip.cells, { srcRect: clip.rect, valuesOnly });
      else pasteGrid(parseCsv(text.replace(/\r?\n$/, ''), '\t'), { raw: false });
    } catch {
      toast.info('Use Ctrl+V (⌘V on Mac) to paste from other apps');
    }
  };
  const clearRange = () => {
    if (!canEdit) return;
    const ch = {};
    const r = { ...rng, r2: Math.min(rng.r2, used.r), c2: Math.min(rng.c2, used.c) };
    eachInRange((rr, cc, k) => { if (cells[k]?.v != null) ch[k] = { ...cells[k], v: undefined }; }, r);
    applyCells(ch);
  };
  const clearFormatting = () => {
    const ch = {};
    eachInRange((rr, cc, k) => { if (cells[k]?.s) ch[k] = { v: cells[k].v }; }, { ...rng, r2: Math.min(rng.r2, used.r), c2: Math.min(rng.c2, used.c) });
    applyCells(ch);
  };

  /* ----------------------------------------------------------- rows / columns / sheets */
  const structure = (axis, at, count) => {
    if (!canEdit) return;
    const cur = wbRef.current;
    const sh = cur.sheets.find((s) => s.id === sheet.id);
    const move = (i) => { if (count > 0) return i >= at ? i + count : i; if (i >= at && i < at - count) return null; return i >= at - count ? i + count : i; };
    const nextSheets = cur.sheets.map((s) => {
      const own = s.id === sh.id;
      const nc = {};
      for (const [k, cell] of Object.entries(s.cells || {})) {
        let nk = k;
        if (own) {
          const p = parseKey(k);
          const ni = move(axis === 'r' ? p.r : p.c);
          if (ni == null) continue;
          nk = axis === 'r' ? key(ni, p.c) : key(p.r, ni);
        }
        const v = typeof cell.v === 'string' && cell.v.startsWith('=') ? adjustFormulaForStructure(cell.v, { ownSheet: s.name, sheetName: sh.name, axis, at, count }) : cell.v;
        nc[nk] = v === cell.v ? cell : { ...cell, v };
      }
      if (!own) return { ...s, cells: nc };
      const sizes = axis === 'r' ? s.rowH : s.colW;
      const ns = {};
      Object.entries(sizes || {}).forEach(([i, w]) => { const ni = move(Number(i)); if (ni != null) ns[ni] = w; });
      const merges2 = (s.merges || []).map((g) => {
        const st = axis === 'r' ? g.r : g.c; const n = move(st);
        return n == null ? null : axis === 'r' ? { ...g, r: n } : { ...g, c: n };
      }).filter(Boolean);
      return { ...s, cells: nc, [axis === 'r' ? 'rowH' : 'colW']: ns, merges: merges2 };
    });
    applyWorkbook({ ...cur, sheets: nextSheets });
  };
  const insertRows = (below) => { const n = rng.r2 - rng.r1 + 1; structure('r', below ? rng.r2 + 1 : rng.r1, Math.min(n, 500)); if (below) select({ r: rng.r2 + 1, c: sel.a.c }); };
  const insertCols = (right) => { const n = rng.c2 - rng.c1 + 1; structure('c', right ? rng.c2 + 1 : rng.c1, Math.min(n, 100)); if (right) select({ r: sel.a.r, c: rng.c2 + 1 }); };
  const deleteRows = () => structure('r', rng.r1, -(Math.min(rng.r2, used.r + 1) - rng.r1 + 1));
  const deleteCols = () => structure('c', rng.c1, -(Math.min(rng.c2, used.c + 1) - rng.c1 + 1));

  const addSheet = () => {
    const cur = wbRef.current;
    let n = cur.sheets.length + 1;
    while (cur.sheets.some((s) => s.name.toLowerCase() === `sheet${n}`)) n++;
    const s = { id: `s${Math.random().toString(36).slice(2, 8)}`, name: `Sheet${n}`, cells: {}, colW: {}, rowH: {} };
    applyWorkbook({ ...cur, sheets: [...cur.sheets, s], active: s.id });
    setActive(s.id);
  };
  const renameSheet = (sid, name) => {
    const cur = wbRef.current;
    const nm = name.trim().slice(0, 100);
    const old = cur.sheets.find((s) => s.id === sid);
    if (!nm || nm === old.name) return;
    if (cur.sheets.some((s) => s.id !== sid && s.name.toLowerCase() === nm.toLowerCase())) { toast.error('Another sheet already has that name'); return; }
    // keep formulas pointing at the renamed sheet
    const re = new RegExp(`(^|[^\\w'])(${old.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|'${old.name.replace(/'/g, "''").replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}')!`, 'g');
    const sheets = cur.sheets.map((s) => ({
      ...(s.id === sid ? { ...s, name: nm } : s),
      cells: Object.fromEntries(Object.entries(s.cells).map(([k, c]) => [k, typeof c.v === 'string' && c.v.startsWith('=') ? { ...c, v: c.v.replace(re, (m, p) => `${p}${sheetRef(nm)}!`) } : c])),
    }));
    applyWorkbook({ ...cur, sheets });
  };
  const duplicateSheet = (sid) => {
    const cur = wbRef.current;
    const s = cur.sheets.find((x) => x.id === sid);
    let name = `Copy of ${s.name}`; let n = 2;
    while (cur.sheets.some((x) => x.name.toLowerCase() === name.toLowerCase())) name = `Copy of ${s.name} ${n++}`;
    const copySheet = { ...JSON.parse(JSON.stringify(s)), id: `s${Math.random().toString(36).slice(2, 8)}`, name };
    const i = cur.sheets.indexOf(s);
    const sheets = [...cur.sheets.slice(0, i + 1), copySheet, ...cur.sheets.slice(i + 1)];
    applyWorkbook({ ...cur, sheets });
    setActive(copySheet.id);
  };
  const deleteSheet = (sid) => {
    const cur = wbRef.current;
    if (cur.sheets.length < 2) { toast.info('A spreadsheet needs at least one sheet'); return; }
    const s = cur.sheets.find((x) => x.id === sid);
    if (Object.keys(s.cells).length && !window.confirm(`Delete “${s.name}”? You can undo this with Ctrl+Z.`)) return;
    applyWorkbook({ ...cur, sheets: cur.sheets.filter((x) => x.id !== sid) });
  };
  const moveSheet = (sid, d) => {
    const cur = wbRef.current;
    const i = cur.sheets.findIndex((x) => x.id === sid); const j = i + d;
    if (j < 0 || j >= cur.sheets.length) return;
    const sheets = [...cur.sheets]; [sheets[i], sheets[j]] = [sheets[j], sheets[i]];
    applyWorkbook({ ...cur, sheets });
  };
  const setFrozen = (r, c) => applyWorkbook({ ...wbRef.current, sheets: wbRef.current.sheets.map((s) => (s.id === sheet.id ? { ...s, frozen: { r: r ?? s.frozen?.r ?? 0, c: c ?? s.frozen?.c ?? 0 } } : s)) });

  const mergeCells = () => {
    if (!canEdit) return;
    const cur = wbRef.current;
    const g = mergeAt.get(`${sel.a.r},${sel.a.c}`);
    let merges2;
    if (g && rng.r1 === g.r && rng.c1 === g.c && rng.r2 === g.r + g.rs - 1 && rng.c2 === g.c + g.cs - 1) merges2 = merges.filter((m) => m !== g);
    else {
      if (rng.r1 === rng.r2 && rng.c1 === rng.c2) return;
      if ((rng.r2 - rng.r1 + 1) * (rng.c2 - rng.c1 + 1) > 5000) { toast.info('Select a smaller range to merge'); return; }
      const others = []; eachInRange((r, c, k) => { if ((r !== rng.r1 || c !== rng.c1) && cells[k]?.v) others.push(k); });
      if (others.length && !window.confirm('Merging keeps only the top-left value. Continue?')) return;
      merges2 = [...merges.filter((m) => m.r + m.rs - 1 < rng.r1 || m.r > rng.r2 || m.c + m.cs - 1 < rng.c1 || m.c > rng.c2), { r: rng.r1, c: rng.c1, rs: rng.r2 - rng.r1 + 1, cs: rng.c2 - rng.c1 + 1 }];
      const nc = { ...cells }; others.forEach((k) => { delete nc[k]; });
      applyWorkbook({ ...cur, sheets: cur.sheets.map((s) => (s.id === sheet.id ? { ...s, cells: nc, merges: merges2 } : s)) });
      return;
    }
    applyWorkbook({ ...cur, sheets: cur.sheets.map((s) => (s.id === sheet.id ? { ...s, merges: merges2 } : s)) });
  };

  const sortRange = (desc, wholeSheet = false) => {
    if (!canEdit) return;
    const r = wholeSheet ? { r1: (sheet.frozen?.r || 0), r2: used.r, c1: 0, c2: used.c } : { ...rng, r2: Math.min(rng.r2, used.r), c2: Math.min(rng.c2, used.c) };
    if (r.r2 <= r.r1) return;
    const byC = sel.a.c;
    const rows = [];
    for (let rr = r.r1; rr <= r.r2; rr++) {
      const row = []; for (let cc = r.c1; cc <= r.c2; cc++) row.push(cells[key(rr, cc)] || null);
      rows.push({ rr, row, v: valueOf(rr, byC) });
    }
    rows.sort((x, y) => {
      const a = x.v; const b = y.v;
      if (a == null || a === '') return 1; if (b == null || b === '') return -1;
      const d = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
      return desc ? -d : d;
    });
    const ch = {};
    rows.forEach((x, i) => x.row.forEach((cell, j) => { const k = key(r.r1 + i, r.c1 + j); ch[k] = cell ? { ...cell, v: shiftFormula(cell.v, r.r1 + i - x.rr, 0) } : null; }));
    applyCells(ch);
  };

  const insertFunction = (name) => {
    if (!canEdit) return;
    // SUM etc. of the numbers above (or to the left) when one cell is selected
    if (rng.r1 === rng.r2 && rng.c1 === rng.c2) {
      let r = sel.a.r - 1; while (r >= 0 && typeof valueOf(r, sel.a.c) === 'number') r--;
      const ref = r < sel.a.r - 1 ? `${key(r + 1, sel.a.c)}:${key(sel.a.r - 1, sel.a.c)}` : '';
      setEdit({ r: sel.a.r, c: sel.a.c, value: `=${name}(${ref})`, caret: name.length + 2 + ref.length, origin: sel.a });
      return;
    }
    // range selected: put the result under it
    const below = { r: rng.r2 + 1, c: rng.c1 };
    applyCells({ [key(below.r, below.c)]: { ...(cells[key(below.r, below.c)] || {}), v: `=${name}(${rangeKey({ r: rng.r1, c: rng.c1 }, { r: rng.r2, c: rng.c2 })})` } });
    select(below);
  };

  const printSheet = () => {
    const w = window.open('', '_blank');
    if (!w) { toast.error('Allow pop-ups to print'); return; }
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    let rowsHtml = '';
    for (let r = 0; r <= used.r; r++) {
      let tr = '';
      for (let c = 0; c <= used.c; c++) {
        const cell = cells[key(r, c)]; const s = cell?.s || {};
        const v = valueOf(r, c);
        const st = `${s.b ? 'font-weight:bold;' : ''}${s.i ? 'font-style:italic;' : ''}${s.c ? `color:${s.c};` : ''}${s.bg ? `background:${s.bg};` : ''}text-align:${s.al || (typeof v === 'number' ? 'right' : 'left')};`;
        tr += `<td style="${st}">${cell ? esc(formatValue(v, s)) : ''}</td>`;
      }
      rowsHtml += `<tr>${tr}</tr>`;
    }
    w.document.write(`<!doctype html><title>${esc(file.title)}</title><style>body{font:11px Lato,Arial,sans-serif;margin:16px}table{border-collapse:collapse}td{border:1px solid #ccc;padding:2px 5px;white-space:nowrap}@page{margin:12mm}</style><h3>${esc(file.title)} — ${esc(sheet.name)}</h3><table>${rowsHtml}</table><script>onload=()=>{print();setTimeout(()=>close(),300)}<\/script>`);
    w.document.close();
  };

  const importInto = async (f) => {
    try {
      const content = await importSheetFile(f);
      const r = await createOfficeFile({ kind: 'sheet', title: f.name.replace(/\.[^.]+$/, ''), content });
      if (r?.error !== 'False') throw new Error(r?.message);
      navigate(`/Sheets/${r.data.id}`);
      window.location.reload();
    } catch (e) { toast.error(e.message || 'Could not open that file'); }
  };

  /* ----------------------------------------------------------- keyboard */
  const dataEdge = (r, c, dr, dc) => {
    const filled = (rr, cc) => cells[key(rr, cc)]?.v != null && cells[key(rr, cc)]?.v !== '';
    let rr = r; let cc = c;
    const maxR = Math.max(used.r, 0); const maxC = Math.max(used.c, 0);
    const inside = (a, b) => a >= 0 && b >= 0 && a <= (dr ? maxR + 1 : ROWS - 1) && b <= (dc ? maxC + 1 : COLS - 1);
    if (filled(rr, cc) && inside(rr + dr, cc + dc) && filled(rr + dr, cc + dc)) {
      while (inside(rr + dr, cc + dc) && filled(rr + dr, cc + dc)) { rr += dr; cc += dc; }
    } else {
      rr += dr; cc += dc;
      while (inside(rr, cc) && !filled(rr, cc)) { rr += dr; cc += dc; }
      if (!inside(rr, cc)) { rr = dr > 0 ? Math.min(maxR, ROWS - 1) : dr < 0 ? 0 : r; cc = dc > 0 ? Math.min(maxC, COLS - 1) : dc < 0 ? 0 : c; }
    }
    return { r: Math.max(0, Math.min(ROWS - 1, rr)), c: Math.max(0, Math.min(COLS - 1, cc)) };
  };

  const onKey = (e) => {
    if (edit) {
      // keys typed in the instant before the cell editor takes focus
      if (!edit.bar && e.key.length === 1 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); setEdit((x) => (x ? { ...x, value: x.value + e.key, caret: x.value.length + 1 } : x)); const el = editorRef.current; if (el) { el.focus(); requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length)); } }
      else if (!edit.bar && e.key === 'Enter') { e.preventDefault(); commitEdit('down'); }
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key;
    const moveBy = (dr, dc) => {
      e.preventDefault();
      const from = e.shiftKey ? sel.f : sel.a;
      let to;
      if (mod) to = dataEdge(from.r, from.c, dr, dc);
      else {
        const g = mergeAt.get(`${from.r},${from.c}`);
        const sr = dr > 0 && g ? g.r + g.rs - 1 : from.r; const sc = dc > 0 && g ? g.c + g.cs - 1 : from.c;
        to = { r: Math.max(0, Math.min(ROWS - 1, sr + dr)), c: Math.max(0, Math.min(COLS - 1, sc + dc)) };
      }
      if (e.shiftKey) { setSel((s) => ({ a: s.a, f: to })); scrollIntoView(to.r, to.c); } else select(to);
    };
    if (k === 'ArrowDown') return moveBy(1, 0);
    if (k === 'ArrowUp') return moveBy(-1, 0);
    if (k === 'ArrowRight') return moveBy(0, 1);
    if (k === 'ArrowLeft') return moveBy(0, -1);
    if (k === 'Tab') { e.preventDefault(); return select({ r: sel.a.r, c: Math.max(0, Math.min(COLS - 1, sel.a.c + (e.shiftKey ? -1 : 1))) }); }
    if (k === 'Enter') { e.preventDefault(); if (e.shiftKey) return select({ r: Math.max(0, sel.a.r - 1), c: sel.a.c }); return startEdit(); }
    if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); const n = Math.max(1, Math.floor(paneH / (DEF_H * zoom)) - 1); return select({ r: Math.max(0, Math.min(ROWS - 1, sel.a.r + (k === 'PageDown' ? n : -n))), c: sel.a.c }); }
    if (k === 'Home') { e.preventDefault(); return select({ r: mod ? 0 : sel.a.r, c: 0 }); }
    if (k === 'End' && mod) { e.preventDefault(); return select({ r: used.r, c: used.c }); }
    if (k === 'F2') { e.preventDefault(); return startEdit(); }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); return clearRange(); }
    if (k === 'Escape') { if (clip?.cut) clip = null; return undefined; }
    if (mod) {
      const lk = k.toLowerCase();
      if (lk === 'z') { e.preventDefault(); return doUndo(e.shiftKey); }
      if (lk === 'y') { e.preventDefault(); return doUndo(true); }
      if (lk === 'b') { e.preventDefault(); return toggleStyle('b'); }
      if (lk === 'i') { e.preventDefault(); return toggleStyle('i'); }
      if (lk === 'u') { e.preventDefault(); return toggleStyle('u'); }
      if (lk === '5' && e.shiftKey) { e.preventDefault(); return toggleStyle('st'); }
      if (lk === 'a') { e.preventDefault(); return setSel({ a: { r: 0, c: 0 }, f: { r: ROWS - 1, c: COLS - 1 } }); }
      if (lk === 'f' || lk === 'h') { e.preventDefault(); return setFindOpen(true); }
      if (lk === 'p') { e.preventDefault(); return printSheet(); }
      if (lk === 'k') { e.preventDefault(); return setLinkDlg({ url: styleOfActive.link || '' }); }
      if (k === '`') { e.preventDefault(); return setShowFormulas((v) => !v); }
      if (k === ';') { e.preventDefault(); const d = new Date(); return applyCells({ [key(sel.a.r, sel.a.c)]: { ...(cells[key(sel.a.r, sel.a.c)] || {}), v: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, s: { ...(styleOfActive || {}), fmt: 'date' } } }); }
      if (lk === 'd' && rng.r2 > rng.r1) { e.preventDefault(); const ch = {}; for (let c = rng.c1; c <= rng.c2; c++) { const src = cells[key(rng.r1, c)]; for (let r = rng.r1 + 1; r <= Math.min(rng.r2, used.r + 200); r++) ch[key(r, c)] = src ? { ...src, v: shiftFormula(src.v, r - rng.r1, 0) } : null; } return applyCells(ch); }
      if (lk === 'r' && rng.c2 > rng.c1) { e.preventDefault(); const ch = {}; for (let r = rng.r1; r <= Math.min(rng.r2, used.r + 200); r++) { const src = cells[key(r, rng.c1)]; for (let c = rng.c1 + 1; c <= rng.c2; c++) ch[key(r, c)] = src ? { ...src, v: shiftFormula(src.v, 0, c - rng.c1) } : null; } return applyCells(ch); }
      if (lk === 's') { e.preventDefault(); live.flush(); return undefined; }
      return undefined;
    }
    if (k.length === 1 && !e.altKey) { e.preventDefault(); startEdit(k); }
    return undefined;
  };

  useLayoutEffect(() => {
    if (!edit) return;
    const el = editorRef.current;
    if (el && document.activeElement !== el && !edit.bar) {
      el.focus();
      const p = edit.caret ?? el.value.length;
      el.setSelectionRange(p, p);
    }
  }, [edit?.r, edit?.c, edit?.bar]); // eslint-disable-line react-hooks/exhaustive-deps

  const onEditorKey = (e) => {
    const k = e.key;
    if (k === 'Enter' && !e.altKey && !e.shiftKey) { e.preventDefault(); commitEdit('down'); }
    else if (k === 'Enter' && (e.altKey || e.shiftKey)) {
      if (e.shiftKey && !e.altKey) { e.preventDefault(); commitEdit('up'); return; }
      e.preventDefault();
      const el = e.currentTarget; const p = el.selectionStart;
      setEdit((x) => ({ ...x, value: `${x.value.slice(0, p)}\n${x.value.slice(el.selectionEnd)}`, refInsert: null }));
      setTimeout(() => el.setSelectionRange(p + 1, p + 1), 0);
    } else if (k === 'Tab') { e.preventDefault(); commitEdit(e.shiftKey ? 'left' : 'right'); }
    else if (k === 'Escape') { e.preventDefault(); cancelEdit(); }
    else if (!edit.bar && !edit.value.startsWith('=') && (k === 'ArrowDown' || k === 'ArrowUp') && !edit.value.includes('\n')) { e.preventDefault(); commitEdit(k === 'ArrowDown' ? 'down' : 'up'); }
  };

  // Suggest function names while typing =SU…
  const fnSuggest = useMemo(() => {
    if (!edit?.value?.startsWith('=')) return [];
    const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(edit.value);
    if (!m || m[1].length < 1 || /\d/.test(m[1][0])) return [];
    const q = m[1].toUpperCase();
    if (/^[A-Z]{1,3}\d+$/.test(q)) return [];
    return FUNCTION_NAMES.filter((n) => n.startsWith(q) && n !== q).slice(0, 6);
  }, [edit?.value]);
  const takeSuggestion = (name) => setEdit((x) => ({ ...x, value: x.value.replace(/([A-Za-z][A-Za-z0-9.]*)$/, `${name}(`), refInsert: null }));

  /* ----------------------------------------------------------- render helpers */
  const xOf = (c, scrollsX) => colPos[c] - (scrollsX ? colPos[fc] + scroll.left : 0);
  const yOf = (r, scrollsY) => rowPos[r] - (scrollsY ? rowPos[fr] + scroll.top : 0);
  const visibleCols = (scrollsX) => {
    if (!scrollsX) return fc ? [0, fc - 1] : null;
    const start = findIndex(colPos, colPos[fc] + scroll.left);
    const end = findIndex(colPos, colPos[fc] + scroll.left + paneW);
    return [Math.max(fc, start), Math.min(COLS - 1, end + 1)];
  };
  const visibleRows = (scrollsY) => {
    if (!scrollsY) return fr ? [0, fr - 1] : null;
    const start = findIndex(rowPos, rowPos[fr] + scroll.top);
    const end = findIndex(rowPos, rowPos[fr] + scroll.top + paneH);
    return [Math.max(fr, start), Math.min(ROWS - 1, end + 1)];
  };

  const editingRefs = useMemo(() => {
    if (!edit?.value?.startsWith('=')) return [];
    const out = []; const re = /(?:^|[^A-Za-z0-9_!'])(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)(?![\w(])/gi; let m; let i = 0;
    const src = edit.value.replace(/"[^"]*"/g, (s) => ' '.repeat(s.length));
    while ((m = re.exec(src))) {
      const [a, b] = m[1].replace(/\$/g, '').toUpperCase().split(':');
      const pa = parseKey(a); const pb = b ? parseKey(b) : pa;
      if (pa && pb) out.push({ ...normRange(pa, pb), color: ['#2563c9', '#e11d48', '#12a150', '#7c3aed', '#e8912d', '#0891b2'][i++ % 6] });
    }
    return out;
  }, [edit?.value]);

  const remote = Object.values(live.cursors).filter((c) => c.sheet === sheet?.id && c.cell && Number(c.user_id) !== myId());

  const renderPane = (scrollsX, scrollsY) => {
    const cr = visibleCols(scrollsX); const rr = visibleRows(scrollsY);
    if (!cr || !rr) return null;
    const left = headW + (scrollsX ? frozenW : 0); const top = headH + (scrollsY ? frozenH : 0);
    const width = scrollsX ? paneW : frozenW; const height = scrollsY ? paneH : frozenH;
    const out = [];
    const fs = (s) => Math.round((s?.fs || 10) * 1.33 * zoom);
    for (let r = rr[0]; r <= rr[1]; r++) {
      let skipTo = -1;
      for (let c = cr[0]; c <= cr[1]; c++) {
        const g = mergeAt.get(`${r},${c}`);
        if (g && (g.r !== r || g.c !== c)) {
          // the merge's top-left cell may be off-screen: draw it from the first visible part
          if (!(r === rr[0] && g.r < r && c === Math.max(g.c, cr[0])) && !(c === cr[0] && g.c < c && r === Math.max(g.r, rr[0]))) continue;
        }
        if (c <= skipTo) continue;
        const k = g ? key(g.r, g.c) : key(r, c);
        const cell = cells[k];
        const s = cell?.s || {};
        const x = xOf(g ? g.c : c, scrollsX); const y = yOf(g ? g.r : r, scrollsY);
        let w = g ? colPos[g.c + g.cs] - colPos[g.c] : colPos[c + 1] - colPos[c];
        const h = g ? rowPos[g.r + g.rs] - rowPos[g.r] : rowPos[r + 1] - rowPos[r];
        const inSel = r >= rng.r1 && r <= rng.r2 && c >= rng.c1 && c <= rng.c2 && !(r === sel.a.r && c === sel.a.c);
        let text = '';
        let v = null;
        if (cell) { v = calc.value(sheet.id, k); text = showFormulas && typeof cell.v === 'string' && cell.v.startsWith('=') ? cell.v : formatValue(v, s); }
        const isNum = typeof v === 'number' && s.fmt !== 'text';
        const align = s.al || (isErr(v) || typeof v === 'boolean' ? 'center' : isNum && !showFormulas ? 'right' : 'left');
        // long text runs over empty neighbours (like Excel)
        let overflow = false;
        if (text && !s.wrap && !g && align === 'left') {
          const tw = measure(text, `${s.b ? 'bold ' : ''}${s.i ? 'italic ' : ''}${fs(s)}px ${s.ff || 'Lato'}`) + 8;
          if (tw > w) {
            let cc = c + 1; let ww = w;
            while (ww < tw && cc <= cr[1] && !cells[key(r, cc)]?.v && !mergeAt.get(`${r},${cc}`)) { ww += colPos[cc + 1] - colPos[cc]; cc++; }
            if (ww > w) { overflow = true; w = ww; skipTo = cc - 1; }
          }
        }
        const link = s.link || (isUrl(text) ? text : null);
        const bd = s.bd || {};
        out.push(
          <div key={`${r}:${c}`} data-r={g ? g.r : r} data-c={g ? g.c : c}
            className={cx('absolute overflow-hidden px-1 leading-tight select-none', grid && 'border-r border-b border-[#e2e3e3] dark:border-[#383a3e]')}
            style={{
              left: x, top: y, width: w, height: h, fontSize: fs(s),
              fontWeight: s.b ? 700 : undefined, fontStyle: s.i ? 'italic' : undefined,
              textDecoration: [s.u && 'underline', s.st && 'line-through', link && 'underline'].filter(Boolean).join(' ') || undefined,
              color: link ? '#2563c9' : isErr(v) ? '#c5221f' : s.c || undefined,
              background: inSel ? 'rgba(18,100,163,0.12)' : s.bg || (g || overflow ? 'var(--cell-bg)' : undefined),
              textAlign: align, fontFamily: s.ff || undefined, whiteSpace: s.wrap ? 'pre-wrap' : 'pre',
              display: 'flex', alignItems: s.va === 'top' ? 'flex-start' : s.va === 'middle' ? 'center' : 'flex-end',
              justifyContent: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start',
              paddingBottom: s.va === 'top' || s.va === 'middle' ? undefined : 2, zIndex: g || overflow ? 1 : undefined,
              borderTop: bd.t ? '1px solid #000' : undefined, borderLeft: bd.l ? '1px solid #000' : undefined,
              borderRightColor: bd.r ? '#000' : undefined, borderBottomColor: bd.b ? '#000' : undefined,
              ...(bd.r && !grid ? { borderRight: '1px solid #000' } : {}), ...(bd.b && !grid ? { borderBottom: '1px solid #000' } : {}),
            }}
            title={isErr(v) ? errorHelp(v.code) : undefined}>
            <span className={s.wrap ? 'w-full break-words' : 'min-w-0'} style={{ textAlign: align }}>{text}</span>
          </div>
        );
      }
    }

    // selection, references while typing, other people's cursors, fill preview
    const box = (r1, c1, r2, c2) => {
      const x1 = xOf(c1, scrollsX); const y1 = yOf(r1, scrollsY);
      return { left: x1, top: y1, width: colPos[Math.min(c2, COLS - 1) + 1] - colPos[c1], height: rowPos[Math.min(r2, ROWS - 1) + 1] - rowPos[r1] };
    };
    const ac = mergeAt.get(`${sel.a.r},${sel.a.c}`);
    const showRange = rng.r1 !== rng.r2 || rng.c1 !== rng.c2;
    const fillSrc = fill?.src;
    return (
      <div key={`${scrollsX}${scrollsY}`} className="absolute overflow-hidden" style={{ left, top, width, height }}
        onMouseDown={onCellDown} onMouseMove={onCellMove} onDoubleClick={(e) => { const p = cellFromEvent(e); if (p && !edit) { select(p, p, { scrollTo: false }); startEdit(); } }}
        onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY }); }}>
        {out}
        {showRange && <div className="absolute pointer-events-none border border-[#2563c9] z-[3]" style={box(rng.r1, rng.c1, rng.r2, rng.c2)} />}
        {!edit && (() => {
          const b = ac ? box(ac.r, ac.c, ac.r + ac.rs - 1, ac.c + ac.cs - 1) : box(sel.a.r, sel.a.c, sel.a.r, sel.a.c);
          return <div className="absolute pointer-events-none border-2 border-[#2563c9] z-[4]" style={{ ...b, left: b.left - 1, top: b.top - 1, width: b.width + 1, height: b.height + 1 }} />;
        })()}
        {!edit && canEdit && (() => {
          const b = box(rng.r1, rng.c1, Math.min(rng.r2, ROWS - 1), Math.min(rng.c2, COLS - 1));
          if (rng.r2 === ROWS - 1 || rng.c2 === COLS - 1) return null;
          return (
            <div className="absolute w-[7px] h-[7px] bg-[#2563c9] border border-white z-[5] cursor-crosshair" style={{ left: b.left + b.width - 4, top: b.top + b.height - 4 }}
              onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); drag.current = { mode: 'fill' }; setFill({ src: { ...rng }, to: null }); }} title="Drag to fill" />
          );
        })()}
        {fill?.to && (() => {
          const t = fill.to; const v = (t.r > fillSrc.r2 || t.r < fillSrc.r1) && !(Math.abs(t.c - fillSrc.c2) > Math.abs(t.r - fillSrc.r2) && (t.c > fillSrc.c2 || t.c < fillSrc.c1));
          const r1 = v ? Math.min(fillSrc.r1, t.r) : fillSrc.r1; const r2 = v ? Math.max(fillSrc.r2, t.r) : fillSrc.r2;
          const c1 = v ? fillSrc.c1 : Math.min(fillSrc.c1, t.c); const c2 = v ? fillSrc.c2 : Math.max(fillSrc.c2, t.c);
          return <div className="absolute pointer-events-none border-2 border-dashed border-[#2563c9] z-[5]" style={box(r1, c1, r2, c2)} />;
        })()}
        {clip?.cut && clip.sheetId === sheet.id && <div className="absolute pointer-events-none border-2 border-dashed border-[#2563c9] z-[5] animate-pulse" style={box(clip.rect.r1, clip.rect.c1, clip.rect.r2, clip.rect.c2)} />}
        {editingRefs.map((x, i) => <div key={`ref${i}`} className="absolute pointer-events-none border-2 border-dashed z-[5]" style={{ ...box(x.r1, x.c1, x.r2, x.c2), borderColor: x.color, background: `${x.color}14` }} />)}
        {remote.map((c) => {
          const p = parseKey(c.cell); if (!p) return null;
          const col = presenceColor(c.user_id);
          const b = box(p.r, p.c, p.r, p.c);
          return (
            <div key={`rc${c.user_id}`} className="absolute pointer-events-none z-[4] border-2" style={{ ...b, borderColor: col }}>
              <span className="absolute -top-[17px] -left-[2px] px-1 text-[10px] leading-[15px] text-white whitespace-nowrap rounded-t" style={{ background: col }}>{c.name}</span>
            </div>
          );
        })}
        {edit && edit.r >= (scrollsY ? fr : 0) && edit.r < (scrollsY ? ROWS : fr) && edit.c >= (scrollsX ? fc : 0) && edit.c < (scrollsX ? COLS : fc) && (() => {
          const b = box(edit.r, edit.c, edit.r, edit.c);
          const s = cells[key(edit.r, edit.c)]?.s || {};
          const tw = Math.min(width - b.left - 4, Math.max(b.width, measure(edit.value.split('\n').reduce((a, l) => (l.length > a.length ? l : a), ''), `${Math.round((s.fs || 10) * 1.33 * zoom)}px Lato`) + 24));
          const lines = Math.max(1, edit.value.split('\n').length);
          return (
            <div className="absolute z-[6]" style={{ left: b.left - 1, top: b.top - 1 }}>
              <textarea ref={editorRef} value={edit.value} spellCheck={!String(edit.value).startsWith('=')} aria-label={`Edit ${key(edit.r, edit.c)}`}
                onChange={(e) => setEdit((x) => ({ ...x, value: e.target.value, refInsert: null, bar: false }))}
                onKeyDown={onEditorKey} onBlur={(e) => { if (!e.relatedTarget?.closest?.('[data-keep-edit]') && !drag.current) commitEdit(); }}
                className="block resize-none outline-none border-2 border-[#2563c9] bg-white dark:bg-[#16151c] px-1 shadow-lg text-slate-900 dark:text-white"
                style={{ width: tw + 2, height: Math.max(b.height + 2, lines * Math.round(16 * zoom) + 8), fontSize: Math.round((s.fs || 10) * 1.33 * zoom), fontWeight: s.b ? 700 : undefined, fontStyle: s.i ? 'italic' : undefined, lineHeight: 1.25 }} />
              {fnSuggest.length > 0 && (
                <ul data-keep-edit className="absolute left-0 top-full mt-1 z-10 min-w-[180px] rounded-md bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700 py-1 text-[13px]">
                  {fnSuggest.map((n) => (
                    <li key={n}><button type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); takeSuggestion(n); setTimeout(() => editorRef.current?.focus(), 0); }} className="w-full text-left px-3 py-1 hover:bg-[#2563c9] hover:text-white font-mono cursor-pointer">{n}</button></li>
                  ))}
                </ul>
              )}
            </div>
          );
        })()}
      </div>
    );
  };

  const renderColHeads = (scrollsX) => {
    const cr = visibleCols(scrollsX);
    if (!cr) return null;
    const out = [];
    for (let c = cr[0]; c <= cr[1]; c++) {
      const on = c >= rng.c1 && c <= rng.c2;
      const whole = on && rng.r1 === 0 && rng.r2 === ROWS - 1;
      out.push(
        <div key={c} className={cx('absolute top-0 flex items-center justify-center text-[11px] border-r border-b border-[#c4c7c5] dark:border-[#4a4d52] select-none cursor-default',
          whole ? 'bg-[#2563c9] text-white' : on ? 'bg-[#d3e3fd] dark:bg-[#1d3a5c] text-[#0b57d0] dark:text-white font-bold' : 'bg-[#f8f9fa] dark:bg-[#1e1c26] text-slate-600 dark:text-slate-400')}
          style={{ left: xOf(c, scrollsX), width: colPos[c + 1] - colPos[c], height: headH }}
          onMouseDown={(e) => headerDown(e, 'c', c)} onContextMenu={(e) => { e.preventDefault(); if (!on) headerDown(e, 'c', c); setCtxMenu({ x: e.clientX, y: e.clientY, col: true }); }}>
          {colName(c)}
          <span className="absolute right-[-3px] top-0 w-[6px] h-full cursor-col-resize z-10" onMouseDown={(e) => startResize(e, 'c', c)} onDoubleClick={() => autoFit(c)} />
        </div>
      );
    }
    return <div key={`ch${scrollsX}`} className="absolute top-0 overflow-hidden" style={{ left: headW + (scrollsX ? frozenW : 0), width: scrollsX ? paneW : frozenW, height: headH }}>{out}</div>;
  };
  const renderRowHeads = (scrollsY) => {
    const rr = visibleRows(scrollsY);
    if (!rr) return null;
    const out = [];
    for (let r = rr[0]; r <= rr[1]; r++) {
      const on = r >= rng.r1 && r <= rng.r2;
      const whole = on && rng.c1 === 0 && rng.c2 === COLS - 1;
      out.push(
        <div key={r} className={cx('absolute left-0 flex items-center justify-center text-[11px] border-r border-b border-[#c4c7c5] dark:border-[#4a4d52] select-none cursor-default',
          whole ? 'bg-[#2563c9] text-white' : on ? 'bg-[#d3e3fd] dark:bg-[#1d3a5c] text-[#0b57d0] dark:text-white font-bold' : 'bg-[#f8f9fa] dark:bg-[#1e1c26] text-slate-600 dark:text-slate-400')}
          style={{ top: yOf(r, scrollsY), height: rowPos[r + 1] - rowPos[r], width: headW }}
          onMouseDown={(e) => headerDown(e, 'r', r)} onContextMenu={(e) => { e.preventDefault(); if (!on) headerDown(e, 'r', r); setCtxMenu({ x: e.clientX, y: e.clientY, row: true }); }}>
          {r + 1}
          <span className="absolute bottom-[-3px] left-0 h-[6px] w-full cursor-row-resize z-10" onMouseDown={(e) => startResize(e, 'r', r)} />
        </div>
      );
    }
    return <div key={`rh${scrollsY}`} className="absolute left-0 overflow-hidden" style={{ top: headH + (scrollsY ? frozenH : 0), height: scrollsY ? paneH : frozenH, width: headW }}>{out}</div>;
  };

  /* ----------------------------------------------------------- status bar */
  const stats = useMemo(() => {
    if (!calc || !sheet || (rng.r1 === rng.r2 && rng.c1 === rng.c2)) return null;
    let sum = 0; let count = 0; let nums = 0; let n = 0;
    const r2 = Math.min(rng.r2, used.r); const c2 = Math.min(rng.c2, used.c);
    for (let r = rng.r1; r <= r2; r++) for (let c = rng.c1; c <= c2; c++) {
      if (n++ > 200000) break;
      const v = calc.value(sheet.id, key(r, c));
      if (v != null && v !== '') count++;
      if (typeof v === 'number') { sum += v; nums++; }
    }
    return { sum, count, nums, avg: nums ? sum / nums : 0 };
  }, [calc, sheet, rng.r1, rng.r2, rng.c1, rng.c2, used.r, used.c]);

  /* ----------------------------------------------------------- menus */
  const fmtTo = (f) => { const [fmt, cur] = f.split(':'); setStyle({ fmt: fmt === 'general' ? undefined : fmt, cur: cur || undefined, pattern: undefined }); };
  const decimals = (d) => {
    const v = valueOf(sel.a.r, sel.a.c);
    const curDec = styleOfActive.dec ?? (typeof v === 'number' ? ((String(v).split('.')[1] || '').length || (['currency', 'number', 'percent', 'accounting'].includes(styleOfActive.fmt) ? 2 : 0)) : 0);
    setStyle({ dec: Math.max(0, Math.min(10, curDec + d)) });
  };
  const borders = (kind) => {
    const ch = {};
    eachInRange((r, c, k) => {
      const cell = cells[k] || {};
      let bd = { ...(cell.s?.bd || {}) };
      if (kind === 'none') bd = {};
      if (kind === 'all') bd = { t: 1, r: 1, b: 1, l: 1 };
      if (kind === 'outer') { if (r === rng.r1) bd.t = 1; if (r === rng.r2) bd.b = 1; if (c === rng.c1) bd.l = 1; if (c === rng.c2) bd.r = 1; }
      if (kind === 'bottom' && r === rng.r2) bd.b = 1;
      if (kind === 'top' && r === rng.r1) bd.t = 1;
      ch[k] = { ...cell, s: { ...(cell.s || {}), bd: Object.keys(bd).length ? bd : undefined } };
    }, { ...rng, r2: Math.min(rng.r2, rng.r1 + 2000), c2: Math.min(rng.c2, rng.c1 + 200) });
    applyCells(ch);
  };

  const K = kindInfo('sheet');
  const menus = (
    <>
      <MenuBarButton label="File" items={[
        { label: 'New spreadsheet', icon: Plus, onClick: async () => { const r = await api('createOfficeFile', { kind: 'sheet' }); if (r?.data?.id) { navigate(`/Sheets/${r.data.id}`); window.location.reload(); } } },
        { label: 'Open…', icon: FileSpreadsheet, onClick: () => navigate('/Sheets') },
        { label: 'Import a file (.xlsx, .csv)…', icon: Download, onClick: () => importRef.current?.click() },
        { label: 'Make a copy', icon: Copy, onClick: async () => { const r = await copyOfficeFile(id); if (r?.data?.id) { toast.success('Copy made'); navigate(`/Sheets/${r.data.id}`); window.location.reload(); } } },
        { divider: true },
        { label: 'Share', icon: Share2, onClick: () => setShare(true) },
        { header: 'Download' },
        { label: 'Microsoft Excel (.xlsx)', icon: Download, onClick: () => exportXlsx(wbRef.current, file.title).catch((e) => toast.error(e.message)) },
        { label: 'Comma-separated values (.csv, this sheet)', icon: Download, onClick: () => exportCsv(wbRef.current, sheet.id, file.title) },
        { label: 'PDF / Print', icon: Printer, shortcut: '⌘P', onClick: printSheet },
        { divider: true },
        { label: file?.role === 'owner' ? 'Move to trash' : 'Remove from my files', icon: Trash2, danger: true, onClick: async () => { if (!window.confirm('Move this spreadsheet to the trash?')) return; await api('trashOfficeFile', { id, trashed: true }); navigate('/Sheets'); } },
      ]} />
      <MenuBarButton label="Edit" items={[
        { label: 'Undo', icon: Undo2, shortcut: '⌘Z', disabled: !undo.current.length, onClick: () => doUndo() },
        { label: 'Redo', icon: Redo2, shortcut: '⌘Y', disabled: !redo.current.length, onClick: () => doUndo(true) },
        { divider: true },
        { label: 'Cut', icon: Scissors, shortcut: '⌘X', onClick: () => copy(null, true) },
        { label: 'Copy', icon: Copy, shortcut: '⌘C', onClick: () => copy(null) },
        { label: 'Paste', icon: ClipboardPaste, shortcut: '⌘V', disabled: !canEdit, onClick: () => pasteFromMenu() },
        { label: 'Paste values only', icon: ClipboardPaste, disabled: !canEdit || !clip, onClick: () => pasteFromMenu(true) },
        { divider: true },
        { label: 'Find and replace', icon: Search, shortcut: '⌘H', onClick: () => setFindOpen(true) },
        { label: 'Delete values', icon: Eraser, shortcut: 'Del', disabled: !canEdit, onClick: clearRange },
        { label: `Delete row${rng.r2 > rng.r1 ? 's' : ''} ${rng.r1 + 1}${rng.r2 > rng.r1 ? `–${Math.min(rng.r2, used.r + 1) + 1}` : ''}`, icon: Trash2, disabled: !canEdit, onClick: deleteRows },
        { label: `Delete column${rng.c2 > rng.c1 ? 's' : ''} ${colName(rng.c1)}${rng.c2 > rng.c1 ? `–${colName(Math.min(rng.c2, used.c + 1))}` : ''}`, icon: Trash2, disabled: !canEdit, onClick: deleteCols },
      ]} />
      <MenuBarButton label="View" items={[
        { header: 'Freeze' },
        { label: 'No rows', checked: !fr, onClick: () => setFrozen(0, null) },
        { label: '1 row', checked: fr === 1, onClick: () => setFrozen(1, null) },
        { label: '2 rows', checked: fr === 2, onClick: () => setFrozen(2, null) },
        { label: `Up to row ${sel.a.r + 1}`, onClick: () => setFrozen(sel.a.r + 1, null) },
        { label: 'No columns', checked: !fc, onClick: () => setFrozen(null, 0) },
        { label: '1 column', checked: fc === 1, onClick: () => setFrozen(null, 1) },
        { label: `Up to column ${colName(sel.a.c)}`, onClick: () => setFrozen(null, sel.a.c + 1) },
        { divider: true },
        { label: 'Gridlines', checked: grid, onClick: () => setGrid((g) => !g) },
        { label: 'Formulas', checked: showFormulas, shortcut: '⌘`', onClick: () => setShowFormulas((v) => !v) },
        { divider: true },
        ...[0.5, 0.75, 0.9, 1, 1.25, 1.5, 2].map((z) => ({ label: `Zoom ${Math.round(z * 100)}%`, checked: zoom === z, onClick: () => setZoom(z) })),
      ]} />
      <MenuBarButton label="Insert" items={[
        { label: `${rng.r2 > rng.r1 ? `${rng.r2 - rng.r1 + 1} rows` : 'Row'} above`, icon: Plus, disabled: !canEdit, onClick: () => insertRows(false) },
        { label: `${rng.r2 > rng.r1 ? `${rng.r2 - rng.r1 + 1} rows` : 'Row'} below`, icon: Plus, disabled: !canEdit, onClick: () => insertRows(true) },
        { label: `${rng.c2 > rng.c1 ? `${rng.c2 - rng.c1 + 1} columns` : 'Column'} left`, icon: Plus, disabled: !canEdit, onClick: () => insertCols(false) },
        { label: `${rng.c2 > rng.c1 ? `${rng.c2 - rng.c1 + 1} columns` : 'Column'} right`, icon: Plus, disabled: !canEdit, onClick: () => insertCols(true) },
        { divider: true },
        { label: 'Sheet', icon: Plus, disabled: !canEdit, onClick: addSheet },
        { label: 'Link', icon: Link2, shortcut: '⌘K', disabled: !canEdit, onClick: () => setLinkDlg({ url: styleOfActive.link || '' }) },
        { divider: true },
        ...['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN'].map((f) => ({ label: f, icon: Sigma, disabled: !canEdit, onClick: () => insertFunction(f) })),
        { label: 'Today’s date', shortcut: '⌘;', disabled: !canEdit, onClick: () => { const d = new Date(); applyCells({ [key(sel.a.r, sel.a.c)]: { ...(cells[key(sel.a.r, sel.a.c)] || {}), v: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, s: { ...styleOfActive, fmt: 'date' } } }); } },
      ]} />
      <MenuBarButton label="Format" items={[
        { header: 'Number' },
        ...NUM_FORMATS.map(([f, l]) => ({ label: l, checked: (styleOfActive.fmt || 'general') === f.split(':')[0] && (!f.includes(':') || styleOfActive.cur === f.split(':')[1]), disabled: !canEdit, onClick: () => fmtTo(f) })),
        { divider: true },
        { label: 'Bold', icon: Bold, shortcut: '⌘B', disabled: !canEdit, onClick: () => toggleStyle('b') },
        { label: 'Italic', icon: Italic, shortcut: '⌘I', disabled: !canEdit, onClick: () => toggleStyle('i') },
        { label: 'Underline', icon: Underline, shortcut: '⌘U', disabled: !canEdit, onClick: () => toggleStyle('u') },
        { label: 'Strikethrough', icon: Strikethrough, disabled: !canEdit, onClick: () => toggleStyle('st') },
        { label: 'Wrap text', icon: WrapText, checked: !!styleOfActive.wrap, disabled: !canEdit, onClick: () => toggleStyle('wrap') },
        { label: 'Merge cells', icon: Merge, disabled: !canEdit, onClick: mergeCells },
        { divider: true },
        { label: 'Clear formatting', icon: Eraser, disabled: !canEdit, onClick: clearFormatting },
      ]} />
      <MenuBarButton label="Data" items={[
        { label: `Sort sheet by column ${colName(sel.a.c)} (A → Z)`, icon: ArrowUpAZ, disabled: !canEdit, onClick: () => sortRange(false, true) },
        { label: `Sort sheet by column ${colName(sel.a.c)} (Z → A)`, icon: ArrowDownZA, disabled: !canEdit, onClick: () => sortRange(true, true) },
        { label: 'Sort selected range (A → Z)', icon: ArrowUpAZ, disabled: !canEdit || rng.r2 === rng.r1, onClick: () => sortRange(false) },
        { label: 'Sort selected range (Z → A)', icon: ArrowDownZA, disabled: !canEdit || rng.r2 === rng.r1, onClick: () => sortRange(true) },
        { divider: true },
        { label: 'Trim whitespace', disabled: !canEdit, onClick: () => { const ch = {}; eachInRange((r, c, k) => { const v = cells[k]?.v; if (typeof v === 'string' && !v.startsWith('=') && v.trim().replace(/\s+/g, ' ') !== v) ch[k] = { ...cells[k], v: v.trim().replace(/\s+/g, ' ') }; }, { ...rng, r2: Math.min(rng.r2, used.r), c2: Math.min(rng.c2, used.c) }); applyCells(ch); toast.success(`${Object.keys(ch).length} cells trimmed`); } },
        { label: 'Remove duplicate rows', disabled: !canEdit, onClick: () => {
          const r = { ...rng, r2: Math.min(rng.r2, used.r), c2: Math.min(rng.c2, used.c) };
          const seen = new Set(); const keep = [];
          for (let rr = r.r1; rr <= r.r2; rr++) { const sig = range(r.c1, r.c2).map((c) => String(valueOf(rr, c) ?? '')).join('\u0001'); if (!seen.has(sig)) { seen.add(sig); keep.push(rr); } }
          const ch = {};
          keep.forEach((src, i) => range(r.c1, r.c2).forEach((c) => { ch[key(r.r1 + i, c)] = cells[key(src, c)] ? { ...cells[key(src, c)], v: shiftFormula(cells[key(src, c)].v, r.r1 + i - src, 0) } : null; }));
          for (let rr = r.r1 + keep.length; rr <= r.r2; rr++) range(r.c1, r.c2).forEach((c) => { ch[key(rr, c)] = null; });
          applyCells(ch); toast.success(`${r.r2 - r.r1 + 1 - keep.length} duplicate rows removed`);
        } },
      ]} />
    </>
  );

  /* ----------------------------------------------------------- render */
  if (live.error) return <FileError message={live.error} />;
  if (!wb || !sheet) return <p className="flex-1 flex items-center justify-center gap-2 text-slate-500"><Loader2 className="animate-spin" size={18} /> Opening spreadsheet…</p>;

  const activeRaw = edit ? edit.value : String(cells[activeKey]?.v ?? '');
  const tb = (active2) => cx(iconBtn, 'w-7 h-7', active2 && 'bg-[#d3e3fd] dark:bg-[#1d3a5c] text-[#0b57d0] dark:text-white');
  const Sep = () => <span className="w-px h-5 bg-slate-300 dark:bg-slate-600 mx-1 shrink-0" />;
  const fmtLabel = NUM_FORMATS.find(([f]) => f.split(':')[0] === (styleOfActive.fmt || 'general'))?.[1] || 'Automatic';

  return (
    <div className="h-full min-h-0 flex flex-col bg-white dark:bg-[#16151c]" style={{ '--cell-bg': document.documentElement.classList.contains('dark') ? '#16151c' : '#ffffff' }}>
      <TitleBar kind="sheet" live={live} menus={menus} onShare={() => setShare(true)} />
      <input ref={importRef} type="file" accept={K.accept} className="hidden" onChange={(e) => e.target.files?.[0] && importInto(e.target.files[0])} />

      {/* Toolbar */}
      <div className="mx-2 sm:mx-3 mb-1.5 px-2 py-1 rounded-full bg-[#f0f4f9] dark:bg-[#1e1c26] flex items-center gap-0.5 overflow-x-auto no-scrollbar" role="toolbar" aria-label="Formatting">
        <button type="button" className={tb()} onClick={() => doUndo()} disabled={!undo.current.length} aria-label="Undo" title="Undo (⌘Z)"><Undo2 size={16} /></button>
        <button type="button" className={tb()} onClick={() => doUndo(true)} disabled={!redo.current.length} aria-label="Redo" title="Redo (⌘Y)"><Redo2 size={16} /></button>
        <button type="button" className={tb()} onClick={printSheet} aria-label="Print" title="Print (⌘P)"><Printer size={16} /></button>
        <select value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" className="h-7 px-1 rounded bg-transparent text-[13px] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
          {[0.5, 0.75, 0.9, 1, 1.25, 1.5, 2].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
        </select>
        <Sep />
        <button type="button" className={tb(styleOfActive.fmt === 'currency')} onClick={() => fmtTo(styleOfActive.fmt === 'currency' ? 'general' : 'currency')} disabled={!canEdit} aria-label="Format as currency" title="Format as currency"><DollarSign size={16} /></button>
        <button type="button" className={tb(styleOfActive.fmt === 'percent')} onClick={() => fmtTo(styleOfActive.fmt === 'percent' ? 'general' : 'percent')} disabled={!canEdit} aria-label="Format as percent" title="Format as percent"><Percent size={16} /></button>
        <button type="button" className={cx(tb(), 'w-auto px-1.5 text-[12px] font-bold')} onClick={() => decimals(-1)} disabled={!canEdit} aria-label="Decrease decimal places" title="Decrease decimal places">.0←</button>
        <button type="button" className={cx(tb(), 'w-auto px-1.5 text-[12px] font-bold')} onClick={() => decimals(1)} disabled={!canEdit} aria-label="Increase decimal places" title="Increase decimal places">.00→</button>
        <span className="relative">
          <button type="button" className={cx(tb(), 'w-auto px-1.5 text-[13px] gap-0.5')} onClick={() => setPop(pop === 'fmt' ? null : 'fmt')} disabled={!canEdit} aria-label={`Number format: ${fmtLabel}`} title="More formats">123 <ChevronDown size={12} /></button>
          {pop === 'fmt' && <Menu onClose={() => setPop(null)} className="left-0 top-8" items={NUM_FORMATS.map(([f, l, ex]) => ({ label: `${l}${ex ? `   ${ex}` : ''}`, checked: (styleOfActive.fmt || 'general') === f.split(':')[0], onClick: () => fmtTo(f) }))} />}
        </span>
        <Sep />
        <select value={styleOfActive.ff || 'Lato'} onChange={(e) => setStyle({ ff: e.target.value === 'Lato' ? undefined : e.target.value })} disabled={!canEdit} aria-label="Font"
          className="h-7 w-[104px] px-1 rounded bg-transparent text-[13px] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
          {FONTS.map((f) => <option key={f} value={f}>{f === 'Lato' ? 'Default (Lato)' : f}</option>)}
        </select>
        <Sep />
        <button type="button" className={tb()} onClick={() => setStyle({ fs: Math.max(6, (styleOfActive.fs || 10) - 1) })} disabled={!canEdit} aria-label="Decrease font size">−</button>
        <select value={styleOfActive.fs || 10} onChange={(e) => setStyle({ fs: Number(e.target.value) === 10 ? undefined : Number(e.target.value) })} disabled={!canEdit} aria-label="Font size"
          className="h-7 w-12 px-1 rounded border border-slate-300 dark:border-slate-600 bg-transparent text-[13px] text-center cursor-pointer">
          {[...new Set([...SIZES, styleOfActive.fs || 10])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="button" className={tb()} onClick={() => setStyle({ fs: Math.min(72, (styleOfActive.fs || 10) + 1) })} disabled={!canEdit} aria-label="Increase font size">+</button>
        <Sep />
        <button type="button" className={tb(styleOfActive.b)} onClick={() => toggleStyle('b')} disabled={!canEdit} aria-label="Bold" aria-pressed={!!styleOfActive.b} title="Bold (⌘B)"><Bold size={16} /></button>
        <button type="button" className={tb(styleOfActive.i)} onClick={() => toggleStyle('i')} disabled={!canEdit} aria-label="Italic" aria-pressed={!!styleOfActive.i} title="Italic (⌘I)"><Italic size={16} /></button>
        <button type="button" className={tb(styleOfActive.st)} onClick={() => toggleStyle('st')} disabled={!canEdit} aria-label="Strikethrough" aria-pressed={!!styleOfActive.st} title="Strikethrough"><Strikethrough size={16} /></button>
        <ColorButton icon={Baseline} label="Text color" value={styleOfActive.c} open={pop === 'c'} setOpen={(o) => setPop(o ? 'c' : null)} disabled={!canEdit} onPick={(c) => setStyle({ c })} />
        <Sep />
        <ColorButton icon={PaintBucket} label="Fill color" value={styleOfActive.bg} open={pop === 'bg'} setOpen={(o) => setPop(o ? 'bg' : null)} disabled={!canEdit} onPick={(c) => setStyle({ bg: c })} />
        <span className="relative">
          <button type="button" className={tb()} onClick={() => setPop(pop === 'bd' ? null : 'bd')} disabled={!canEdit} aria-label="Borders" title="Borders"><Grid3x3 size={16} /></button>
          {pop === 'bd' && <Menu onClose={() => setPop(null)} className="left-0 top-8" items={[['all', 'All borders'], ['outer', 'Outer border'], ['top', 'Top border'], ['bottom', 'Bottom border'], ['none', 'No borders']].map(([k, l]) => ({ label: l, onClick: () => borders(k) }))} />}
        </span>
        <button type="button" className={tb(mergeAt.has(`${sel.a.r},${sel.a.c}`))} onClick={mergeCells} disabled={!canEdit} aria-label="Merge cells" title="Merge cells"><Merge size={16} /></button>
        <Sep />
        <button type="button" className={tb(styleOfActive.al === 'left')} onClick={() => setStyle({ al: styleOfActive.al === 'left' ? undefined : 'left' })} disabled={!canEdit} aria-label="Align left"><AlignLeft size={16} /></button>
        <button type="button" className={tb(styleOfActive.al === 'center')} onClick={() => setStyle({ al: styleOfActive.al === 'center' ? undefined : 'center' })} disabled={!canEdit} aria-label="Align center"><AlignCenter size={16} /></button>
        <button type="button" className={tb(styleOfActive.al === 'right')} onClick={() => setStyle({ al: styleOfActive.al === 'right' ? undefined : 'right' })} disabled={!canEdit} aria-label="Align right"><AlignRight size={16} /></button>
        <button type="button" className={tb(styleOfActive.va === 'top')} onClick={() => setStyle({ va: styleOfActive.va === 'top' ? undefined : 'top' })} disabled={!canEdit} aria-label="Align top"><AlignVerticalJustifyStart size={16} /></button>
        <button type="button" className={tb(styleOfActive.va === 'middle')} onClick={() => setStyle({ va: styleOfActive.va === 'middle' ? undefined : 'middle' })} disabled={!canEdit} aria-label="Align middle"><AlignVerticalJustifyCenter size={16} /></button>
        <button type="button" className={tb(!styleOfActive.va || styleOfActive.va === 'bottom')} onClick={() => setStyle({ va: undefined })} disabled={!canEdit} aria-label="Align bottom"><AlignVerticalJustifyEnd size={16} /></button>
        <button type="button" className={tb(styleOfActive.wrap)} onClick={() => toggleStyle('wrap')} disabled={!canEdit} aria-label="Wrap text" aria-pressed={!!styleOfActive.wrap} title="Wrap text"><WrapText size={16} /></button>
        <Sep />
        <button type="button" className={tb()} onClick={() => setLinkDlg({ url: styleOfActive.link || '' })} disabled={!canEdit} aria-label="Insert link" title="Insert link (⌘K)"><Link2 size={16} /></button>
        <span className="relative">
          <button type="button" className={tb()} onClick={() => setPop(pop === 'fn' ? null : 'fn')} disabled={!canEdit} aria-label="Functions" title="Functions"><Sigma size={16} /></button>
          {pop === 'fn' && <Menu onClose={() => setPop(null)} className="right-0 top-8" items={['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN', 'IF', 'VLOOKUP', 'XLOOKUP', 'SUMIF', 'COUNTIF', 'CONCAT', 'TODAY'].map((f) => ({ label: f, onClick: () => insertFunction(f) }))} />}
        </span>
        <button type="button" className={tb()} onClick={() => sortRange(false, rng.r1 === rng.r2)} disabled={!canEdit} aria-label="Sort A to Z" title="Sort A → Z"><ArrowUpAZ size={16} /></button>
        <button type="button" className={tb(fr > 0)} onClick={() => setFrozen(fr ? 0 : 1, null)} disabled={!canEdit} aria-label={fr ? 'Unfreeze rows' : 'Freeze top row'} title={fr ? 'Unfreeze rows' : 'Freeze top row'}><Snowflake size={16} /></button>
      </div>

      {/* Formula bar */}
      <div className="flex items-stretch border-y border-slate-200 dark:border-slate-700 h-8 text-[13px]">
        <NameBox value={rng.r1 === rng.r2 && rng.c1 === rng.c2 ? activeKey : rangeKey({ r: rng.r1, c: rng.c1 }, { r: rng.r2, c: rng.c2 })}
          onGo={(t) => { const [a, b] = t.toUpperCase().replace(/\$/g, '').split(':'); const pa = parseKey(a); const pb = b ? parseKey(b) : pa; if (pa && pb) { select(pa, pb); focusGrid(); } else toast.error('Type a cell like B12 or a range like A1:C5'); }} />
        <span className="w-8 flex items-center justify-center text-slate-400 border-r border-slate-200 dark:border-slate-700"><FunctionSquare size={16} aria-hidden="true" /></span>
        <input value={activeRaw} disabled={!canEdit} aria-label="Cell contents" spellCheck={!String(activeRaw ?? '').startsWith('=')}
          onFocus={() => { if (!edit && canEdit) setEdit({ r: sel.a.r, c: sel.a.c, value: String(cells[activeKey]?.v ?? ''), bar: true, origin: sel.a }); }}
          onChange={(e) => setEdit((x) => ({ ...(x || { r: sel.a.r, c: sel.a.c, origin: sel.a }), value: e.target.value, bar: true, refInsert: null }))}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitEdit('down'); } else if (e.key === 'Escape') cancelEdit(); else if (e.key === 'Tab') { e.preventDefault(); commitEdit('right'); } }}
          onBlur={(e) => { if (edit?.bar && !drag.current && !e.relatedTarget?.closest?.('[data-keep-edit]')) commitEdit(); }}
          className="flex-1 min-w-0 px-2 bg-transparent outline-none font-mono text-slate-900 dark:text-slate-100 disabled:opacity-80" />
      </div>

      {/* Grid */}
      <div onKeyDown={onKey} onCopy={(e) => !edit && copy(e)} onCut={(e) => { if (!edit && canEdit) copy(e, true); }} onPaste={onPaste}
        className="relative flex-1 min-h-0 outline-none" role="grid" aria-rowcount={ROWS} aria-colcount={COLS}>
        {/* Focus stays in this hidden box so typing works from any keyboard (phones, input methods, dictation) */}
        <textarea ref={focusRef} aria-label={`${sheet.name}, cell ${activeKey}${cells[activeKey]?.v ? `: ${displayOf(sel.a.r, sel.a.c)}` : ', empty'}`}
          autoCapitalize="off" autoCorrect="off" spellCheck={false} rows={1}
          onInput={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v && !edit) startEdit(v); }}
          className="absolute left-0 top-0 w-px h-px opacity-0 resize-none overflow-hidden pointer-events-none" style={{ zIndex: -1 }} />
        <div ref={scrollRef} onScroll={onScroll} className="absolute inset-0 overflow-auto sheet-scroll">
          <div className="sticky top-0 left-0 overflow-hidden text-slate-900 dark:text-slate-100" style={{ width: view.w, height: view.h }}>
            {renderPane(false, false)}
            {renderPane(true, false)}
            {renderPane(false, true)}
            {renderPane(true, true)}
            {renderColHeads(false)}
            {renderColHeads(true)}
            {renderRowHeads(false)}
            {renderRowHeads(true)}
            <button type="button" aria-label="Select all" onClick={() => setSel({ a: { r: 0, c: 0 }, f: { r: ROWS - 1, c: COLS - 1 } })}
              className="absolute left-0 top-0 bg-[#f8f9fa] dark:bg-[#1e1c26] border-r border-b border-[#c4c7c5] dark:border-[#4a4d52] cursor-pointer" style={{ width: headW, height: headH }} />
            {fr > 0 && <div className="absolute left-0 right-0 h-[3px] bg-[#c4c7c5] dark:bg-[#4a4d52] pointer-events-none z-[7]" style={{ top: headH + frozenH - 2 }} />}
            {fc > 0 && <div className="absolute top-0 bottom-0 w-[3px] bg-[#c4c7c5] dark:bg-[#4a4d52] pointer-events-none z-[7]" style={{ left: headW + frozenW - 2 }} />}
          </div>
          <div style={{ width: totalW, height: Math.max(0, totalH - view.h) }} />
        </div>
      </div>

      {/* Sheet tabs + status */}
      <div className="h-10 shrink-0 flex items-center gap-1 px-2 border-t border-slate-200 dark:border-slate-700 bg-[#f8f9fa] dark:bg-[#1f2226]">
        <button type="button" className={iconBtn} onClick={addSheet} disabled={!canEdit} aria-label="Add sheet" title="Add sheet"><Plus size={18} /></button>
        <span className="relative">
          <button type="button" className={iconBtn} onClick={() => setTabMenu(tabMenu === 'all' ? null : 'all')} aria-label="All sheets" title="All sheets"><MenuIcon size={16} /></button>
          {tabMenu === 'all' && <Menu onClose={() => setTabMenu(null)} className="left-0 bottom-9" items={wb.sheets.map((s) => ({ label: s.name, checked: s.id === sheet.id, onClick: () => setActive(s.id) }))} />}
        </span>
        <div className="flex-1 min-w-0 flex items-end gap-0.5 overflow-x-auto h-full" role="tablist" aria-label="Sheets">
          {wb.sheets.map((s) => (
            <span key={s.id} className="relative shrink-0">
              {renamingTab === s.id ? (
                <input autoFocus defaultValue={s.name} aria-label="Sheet name"
                  onBlur={(e) => { renameSheet(s.id, e.target.value); setRenamingTab(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenamingTab(null); }}
                  className="h-8 w-32 px-2 mb-0.5 rounded border-2 border-[#2563c9] bg-white dark:bg-[#16151c] text-[13px] outline-none" />
              ) : (
                <button type="button" role="tab" aria-selected={s.id === sheet.id}
                  onClick={() => { if (edit) commitEdit(); setActive(s.id); setSel({ a: { r: 0, c: 0 }, f: { r: 0, c: 0 } }); }}
                  onDoubleClick={() => canEdit && setRenamingTab(s.id)}
                  onContextMenu={(e) => { e.preventDefault(); setTabMenu(s.id); }}
                  className={cx('h-8 px-3 rounded-t-md text-[13px] inline-flex items-center gap-1 cursor-pointer',
                    s.id === sheet.id ? 'bg-white dark:bg-[#16151c] text-[#0b57d0] dark:text-[#0891b2] font-bold shadow-[0_-1px_0_#e2e3e3_inset]' : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5')}>
                  {s.name}
                  <ChevronDown size={12} onClick={(e) => { e.stopPropagation(); setTabMenu(tabMenu === s.id ? null : s.id); }} aria-label={`${s.name} options`} />
                </button>
              )}
              {tabMenu === s.id && <Menu onClose={() => setTabMenu(null)} className="left-0 bottom-9" items={[
                { label: 'Rename', icon: Pencil, disabled: !canEdit, onClick: () => setRenamingTab(s.id) },
                { label: 'Duplicate', icon: Copy, disabled: !canEdit, onClick: () => duplicateSheet(s.id) },
                { label: 'Move left', icon: ArrowLeft, disabled: !canEdit || wb.sheets[0].id === s.id, onClick: () => moveSheet(s.id, -1) },
                { label: 'Move right', icon: ArrowRight, disabled: !canEdit || wb.sheets[wb.sheets.length - 1].id === s.id, onClick: () => moveSheet(s.id, 1) },
                { divider: true },
                { label: 'Delete', icon: Trash2, danger: true, disabled: !canEdit || wb.sheets.length < 2, onClick: () => deleteSheet(s.id) },
              ]} />}
            </span>
          ))}
        </div>
        <span className="sm:hidden"><SaveState state={live.state} /></span>
        {stats && (
          <span className="hidden md:inline-flex items-center gap-3 px-2 text-[12px] text-slate-600 dark:text-slate-400 whitespace-nowrap" aria-live="polite">
            {stats.nums > 0 && <span>Sum: <b>{formatValue(stats.sum, { ...styleOfActive, fmt: styleOfActive.fmt === 'text' ? undefined : styleOfActive.fmt })}</b></span>}
            {stats.nums > 0 && <span>Average: <b>{formatValue(stats.avg, { ...styleOfActive, fmt: styleOfActive.fmt === 'text' ? undefined : styleOfActive.fmt })}</b></span>}
            <span>Count: <b>{stats.count}</b></span>
          </span>
        )}
      </div>

      {ctxMenu && (
        <div className="fixed z-[950]" style={{ left: Math.min(ctxMenu.x, window.innerWidth - 240), top: Math.min(ctxMenu.y, window.innerHeight - 440) }}>
          <Menu onClose={() => setCtxMenu(null)} className="left-0 top-0" items={[
            { label: 'Cut', icon: Scissors, shortcut: '⌘X', disabled: !canEdit, onClick: () => copy(null, true) },
            { label: 'Copy', icon: Copy, shortcut: '⌘C', onClick: () => copy(null) },
            { label: 'Paste', icon: ClipboardPaste, shortcut: '⌘V', disabled: !canEdit, onClick: () => pasteFromMenu() },
            { label: 'Paste values only', disabled: !canEdit || !clip, onClick: () => pasteFromMenu(true) },
            { divider: true },
            !ctxMenu.col && { label: 'Insert row above', icon: Plus, disabled: !canEdit, onClick: () => insertRows(false) },
            !ctxMenu.col && { label: 'Insert row below', icon: Plus, disabled: !canEdit, onClick: () => insertRows(true) },
            !ctxMenu.row && { label: 'Insert column left', icon: Plus, disabled: !canEdit, onClick: () => insertCols(false) },
            !ctxMenu.row && { label: 'Insert column right', icon: Plus, disabled: !canEdit, onClick: () => insertCols(true) },
            !ctxMenu.col && { label: 'Delete row', icon: Trash2, disabled: !canEdit, onClick: deleteRows },
            !ctxMenu.row && { label: 'Delete column', icon: Trash2, disabled: !canEdit, onClick: deleteCols },
            ctxMenu.col && { label: 'Fit to data', disabled: !canEdit, onClick: () => autoFit(sel.a.c) },
            { label: 'Clear contents', icon: Eraser, disabled: !canEdit, onClick: clearRange },
            { divider: true },
            { label: 'Sort range A → Z', icon: ArrowUpAZ, disabled: !canEdit, onClick: () => sortRange(false, rng.r1 === rng.r2) },
            { label: 'Sort range Z → A', icon: ArrowDownZA, disabled: !canEdit, onClick: () => sortRange(true, rng.r1 === rng.r2) },
            { label: 'Insert link', icon: Link2, disabled: !canEdit, onClick: () => setLinkDlg({ url: styleOfActive.link || '' }) },
          ]} />
        </div>
      )}

      {findOpen && <FindReplace cells={cells} calc={calc} sheet={sheet} canEdit={canEdit} onClose={() => { setFindOpen(false); focusGrid(); }}
        onSelect={(p) => select(p)} onReplace={(ch) => applyCells(ch)} toast={toast} />}
      {share && <ShareDialog file={file} onClose={() => setShare(false)} />}
      {linkDlg && (
        <Modal title="Link" onClose={() => setLinkDlg(null)} footer={<>
          {styleOfActive.link && <Btn onClick={() => { setStyle({ link: undefined }); setLinkDlg(null); }}>Remove link</Btn>}
          <Btn primary onClick={() => {
            let u = linkDlg.url.trim(); if (u && !/^(https?:|mailto:)/i.test(u)) u = `https://${u}`;
            const k = key(sel.a.r, sel.a.c); const cell = cells[k] || {};
            applyCells({ [k]: { ...cell, v: cell.v ?? (linkDlg.text || u), s: { ...(cell.s || {}), link: u || undefined } } });
            setLinkDlg(null); focusGrid();
          }}>Apply</Btn></>}>
          {!cells[key(sel.a.r, sel.a.c)]?.v && <input placeholder="Text" value={linkDlg.text || ''} onChange={(e) => setLinkDlg({ ...linkDlg, text: e.target.value })} className="w-full h-10 px-3 mb-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]" />}
          <input autoFocus placeholder="Paste a link (https://…)" value={linkDlg.url} onChange={(e) => setLinkDlg({ ...linkDlg, url: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c]" />
        </Modal>
      )}
    </div>
  );
}

const errorHelp = (code) => ({
  '#DIV/0!': 'Dividing by zero', '#VALUE!': 'A value has the wrong type (for example text where a number is needed)', '#REF!': 'The formula points at a cell that no longer exists',
  '#NAME?': 'Unknown function or name', '#N/A': 'Value not found', '#NUM!': 'The number is not valid here', '#CIRC!': 'The formula refers to itself', '#ERROR!': 'The formula could not be read',
}[code] || code);

function NameBox({ value, onGo }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input value={v} onChange={(e) => setV(e.target.value)} aria-label="Cell or range" spellCheck={false}
      onKeyDown={(e) => { if (e.key === 'Enter') onGo(v.trim()); if (e.key === 'Escape') setV(value); }}
      onBlur={() => setV(value)}
      className="w-24 px-2 border-r border-slate-200 dark:border-slate-700 bg-transparent outline-none text-[13px] font-mono focus:bg-white dark:focus:bg-[#16151c]" />
  );
}

function ColorButton({ icon: I, label, value, onPick, open, setOpen, disabled }) {
  return (
    <span className="relative">
      <button type="button" onClick={() => setOpen(!open)} disabled={disabled} aria-label={label} title={label}
        className={cx(iconBtn, 'w-7 h-7 flex-col gap-0')}>
        <I size={15} />
        <span className="w-4 h-[3px] -mt-0.5 rounded" style={{ background: value || (I === Baseline ? '#000' : 'transparent'), border: value ? 'none' : '1px solid #ccc' }} />
      </button>
      {open && <ColorPalette value={value} onPick={(c) => { onPick(c); setOpen(false); }} onClose={() => setOpen(false)} />}
    </span>
  );
}

export function ColorPalette({ value, onPick, onClose, className = 'left-0 top-8' }) {
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    setTimeout(() => document.addEventListener('mousedown', down), 0);
    return () => document.removeEventListener('mousedown', down);
  }, [onClose]);
  return (
    <Floating ref={ref} className={cx('absolute z-[900] p-2 rounded-lg bg-white dark:bg-[#1e1c26] shadow-xl border border-slate-200 dark:border-slate-700 w-[196px]', className)}>
      <button type="button" onClick={() => onPick(undefined)} className="w-full mb-1.5 h-7 text-[13px] rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer text-left px-2">Reset</button>
      <div className="grid grid-cols-6 gap-1">
        {COLORS.map((c) => (
          <button key={c} type="button" onClick={() => onPick(c)} aria-label={c} title={c}
            className={cx('w-7 h-7 rounded-full border cursor-pointer', value === c ? 'ring-2 ring-[#2563c9] ring-offset-1' : 'border-slate-300 dark:border-slate-600')} style={{ background: c }} />
        ))}
      </div>
      <label className="mt-2 flex items-center gap-2 text-[13px] cursor-pointer">
        <input type="color" value={value || '#000000'} onChange={(e) => onPick(e.target.value)} className="w-7 h-7 cursor-pointer" /> Custom…
      </label>
    </Floating>
  );
}

function FindReplace({ cells, calc, sheet, canEdit, onClose, onSelect, onReplace, toast }) {
  const [q, setQ] = useState('');
  const [rep, setRep] = useState('');
  const [mc, setMc] = useState(false);
  const [whole, setWhole] = useState(false);
  const [inFormulas, setInFormulas] = useState(false);
  const [pos, setPos] = useState(-1);
  const matches = useMemo(() => {
    if (!q) return [];
    const norm = (s) => (mc ? s : s.toLowerCase());
    const needle = norm(q);
    return Object.entries(cells).filter(([k, c]) => {
      const text = inFormulas ? String(c.v ?? '') : formatValue(calc.value(sheet.id, k), c.s || {});
      const t = norm(text);
      return whole ? t === needle : t.includes(needle);
    }).map(([k]) => parseKey(k)).sort((a, b) => a.r - b.r || a.c - b.c);
  }, [q, mc, whole, inFormulas, cells, calc, sheet.id]);
  const go = (d) => { if (!matches.length) return; const n = (pos + d + matches.length) % matches.length; setPos(n); onSelect(matches[n]); };
  const replaceIn = (k) => {
    const c = cells[k]; const v = String(c.v ?? '');
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), mc ? 'g' : 'gi');
    return { ...c, v: whole ? rep : v.replace(re, rep) };
  };
  return (
    <div className="fixed right-4 top-36 z-[950] w-[340px] rounded-xl bg-white dark:bg-[#1e1c26] shadow-2xl border border-slate-200 dark:border-slate-700 p-4" role="dialog" aria-label="Find and replace">
      <div className="flex items-center mb-2"><h2 className="flex-1 font-black text-[16px]">Find and replace</h2><button type="button" className={iconBtn} onClick={onClose} aria-label="Close"><X size={16} /></button></div>
      <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setPos(-1); }} onKeyDown={(e) => { if (e.key === 'Enter') go(e.shiftKey ? -1 : 1); if (e.key === 'Escape') onClose(); }} placeholder="Find"
        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] mb-2" />
      {canEdit && <input value={rep} onChange={(e) => setRep(e.target.value)} placeholder="Replace with" className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#16151c] text-[14px] mb-2" />}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] mb-2">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={mc} onChange={(e) => setMc(e.target.checked)} /> Match case</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} /> Entire cell</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={inFormulas} onChange={(e) => setInFormulas(e.target.checked)} /> Search in formulas</label>
      </div>
      <p className="text-[12px] text-slate-500 mb-2" aria-live="polite">{q ? (matches.length ? `${pos >= 0 ? pos + 1 : 0} of ${matches.length}` : 'No matches') : ' '}</p>
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => go(-1)} disabled={!matches.length}>Previous</Btn>
        <Btn onClick={() => go(1)} disabled={!matches.length}>Next</Btn>
        {canEdit && <Btn disabled={pos < 0 || !matches.length} onClick={() => { const p = matches[pos]; if (p) onReplace({ [key(p.r, p.c)]: replaceIn(key(p.r, p.c)) }); }}>Replace</Btn>}
        {canEdit && <Btn primary disabled={!matches.length} onClick={() => { const ch = {}; matches.forEach((p) => { const k = key(p.r, p.c); ch[k] = replaceIn(k); }); onReplace(ch); toast.success(`Replaced in ${matches.length} cells`); }}>Replace all</Btn>}
      </div>
    </div>
  );
}

export function FileError({ message }) {
  const navigate = useNavigate();
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
      <p className="text-[18px] font-black">This file can’t be opened</p>
      <p className="text-slate-500 mt-1 max-w-md">{message}</p>
      <div className="mt-4 flex gap-2"><Btn onClick={() => navigate(-1)}>Go back</Btn></div>
    </div>
  );
}

export { colIndex };
