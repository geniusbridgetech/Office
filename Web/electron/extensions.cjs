// ---------------- Work browser extensions (Chrome plugins) ----------------
// The person can add Chrome extensions to the work browser: copied from the Chrome already installed on this computer
// (no download), or from an unpacked extension folder they choose. Each one is copied into the app's own folder, so it
// keeps working if Chrome changes or removes it, and is loaded into every work-browser profile.
// Electron runs only part of Chrome's extension system: page scripts, popups and options pages work; some features
// (for example the side panel, or opening its own tabs) may not.
const { app, ipcMain, dialog, BrowserWindow, nativeImage, screen, net, webContents } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');

const ID_RE = /^[a-p]{32}$/;
const PROFILE_DIR_RE = /^(Default|Profile \d{1,4})$/;
let getMain = () => null;
let getAppWindow = () => null; // the GBT Office window itself (where the person is signed in)
let getSessions = () => [];
const loaded = new WeakMap(); // session → Set of ids loaded there

const home = () => path.join(app.getPath('userData'), 'work-browser-extensions');
const listFile = () => path.join(home(), 'list.json');
function readList() {
  try { const l = JSON.parse(fs.readFileSync(listFile(), 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; }
}
function writeList(list) {
  fs.mkdirSync(home(), { recursive: true });
  fs.writeFileSync(listFile(), JSON.stringify(list, null, 2));
}

function chromeRoot() {
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome');
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Google', 'Chrome', 'User Data');
  return path.join(os.homedir(), '.config', 'google-chrome');
}

// ---- reading a manifest ----
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; } }
function message(dir, manifest, text) {
  const m = /^__MSG_(.+)__$/.exec(String(text || ''));
  if (!m) return String(text || '');
  const key = m[1].toLowerCase();
  const locales = [manifest.default_locale, 'en', 'en_US', 'en_GB'].filter(Boolean);
  for (const loc of locales) {
    const msgs = readJson(path.join(dir, '_locales', loc, 'messages.json'));
    if (!msgs) continue;
    const hit = Object.keys(msgs).find((k) => k.toLowerCase() === key);
    if (hit && msgs[hit]?.message) return msgs[hit].message;
  }
  return '';
}
function iconOf(dir, manifest) {
  const icons = manifest.icons || manifest.action?.default_icon || manifest.browser_action?.default_icon || {};
  const file = typeof icons === 'string' ? icons
    : Object.entries(icons).map(([s, f]) => [Number(s), f]).sort((a, b) => Math.abs(a[0] - 48) - Math.abs(b[0] - 48))[0]?.[1];
  if (!file) return '';
  try {
    const img = nativeImage.createFromPath(path.join(dir, String(file).replace(/^\//, '')));
    return img.isEmpty() ? '' : img.resize({ width: 32, height: 32, quality: 'best' }).toDataURL();
  } catch { return ''; }
}
function describe(dir) {
  const manifest = readJson(path.join(dir, 'manifest.json'));
  if (!manifest) return null;
  const action = manifest.action || manifest.browser_action || manifest.page_action || {};
  return {
    name: message(dir, manifest, manifest.name) || message(dir, manifest, manifest.short_name) || 'Extension',
    version: String(manifest.version || ''),
    description: message(dir, manifest, manifest.description).slice(0, 200),
    icon: iconOf(dir, manifest),
    popup: String(action.default_popup || '').replace(/^\//, ''),
    options: String(manifest.options_ui?.page || manifest.options_page || '').replace(/^\//, ''),
    mv: Number(manifest.manifest_version) || 2,
  };
}
// ---- extensions built into GBT Browser ----
// GBT Apply ships inside the app (electron/builtin-extensions). It is in every browser profile, always on and always
// pinned, and cannot be removed or turned off. Each start copies the shipped files into the extensions folder (an
// extension cannot run from inside the app's packed archive), so an app update also updates the extension.
const BUILTIN = [{ folder: 'gbt-apply', id: 'kekfagjamppkendkiaalomjgjhlbljkc' }];
const builtinSrc = (folder) => path.join(__dirname, 'builtin-extensions', folder).replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
const isBuiltin = (id) => BUILTIN.some((b) => b.id === id);
let builtinsReady = false;
function ensureBuiltins() {
  if (builtinsReady) return;
  builtinsReady = true;
  const list = readList();
  let changed = false;
  for (const b of BUILTIN) {
    const src = builtinSrc(b.folder);
    const info = fs.existsSync(path.join(src, 'manifest.json')) && describe(src);
    if (!info) continue;
    const dest = path.join(home(), b.id);
    try {
      fs.rmSync(dest, { recursive: true, force: true });
      fs.mkdirSync(home(), { recursive: true });
      fs.cpSync(src, dest, { recursive: true });
    } catch { continue; }
    const old = list.find((x) => x.id === b.id);
    const item = { ...(old || {}), id: b.id, dir: dest, ...info, source: 'Built into GBT', builtin: true, enabled: true, added: old?.added || new Date().toISOString() };
    if (old) Object.assign(old, item); else list.unshift(item);
    changed = true;
  }
  if (changed) writeList(list);
}

/** Chrome keeps each version in its own folder: Extensions/<id>/<version>_0. Take the newest. */
function newestVersionDir(idDir) {
  try {
    const vers = fs.readdirSync(idDir).filter((v) => fs.existsSync(path.join(idDir, v, 'manifest.json')));
    vers.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return vers.length ? path.join(idDir, vers[vers.length - 1]) : '';
  } catch { return ''; }
}

// ---- loading into the browser's sessions ----
const api = (ses) => (ses.extensions?.loadExtension ? ses.extensions : ses); // Electron 36+: ses.extensions
/**
 * The part of an extension that runs inside websites (Gmail, a welcome page) gets Chrome's "synced" storage, but it
 * fails on every use here because there is no Google account behind it. Extensions that save there (Mailsuite saves
 * its sign-in) then look signed out for ever. A tiny script of ours is put first in each of the extension's page
 * scripts and points the synced storage at the storage on this computer, the same as ext-shim.cjs does for the
 * extension's own pages. Done on every load, so an updated copy gets it too.
 */
const PAGE_FIX = 'gbt-storage.js';
const PAGE_FIX_CODE = `(() => { try { const s = globalThis.chrome && chrome.storage; if (!s || !s.local || s.sync === s.local) return;
  try { s.sync = s.local; } catch (e) { /* read-only */ }
  if (s.sync !== s.local) Object.defineProperty(s, 'sync', { value: s.local, configurable: true });
} catch (e) { /* leave the extension as it is */ } })();
`;
function fixPageScripts(dir) {
  try {
    const file = path.join(dir, 'manifest.json');
    const manifest = readJson(file);
    if (!manifest || !Array.isArray(manifest.content_scripts)) return;
    let changed = false;
    manifest.content_scripts.forEach((one) => {
      if (!one || !Array.isArray(one.js) || !one.js.length || one.world === 'MAIN' || one.js.includes(PAGE_FIX)) return;
      one.js.unshift(PAGE_FIX);
      changed = true;
    });
    const fix = path.join(dir, PAGE_FIX);
    if (!fs.existsSync(fix) || fs.readFileSync(fix, 'utf8') !== PAGE_FIX_CODE) fs.writeFileSync(fix, PAGE_FIX_CODE);
    if (changed) fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  } catch { /* the extension loads as it is */ }
}
async function loadInto(ses, item) {
  const have = loaded.get(ses) || new Set();
  loaded.set(ses, have);
  if (have.has(item.id)) return '';
  fixPageScripts(item.dir);
  try {
    const ext = await api(ses).loadExtension(item.dir, { allowFileAccess: false });
    have.add(item.id);
    if (ext?.id && ext.id !== item.id) item.runtimeId = ext.id;
    return '';
  } catch (e) {
    return String(e?.message || e).slice(0, 300);
  }
}
function unloadFrom(ses, item) {
  const have = loaded.get(ses);
  try { api(ses).removeExtension(item.runtimeId || item.id); } catch { /* not loaded */ }
  have?.delete(item.id);
}
/** Is this the address of a page of an extension that is added and on? (Such pages may open in a tab.) */
function isExtensionUrl(url) {
  const id = extIdOf(url);
  return !!id && readList().some((x) => x.enabled !== false && (x.runtimeId || x.id) === id);
}
/** Open one of an extension's own pages as a browser tab (in the window that is asking). */
function openExtTab(item, partition, page) {
  const main = getMain();
  if (!main || main.isDestroyed()) return false;
  if (popupWin && !popupWin.isDestroyed()) popupWin.close();
  main.webContents.send('work-browser-open-tab', `chrome-extension://${item.runtimeId || item.id}/${String(page || '').replace(/^\//, '')}`, partition || partitionOf(sessionFor(partition)));
  if (main.isMinimized()) main.restore();
  main.show(); main.focus();
  return true;
}

// ---- Chrome features the app fills in for extensions (see ext-shim.cjs) ----
const shimmed = new WeakSet();
const workersHandled = new WeakSet();
const partitionOf = (ses) => (getSessions().find(([s]) => s === ses) || [])[1] || '';
const chromeCookie = (k) => ({
  name: k.name, value: k.value, domain: k.domain || '', hostOnly: !!k.hostOnly, path: k.path || '/', secure: !!k.secure, httpOnly: !!k.httpOnly,
  session: !!k.session, sameSite: k.sameSite || 'unspecified', storeId: '0', ...(k.expirationDate ? { expirationDate: k.expirationDate } : {}),
});
// ---- GBT Apply inside GBT Office: the person is already signed in, so the extension uses that sign-in ----
// The extension never gets the token: it asks the app to make the call, and the app reads the current sign-in from
// its own window each time (so signing out of Office signs GBT Apply out at once). Only these calls are allowed.
const OFFICE_CALLS = new Set(['/autoApplyListCvs', '/autoApplyGetCv', '/autoApplyCvFile', '/autoApplyFindJobs']);
const ENTRY_KEY = 'bc21e6484530fc9d0313cb816b733396'; // the public app key every GBT client sends (not a secret)
async function officeSignIn() {
  const win = getAppWindow();
  if (!win || win.isDestroyed()) return null;
  try {
    const s = await win.webContents.executeJavaScript(`(() => { const g = (k) => localStorage.getItem(k) || '';
      return { token: g('token'), id: g('id'), username: g('username'), name: g('name'), api: String(window.API_BASE_URL || '') }; })()`, false);
    if (!s || !s.token || !s.id || !/^https?:\/\//.test(s.api)) return null;
    return s;
  } catch { return null; }
}
async function officeCall(name, arg) {
  const s = await officeSignIn();
  if (name === 'gbt.me') return { office: true, signedIn: !!s, name: s ? s.name || s.username : '', username: s ? s.username : '' };
  // gbt.api
  const p = String(arg && arg.path || '');
  if (!OFFICE_CALLS.has(p)) return { error: 'True', message: 'Not allowed' };
  if (!s) return { error: 'True', signedOut: true, message: 'Sign in to GBT Office first' };
  try {
    const res = await net.fetch(s.api.replace(/\/$/, '') + p, {
      method: 'POST',
      headers: { EntryKey: ENTRY_KEY, 'Content-Type': 'application/json', accept: 'application/json', token: s.token, id: String(s.id), username: s.username },
      body: JSON.stringify({ data: (arg && typeof arg.data === 'object' && arg.data) || {} }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) return { error: 'True', signedOut: true, message: 'Your GBT Office sign-in has ended. Sign in to GBT Office again.' };
    return json;
  } catch { return { error: 'True', message: 'Cannot reach the GBT server. Check your internet and try again.' }; }
}

/** One call from an extension's page or background worker. `extId` is the id the extension runs under. */
async function extCall(ses, extId, name, arg) {
  const item = readList().find((x) => x.enabled !== false && (x.runtimeId || x.id) === extId);
  if (!item) return null;
  if (name === 'gbt.me' || name === 'gbt.api') return isBuiltin(item.id) ? officeCall(name, arg) : null;
  const partition = partitionOf(ses);
  // the extension's own pages (options, dashboard) open as a tab of the browser, like Chrome
  const openOwn = (page) => openExtTab(item, partition, page);
  if (name === 'open') {
    let u;
    try { u = new URL(String(arg || '')); } catch { return false; }
    if (u.protocol === 'chrome-extension:' && u.hostname === extId) return openOwn(`${u.pathname}${u.search}${u.hash}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const main = getMain();
    if (main && !main.isDestroyed()) main.webContents.send('work-browser-open-tab', u.href, partition);
    return true;
  }
  if (name === 'options') return item.options ? openOwn(item.options) : false;
  // chrome.tabs.update(id, { active: true }): bring that tab of the browser to the front (Mailsuite's "Go to Gmail",
  // and every extension that switches to a tab that is already open). Only a tab of the same profile.
  if (name === 'tab.focus') {
    const wc = webContents.fromId(Number(arg) || 0);
    if (!wc || wc.isDestroyed() || wc.getType() !== 'webview' || wc.session !== ses) return false;
    const host = wc.hostWebContents;
    if (!host || host.isDestroyed()) return false;
    host.send('work-browser-focus-tab', wc.id);
    const win = BrowserWindow.fromWebContents(host);
    if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    return true;
  }
  if (name === 'sidepanel') {
    // beside the page, at the right of the browser (like Chrome's side panel)
    const page = readJson(path.join(item.dir, 'manifest.json'))?.side_panel?.default_path;
    const main = getMain();
    if (!page || !main || main.isDestroyed()) return false;
    if (popupWin && !popupWin.isDestroyed()) popupWin.close();
    main.webContents.send('work-browser-side-panel', { url: `chrome-extension://${extId}/${String(page).replace(/^\//, '')}`, partition, name: String(item.name || 'Extension').slice(0, 80), icon: item.icon || '' });
    main.show(); main.focus();
    return true;
  }
  const d = arg && typeof arg === 'object' ? arg : {};
  const str = (v) => (typeof v === 'string' ? v.slice(0, 4096) : undefined);
  if (name === 'cookies.get') {
    if (!str(d.url) || !str(d.name)) return null;
    const found = await ses.cookies.get({ url: str(d.url), name: str(d.name) });
    return found[0] ? chromeCookie(found[0]) : null;
  }
  if (name === 'cookies.getAll') {
    const filter = {};
    ['url', 'name', 'domain', 'path'].forEach((k) => { if (str(d[k])) filter[k] = str(d[k]); });
    ['secure', 'session'].forEach((k) => { if (typeof d[k] === 'boolean') filter[k] = d[k]; });
    return (await ses.cookies.get(filter)).map(chromeCookie);
  }
  if (name === 'cookies.remove') {
    if (!str(d.url) || !str(d.name)) return null;
    await ses.cookies.remove(str(d.url), str(d.name));
    return { url: str(d.url), name: str(d.name), storeId: '0' };
  }
  if (name === 'cookies.set') {
    if (!str(d.url)) return null;
    const c = { url: str(d.url), name: str(d.name) || '', value: str(d.value) || '' };
    ['domain', 'path', 'sameSite'].forEach((k) => { if (str(d[k])) c[k] = str(d[k]); });
    ['secure', 'httpOnly'].forEach((k) => { if (typeof d[k] === 'boolean') c[k] = d[k]; });
    if (Number.isFinite(d.expirationDate)) c.expirationDate = d.expirationDate;
    await ses.cookies.set(c);
    return (await ses.cookies.get({ url: c.url, name: c.name }))[0] ? chromeCookie((await ses.cookies.get({ url: c.url, name: c.name }))[0]) : null;
  }
  return null;
}
function extIdOf(url) { try { const u = new URL(String(url || '')); return u.protocol === 'chrome-extension:' ? u.hostname : ''; } catch { return ''; } }
/** Give a session the helper script, for extension pages and for background workers. */
function shimSession(ses) {
  if (shimmed.has(ses)) return;
  shimmed.add(ses);
  const filePath = path.join(__dirname, 'ext-shim.cjs');
  try {
    ses.registerPreloadScript({ type: 'frame', id: 'gbt-ext-shim-frame', filePath });
    ses.registerPreloadScript({ type: 'service-worker', id: 'gbt-ext-shim-worker', filePath });
    // a background worker asks through its own channel
    ses.serviceWorkers.on('running-status-changed', (d) => {
      if (d.runningStatus !== 'starting') return;
      const worker = ses.serviceWorkers.getWorkerFromVersionID(d.versionId);
      const id = extIdOf(worker?.scope);
      if (!worker || !id || workersHandled.has(worker)) return;
      workersHandled.add(worker);
      try { worker.ipc.handle('gbt-ext', (e, name, arg) => extCall(ses, id, String(name), arg).catch(() => null)); } catch { /* already answering */ }
    });
  } catch { /* an older app: extensions run as before */ }
}

/** Called for every work-browser session when it is first used. */
async function attach(ses) {
  ensureBuiltins();
  shimSession(ses);
  const list = readList();
  let changed = false;
  for (const item of list.filter((x) => x.enabled !== false)) {
    const before = item.runtimeId;
    const err = await loadInto(ses, item);
    if ((item.error || '') !== err) { item.error = err; changed = true; }
    if (item.runtimeId !== before) changed = true; // the id the browser gave it (a built-in extension's first load)
  }
  if (changed) writeList(list);
}
async function applyAll(item, on) {
  let err = '';
  for (const [ses] of getSessions()) {
    if (on) err = (await loadInto(ses, item)) || err;
    else unloadFrom(ses, item);
  }
  return err;
}

function publicList() {
  return readList().map(({ dir, ...x }) => ({ ...x, builtin: isBuiltin(x.id), enabled: isBuiltin(x.id) || x.enabled !== false, hasPopup: !!x.popup, hasOptions: !!x.options }));
}

async function addFromDir(srcDir, source) {
  const info = describe(srcDir);
  if (!info) throw new Error('This folder is not an extension (no manifest.json).');
  const manifest = readJson(path.join(srcDir, 'manifest.json'));
  // Chrome's id when the extension came from Chrome; otherwise a stable id from the folder name
  let id = source.id;
  if (!id || !ID_RE.test(id)) {
    const hash = require('crypto').createHash('sha256').update(manifest.key || srcDir).digest('hex').slice(0, 32);
    id = hash.replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
  }
  if (isBuiltin(id)) throw new Error(`${info.name} is already built into GBT Browser`);
  const dest = path.join(home(), id);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(home(), { recursive: true });
  // _metadata holds Chrome's own signature files, which Electron does not use
  fs.cpSync(srcDir, dest, { recursive: true, filter: (p) => path.basename(p) !== '_metadata' });
  const list = readList().filter((x) => x.id !== id);
  const item = { id, dir: dest, ...info, source: source.label, enabled: true, added: new Date().toISOString() };
  // reload a newer copy in sessions that had the old one
  for (const [ses] of getSessions()) unloadFrom(ses, item);
  item.error = await applyAll(item, true);
  list.push(item);
  writeList(list);
  return publicList();
}

// ---- from the Chrome Web Store ----
// The store's own "Add to Chrome" button only works in Chrome. The browser's "Add to GBT Browser" button fetches the
// same extension package (a .crx file: a short header, then a zip) from Google and unpacks it here.
const MAX_PACKAGE = 150 * 1024 * 1024;
const MAX_UNPACKED = 400 * 1024 * 1024;
/** Where the zip starts inside a .crx file. */
function zipStart(buf) {
  if (buf.length < 16 || buf.toString('latin1', 0, 4) !== 'Cr24') {
    if (buf.readUInt32LE(0) === 0x04034b50) return 0; // already a plain zip
    throw new Error('Google did not send an extension package');
  }
  const version = buf.readUInt32LE(4);
  if (version === 3) return 12 + buf.readUInt32LE(8);
  if (version === 2) return 16 + buf.readUInt32LE(8) + buf.readUInt32LE(12);
  throw new Error('This extension package is a kind the browser does not know');
}
/** Unpack a zip held in memory into a folder (stored and deflated files; nothing may land outside the folder). */
function unzipTo(zip, dest) {
  let end = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65535); i -= 1) { if (zip.readUInt32LE(i) === 0x06054b50) { end = i; break; } }
  if (end < 0) throw new Error('The extension package is damaged');
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  let total = 0;
  const root = path.resolve(dest) + path.sep;
  for (let n = 0; n < count; n += 1) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('The extension package is damaged');
    const method = zip.readUInt16LE(at + 10);
    const packed = zip.readUInt32LE(at + 20);
    const size = zip.readUInt32LE(at + 24);
    const nameLen = zip.readUInt16LE(at + 28);
    const extraLen = zip.readUInt16LE(at + 30);
    const noteLen = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extraLen + noteLen;
    const target = path.resolve(dest, name);
    if (!(target + path.sep).startsWith(root)) throw new Error('The extension package is not safe to unpack');
    if (name.endsWith('/')) { fs.mkdirSync(target, { recursive: true }); continue; }
    total += size;
    if (total > MAX_UNPACKED) throw new Error('This extension is too large');
    const dataAt = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(dataAt, dataAt + packed);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: MAX_UNPACKED });
    else throw new Error('The extension package is packed in a way the browser cannot open');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
}
async function addFromStore(id) {
  if (!ID_RE.test(String(id))) throw new Error('This is not an extension page');
  const url = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${encodeURIComponent(process.versions.chrome || '120.0.0.0')}&acceptformat=crx2,crx3&x=${encodeURIComponent(`id=${id}&uc`)}`;
  let res;
  try { res = await net.fetch(url, { redirect: 'follow' }); } catch { throw new Error('Could not reach the Chrome Web Store. Check the internet connection.'); }
  if (!res.ok) throw new Error(res.status === 204 || res.status === 404 ? 'This extension cannot be added outside Chrome' : `The Chrome Web Store answered with an error (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('This extension cannot be added outside Chrome');
  if (buf.length > MAX_PACKAGE) throw new Error('This extension is too large');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gbt-ext-'));
  try {
    unzipTo(buf.subarray(zipStart(buf)), tmp);
    const manifest = readJson(path.join(tmp, 'manifest.json'));
    if (manifest?.theme) throw new Error('This is a Chrome theme, not an extension');
    return await addFromDir(tmp, { id, label: 'Chrome Web Store' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- popups and options pages ----
function sessionFor(partition) {
  const all = getSessions();
  return (all.find(([, p]) => p === partition) || all[0] || [])[0] || null;
}
let popupWin = null;
const pageWins = new Map(); // extension id → its open page window
function openExtPage(item, partition, page, near) {
  const ses = sessionFor(partition);
  const main = getMain();
  if (!ses || !main) return false;
  if (popupWin && !popupWin.isDestroyed()) popupWin.close();
  const popup = !!near;
  // an extension's own page (options, dashboard): one window per extension, shown again with the new page
  const target = `chrome-extension://${item.runtimeId || item.id}/${page}`;
  const open = !popup && pageWins.get(item.id);
  if (open && !open.isDestroyed()) {
    if (open.webContents.getURL() !== target) open.loadURL(target).catch(() => { });
    if (open.isMinimized()) open.restore();
    open.show(); open.focus();
    return true;
  }
  const win = new BrowserWindow({
    width: popup ? 360 : 960, height: popup ? 480 : 720, show: false,
    parent: popup ? main : undefined, frame: !popup, resizable: !popup, skipTaskbar: popup,
    title: item.name, autoHideMenuBar: true,
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, enablePreferredSizeMode: popup },
  });
  if (popup) {
    const b = main.getContentBounds();
    const area = screen.getDisplayMatching(b).workArea;
    const x = Math.max(area.x, Math.min(b.x + Math.round(near.x) - 360, area.x + area.width - 360));
    const y = Math.max(area.y, Math.min(b.y + Math.round(near.y), area.y + area.height - 480));
    win.setPosition(x, y);
    // closes like Chrome's when the person clicks elsewhere (not in the first moment, while the click that opened it settles)
    let shownAt = Infinity;
    win.on('show', () => { shownAt = Date.now(); win.focus(); });
    win.on('blur', () => { if (Date.now() - shownAt > 600 && !win.isDestroyed()) win.close(); });
    const closeOnMain = () => { if (Date.now() - shownAt > 600 && !win.isDestroyed()) win.close(); };
    main.on('focus', closeOnMain);
    win.on('closed', () => main.removeListener('focus', closeOnMain));
    popupWin = win;
    // Fit the pop-up to its page, like Chrome: Chromium reports the size the page needs (also later, when the
    // extension draws its screen after loading or changes it), within Chrome's limits of 25×25 to 800×600.
    const place = (w, h) => {
      if (win.isDestroyed()) return;
      const width = Math.min(800, Math.max(25, Math.round(w) || 360));
      const height = Math.min(600, Math.max(25, Math.round(h) || 480));
      // the right edge stays under the puzzle button
      const px = Math.max(area.x, Math.min(b.x + Math.round(near.x) - width, area.x + area.width - width));
      const py = Math.max(area.y, Math.min(b.y + Math.round(near.y), area.y + area.height - height));
      win.setContentBounds({ x: px, y: py, width, height });
    };
    let sized = false;
    win.webContents.on('preferred-size-changed', (e, size) => {
      if (!size || size.width < 25 || size.height < 25) return; // an empty page before the extension draws
      sized = true;
      place(size.width, size.height);
      if (!win.isDestroyed() && !win.isVisible()) win.show();
    });
    // A page that never reports a size (or stays empty): measure it once and show it anyway
    win.webContents.on('did-finish-load', () => setTimeout(async () => {
      if (win.isDestroyed() || sized) return;
      try {
        const s = await win.webContents.executeJavaScript('[document.documentElement.scrollWidth, document.documentElement.scrollHeight]');
        place(s[0], s[1]);
      } catch { /* keep the default size */ }
      if (!win.isDestroyed() && !win.isVisible()) win.show();
    }, 700));
  } else {
    pageWins.set(item.id, win);
    win.on('closed', () => { if (pageWins.get(item.id) === win) pageWins.delete(item.id); });
    win.once('ready-to-show', () => win.show());
  }
  // links from the popup open as tabs in the work browser (same profile)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) main.webContents.send('work-browser-open-tab', url, partition);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('chrome-extension://')) { e.preventDefault(); if (/^https?:\/\//i.test(url)) main.webContents.send('work-browser-open-tab', url, partition); }
  });
  win.loadURL(target).catch(() => { if (!win.isDestroyed()) win.close(); });
  return true;
}

// ---- IPC ----
function setup({ mainWindow, sessions, isAppContents }) {
  getSessions = sessions;
  ensureBuiltins();
  // the app's own window, or a browser profile's window: pop-ups and dialogs open over the window that asked
  let asking = null;
  getMain = () => (asking && !asking.isDestroyed() ? asking : mainWindow());
  getAppWindow = mainWindow;
  const fromApp = (e) => {
    if (isAppContents) return isAppContents(e.sender);
    const m = mainWindow(); return !!m && !m.isDestroyed() && e.sender === m.webContents;
  };
  const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
    if (!fromApp(e)) return { ok: false, message: 'Not allowed' };
    asking = BrowserWindow.fromWebContents(e.sender);
    try { return { ok: true, data: await fn(...args) }; } catch (err) { return { ok: false, message: String(err?.message || err) }; }
  });

  // an extension's own page (pop-up, options) asks for a Chrome feature the app fills in
  ipcMain.handle('gbt-ext', (e, name, arg) => {
    const id = extIdOf(e.senderFrame?.url || e.sender.getURL());
    if (!id || !getSessions().some(([s]) => s === e.sender.session)) return null;
    // the tab opens in the window the call came from: the one holding the tab, or the one under the pop-up
    const hostPage = e.sender.hostWebContents;
    const own = BrowserWindow.fromWebContents(hostPage && !hostPage.isDestroyed() ? hostPage : e.sender);
    asking = (hostPage ? own : own?.getParentWindow()) || null;
    return extCall(e.sender.session, id, String(name), arg).catch(() => null);
  });

  handle('wbx-list', () => publicList());
  // Extensions installed in Chrome on this computer, per Chrome profile
  handle('wbx-chrome', () => {
    const root = chromeRoot();
    if (!fs.existsSync(root)) return { found: false, profiles: [] };
    const names = readJson(path.join(root, 'Local State'))?.profile?.info_cache || {};
    const have = new Set(readList().map((x) => x.id));
    const dirs = fs.readdirSync(root).filter((d) => PROFILE_DIR_RE.test(d) && fs.existsSync(path.join(root, d, 'Extensions')));
    const profiles = dirs.map((d) => {
      const extRoot = path.join(root, d, 'Extensions');
      const items = fs.readdirSync(extRoot).filter((id) => ID_RE.test(id)).map((id) => {
        const vdir = newestVersionDir(path.join(extRoot, id));
        const info = vdir && describe(vdir);
        return info ? { id, name: info.name, version: info.version, description: info.description, icon: info.icon, added: have.has(id) } : null;
      }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
      return { dir: d, name: names[d]?.name || d, items };
    }).filter((p) => p.items.length);
    return { found: true, profiles };
  });
  handle('wbx-add-chrome', async (profileDir, id) => {
    if (!PROFILE_DIR_RE.test(String(profileDir)) || !ID_RE.test(String(id))) throw new Error('Not a Chrome extension');
    const vdir = newestVersionDir(path.join(chromeRoot(), profileDir, 'Extensions', id));
    if (!vdir) throw new Error('This extension is no longer in Chrome');
    return addFromDir(vdir, { id, label: 'Chrome' });
  });
  handle('wbx-add-store', (id) => addFromStore(String(id || '')));
  handle('wbx-add-folder', async () => {
    const r = await dialog.showOpenDialog(getMain(), { title: 'Choose an unpacked extension folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return addFromDir(r.filePaths[0], { label: 'Folder' });
  });
  handle('wbx-enable', async (id, on) => {
    const list = readList();
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error('Extension not found');
    if (isBuiltin(id)) throw new Error(`${item.name} is built into GBT Browser and is always on`);
    item.enabled = !!on;
    item.error = await applyAll(item, !!on);
    writeList(list);
    return publicList();
  });
  handle('wbx-remove', (id) => {
    const list = readList();
    const item = list.find((x) => x.id === id);
    if (!item) return publicList();
    if (isBuiltin(id)) throw new Error(`${item.name} is built into GBT Browser and cannot be removed`);
    for (const [ses] of getSessions()) unloadFrom(ses, item);
    if (item.dir && path.dirname(item.dir) === home()) fs.rmSync(item.dir, { recursive: true, force: true });
    writeList(list.filter((x) => x.id !== id));
    return publicList();
  });
  handle('wbx-open', (id, partition, kind, near) => {
    const item = readList().find((x) => x.id === id && x.enabled !== false);
    if (!item) throw new Error('Extension not found');
    const page = kind === 'options' ? item.options : item.popup;
    if (!page) throw new Error(kind === 'options' ? 'This extension has no options page' : 'This extension has no pop-up; it works inside the pages you open');
    if (kind === 'options') return openExtTab(item, String(partition || ''), page);
    return openExtPage(item, String(partition || ''), page, { x: Number(near?.x) || 0, y: Number(near?.y) || 0 });
  });
}

module.exports = { setup, attach, isExtensionUrl };
