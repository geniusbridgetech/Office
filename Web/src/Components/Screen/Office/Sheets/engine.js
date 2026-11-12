/**
 * Spreadsheet engine: cell addresses, a formula parser/evaluator, number formats and
 * reference shifting for copy/paste, fill and inserting/deleting rows and columns.
 *
 * Cells are stored as { v: "what the person typed", s: { style } }. A value starting with "=" is a formula.
 */

/* ------------------------------------------------------------ addresses */
export const colName = (c) => { let s = ''; c += 1; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
export const colIndex = (name) => { let n = 0; for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
export const key = (r, c) => `${colName(c)}${r + 1}`;
export const parseKey = (k) => { const m = /^([A-Z]+)(\d+)$/.exec(k); return m ? { r: parseInt(m[2], 10) - 1, c: colIndex(m[1]) } : null; };
export const rangeKey = (a, b) => { const r1 = Math.min(a.r, b.r); const r2 = Math.max(a.r, b.r); const c1 = Math.min(a.c, b.c); const c2 = Math.max(a.c, b.c); return r1 === r2 && c1 === c2 ? key(r1, c1) : `${key(r1, c1)}:${key(r2, c2)}`; };
export const normRange = (a, b) => ({ r1: Math.min(a.r, b.r), r2: Math.max(a.r, b.r), c1: Math.min(a.c, b.c), c2: Math.max(a.c, b.c) });

/* ------------------------------------------------------------ errors & values */
class FErr { constructor(code) { this.code = code; } toString() { return this.code; } }
export const isErr = (v) => v instanceof FErr;
const E = { DIV0: new FErr('#DIV/0!'), VALUE: new FErr('#VALUE!'), REF: new FErr('#REF!'), NAME: new FErr('#NAME?'), NA: new FErr('#N/A'), NUM: new FErr('#NUM!'), CIRC: new FErr('#CIRC!'), ERROR: new FErr('#ERROR!') };
export const ERRORS = E;

// Dates are serial numbers: days since 1899-12-30 (same as Excel / Sheets)
const EPOCH = Date.UTC(1899, 11, 30);
export const dateToSerial = (d) => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 86400000 + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400;
export const serialToDate = (n) => { const ms = EPOCH + Math.round(n * 86400000); const u = new Date(ms); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds()); };

/** Turns what someone typed into a value: number, boolean, date serial (with a suggested format) or text. */
export const parseInput = (raw) => {
  const s = String(raw ?? '').trim();
  if (s === '') return { value: null };
  if (/^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?([eE][-+]?\d+)?$/.test(s) && /\d/.test(s)) return { value: Number(s.replace(/,/g, '')) };
  let m = /^([-+]?)[$₹€£]\s?([\d,]+(\.\d+)?)$/.exec(s);
  if (m) return { value: Number(m[1] + m[2].replace(/,/g, '')), fmt: 'currency', cur: s.match(/[$₹€£]/)[0] };
  m = /^([-+]?[\d,]*\.?\d+)\s?%$/.exec(s);
  if (m) return { value: Number(m[1].replace(/,/g, '')) / 100, fmt: 'percent' };
  if (/^true$/i.test(s)) return { value: true };
  if (/^false$/i.test(s)) return { value: false };
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s) || null;
  if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3]); if (!Number.isNaN(d.getTime()) && d.getMonth() === +m[2] - 1) return { value: dateToSerial(d), fmt: 'date' }; }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) { const d = new Date(+m[3], +m[1] - 1, +m[2]); if (!Number.isNaN(d.getTime()) && d.getMonth() === +m[1] - 1) return { value: dateToSerial(d), fmt: 'date' }; }
  m = /^(\d{1,2}):(\d{2})(:(\d{2}))?\s?(am|pm)?$/i.exec(s);
  if (m) { let h = +m[1]; if (m[5]) h = (h % 12) + (/pm/i.test(m[5]) ? 12 : 0); if (h < 24 && +m[2] < 60) return { value: (h * 3600 + +m[2] * 60 + +(m[4] || 0)) / 86400, fmt: 'time' }; }
  return { value: s.startsWith("'") ? s.slice(1) : String(raw) };
};

/* ------------------------------------------------------------ tokenizer */
const TOKEN = /\s*(?:("(?:[^"]|"")*")|('(?:[^']|'')+'!\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?|[A-Za-z_][\w.]*!\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)|(\$?[A-Za-z]{1,3}\$?\d+:\$?[A-Za-z]{1,3}\$?\d+|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?[A-Za-z]{1,3}\$?\d+)(?![\w(.])|(\d+(?:\.\d+)?(?:[eE][-+]?\d+)?|\.\d+)|([A-Za-z_][\w.]*)|(<>|<=|>=|[-+*/^&=<>(),:%;{}]))/y;

const tokenize = (src) => {
  const out = [];
  TOKEN.lastIndex = 0;
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(src);
    if (!m) throw E.ERROR;
    pos = TOKEN.lastIndex;
    if (m[1]) out.push({ t: 'str', v: m[1].slice(1, -1).replace(/""/g, '"') });
    else if (m[2]) out.push({ t: 'ref', v: m[2] });
    else if (m[3]) out.push({ t: 'ref', v: m[3] });
    else if (m[4]) out.push({ t: 'num', v: Number(m[4]) });
    else if (m[5]) out.push({ t: 'name', v: m[5] });
    else out.push({ t: 'op', v: m[6] === ';' ? ',' : m[6] });
  }
  return out;
};

