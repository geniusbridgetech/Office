// ---------------- Work browser extensions (Chrome plugins) ----------------
// The person can add Chrome extensions to the work browser: copied from the Chrome already installed on this computer
// (no download), or from an unpacked extension folder they choose. Each one is copied into the app's own folder, so it
// keeps working if Chrome changes or removes it, and is loaded into every work-browser profile.
// Electron runs only part of Chrome's extension system: page scripts, popups and options pages work; some features
// (for example the side panel, or opening its own tabs) may not.
const { app, ipcMain, dialog, BrowserWindow, nativeImage, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ID_RE = /^[a-p]{32}$/;
const PROFILE_DIR_RE = /^(Default|Profile \d{1,4})$/;
let getMain = () => null;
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
async function loadInto(ses, item) {
  const have = loaded.get(ses) || new Set();
  loaded.set(ses, have);
  if (have.has(item.id)) return '';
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
/** Called for every work-browser session when it is first used. */
async function attach(ses) {
  const list = readList();
  let changed = false;
  for (const item of list.filter((x) => x.enabled !== false)) {
    const err = await loadInto(ses, item);
    if ((item.error || '') !== err) { item.error = err; changed = true; }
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
  return readList().map(({ dir, ...x }) => ({ ...x, enabled: x.enabled !== false, hasPopup: !!x.popup, hasOptions: !!x.options }));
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

// ---- popups and options pages ----
function sessionFor(partition) {
  const all = getSessions();
  return (all.find(([, p]) => p === partition) || all[0] || [])[0] || null;
}
let popupWin = null;
function openExtPage(item, partition, page, near) {
  const ses = sessionFor(partition);
  const main = getMain();
  if (!ses || !main) return false;
  if (popupWin && !popupWin.isDestroyed()) popupWin.close();
  const popup = !!near;
  const win = new BrowserWindow({
    width: popup ? 360 : 960, height: popup ? 480 : 720, show: false,
    parent: popup ? main : undefined, frame: !popup, resizable: !popup, skipTaskbar: popup,
    title: item.name, autoHideMenuBar: true,
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false },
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
    // fit the popup to its page, like Chrome
    win.webContents.on('did-finish-load', async () => {
      try {
        const s = await win.webContents.executeJavaScript('[Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0), Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)]');
        if (!win.isDestroyed()) win.setContentSize(Math.min(800, Math.max(200, s[0] || 360)), Math.min(600, Math.max(80, s[1] || 480)));
      } catch { /* keep the default size */ }
      if (!win.isDestroyed()) win.show();
    });
  } else {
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
  win.loadURL(`chrome-extension://${item.runtimeId || item.id}/${page}`).catch(() => { if (!win.isDestroyed()) win.close(); });
  return true;
}

// ---- IPC ----
function setup({ mainWindow, sessions, isAppContents }) {
  getSessions = sessions;
  // the app's own window, or a browser profile's window: pop-ups and dialogs open over the window that asked
  let asking = null;
  getMain = () => (asking && !asking.isDestroyed() ? asking : mainWindow());
  const fromApp = (e) => {
    if (isAppContents) return isAppContents(e.sender);
    const m = mainWindow(); return !!m && !m.isDestroyed() && e.sender === m.webContents;
  };
  const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
    if (!fromApp(e)) return { ok: false, message: 'Not allowed' };
    asking = BrowserWindow.fromWebContents(e.sender);
    try { return { ok: true, data: await fn(...args) }; } catch (err) { return { ok: false, message: String(err?.message || err) }; }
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
  handle('wbx-add-folder', async () => {
    const r = await dialog.showOpenDialog(getMain(), { title: 'Choose an unpacked extension folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return addFromDir(r.filePaths[0], { label: 'Folder' });
  });
  handle('wbx-enable', async (id, on) => {
    const list = readList();
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error('Extension not found');
    item.enabled = !!on;
    item.error = await applyAll(item, !!on);
    writeList(list);
    return publicList();
  });
  handle('wbx-remove', (id) => {
    const list = readList();
    const item = list.find((x) => x.id === id);
    if (!item) return publicList();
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
    const pos = kind === 'options' ? null : { x: Number(near?.x) || 0, y: Number(near?.y) || 0 };
    return openExtPage(item, String(partition || ''), page, pos);
  });
}

module.exports = { setup, attach };
