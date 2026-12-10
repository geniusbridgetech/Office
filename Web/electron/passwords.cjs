// Saved passwords of the work browser (like Chrome's "Save password?" and autofill).
// Kept on this computer only, in the app's own folder, locked with the computer's key store (Keychain on a Mac,
// DPAPI on Windows, the desktop's secret store on Linux). When the computer has no such store, nothing is saved.
// Each browser profile has its own passwords. Incognito neither saves nor fills. Nothing here goes to the GBT server.
const { app, ipcMain, safeStorage, systemPreferences } = require('electron');
const fs = require('fs');
const path = require('path');

let isAppContents = () => false;
let partitionOf = () => '';
const file = () => path.join(app.getPath('userData'), 'work-browser-passwords.json');
const available = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };
let store = null; // { items: [{ id, partition, origin, username, enc, at, used }], never: [{ partition, origin }] }
const read = () => {
  if (store) return store;
  store = { items: [], never: [] };
  try {
    const d = JSON.parse(fs.readFileSync(file(), 'utf8'));
    if (Array.isArray(d.items)) store.items = d.items.filter((x) => x && x.id && x.origin && typeof x.enc === 'string');
    if (Array.isArray(d.never)) store.never = d.never.filter((x) => x && x.origin);
  } catch { /* none yet */ }
  return store;
};
const write = () => { try { fs.writeFileSync(file(), JSON.stringify(read()), { mode: 0o600 }); } catch { /* not saved */ } };
const lock = (text) => safeStorage.encryptString(String(text)).toString('base64');
const unlock = (enc) => { try { return safeStorage.decryptString(Buffer.from(String(enc), 'base64')); } catch { return ''; } };
const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const siteOf = (origin) => { try { return new URL(origin).hostname.replace(/^www\./, ''); } catch { return origin; } };

/**
 * The website a page's frame belongs to, when passwords may be used there: the tab's own page, or a frame of the same
 * website. `claimed` is the address the app's own page script read (pw-fill.cjs, which the website cannot reach): it
 * is used only for "offer to save", when signing in has already taken the page away and the frame is gone. Filling
 * always needs the live frame.
 */
function whereOf(e, claimed) {
  try {
    const wc = e.sender;
    if (!wc || wc.isDestroyed() || isAppContents(wc)) return null;
    const partition = partitionOf(wc.session);
    if (!partition) return null;                       // not a work-browser profile (Incognito included)
    let frame = null;
    try { frame = e.senderFrame; } catch { /* the page has moved on */ }
    let u;
    if (frame && frame.url) {
      u = new URL(frame.url);
      const top = wc.mainFrame;
      if (frame !== top && new URL(top.url).origin !== u.origin) return null;
    } else if (claimed) u = new URL(String(claimed));
    else return null;
    if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return null;
    return { partition, origin: u.origin, wc };
  } catch { return null; }
}

const pending = new Map();   // offer id → { partition, origin, username, password, replaces }
const lastUser = new Map();  // web page id → { origin, username, at }: the name typed on step one of a two-step sign-in