/* ------------------------------------------------------------ parser (Pratt) */
const BIN = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };

export const parseFormula = (src) => {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const next = () => toks[i++];
  const expect = (v) => { const t = next(); if (!t || t.v !== v) throw E.ERROR; };

  const primary = () => {
    const t = next();
    if (!t) throw E.ERROR;
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'str') return { k: 'str', v: t.v };
    if (t.t === 'ref') return { k: 'ref', v: t.v };
    if (t.t === 'op' && t.v === '(') { const e = expr(0); expect(')'); return e; }
    if (t.t === 'op' && (t.v === '-' || t.v === '+')) return { k: 'neg', sign: t.v, e: expr(5) };
    if (t.t === 'op' && t.v === '{') {
      // array constant {1,2;3,4} (rows split by ; which the tokenizer turned into ,) — kept as one row
      const items = [];
      while (peek() && peek().v !== '}') { items.push(expr(0)); if (peek()?.v === ',') next(); }
      expect('}');
      return { k: 'arr', items };
    }
    if (t.t === 'name') {
      const up = t.v.toUpperCase();
      if (peek()?.v === '(') {
        next();
        const args = [];
        if (peek()?.v !== ')') {
          for (;;) {
            if (peek()?.v === ',') { args.push({ k: 'blank' }); next(); continue; }
            args.push(expr(0));
            if (peek()?.v === ',') { next(); if (peek()?.v === ')') args.push({ k: 'blank' }); continue; }
            break;
          }
        }
        expect(')');
        return { k: 'fn', name: up, args };
      }
      if (up === 'TRUE') return { k: 'bool', v: true };
      if (up === 'FALSE') return { k: 'bool', v: false };
      return { k: 'name', v: up };
    }
    throw E.ERROR;
  };

  const expr = (minP) => {
    let left = primary();
    for (;;) {
      const t = peek();
      if (!t || t.t !== 'op') break;
      if (t.v === '%') { next(); left = { k: 'pct', e: left }; continue; }
      const p = BIN[t.v];
      if (!p || p <= minP) break;
      next();
      const right = expr(p);
      left = { k: 'bin', op: t.v, a: left, b: right };
    }
    return left;
  };

  const ast = expr(0);
  if (i < toks.length) throw E.ERROR;
  return ast;
};

/* ------------------------------------------------------------ evaluation helpers */
const isRange = (v) => v && v.range === true;
const flat = (v) => (isRange(v) ? v.rows.flat() : Array.isArray(v) ? v.flat(Infinity) : [v]);
const toNum = (v) => {
  if (isErr(v)) throw v;
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const p = parseInput(v).value;
  if (typeof p === 'number') return p;
  throw E.VALUE;
};
const toStr = (v) => { if (isErr(v)) throw v; if (v == null) return ''; if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; if (typeof v === 'number') return fmtGeneral(v); return String(v); };
const toBool = (v) => { if (isErr(v)) throw v; if (typeof v === 'boolean') return v; if (typeof v === 'number') return v !== 0; if (v == null || v === '') return false; if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; throw E.VALUE; };
const scalar = (v) => (isRange(v) ? (v.rows[0]?.[0] ?? null) : v);
const nums = (args) => args.flatMap((a) => (isRange(a) ? flat(a).filter((x) => typeof x === 'number') : flat(a).map(toNum)));
const fmtGeneral = (n) => { if (!Number.isFinite(n)) return String(n); if (Number.isInteger(n)) return String(n); const s = String(+n.toPrecision(12)); return s; };

