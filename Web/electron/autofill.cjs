// Autofill of the work browser, next to saved passwords (like Chrome's "Passwords and autofill"):
// payment cards, contact info (name, address, phone), identity documents and travel numbers.
// Kept on this computer only, locked with the computer's key store, one set per browser profile. Incognito has none.
// Nothing here goes to the GBT server. A card's security code (CVV) is never saved.
const { app, ipcMain, safeStorage, systemPreferences } = require('electron');
const fs = require('fs');
const path = require('path');

let isAppContents = () => false;
let whereOf = () => null;
const file = () => path.join(app.getPath('userData'), 'work-browser-autofill.json');
const available = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };
const newId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// what each kind keeps (anything else sent is dropped)
const FIELDS = {
  card: ['nickname', 'name', 'number', 'month', 'year'],
  contact: ['name', 'company', 'email', 'phone', 'line1', 'line2', 'city', 'state', 'zip', 'country'],
  id: ['type', 'name', 'number', 'country', 'issued', 'expires'],
  travel: ['type', 'name', 'number'],
};
const KINDS = Object.keys(FIELDS);

let store = null; // { items: [{ id, partition, kind, enc, at, used }] }
const read = () => {
  if (store) return store;
  store = { items: [] };
  try {
    const d = JSON.parse(fs.readFileSync(file(), 'utf8'));
    if (Array.isArray(d.items)) store.items = d.items.filter((x) => x && x.id && KINDS.includes(x.kind) && typeof x.enc === 'string');
  } catch { /* none yet */ }
  return store;
};
const write = () => { try { fs.writeFileSync(file(), JSON.stringify(read()), { mode: 0o600 }); } catch { /* not saved */ } };
const lock = (obj) => safeStorage.encryptString(JSON.stringify(obj)).toString('base64');
const unlock = (enc) => { try { return JSON.parse(safeStorage.decryptString(Buffer.from(String(enc), 'base64'))) || {}; } catch { return null; } };

const clean = (kind, fields) => {
  const out = {};
  for (const k of FIELDS[kind]) out[k] = String((fields && fields[k]) ?? '').trim().slice(0, 200);
  if (kind === 'card') {
    out.number = out.number.replace(/[^\d]/g, '').slice(0, 19);
    out.month = out.month.replace(/[^\d]/g, '').slice(0, 2);
    if (out.month && (Number(out.month) < 1 || Number(out.month) > 12)) out.month = '';
    if (out.month.length === 1) out.month = `0${out.month}`;
    out.year = out.year.replace(/[^\d]/g, '').slice(0, 4);
    if (out.year.length === 2) out.year = `20${out.year}`;
  }
  return out;
};
const last4 = (s) => { const t = String(s || '').replace(/\s+/g, ''); return t.length > 4 ? `•••• ${t.slice(-4)}` : t ? '••••' : ''; };
const brand = (n) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : /^(60|65|81|82|508)/.test(n) ? 'RuPay' : /^6/.test(n) ? 'Discover' : 'Card');
/** What the lists show: never the whole card or document number. */
const summary = (kind, f) => {
  if (kind === 'card') return { title: f.nickname || `${brand(f.number)} ${last4(f.number)}`, sub: [f.nickname ? `${brand(f.number)} ${last4(f.number)}` : '', f.name, f.month && f.year ? `${f.month}/${f.year.slice(-2)}` : ''].filter(Boolean).join(' · ') };
  if (kind === 'contact') return { title: f.name || f.email || f.phone || 'Contact info', sub: [f.line1, f.city, f.email, f.phone].filter(Boolean).slice(0, 3).join(' · ') };
  if (kind === 'id') return { title: f.type || 'Identity document', sub: [f.name, last4(f.number), f.country].filter(Boolean).join(' · '), type: f.type };
  return { title: [f.type || 'Travel', f.name].filter(Boolean).join(' · '), sub: last4(f.number), type: f.type };
};
const row = (x) => { const f = unlock(x.enc); return f ? { id: x.id, kind: x.kind, at: x.at || 0, ...summary(x.kind, f) } : null; };
const newestFirst = (a, b) => (b.used || b.at || 0) - (a.used || a.at || 0);

function setup(deps) {
  isAppContents = deps.isAppContents;
  whereOf = deps.whereOf;

  // ---- from web pages (pw-fill.cjs) ----
  // the list holds no card or document number; the values are given only for the one the person clicked
  ipcMain.handle('gbt-af-list', (e, kind) => {
    const at = whereOf(e);
    if (!at || !available() || !KINDS.includes(kind)) return [];
    return read().items.filter((x) => x.partition === at.partition && x.kind === kind).sort(newestFirst).slice(0, 8).map(row).filter(Boolean);
  });
  ipcMain.handle('gbt-af-get', (e, id) => {
    const at = whereOf(e);
    if (!at || !available()) return null;
    const it = read().items.find((x) => x.id === String(id || '') && x.partition === at.partition);
    if (!it) return null;
    const f = unlock(it.enc);
    if (!f) return null;
    it.used = Date.now(); write();
    return { kind: it.kind, fields: f };
  });

  // ---- from the Browser screen ----
  ipcMain.handle('work-browser-autofill', (e, partition) => {
    if (!isAppContents(e.sender)) return { available: false, items: [] };
    const name = String(partition || '');
    return { available: available(), items: read().items.filter((x) => x.partition === name).sort((a, b) => (b.at || 0) - (a.at || 0)).map(row).filter(Boolean) };
  });
  ipcMain.handle('work-browser-autofill-do', async (e, what, payload, partition) => {
    if (!isAppContents(e.sender)) return null;
    const s = read();
    const name = String(partition || '');
    if (what === 'get') {
      const it = s.items.find((x) => x.id === String(payload || '') && x.partition === name);
      if (!it) return null;
      // a Mac with Touch ID asks for the finger first before a card or a document is shown in full, like Chrome
      if (it.kind === 'card' || it.kind === 'id') {
        try { if (process.platform === 'darwin' && systemPreferences.canPromptTouchID()) await systemPreferences.promptTouchID('show saved autofill details'); } catch { return null; }
      }
      return unlock(it.enc);
    }
    if (what === 'save') {
      if (!available() || !name || !payload || !KINDS.includes(payload.kind)) return null;
      const fields = clean(payload.kind, payload.fields);
      if (!Object.entries(fields).some(([k, v]) => v && k !== 'type')) return null;      // nothing typed
      if (payload.kind === 'card' && fields.number.length < 12) return null;
      const old = payload.id ? s.items.find((x) => x.id === String(payload.id) && x.partition === name && x.kind === payload.kind) : null;
      if (old) { old.enc = lock(fields); old.at = Date.now(); } else {
        if (s.items.filter((x) => x.partition === name).length >= 200) return null;
        s.items.push({ id: newId(), partition: name, kind: payload.kind, enc: lock(fields), at: Date.now(), used: 0 });
      }
      write();
      return true;
    }
    if (what === 'delete') { const n = s.items.length; s.items = s.items.filter((x) => !(x.id === String(payload || '') && x.partition === name)); write(); return s.items.length < n; }
    return null;
  });
}

/** A removed profile: its autofill goes with it. */
function forget(partition) {
  const s = read();
  s.items = s.items.filter((x) => x.partition !== partition);
  write();
}

module.exports = { setup, forget };