function setup(deps) {
  isAppContents = deps.isAppContents;
  partitionOf = deps.partitionOf;

  // ---- from web pages (pw-fill.cjs) ----
  ipcMain.handle('gbt-pw-list', (e) => {
    const at = whereOf(e);
    if (!at || !available()) return [];
    return read().items.filter((x) => x.partition === at.partition && x.origin === at.origin)
      .sort((a, b) => (b.used || b.at || 0) - (a.used || a.at || 0)).slice(0, 10)
      .map((x) => ({ username: x.username || '', password: unlock(x.enc) })).filter((x) => x.password);
  });
  ipcMain.on('gbt-pw-used', (e, username) => {
    const at = whereOf(e);
    if (!at) return;
    const it = read().items.find((x) => x.partition === at.partition && x.origin === at.origin && x.username === String(username || ''));
    if (it) { it.used = Date.now(); write(); }
  });
  ipcMain.on('gbt-pw-user', (e, username, origin) => {
    const at = whereOf(e, origin);
    if (at) lastUser.set(at.wc.id, { site: siteOf(at.origin).split('.').slice(-2).join('.'), username: String(username || '').slice(0, 200), at: Date.now() });
  });
  ipcMain.on('gbt-pw-offer', (e, d) => {
    const at = whereOf(e, d && d.origin);
    if (!at || !available() || !d || typeof d.password !== 'string' || !d.password || d.password.length > 500) return;
    let username = String(d.username || '').slice(0, 200);
    if (!username) {
      // step two of a two-step sign-in: the name was typed on the page before (same website family, a few minutes ago)
      const u = lastUser.get(at.wc.id);
      if (u && Date.now() - u.at < 10 * 60000 && siteOf(at.origin).endsWith(u.site)) username = u.username;
    }
    const s = read();
    if (s.never.some((x) => x.partition === at.partition && x.origin === at.origin)) return;
    const same = s.items.find((x) => x.partition === at.partition && x.origin === at.origin && x.username === username);
    if (same && unlock(same.enc) === d.password) { same.used = Date.now(); write(); return; }
    const host = at.wc.hostWebContents;
    if (!host || host.isDestroyed() || !isAppContents(host)) return;   // a sign-in pop-up window has no bar to ask on
    // one question per website and name at a time
    for (const [id, p] of pending) if (p.partition === at.partition && p.origin === at.origin && p.username === username) pending.delete(id);
    const id = newId();
    pending.set(id, { partition: at.partition, origin: at.origin, username, password: d.password, replaces: same ? same.id : '' });
    if (pending.size > 20) pending.delete(pending.keys().next().value);
    host.send('work-browser-password-offer', { id, site: siteOf(at.origin), username, update: !!same, partition: at.partition });
  });

  // ---- from the Browser screen ----
  ipcMain.handle('work-browser-password-answer', (e, id, what) => {
    if (!isAppContents(e.sender)) return false;
    const p = pending.get(String(id || ''));
    if (!p) return false;
    pending.delete(String(id));
    const s = read();
    if (what === 'save' && available()) {
      const old = s.items.find((x) => x.id === p.replaces) || s.items.find((x) => x.partition === p.partition && x.origin === p.origin && x.username === p.username);
      if (old) { old.enc = lock(p.password); old.at = Date.now(); old.used = Date.now(); } else s.items.push({ id: newId(), partition: p.partition, origin: p.origin, username: p.username, enc: lock(p.password), at: Date.now(), used: Date.now() });
      write();
      return true;
    }
    if (what === 'never') { if (!s.never.some((x) => x.partition === p.partition && x.origin === p.origin)) s.never.push({ partition: p.partition, origin: p.origin }); write(); return true; }
    return true;
  });
  ipcMain.handle('work-browser-passwords', (e, partition) => {
    if (!isAppContents(e.sender)) return { available: false, items: [], never: [] };
    const s = read();
    const name = String(partition || '');
    return {
      available: available(),
      items: s.items.filter((x) => x.partition === name).sort((a, b) => siteOf(a.origin).localeCompare(siteOf(b.origin)))
        .map((x) => ({ id: x.id, site: siteOf(x.origin), origin: x.origin, username: x.username || '', at: x.at || 0 })),
      never: s.never.filter((x) => x.partition === name).map((x) => ({ origin: x.origin, site: siteOf(x.origin) })),
    };
  });
  ipcMain.handle('work-browser-password-do', async (e, what, key, partition) => {
    if (!isAppContents(e.sender)) return null;
    const s = read();
    if (what === 'reveal') {
      const it = s.items.find((x) => x.id === String(key || ''));
      if (!it) return null;
      // a Mac with Touch ID asks for the finger (or the Mac's password) first, like Chrome
      try { if (process.platform === 'darwin' && systemPreferences.canPromptTouchID()) await systemPreferences.promptTouchID('show a saved password'); } catch { return null; }
      return unlock(it.enc) || null;
    }
    if (what === 'delete') { const n = s.items.length; s.items = s.items.filter((x) => x.id !== String(key || '')); write(); return s.items.length < n; }
    if (what === 'allow') { s.never = s.never.filter((x) => !(x.partition === String(partition || '') && x.origin === String(key || ''))); write(); return true; }
    return null;
  });
}

/** Give a browser profile's storage the page script that fills and offers. */
const attached = new WeakSet();
function attach(ses) {
  if (attached.has(ses)) return;
  attached.add(ses);
  try { ses.registerPreloadScript({ type: 'frame', id: 'gbt-pw-fill', filePath: path.join(__dirname, 'pw-fill.cjs') }); } catch { /* older app: no saved passwords */ }
}
/** A removed profile: its saved passwords go with it. */
function forget(partition) {
  const s = read();
  s.items = s.items.filter((x) => x.partition !== partition);
  s.never = s.never.filter((x) => x.partition !== partition);
  write();
}

module.exports = { setup, attach, forget, whereOf: (e, claimed) => whereOf(e, claimed) };