const cmp = (a, b) => {
  if (typeof a === 'string' && typeof b === 'string') { const x = a.toLowerCase(); const y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
  const an = a == null || a === '' ? 0 : a; const bn = b == null || b === '' ? 0 : b;
  if (typeof an === typeof bn) return an < bn ? -1 : an > bn ? 1 : 0;
  const rank = (x) => (typeof x === 'number' ? 0 : typeof x === 'string' ? 1 : 2);
  return rank(an) - rank(bn);
};

/** COUNTIF-style criteria: ">5", "<>x", "a*", 10 */
const criteria = (c) => {
  if (typeof c === 'number' || typeof c === 'boolean') return (v) => v === c || (typeof v === 'string' && parseInput(v).value === c);
  const s = toStr(c);
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(s);
  const op = m[1] || '='; const rhsRaw = m[2];
  const rhsN = parseInput(rhsRaw).value;
  const numeric = typeof rhsN === 'number' && rhsRaw !== '';
  const wild = /[*?]/.test(rhsRaw) ? new RegExp(`^${rhsRaw.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i') : null;
  return (v) => {
    if (numeric && (typeof v === 'number')) {
      const d = v - rhsN;
      return op === '=' ? d === 0 : op === '<>' ? d !== 0 : op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0;
    }
    const vs = v == null ? '' : String(typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v);
    if (op === '=') return wild ? wild.test(vs) : vs.toLowerCase() === rhsRaw.toLowerCase();
    if (op === '<>') return wild ? !wild.test(vs) : vs.toLowerCase() !== rhsRaw.toLowerCase();
    if (numeric) return false;
    const c2 = cmp(vs, rhsRaw);
    return op === '<' ? c2 < 0 : op === '>' ? c2 > 0 : op === '<=' ? c2 <= 0 : c2 >= 0;
  };
};

const round = (n, d) => { const f = 10 ** d; return Math.round((n + (n >= 0 ? 1e-12 : -1e-12)) * f) / f; };

const lookupExact = (arr, v) => arr.findIndex((x) => (typeof v === 'string' && typeof x === 'string' ? x.toLowerCase() === v.toLowerCase() : x === v || (x != null && v != null && String(x) === String(v))));
const lookupApprox = (arr, v) => { let best = -1; for (let i = 0; i < arr.length; i++) { if (arr[i] == null || arr[i] === '') continue; if (cmp(arr[i], v) <= 0) best = i; else break; } return best; };

/* ------------------------------------------------------------ functions */
const FN = {
  SUM: (a) => nums(a).reduce((s, x) => s + x, 0),
  AVERAGE: (a) => { const n = nums(a); if (!n.length) throw E.DIV0; return n.reduce((s, x) => s + x, 0) / n.length; },
  MIN: (a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
  MAX: (a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
  COUNT: (a) => a.flatMap(flat).filter((x) => typeof x === 'number').length,
  COUNTA: (a) => a.flatMap(flat).filter((x) => x != null && x !== '').length,
  COUNTBLANK: (a) => a.flatMap(flat).filter((x) => x == null || x === '').length,
  PRODUCT: (a) => nums(a).reduce((s, x) => s * x, 1),
  MEDIAN: (a) => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw E.NUM; const m = Math.floor(n.length / 2); return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; },
  MODE: (a) => { const n = nums(a); const c = new Map(); let best = null; let bc = 1; n.forEach((x) => { const k = (c.get(x) || 0) + 1; c.set(x, k); if (k > bc) { bc = k; best = x; } }); if (best == null) throw E.NA; return best; },
  STDEV: (a) => { const n = nums(a); if (n.length < 2) throw E.DIV0; const m = n.reduce((s, x) => s + x, 0) / n.length; return Math.sqrt(n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - 1)); },
  STDEVP: (a) => { const n = nums(a); if (!n.length) throw E.DIV0; const m = n.reduce((s, x) => s + x, 0) / n.length; return Math.sqrt(n.reduce((s, x) => s + (x - m) ** 2, 0) / n.length); },
  VAR: (a) => FN.STDEV(a) ** 2,
  LARGE: ([r, k]) => { const n = nums([r]).sort((x, y) => y - x); const i = toNum(k) - 1; if (i < 0 || i >= n.length) throw E.NUM; return n[i]; },
  SMALL: ([r, k]) => { const n = nums([r]).sort((x, y) => x - y); const i = toNum(k) - 1; if (i < 0 || i >= n.length) throw E.NUM; return n[i]; },
  RANK: ([v, r, order]) => { const x = toNum(v); const n = nums([r]); const asc = order != null && toNum(order) !== 0; const s = [...n].sort((p, q) => (asc ? p - q : q - p)); const i = s.indexOf(x); if (i < 0) throw E.NA; return i + 1; },
  ROUND: ([n, d]) => round(toNum(n), d == null ? 0 : toNum(d)),
  ROUNDUP: ([n, d]) => { const f = 10 ** (d == null ? 0 : toNum(d)); const x = toNum(n); return (x >= 0 ? Math.ceil(x * f - 1e-9) : Math.floor(x * f + 1e-9)) / f; },
  ROUNDDOWN: ([n, d]) => { const f = 10 ** (d == null ? 0 : toNum(d)); return Math.trunc(toNum(n) * f + (toNum(n) >= 0 ? 1e-9 : -1e-9)) / f; },
  INT: ([n]) => Math.floor(toNum(n)),
  TRUNC: ([n, d]) => FN.ROUNDDOWN([n, d]),
  CEILING: ([n, s]) => { const st = s == null ? 1 : toNum(s); return st ? Math.ceil(toNum(n) / st) * st : 0; },
  FLOOR: ([n, s]) => { const st = s == null ? 1 : toNum(s); return st ? Math.floor(toNum(n) / st) * st : 0; },
  ABS: ([n]) => Math.abs(toNum(n)),
  SQRT: ([n]) => { const x = toNum(n); if (x < 0) throw E.NUM; return Math.sqrt(x); },
  POWER: ([a, b]) => toNum(a) ** toNum(b),
  EXP: ([n]) => Math.exp(toNum(n)),
  LN: ([n]) => { const x = toNum(n); if (x <= 0) throw E.NUM; return Math.log(x); },
  LOG10: ([n]) => { const x = toNum(n); if (x <= 0) throw E.NUM; return Math.log10(x); },
  LOG: ([n, b]) => { const x = toNum(n); if (x <= 0) throw E.NUM; return Math.log(x) / Math.log(b == null ? 10 : toNum(b)); },
  MOD: ([a, b]) => { const d = toNum(b); if (d === 0) throw E.DIV0; const x = toNum(a); return x - d * Math.floor(x / d); },
  PI: () => Math.PI,
  RAND: () => Math.random(),
  RANDBETWEEN: ([a, b]) => { const lo = Math.ceil(toNum(a)); const hi = Math.floor(toNum(b)); return lo + Math.floor(Math.random() * (hi - lo + 1)); },
  SIGN: ([n]) => Math.sign(toNum(n)),
  SUMPRODUCT: (a) => { const arrs = a.map((x) => flat(x)); const len = arrs[0]?.length || 0; let s = 0; for (let i = 0; i < len; i++) s += arrs.reduce((p, arr) => p * (typeof arr[i] === 'number' ? arr[i] : 0), 1); return s; },

  IF: null, IFS: null, IFERROR: null, IFNA: null, AND: null, OR: null, SWITCH: null, CHOOSE: null, // lazy, below
  NOT: ([v]) => !toBool(v),
  XOR: (a) => a.flatMap(flat).filter((x) => x != null && x !== '').map(toBool).reduce((p, x) => p !== x, false),

  CONCAT: (a) => a.flatMap(flat).map(toStr).join(''),
  CONCATENATE: (a) => a.flatMap(flat).map(toStr).join(''),
  TEXTJOIN: ([d, ignore, ...rest]) => { const sep = toStr(d); const skip = toBool(ignore); return rest.flatMap(flat).map(toStr).filter((x) => !skip || x !== '').join(sep); },
  LEN: ([s]) => toStr(s).length,
  LEFT: ([s, n]) => toStr(s).slice(0, n == null ? 1 : toNum(n)),
  RIGHT: ([s, n]) => { const t = toStr(s); const k = n == null ? 1 : toNum(n); return k ? t.slice(-k) : ''; },
  MID: ([s, st, n]) => toStr(s).substr(toNum(st) - 1, toNum(n)),
  UPPER: ([s]) => toStr(s).toUpperCase(),
  LOWER: ([s]) => toStr(s).toLowerCase(),
  PROPER: ([s]) => toStr(s).toLowerCase().replace(/(^|[^a-z])([a-z])/g, (m, p, c) => p + c.toUpperCase()),
  TRIM: ([s]) => toStr(s).trim().replace(/\s+/g, ' '),
  SUBSTITUTE: ([s, o, n, which]) => { const t = toStr(s); const from = toStr(o); const to = toStr(n); if (!from) return t; if (which == null) return t.split(from).join(to); let k = toNum(which); let idx = -1; let pos = 0; while (k-- > 0) { idx = t.indexOf(from, pos); if (idx < 0) return t; pos = idx + 1; } return t.slice(0, idx) + to + t.slice(idx + from.length); },
  REPLACE: ([s, st, n, r]) => { const t = toStr(s); const i = toNum(st) - 1; return t.slice(0, i) + toStr(r) + t.slice(i + toNum(n)); },
  FIND: ([f, s, st]) => { const i = toStr(s).indexOf(toStr(f), (st == null ? 1 : toNum(st)) - 1); if (i < 0) throw E.VALUE; return i + 1; },
  SEARCH: ([f, s, st]) => { const i = toStr(s).toLowerCase().indexOf(toStr(f).toLowerCase(), (st == null ? 1 : toNum(st)) - 1); if (i < 0) throw E.VALUE; return i + 1; },
  REPT: ([s, n]) => toStr(s).repeat(Math.max(0, toNum(n))),
  EXACT: ([a, b]) => toStr(a) === toStr(b),
  VALUE: ([s]) => toNum(s),
  TEXT: ([v, f]) => formatValue(toNum(v), excelFormat(toStr(f))),
  CHAR: ([n]) => String.fromCharCode(toNum(n)),
  CODE: ([s]) => toStr(s).charCodeAt(0) || 0,

  TODAY: () => Math.floor(dateToSerial(new Date())),
  NOW: () => dateToSerial(new Date()),
  DATE: ([y, m, d]) => dateToSerial(new Date(toNum(y), toNum(m) - 1, toNum(d))),
  TIME: ([h, m, s]) => (toNum(h) * 3600 + toNum(m) * 60 + toNum(s)) / 86400,
  YEAR: ([d]) => serialToDate(toNum(d)).getFullYear(),
  MONTH: ([d]) => serialToDate(toNum(d)).getMonth() + 1,
  DAY: ([d]) => serialToDate(toNum(d)).getDate(),
  HOUR: ([d]) => serialToDate(toNum(d)).getHours(),
  MINUTE: ([d]) => serialToDate(toNum(d)).getMinutes(),
  WEEKDAY: ([d, t]) => { const w = serialToDate(toNum(d)).getDay(); const type = t == null ? 1 : toNum(t); return type === 2 ? ((w + 6) % 7) + 1 : type === 3 ? (w + 6) % 7 : w + 1; },
  DAYS: ([e, s]) => Math.floor(toNum(e)) - Math.floor(toNum(s)),
  EDATE: ([d, m]) => { const x = serialToDate(toNum(d)); return Math.floor(dateToSerial(new Date(x.getFullYear(), x.getMonth() + toNum(m), x.getDate()))); },
  EOMONTH: ([d, m]) => { const x = serialToDate(toNum(d)); return Math.floor(dateToSerial(new Date(x.getFullYear(), x.getMonth() + toNum(m) + 1, 0))); },
  DATEDIF: ([s, e, u]) => {
    const a = serialToDate(toNum(s)); const b = serialToDate(toNum(e)); const unit = toStr(u).toUpperCase();
    if (b < a) throw E.NUM;
    const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
    if (unit === 'Y') return Math.floor(months / 12); if (unit === 'M') return months; if (unit === 'D') return Math.floor(toNum(e)) - Math.floor(toNum(s));
    throw E.NUM;
  },
  NETWORKDAYS: ([s, e]) => { let a = Math.floor(toNum(s)); const b = Math.floor(toNum(e)); let n = 0; const step = a <= b ? 1 : -1; for (; step > 0 ? a <= b : a >= b; a += step) { const w = serialToDate(a).getDay(); if (w !== 0 && w !== 6) n += step; } return n; },

  VLOOKUP: ([v, r, idx, approx]) => {
    if (!isRange(r)) throw E.VALUE;
    const col = r.rows.map((row) => row[0]); const k = toNum(idx) - 1;
    if (k < 0 || k >= (r.rows[0]?.length || 0)) throw E.REF;
    const target = scalar(v);
    const i = approx == null || toBool(approx) ? lookupApprox(col, target) : lookupExact(col, target);
    if (i < 0) throw E.NA; return r.rows[i][k] ?? null;
  },
  HLOOKUP: ([v, r, idx, approx]) => {
    if (!isRange(r)) throw E.VALUE;
    const row0 = r.rows[0] || []; const k = toNum(idx) - 1;
    if (k < 0 || k >= r.rows.length) throw E.REF;
    const target = scalar(v);
    const i = approx == null || toBool(approx) ? lookupApprox(row0, target) : lookupExact(row0, target);
    if (i < 0) throw E.NA; return r.rows[k][i] ?? null;
  },
  INDEX: ([r, row, col]) => {
    if (!isRange(r)) return r;
    let ri = toNum(row ?? 1) - 1; let ci = col == null ? 0 : toNum(col) - 1;
    if (r.rows.length === 1 && col == null) { ci = ri; ri = 0; }
    if (ri < 0 || ci < 0 || ri >= r.rows.length || ci >= (r.rows[0]?.length || 0)) throw E.REF;
    return r.rows[ri][ci] ?? null;
  },
  MATCH: ([v, r, type]) => {
    const arr = flat(r); const t = type == null ? 1 : toNum(type); const target = scalar(v);
    let i;
    if (t === 0) i = typeof target === 'string' && /[*?]/.test(target) ? arr.findIndex((x) => criteria(target)(x)) : lookupExact(arr, target);
    else if (t > 0) i = lookupApprox(arr, target);
    else { i = -1; for (let j = 0; j < arr.length; j++) if (cmp(arr[j], target) >= 0) i = j; }
    if (i < 0) throw E.NA; return i + 1;
  },
  XLOOKUP: null, // lazy (if_not_found)
  SUMIF: ([r, c, s]) => { const test = criteria(scalar(c)); const a = flat(r); const b = s ? flat(s) : a; return a.reduce((t, x, i) => t + (test(x) && typeof b[i] === 'number' ? b[i] : 0), 0); },
  COUNTIF: ([r, c]) => { const test = criteria(scalar(c)); return flat(r).filter((x) => test(x)).length; },
  AVERAGEIF: ([r, c, s]) => { const test = criteria(scalar(c)); const a = flat(r); const b = s ? flat(s) : a; const v = a.map((x, i) => (test(x) && typeof b[i] === 'number' ? b[i] : null)).filter((x) => x != null); if (!v.length) throw E.DIV0; return v.reduce((t, x) => t + x, 0) / v.length; },
  SUMIFS: ([s, ...pairs]) => { const b = flat(s); const ok = b.map(() => true); for (let p = 0; p < pairs.length; p += 2) { const a = flat(pairs[p]); const test = criteria(scalar(pairs[p + 1])); a.forEach((x, i) => { if (!test(x)) ok[i] = false; }); } return b.reduce((t, x, i) => t + (ok[i] && typeof x === 'number' ? x : 0), 0); },
  COUNTIFS: (pairs) => { const len = flat(pairs[0]).length; const ok = Array(len).fill(true); for (let p = 0; p < pairs.length; p += 2) { const a = flat(pairs[p]); const test = criteria(scalar(pairs[p + 1])); a.forEach((x, i) => { if (!test(x)) ok[i] = false; }); } return ok.filter(Boolean).length; },
  AVERAGEIFS: ([s, ...pairs]) => { const b = flat(s); const ok = b.map(() => true); for (let p = 0; p < pairs.length; p += 2) { const a = flat(pairs[p]); const test = criteria(scalar(pairs[p + 1])); a.forEach((x, i) => { if (!test(x)) ok[i] = false; }); } const v = b.filter((x, i) => ok[i] && typeof x === 'number'); if (!v.length) throw E.DIV0; return v.reduce((t, x) => t + x, 0) / v.length; },
  MAXIFS: ([s, ...pairs]) => { const b = flat(s); const ok = b.map(() => true); for (let p = 0; p < pairs.length; p += 2) { const a = flat(pairs[p]); const test = criteria(scalar(pairs[p + 1])); a.forEach((x, i) => { if (!test(x)) ok[i] = false; }); } const v = b.filter((x, i) => ok[i] && typeof x === 'number'); return v.length ? Math.max(...v) : 0; },
  MINIFS: ([s, ...pairs]) => { const b = flat(s); const ok = b.map(() => true); for (let p = 0; p < pairs.length; p += 2) { const a = flat(pairs[p]); const test = criteria(scalar(pairs[p + 1])); a.forEach((x, i) => { if (!test(x)) ok[i] = false; }); } const v = b.filter((x, i) => ok[i] && typeof x === 'number'); return v.length ? Math.min(...v) : 0; },

  ISBLANK: ([v]) => { const x = scalar(v); return x == null || x === ''; },
  ISNUMBER: ([v]) => typeof scalar(v) === 'number',
  ISTEXT: ([v]) => typeof scalar(v) === 'string' && scalar(v) !== '',
  ISLOGICAL: ([v]) => typeof scalar(v) === 'boolean',
  ISEVEN: ([v]) => Math.floor(toNum(v)) % 2 === 0,
  ISODD: ([v]) => Math.abs(Math.floor(toNum(v)) % 2) === 1,
  ROWS: ([r]) => (isRange(r) ? r.rows.length : 1),
  COLUMNS: ([r]) => (isRange(r) ? r.rows[0]?.length || 0 : 1),
  ROW: null, COLUMN: null, ISERROR: null, ISERR: null, ISNA: null,
  NA: () => { throw E.NA; },
  PMT: ([rate, n, pv, fv, type]) => { const r = toNum(rate); const np = toNum(n); const p = toNum(pv); const f = fv == null ? 0 : toNum(fv); const t = type == null ? 0 : toNum(type); if (r === 0) return -(p + f) / np; const x = (1 + r) ** np; return -(r * (p * x + f)) / ((1 + r * t) * (x - 1)); },
  FV: ([rate, n, pmt, pv, type]) => { const r = toNum(rate); const np = toNum(n); const pm = toNum(pmt); const p = pv == null ? 0 : toNum(pv); const t = type == null ? 0 : toNum(type); if (r === 0) return -(p + pm * np); const x = (1 + r) ** np; return -(p * x + pm * (1 + r * t) * (x - 1) / r); },
};
export const FUNCTION_NAMES = Object.keys(FN).sort();

/* ------------------------------------------------------------ the evaluator */
const parseRefText = (txt, ctx) => {
  let sheet = ctx.sheetId; let body = txt;
  const bang = txt.lastIndexOf('!');
  if (bang > 0) {
    let name = txt.slice(0, bang);
    if (name.startsWith("'")) name = name.slice(1, -1).replace(/''/g, "'");
    const s = ctx.sheetByName(name);
    if (!s) throw E.REF;
    sheet = s.id; body = txt.slice(bang + 1);
  }
  const clean = body.replace(/\$/g, '').toUpperCase();
  const [a, b] = clean.split(':');
  const pa = /^[A-Z]+$/.test(a) ? { r: 0, c: colIndex(a), wholeCol: true } : parseKey(a);
  const pb = b ? (/^[A-Z]+$/.test(b) ? { r: 0, c: colIndex(b), wholeCol: true } : parseKey(b)) : null;
  if (!pa || (b && !pb)) throw E.REF;
  return { sheet, a: pa, b: pb };
};

/**
 * Builds an evaluator over a workbook. getRaw(sheetId, key) → cell input. Results are cached per build;
 * build a new one whenever the content changes.
 */
export const makeWorkbook = (content) => {
  const sheets = content?.sheets || [];
  const byId = new Map(sheets.map((s) => [s.id, s]));
  const byName = new Map(sheets.map((s) => [s.name.toLowerCase(), s]));
  const cache = new Map();
  const stack = new Set();
  const asts = new Map();

  const usedRows = (sheet) => { let max = 0; for (const k of Object.keys(sheet.cells || {})) { const p = parseKey(k); if (p && p.r + 1 > max) max = p.r + 1; } return max; };

  const value = (sheetId, k) => {
    const id = `${sheetId}!${k}`;
    if (cache.has(id)) return cache.get(id);
    const sheet = byId.get(sheetId);
    const cell = sheet?.cells?.[k];
    const raw = cell?.v;
    let out;
    if (raw == null || raw === '') out = null;
    else if (typeof raw === 'string' && raw.startsWith('=') && raw.length > 1) {
      if (stack.has(id)) return E.CIRC;
      stack.add(id);
      try {
        let ast = asts.get(raw);
        if (!ast) { ast = parseFormula(raw.slice(1)); asts.set(raw, ast); }
        const r = evaluate(ast, { sheetId, at: parseKey(k), sheetByName: (n) => byName.get(n.toLowerCase()) });
        out = isRange(r) ? (r.rows[0]?.[0] ?? null) : r;
        if (out == null) out = 0;
        if (typeof out === 'number' && !Number.isFinite(out)) out = E.NUM;
      } catch (e) {
        out = isErr(e) ? e : E.ERROR;
      } finally {
        stack.delete(id);
      }
    } else if (cell?.t === 's') out = String(raw);
    else {
      const p = parseInput(raw).value;
      out = p;
    }
    cache.set(id, out);
    return out;
  };

  const rangeValues = (ref) => {
    const sheet = byId.get(ref.sheet);
    const a = ref.a; const b = ref.b || ref.a;
    let r1 = Math.min(a.r, b.r); let r2 = Math.max(a.r, b.r);
    if (a.wholeCol || b.wholeCol) { r1 = 0; r2 = Math.max(0, usedRows(sheet) - 1); }
    const c1 = Math.min(a.c, b.c); const c2 = Math.max(a.c, b.c);
    if ((r2 - r1 + 1) * (c2 - c1 + 1) > 2_000_000) throw E.NUM;
    const rows = [];
    for (let r = r1; r <= r2; r++) {
      const row = [];
      for (let c = c1; c <= c2; c++) { const v = value(ref.sheet, key(r, c)); row.push(v); }
      rows.push(row);
    }
    return { range: true, rows, r1, c1 };
  };

  const evaluate = (n, ctx) => {
    switch (n.k) {
      case 'num': case 'str': case 'bool': return n.v;
      case 'blank': return null;
      case 'arr': return { range: true, rows: [n.items.map((x) => scalar(evaluate(x, ctx)))] };
      case 'name': throw E.NAME;
      case 'ref': {
        const ref = parseRefText(n.v, ctx);
        if (!ref.b) { const v = value(ref.sheet, key(ref.a.r, ref.a.c)); if (isErr(v)) throw v; return v; }
        return rangeValues(ref);
      }
      case 'neg': { const v = toNum(scalar(evaluate(n.e, ctx))); return n.sign === '-' ? -v : v; }
      case 'pct': return toNum(scalar(evaluate(n.e, ctx))) / 100;
      case 'bin': {
        const a = scalar(evaluate(n.a, ctx)); const b = scalar(evaluate(n.b, ctx));
        if (isErr(a)) throw a; if (isErr(b)) throw b;
        switch (n.op) {
          case '+': return toNum(a) + toNum(b);
          case '-': return toNum(a) - toNum(b);
          case '*': return toNum(a) * toNum(b);
          case '/': { const d = toNum(b); if (d === 0) throw E.DIV0; return toNum(a) / d; }
          case '^': return toNum(a) ** toNum(b);
          case '&': return toStr(a) + toStr(b);
          case '=': return cmp(a, b) === 0;
          case '<>': return cmp(a, b) !== 0;
          case '<': return cmp(a, b) < 0;
          case '>': return cmp(a, b) > 0;
          case '<=': return cmp(a, b) <= 0;
          case '>=': return cmp(a, b) >= 0;
          default: throw E.ERROR;
        }
      }
      case 'fn': return callFn(n, ctx);
      default: throw E.ERROR;
    }
  };

  const tryEval = (n, ctx) => { try { return scalar(evaluate(n, ctx)); } catch (e) { return isErr(e) ? e : E.ERROR; } };

  const callFn = (n, ctx) => {
    const a = n.args;
    const ev = (x) => (x ? evaluate(x, ctx) : null);
    const sc = (x) => { const v = scalar(ev(x)); if (isErr(v)) throw v; return v; };
    switch (n.name) {
      case 'IF': return toBool(sc(a[0])) ? (a[1] ? ev(a[1]) : true) : (a[2] ? ev(a[2]) : false);
      case 'IFS': for (let i = 0; i + 1 < a.length; i += 2) if (toBool(sc(a[i]))) return ev(a[i + 1]); throw E.NA;
      case 'IFERROR': { const v = tryEval(a[0], ctx); return isErr(v) ? ev(a[1]) : v; }
      case 'IFNA': { const v = tryEval(a[0], ctx); return v === E.NA ? ev(a[1]) : v; }
      case 'ISERROR': case 'ISERR': return isErr(tryEval(a[0], ctx));
      case 'ISNA': return tryEval(a[0], ctx) === E.NA;
      case 'AND': return a.flatMap((x) => flat(ev(x))).filter((x) => x != null && x !== '').every(toBool);
      case 'OR': return a.flatMap((x) => flat(ev(x))).filter((x) => x != null && x !== '').some(toBool);
      case 'CHOOSE': { const i = toNum(sc(a[0])); if (i < 1 || i >= a.length) throw E.VALUE; return ev(a[i]); }
      case 'SWITCH': { const v = sc(a[0]); for (let i = 1; i + 1 < a.length; i += 2) if (cmp(v, sc(a[i])) === 0) return ev(a[i + 1]); if (a.length % 2 === 0) return ev(a[a.length - 1]); throw E.NA; }
      case 'ROW': if (!a[0]) return ctx.at.r + 1; return parseRefText(a[0].v, ctx).a.r + 1;
      case 'COLUMN': if (!a[0]) return ctx.at.c + 1; return parseRefText(a[0].v, ctx).a.c + 1;
      case 'XLOOKUP': {
        const target = sc(a[0]); const look = flat(ev(a[1])); const ret = ev(a[2]);
        const i = typeof target === 'string' && /[*?]/.test(target) ? look.findIndex((x) => criteria(target)(x)) : lookupExact(look, target);
        if (i < 0) { if (a[3]) return ev(a[3]); throw E.NA; }
        if (isRange(ret)) return ret.rows.length === 1 ? ret.rows[0][i] ?? null : ret.rows[i]?.[0] ?? null;
        return ret;
      }
      default: {
        const f = FN[n.name];
        if (!f) throw E.NAME;
        const args = a.map((x) => { const v = ev(x); if (isErr(v)) throw v; return v; });
        // errors inside ranges count for sums etc.
        if (['SUM', 'AVERAGE', 'MIN', 'MAX', 'PRODUCT'].includes(n.name)) { for (const x of args.flatMap(flat)) if (isErr(x)) throw x; }
        return f(args);
      }
    }
  };

  return { value, sheets, byId, byName };
};

/* ------------------------------------------------------------ formats */
const CUR_SYMBOL = { USD: '$', INR: '₹', EUR: '€', GBP: '£' };
export const curSymbol = (s) => (s?.cur ? CUR_SYMBOL[s.cur] || s.cur : '$');

/** Excel format text → our format object (best effort, for TEXT() and imported files). */
export const excelFormat = (f) => {
  const s = String(f || '');
  if (/%/.test(s)) return { fmt: 'percent', dec: (s.split('.')[1] || '').replace(/[^0#]/g, '').length };
  if (/[dmyhs]/i.test(s) && !/[0#]/.test(s)) return { fmt: /[hs]/i.test(s) && !/[dy]/i.test(s) ? 'time' : /[hs]/i.test(s) ? 'datetime' : 'date', pattern: s };
  if (/[$₹€£]/.test(s)) return { fmt: 'currency', dec: (s.split('.')[1] || '').replace(/[^0#]/g, '').length, cur: s.includes('₹') ? 'INR' : s.includes('€') ? 'EUR' : s.includes('£') ? 'GBP' : 'USD' };
  if (/[0#]/.test(s)) return { fmt: 'number', dec: (s.split('.')[1] || '').replace(/[^0#]/g, '').length, sep: s.includes(',') };
  return { fmt: 'general' };
};

const pad = (n, l = 2) => String(n).padStart(l, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (n, pattern) => {
  const d = serialToDate(n);
  if (pattern) {
    return pattern.replace(/yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|AM\/PM/gi, (t) => {
      const l = t.toLowerCase();
      if (l === 'yyyy') return d.getFullYear(); if (l === 'yy') return pad(d.getFullYear() % 100);
      if (l === 'mmmm') return d.toLocaleString('en', { month: 'long' }); if (l === 'mmm') return MONTHS[d.getMonth()];
      if (l === 'mm') return pad(d.getMonth() + 1); if (l === 'm') return d.getMonth() + 1;
      if (l === 'dddd') return d.toLocaleString('en', { weekday: 'long' }); if (l === 'ddd') return d.toLocaleString('en', { weekday: 'short' });
      if (l === 'dd') return pad(d.getDate()); if (l === 'd') return d.getDate();
      if (l === 'hh') return pad(d.getHours()); if (l === 'h') return d.getHours(); if (l === 'ss') return pad(d.getSeconds());
      if (l === 'am/pm') return d.getHours() < 12 ? 'AM' : 'PM';
      return t;
    });
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const fmtTime = (n) => { const t = Math.round((n % 1) * 86400); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
const withSep = (n, dec) => n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** What a cell shows. style: { fmt, dec, cur, pattern } */
export const formatValue = (v, s = {}) => {
  if (v == null) return '';
  if (isErr(v)) return v.code;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v !== 'number') return String(v);
  const dec = s.dec;
  switch (s.fmt) {
    case 'number': return withSep(v, dec ?? 2);
    case 'currency': { const t = withSep(Math.abs(v), dec ?? 2); return `${v < 0 ? '-' : ''}${curSymbol(s)}${t}`; }
    case 'accounting': { const t = withSep(Math.abs(v), dec ?? 2); return v < 0 ? `(${curSymbol(s)}${t})` : `${curSymbol(s)}${t}`; }
    case 'percent': return `${(v * 100).toFixed(dec ?? 2)}%`;
    case 'scientific': return v.toExponential(dec ?? 2).toUpperCase();
    case 'date': return fmtDate(v, s.pattern && !/[hs]/i.test(s.pattern) ? s.pattern : null);
    case 'time': return fmtTime(v);
    case 'datetime': return `${fmtDate(v)} ${fmtTime(v)}`;
    case 'text': return String(v);
    default:
      if (dec != null) return v.toFixed(dec);
      if (Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-9 && v !== 0)) return v.toExponential(4).toUpperCase();
      return fmtGeneral(v);
  }
};

/* ------------------------------------------------------------ moving references */
const REF_IN_FORMULA = /("(?:[^"]|"")*")|((?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(])/g;

/** Copy/paste & fill: shift relative references by (dr, dc). */
export const shiftFormula = (f, dr, dc) => {
  if (typeof f !== 'string' || !f.startsWith('=')) return f;
  return '=' + f.slice(1).replace(REF_IN_FORMULA, (m, str, sheet = '', ca, col, ra, row) => {
    if (str) return str;
    const c = ca ? colIndex(col) : colIndex(col) + dc;
    const r = ra ? parseInt(row, 10) - 1 : parseInt(row, 10) - 1 + dr;
    if (c < 0 || r < 0) return '#REF!';
    return `${sheet}${ca}${colName(c)}${ra}${r + 1}`;
  });
};

/**
 * Insert/delete rows or columns: every formula in the workbook that points at `sheetName` is updated.
 * axis 'r' | 'c', at index, count (>0 insert, <0 delete).
 */
export const adjustFormulaForStructure = (f, { ownSheet, sheetName, axis, at, count }) => {
  if (typeof f !== 'string' || !f.startsWith('=')) return f;
  return '=' + f.slice(1).replace(REF_IN_FORMULA, (m, str, sheet, ca, col, ra, row) => {
    if (str) return str;
    const target = sheet ? sheet.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : ownSheet;
    if (target.toLowerCase() !== sheetName.toLowerCase()) return m;
    let c = colIndex(col); let r = parseInt(row, 10) - 1;
    const idx = axis === 'r' ? r : c;
    let n = idx;
    if (count > 0) { if (idx >= at) n = idx + count; } else {
      const del = -count;
      if (idx >= at && idx < at + del) return '#REF!';
      if (idx >= at + del) n = idx - del;
    }
    if (axis === 'r') r = n; else c = n;
    return `${sheet || ''}${ca}${colName(c)}${ra}${r + 1}`;
  });
};

/** Quotes a sheet name for use in a formula. */
export const sheetRef = (name) => (/^[A-Za-z_][\w.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
