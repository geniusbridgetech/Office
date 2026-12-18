const { app, BrowserWindow, ipcMain, shell, Notification, nativeImage, session, powerMonitor, Menu, powerSaveBlocker, dialog } = require('electron');

// Minimized or behind other windows, the app must keep its live connection, so messages and alerts still pop and sound.
// Without this, Chromium slows background windows down and macOS App Nap / Windows efficiency mode put the app to sleep:
// the connection drops and messages sent meanwhile never notify.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const path = require('path');
const fs = require('fs');
const { pathToFileURL, fileURLToPath } = require('url');
const { startWithUpdateCheck } = require('./updater.cjs');
const workExtensions = require('./extensions.cjs');
const workPasswords = require('./passwords.cjs');
const workAutofill = require('./autofill.cjs');
const workRemote = require('./remote.cjs');
const workAutoApply = require('./autoApply.cjs');

let mainWindow = null;
// Windows: the app's taskbar id, the same as its Start menu shortcut (build.appId), so they share one taskbar button
if (process.platform === 'win32') app.setAppUserModelId('com.geniusbridgetech.office');

// ---------------- Close password ----------------
// While a recruiter is signed in (the page turns closeGuard on), closing or quitting the app is held back and the page
// asks for the close password; without it the person can only minimise. The computer shutting down or restarting,
// and installing an update, always close the app.
let closeGuard = false;
let allowClose = false;
global.gbtAllowQuit = () => { allowClose = true; };
function holdClose(e) {
  if (allowClose || !closeGuard || !mainWindow || mainWindow.isDestroyed()) return;
  e.preventDefault();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('close-requested');
}
ipcMain.on('close-guard', (event, on) => { closeGuard = !!on; });
ipcMain.on('close-confirmed', () => { allowClose = true; app.quit(); });
// Installing an update restarts the app: never held back
try { require('electron').autoUpdater.on('before-quit-for-update', () => { allowClose = true; }); } catch { /* no updater here */ }
app.on('before-quit', holdClose);

const isDev = process.env.ELECTRON_DEV === 'true' || !app.isPackaged;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: -1000, y: -1000 },
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
      webviewTag: true, // the in-app work browser (see hardenWorkBrowser below)
      backgroundThrottling: false // keep the live connection (messages, alerts) running while minimized
    },
    icon: path.join(__dirname, '../public/icon.png')
  });

  // Load app
  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('close', holdClose);
  // Windows: the computer is shutting down or the person is signing out of Windows
  mainWindow.on('session-end', () => { allowClose = true; });
  // A page reload signs the guard off until the page turns it on again (and the browser keys)
  const mainContents = mainWindow.webContents;
  mainContents.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { closeGuard = false; keysOn.delete(mainContents.id); } });
  // Chrome-style keys while the Browser page is open (⌘T, ⌘W, ⌘F, ⌘D …)
  appKeys(mainContents);
  spellingMenu(mainContents);

  // Send window state changes to renderer
  mainWindow.on('maximize', () => {
    mainWindow.webContents.send('window-state-changed', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow.webContents.send('window-state-changed', false);
  });

  // Open target="_blank" links in default external browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ---------------- Work browser (the <webview> tabs on the Browser page) ----------------
// Websites opened there are outside pages: they get no access to the app, to Node, or to the computer's
// camera, microphone, location or notifications, and they keep their own cookies apart from the app's.
const WORK_BROWSER_PARTITION = 'persist:gbt-work-browser';

// Chrome-style keyboard shortcuts for the work browser. Only while the Browser page says it is open; the key is
// taken away from the page and the app menu, and its name is sent to the Browser page, which does the work.
// Which app pages (the main window and each profile window) have the Browser open and want the keys
const keysOn = new Set();
ipcMain.on('work-browser-keys', (e, on) => { if (!isAppContents(e.sender)) return; if (on) keysOn.add(e.sender.id); else keysOn.delete(e.sender.id); });
function workBrowserKey(input) {
  if (input.type !== 'keyDown') return '';
  const key = String(input.key || '');
  const k = key.toLowerCase();
  const mac = process.platform === 'darwin';
  const mod = mac ? input.meta : input.control;
  if (key === 'F5') return input.shift || input.control ? 'hard-reload' : 'reload';
  if (key === 'F3') return input.shift ? 'find-prev' : 'find-next';
  if (key === 'F6' && !mod && !input.alt) return 'focus-address';
  if (input.control && key === 'Tab') return input.shift ? 'prev-tab' : 'next-tab';
  // Ctrl+PageDown / PageUp: the next / previous tab; with Shift the tab itself moves right / left
  if (input.control && !input.alt && (key === 'PageDown' || key === 'PageUp')) {
    if (input.shift) return key === 'PageDown' ? 'move-tab-right' : 'move-tab-left';
    return key === 'PageDown' ? 'next-tab' : 'prev-tab';
  }
  if (!mac && input.control && !input.alt && key === 'F4') return 'close-tab';
  // Windows and Linux: Alt+Left / Right (back, forward), Alt+Home (home page), Alt+D (address box)
  if (!mac && input.alt && !input.control && !input.shift && !input.meta) return { arrowleft: 'back', arrowright: 'forward', home: 'home', d: 'focus-address' }[k] || '';
  // Mac: ⌥⌘→ / ⌥⌘← (next / previous tab)
  if (mac && input.meta && input.alt && !input.shift) return { arrowright: 'next-tab', arrowleft: 'prev-tab', u: 'view-source', 'ü': 'view-source' }[k] || (input.code === 'KeyU' ? 'view-source' : '');
  if (!mod || input.alt) return '';
  if (k === '=' || k === '+') return 'zoom-in';
  if (input.shift && (key === 'Delete' || key === 'Backspace')) return 'clear-data';
  if (input.shift) return { t: 'reopen-tab', n: 'incognito', b: 'bookmarks-bar', ...(mac ? { j: 'downloads' } : {}), r: 'hard-reload', g: 'find-prev', ']': 'next-tab', '}': 'next-tab', '[': 'prev-tab', '{': 'prev-tab', ...(mac ? { h: 'home' } : {}) }[k] || '';
  if (/^[1-8]$/.test(k)) return `tab-${k}`;
  return {
    t: 'new-tab', o: 'open-file', n: 'new-window', w: 'close-tab', l: 'focus-address', e: 'focus-address', r: 'reload', f: 'find', g: 'find-next', d: 'bookmark', p: 'print',
    '-': 'zoom-out', '0': 'zoom-reset', '9': 'tab-last', '[': 'back', ']': 'forward', ...(mac ? { y: 'history' } : { h: 'history', j: 'downloads', u: 'view-source' }),
  }[k] || '';
}
function sendWorkBrowserKey(e, input, host) {
  if (!host || host.isDestroyed() || !keysOn.has(host.id)) return false;
  const name = workBrowserKey(input);
  if (!name) return false;
  e.preventDefault();
  host.send('work-browser-key', name);
  return true;
}

// ---------------- App size (Ctrl/Cmd + / - / 0) ----------------
// Makes the whole app bigger or smaller, like Chrome's zoom. One size for every app window, remembered between
// starts. On the Browser page the same keys zoom the web page instead (see workBrowserKey).
const ZOOM_STEPS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];
const zoomFile = () => path.join(app.getPath('userData'), 'app-zoom.json');
let appZoom = 100;
try { const z = Number(JSON.parse(require('fs').readFileSync(zoomFile(), 'utf8')).percent); if (ZOOM_STEPS.includes(z)) appZoom = z; } catch { /* first start */ }
function appWindows() { return [mainWindow, ...profileWindows.values()].filter((w) => w && !w.isDestroyed()); }
function applyZoom(wc) { if (wc && !wc.isDestroyed()) wc.setZoomFactor(appZoom / 100); }
function setAppZoom(percent, from) {
  appZoom = percent;
  appWindows().forEach((w) => applyZoom(w.webContents));
  try { require('fs').writeFileSync(zoomFile(), JSON.stringify({ percent })); } catch { /* not saved */ }
  if (from && !from.isDestroyed()) from.send('app-zoom', percent);
}
function appZoomKey(e, input, wc) {
  if (input.type !== 'keyDown') return;
  const mod = process.platform === 'darwin' ? input.meta : input.control;
  if (!mod || input.alt) return;
  const k = String(input.key || '');
  let next = null;
  const at = ZOOM_STEPS.indexOf(appZoom) < 0 ? ZOOM_STEPS.indexOf(100) : ZOOM_STEPS.indexOf(appZoom);
  if (k === '=' || k === '+') next = ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, at + 1)];
  else if (k === '-' || k === '_') next = ZOOM_STEPS[Math.max(0, at - 1)];
  else if (k === '0' && !input.shift) next = 100;
  if (next == null) return;
  e.preventDefault();
  setAppZoom(next, wc);
}
// The app's own pages: browser keys first (on the Browser page), else the app size keys
function appKeys(wc) {
  wc.on('before-input-event', (e, input) => { if (!sendWorkBrowserKey(e, input, wc)) appZoomKey(e, input, wc); });
  wc.on('did-finish-load', () => applyZoom(wc));
}
const isWebUrl = (url) => /^https?:\/\//i.test(String(url || ''));

// ---------------- Files from this computer in the work browser ----------------
// A PDF, picture, text or web page saved on this computer opens in a tab (typed in the address bar, picked with
// "Open file", or sent by the computer's "Open with" list). Only these kinds; programs and folders never open.
const DOC_TYPES = ['pdf', 'html', 'htm', 'txt', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'json', 'xml', 'csv', 'log', 'md', 'mp4', 'webm', 'mp3', 'wav'];
const isDocPath = (file) => DOC_TYPES.includes(path.extname(String(file || '')).slice(1).toLowerCase());
const isLocalDoc = (url) => {
  try { const u = new URL(String(url || '')); return u.protocol === 'file:' && isDocPath(fileURLToPath(u)); } catch { return false; }
};
// a website, a document from this computer, or a page of an extension that was added (its options, its dashboard)
/** "View page source": the text of a web page, in a tab of its own */
const isSourceUrl = (url) => /^view-source:https?:\/\//i.test(String(url || ''));
const canOpenInTab = (url) => isSourceUrl(url) || canOpenInTabPlain(url);
const canOpenInTabPlain = (url) => isWebUrl(url) || isLocalDoc(url) || workExtensions.isExtensionUrl(url);
/** A file on disk → its address for a tab ('' when it is missing or not a kind the browser shows). */
function docUrl(file) {
  try {
    const full = path.resolve(String(file || ''));
    if (!isDocPath(full) || !fs.statSync(full).isFile()) return '';
    return pathToFileURL(full).href;
  } catch { return ''; }
}
// Files waiting for the Browser page (the app may still be starting, or the person has not signed in yet)
const waitingFiles = [];
function bringForward() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}
function openFiles(files) {
  const urls = (files || []).map(docUrl).filter(Boolean);
  if (!urls.length) return false;
  urls.forEach((u) => { if (!waitingFiles.includes(u)) waitingFiles.push(u); });
  if (mainWindow && !mainWindow.isDestroyed()) { bringForward(); mainWindow.webContents.send('work-browser-files'); }
  return true;
}
/** The files named when the app was started ("Open with" on Windows and Linux). */
const filesInArgs = (argv) => (argv || []).slice(1).filter((a) => a && !String(a).startsWith('-') && isDocPath(a));
ipcMain.handle('work-browser-take-files', (e) => (mainWindow && !mainWindow.isDestroyed() && e.sender === mainWindow.webContents ? waitingFiles.splice(0) : []));
ipcMain.handle('work-browser-waiting-files', (e) => (isAppContents(e.sender) ? waitingFiles.length : 0));
// "Open file": pick files from this computer. What the browser can show comes back as tab addresses; anything else
// (Word, Excel …) opens in its own program.
ipcMain.handle('work-browser-pick-file', async (e) => {
  if (!isAppContents(e.sender)) return [];
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    title: 'Open file',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Documents and pictures', extensions: [...DOC_TYPES, 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf'] }, { name: 'All files', extensions: ['*'] }],
  });
  if (r.canceled) return [];
  const urls = [];
  for (const f of r.filePaths.slice(0, 20)) {
    const u = docUrl(f);
    if (u) urls.push(u);
    else if (/\.(docx?|xlsx?|pptx?|rtf|odt|ods)$/i.test(f)) shell.openPath(f).catch(() => { });
  }
  return urls;
});
// A typed address like C:\Users\me\cv.pdf or /Users/me/cv.pdf → its tab address ('' when it is not such a file)
ipcMain.handle('work-browser-file-url', (e, text) => (isAppContents(e.sender) ? docUrl(String(text || '').slice(0, 2000)) : ''));
// Mac: "Open with" and files dropped on the Dock icon
app.on('open-file', (e, file) => { e.preventDefault(); openFiles([file]); });
// One copy of the app: opening a file while it is running brings it forward and opens the file there
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', (e, argv) => { if (!openFiles(filesInArgs(argv))) bringForward(); });
openFiles(filesInArgs(process.argv));

// ---------------- Spelling and right-click in text boxes ----------------
// Right-click in a text box of the app's own pages: suggested spellings for a misspelled word (one click fixes
// it), "Add to dictionary", then Cut / Copy / Paste / Select all. Selected text elsewhere gets Copy. The page
// decides which boxes are checked (the "Check spelling" preference turns the red underline off everywhere).
// Web pages in the work browser keep their own menu (WorkBrowser.js).
function spellingMenu(wc) {
  wc.on('context-menu', async (e, params) => {
    const items = [];
    const addWord = (w) => {
      try { wc.session.addWordToSpellCheckerDictionary(w); } catch { /* not saved */ }
      if (!wc.isDestroyed()) wc.executeJavaScript(`window.__gbtSpellingAdd && window.__gbtSpellingAdd(${JSON.stringify(w)})`).catch(() => { });
    };
    let word = params.misspelledWord;
    let tips = (params.dictionarySuggestions || []).slice(0, 6);
    let fix = (tip) => { if (!wc.isDestroyed()) wc.replaceMisspelling(tip); };
    // The computer's checker found nothing (macOS accepts words like "waring"): ask the app's own dictionary about
    // the word under the pointer (right-click selects it)
    const picked = String(params.selectionText || '').trim();
    if (params.isEditable && params.spellcheckEnabled !== false && (!word || !tips.length) && /^[A-Za-z][A-Za-z'’-]{1,40}$/.test(picked)) {
      try {
        const own = await wc.executeJavaScript(`window.__gbtSpelling ? window.__gbtSpelling(${JSON.stringify(picked)}) : null`);
        if (Array.isArray(own)) { word = picked; tips = own.map(String).slice(0, 6); fix = (tip) => { if (!wc.isDestroyed()) wc.replace(tip); }; }
      } catch { /* page busy */ }
    }
    if (word) {
      tips.forEach((tip) => items.push({ label: tip, click: () => fix(tip) }));
      if (!tips.length) items.push({ label: 'No suggestions', enabled: false });
      items.push({ label: 'Add to dictionary', click: () => addWord(word) });
      items.push({ type: 'separator' });
    }
    const f = params.editFlags || {};
    if (params.isEditable) {
      items.push(
        { label: 'Cut', role: 'cut', enabled: !!f.canCut },
        { label: 'Copy', role: 'copy', enabled: !!f.canCopy },
        { label: 'Paste', role: 'paste', enabled: !!f.canPaste },
        { type: 'separator' },
        { label: 'Select all', role: 'selectAll', enabled: f.canSelectAll !== false }
      );
    } else if (String(params.selectionText || '').trim()) {
      items.push({ label: 'Copy', role: 'copy' });
    }
    if (!items.length) return;
    Menu.buildFromTemplate(items).popup({ window: BrowserWindow.fromWebContents(wc) || undefined });
  });
}
ipcMain.on('spelling-add-word', (e, word) => {
  const w = String(word || '').trim();
  if (isAppContents(e.sender) && /^[\p{L}'’-]{1,60}$/u.test(w)) { try { e.sender.session.addWordToSpellCheckerDictionary(w); } catch { /* not saved */ } }
});
// The computer's dictionary; on Windows and Linux British and American English (macOS picks its own languages)
function setupSpelling() {
  const ses = session.defaultSession;
  try { ses.setSpellCheckerEnabled(true); } catch { /* no spellchecker here */ }
  if (process.platform === 'darwin') return;
  try {
    const have = ses.availableSpellCheckerLanguages || [];
    const langs = ['en-GB', 'en-US'].filter((l) => have.includes(l));
    if (langs.length) ses.setSpellCheckerLanguages(langs);
  } catch { /* keep the default */ }
}

// Profiles: each one has its own cookies and sign-ins (persist:gbt-work-browser-p<id>); the first is the default.
const PROFILE_PARTITION = /^persist:gbt-work-browser(-p[a-z0-9]{1,24})?$/;
// Incognito windows share one storage that lives in memory only: nothing of it is written to this computer, and it
// is emptied when the last Incognito window closes. Extensions do not run there (as in Chrome).
const INCOGNITO_PARTITION = 'gbt-work-browser-incognito';
const okPartition = (name) => PROFILE_PARTITION.test(String(name || '')) || name === INCOGNITO_PARTITION;
const hardened = new Map(); // session → partition name
function lockSession(partition) {
  const ses = session.fromPartition(partition);
  if (hardened.has(ses)) return ses;
  // storage-access: a box inside a page (Google reCAPTCHA, "Are you human") uses its own cookies, as Chrome lets it.
  // Refused, the check can never remember the person passed it and keeps failing (job sites: Greenhouse, Rippling …).
  const allowed = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'storage-access', 'top-level-storage-access']);
  // Dev only (GBT_TAB_LOG): which permissions a site asked for and was refused, to find why a site fails here
  const permLog = (kind, permission, origin) => {
    if (!process.env.GBT_TAB_LOG || allowed.has(permission)) return;
    try { fs.appendFileSync(process.env.GBT_TAB_LOG, `${new Date().toISOString().slice(11, 19)} PERM ${kind} ${permission} ${String(origin || '').slice(0, 120)}\n`); } catch { /* ignore */ }
  };
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => { permLog('ask', permission, details?.requestingUrl); callback(allowed.has(permission)); });
  ses.setPermissionCheckHandler((webContents, permission, origin) => { permLog('check', permission, origin); return allowed.has(permission); });
  hardened.set(ses, partition);
  // Look like plain Chrome to websites. With "Electron/…" or the app's own name in the browser name, Teams shows a
  // blank page and Google, Microsoft and others refuse to sign in ("this browser may not be secure").
  try {
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const names = [app.getName(), String(app.getName() || '').replace(/\s+/g, '')].filter(Boolean).map(esc);
    let ua = ses.getUserAgent().replace(/\sElectron\/[\d.]+/i, '');
    for (const n of names) ua = ua.replace(new RegExp(`\\s${n}\\/[\\w.-]+`, 'i'), '');
    ses.setUserAgent(ua);
  } catch { /* keep the default */ }
  // the Chrome Web Store's Chrome-only features would close the app (see webstore-guard.cjs)
  try { ses.registerPreloadScript({ type: 'frame', id: 'gbt-webstore-guard', filePath: path.join(__dirname, 'webstore-guard.cjs') }); } catch { /* older app */ }
  if (partition !== INCOGNITO_PARTITION) workExtensions.attach(ses).catch(() => { }); // the Chrome extensions the person added
  if (partition !== INCOGNITO_PARTITION) workPasswords.attach(ses);                   // saved passwords: fill, and offer to save
  watchDownloads(ses, partition);
  return ses;
}

// Dev only (GBT_TAB_LOG=<file>): what a website in a tab complains about, to find why a site fails here.
// Email addresses and long numbers are hidden.
const devLogged = new Set();
function devTabLog(contents) {
  const file = process.env.GBT_TAB_LOG;
  const mask = (s) => String(s || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>').replace(/\b\d{6,}\b/g, '<num>').slice(0, 400);
  const out = (...a) => { try { fs.appendFileSync(file, `${new Date().toISOString().slice(11, 19)} ${a.map(mask).join(' ')}\n`); } catch { /* ignore */ } };
  contents.on('console-message', (e, level, message) => { if (level >= 2) out('CONSOLE', level === 3 ? 'error' : 'warn', message); });
  contents.on('did-fail-load', (e, code, desc, url, main) => out('LOADFAIL', code, desc, main ? 'page' : 'frame', url));
  contents.on('did-navigate', (e, url) => out('NAV', url));
  const ses = contents.session;
  if (devLogged.has(ses)) return;
  devLogged.add(ses);
  const skip = /googletagmanager|google-analytics|pendo|cookielaw|\.(woff2?|png|jpe?g|gif|svg|css)(\?|$)/i;
  ses.webRequest.onCompleted((d) => { if (!skip.test(d.url) && (d.statusCode >= 400 || d.method !== 'GET')) out('RESP', d.method, d.statusCode, d.resourceType, d.url); });
  ses.webRequest.onErrorOccurred((d) => { if (!skip.test(d.url)) out('FAIL', d.method, d.error, d.resourceType, d.url); });
}

function hardenWorkBrowser() {
  lockSession(WORK_BROWSER_PARTITION);

  app.on('web-contents-created', (event, contents) => {
    // The app's own window may only attach a locked-down web page
    contents.on('will-attach-webview', (e, webPreferences, params) => {
      delete webPreferences.preload;
      webPreferences.nodeIntegration = false;
      webPreferences.nodeIntegrationInSubFrames = false;
      webPreferences.contextIsolation = true;
      webPreferences.sandbox = true;
      webPreferences.webSecurity = true;
      // A profile's own storage, or the default one; never the app's own storage
      const partition = okPartition(params.partition) ? params.partition : WORK_BROWSER_PARTITION;
      lockSession(partition);
      params.partition = partition;
      if (!canOpenInTab(params.src) && params.src !== 'about:blank') e.preventDefault();
    });
    if (contents.getType() !== 'webview') return;
    if (process.env.GBT_TAB_LOG) devTabLog(contents); // dev only: website errors written to a file
    // Inside a tab: links that want a new window open as a new tab; only web addresses load
    contents.setWindowOpenHandler(({ url, disposition, features }) => {
      const host = contents.hostWebContents;
      // A real pop-up (window.open with a size: "Continue with Google", PayPal, a site's own sign-in box) opens as a
      // small window that stays joined to the page that opened it. Opened as a tab it would lose that link and the
      // sign-in would end on a white page. It gets the page's own profile and the same locks as a tab.
      if (disposition === 'new-window' && (isWebUrl(url) || url === 'about:blank' || !url)) {
        const size = (name, fallback, min, max) => {
          const m = new RegExp(`(?:^|,)\\s*${name}\\s*=\\s*(\\d+)`, 'i').exec(String(features || ''));
          return Math.min(max, Math.max(min, m ? parseInt(m[1], 10) : fallback));
        };
        const parent = host && !host.isDestroyed() ? BrowserWindow.fromWebContents(host) : null;
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: size('width', 520, 320, 1200), height: size('height', 680, 320, 900),
            parent: parent || undefined, autoHideMenuBar: true, minimizable: false, fullscreenable: false,
            title: 'GBT Browser', icon: path.join(__dirname, '../public/icon.png'),
            webPreferences: { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true },
          },
        };
      }
      // A site that opens an empty tab first and sends it to the address a moment later (many "Apply" and "Pay"
      // buttons: window.open('about:blank') and then tab.location = …). Refusing the empty tab leaves the button
      // dead, so the page gets a hidden window to steer; the address it is sent to opens as a tab (see below).
      if ((url === 'about:blank' || !url) && host && !host.isDestroyed()) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            show: false, width: 400, height: 300, skipTaskbar: true, focusable: false, title: 'GBT Browser',
            webPreferences: { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true },
          },
        };
      }
      // anything else that asks for a new window opens as a new tab, in the same profile as the page that asked
      // (in the window that holds the tab: the app's own window or that profile's window)
      // a file on this computer may be opened only from another such file, never from a website
      const ok = isWebUrl(url) || (isLocalDoc(url) && isLocalDoc(contents.getURL())) || (workExtensions.isExtensionUrl(url) && workExtensions.isExtensionUrl(contents.getURL()));
      // Ctrl/⌘+click and the mouse wheel button: the tab opens behind the page being read (like Chrome)
      if (ok && host && !host.isDestroyed()) host.send('work-browser-open-tab', url, hardened.get(contents.session) || WORK_BROWSER_PARTITION, disposition === 'background-tab');
      return { action: 'deny' };
    });
    // The pop-up window itself: only web addresses, and what it opens goes to a tab
    contents.on('did-create-window', (win, details) => {
      const wc = win.webContents;
      const host = contents.hostWebContents;
      const partition = hardened.get(contents.session) || WORK_BROWSER_PARTITION;
      win.setMenuBarVisibility(false);
      // The hidden window of an empty tab (see above): the first web address it is sent to opens as a real tab,
      // and the hidden window goes away. It also goes away when nothing arrives within a minute.
      if (details && details.disposition !== 'new-window' && (details.url === 'about:blank' || !details.url)) {
        let done = false;
        const end = () => { if (!win.isDestroyed()) win.destroy(); };
        const timer = setTimeout(end, 60000);
        win.on('closed', () => clearTimeout(timer));
        const toTab = (e, url) => {
          if (done || !isWebUrl(url)) return;
          done = true;
          try { e.preventDefault(); } catch { /* an event that cannot be stopped */ }
          if (host && !host.isDestroyed()) host.send('work-browser-open-tab', url, partition, details.disposition === 'background-tab');
          setImmediate(end);
        };
        wc.on('will-navigate', toTab);
        wc.on('will-redirect', toTab);
        wc.on('did-start-navigation', (e, url, isInPlace, isMainFrame) => { if (isMainFrame) toTab(e, url); });
        wc.setWindowOpenHandler(() => ({ action: 'deny' }));
        return;
      }
      wc.on('will-navigate', (e, url) => { if (!isWebUrl(url) && url !== 'about:blank') e.preventDefault(); });
      wc.setWindowOpenHandler(({ url }) => {
        if (isWebUrl(url) && host && !host.isDestroyed()) host.send('work-browser-open-tab', url, partition);
        return { action: 'deny' };
      });
    });
    contents.on('will-navigate', (e, url) => { if (!isWebUrl(url) && url !== 'about:blank' && !(isSourceUrl(url) && isSourceUrl(contents.getURL())) && !(isLocalDoc(url) && isLocalDoc(contents.getURL())) && !(workExtensions.isExtensionUrl(url) && workExtensions.isExtensionUrl(contents.getURL()))) e.preventDefault(); });
    contents.on('before-input-event', (e, input) => sendWorkBrowserKey(e, input, contents.hostWebContents));
  });
}

// A removed profile: its cookies, sign-ins, site storage and cache are deleted from this computer (never the default)
ipcMain.handle('work-browser-clear-profile', async (e, partition) => {
  if (!isAppContents(e.sender)) return false;
  const name = String(partition || '');
  if (!PROFILE_PARTITION.test(name) || name === WORK_BROWSER_PARTITION) return false;
  // its window closes first (its pages let go of the storage)
  const wins = windowsOf(name.replace(`${WORK_BROWSER_PARTITION}-p`, ''));
  if (wins.length) { wins.forEach((w) => w.destroy()); await new Promise((r) => setTimeout(r, 300)); }
  const ses = session.fromPartition(name);
  try { await ses.clearStorageData(); await ses.clearCache(); await ses.clearAuthCache(); } catch { return false; }
  workPasswords.forget(name);
  workAutofill.forget(name);
  return true;
});

// ---------------- Downloads ----------------
// Files a website gives: the computer asks where to save, then the file is listed on the Downloads box (Ctrl+J).
// The list of finished files is kept on this computer; Incognito downloads leave the list when Incognito closes.
const downloadsFile = () => path.join(app.getPath('userData'), 'work-browser-downloads.json');
let downloads = [];
try { const saved = JSON.parse(fs.readFileSync(downloadsFile(), 'utf8')); if (Array.isArray(saved)) downloads = saved.filter((d) => d && d.id && d.state !== 'progressing').slice(0, 200); } catch { /* none yet */ }
const liveDownloads = new Map(); // id → DownloadItem
const watchedDownloads = new WeakSet();
let downloadsTimer = null;
const shownDownloads = () => downloads.map(({ id, name, url, file, total, received, state, at, paused }) => ({ id, name, url, file, total, received, state, at, paused: !!paused }));
function tellDownloads(now) {
  const run = () => {
    downloadsTimer = null;
    try { fs.writeFileSync(downloadsFile(), JSON.stringify(downloads.filter((d) => !d.incognito && d.state !== 'progressing').slice(0, 200))); } catch { /* not saved */ }
    appWindows().forEach((w) => { try { w.webContents.send('work-browser-downloads', shownDownloads()); } catch { /* closing */ } });
  };
  if (now) { clearTimeout(downloadsTimer); run(); } else if (!downloadsTimer) downloadsTimer = setTimeout(run, 400);
}
function watchDownloads(ses, partition) {
  if (watchedDownloads.has(ses)) return;
  watchedDownloads.add(ses);
  ses.on('will-download', (event, item) => {
    const d = { id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: String(item.getFilename() || 'file').slice(0, 200), url: String(item.getURL() || '').slice(0, 2000), file: '', total: item.getTotalBytes() || 0, received: 0, state: 'progressing', at: Date.now(), paused: false, incognito: partition === INCOGNITO_PARTITION };
    downloads.unshift(d); downloads = downloads.slice(0, 200);
    liveDownloads.set(d.id, item);
    tellDownloads(true);
    appWindows().forEach((w) => { try { w.webContents.send('work-browser-download-started', d.name); } catch { /* closing */ } });
    item.on('updated', (e, state) => {
      d.file = item.getSavePath() || d.file; if (d.file) d.name = path.basename(d.file);
      d.received = item.getReceivedBytes(); d.total = item.getTotalBytes() || d.total; d.paused = item.isPaused();
      if (state === 'interrupted') d.paused = true;
      tellDownloads();
    });
    item.once('done', (e, state) => {
      liveDownloads.delete(d.id);
      d.file = item.getSavePath() || d.file; if (d.file) d.name = path.basename(d.file);
      d.received = item.getReceivedBytes(); d.paused = false;
      d.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'failed';
      // "Cancel" in the save box: the file was never started, so it is not listed
      if (d.state === 'cancelled' && !d.file) downloads = downloads.filter((x) => x !== d);
      tellDownloads(true);
    });
  });
}
ipcMain.handle('work-browser-downloads', (e) => (isAppContents(e.sender) ? shownDownloads() : []));
ipcMain.handle('work-browser-download-do', async (e, what, id) => {
  if (!isAppContents(e.sender)) return false;
  const d = downloads.find((x) => x.id === String(id || ''));
  const item = d && liveDownloads.get(d.id);
  if (what === 'clear') { downloads = downloads.filter((x) => x.state === 'progressing'); tellDownloads(true); return true; }
  if (!d) return false;
  if (what === 'open') { if (d.state !== 'completed' || !d.file || !fs.existsSync(d.file)) return false; return !(await shell.openPath(d.file)); }
  if (what === 'show') { if (!d.file || !fs.existsSync(d.file)) return false; shell.showItemInFolder(d.file); return true; }
  if (what === 'cancel') { if (item) item.cancel(); return !!item; }
  if (what === 'pause') { if (item) item.pause(); return !!item; }
  if (what === 'resume') { if (item && item.canResume()) item.resume(); return !!item; }
  if (what === 'remove') { if (item) return false; downloads = downloads.filter((x) => x !== d); tellDownloads(true); return true; }
  return false;
});

// ---------------- Clear browsing data ----------------
// For the profile the window shows: cookies and sign-ins, other site storage, and the cache of pictures and files.
// (The browsing report kept for the company is on the server and is not touched.)
ipcMain.handle('work-browser-clear-data', async (e, partition, what) => {
  if (!isAppContents(e.sender) || !okPartition(partition)) return false;
  const w = what && typeof what === 'object' ? what : {};
  const ses = session.fromPartition(String(partition));
  try {
    const storages = [];
    if (w.cookies) storages.push('cookies');
    if (w.site) storages.push('localstorage', 'indexdb', 'websql', 'serviceworkers', 'cachestorage', 'filesystem', 'shadercache');
    if (storages.length) await ses.clearStorageData({ storages });
    if (w.cookies) await ses.clearAuthCache();
    if (w.cache) { await ses.clearCache(); await ses.clearCodeCaches({}).catch(() => { }); }
    if (w.downloads) { downloads = downloads.filter((x) => x.state === 'progressing'); tellDownloads(true); }
    return true;
  } catch { return false; }
});

// ---------------- Profile windows ----------------
// Like Chrome: every profile other than the first opens in a window of its own (its own tabs, its own sign-ins),
// so two profiles sit side by side as two separate browser windows. The first profile ("Main") is the Browser
// inside the app's own window. A profile window shows only the browser (no app sidebar).
const profileWindows = new Map(); // "<profile id>/<window number>" → BrowserWindow (as many windows per profile as wanted)
const windowsOf = (id) => [...profileWindows.entries()].filter(([k, w]) => k.startsWith(`${id}/`) && !w.isDestroyed()).map(([, w]) => w);
const PROFILE_ID = /^[a-z0-9]{1,24}$/;
function isAppContents(wc) {
  if (!wc || wc.isDestroyed()) return false;
  if (mainWindow && !mainWindow.isDestroyed() && wc === mainWindow.webContents) return true;
  return [...profileWindows.values()].some((w) => !w.isDestroyed() && w.webContents === wc);
}
function showWindow(win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function openProfileWindow(id, near, newWindow) {
  // picking a profile brings its window forward; "New window" always opens one more
  const have = windowsOf(id);
  if (have.length && !newWindow) { showWindow(have[have.length - 1]); return true; }
  // window 1 is the one whose tabs are kept (Main's window 1 is the app itself)
  let n = id === 'main' ? 2 : 1;
  while (profileWindows.has(`${id}/${n}`)) n += 1;
  const key = `${id}/${n}`;
  const b = near && !near.isDestroyed() ? near.getBounds() : null;
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 640,
    minHeight: 420,
    ...(b ? { x: b.x + 40, y: b.y + 40 } : {}),
    show: false,
    title: 'GBT Browser',
    // the app's own title bar (logo, name, minimise / maximise / close), like the main window
    frame: false,
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: -1000, y: -1000 },
    backgroundColor: '#16151c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
      webviewTag: true
    },
    icon: path.join(__dirname, '../public/icon.png')
  });
  profileWindows.set(key, win);
  // Windows: each profile is its own button on the taskbar, like Chrome (the icon comes from the page, with the
  // profile's letter on it); Main's extra windows stay with the app's button
  if (process.platform === 'win32' && id !== 'main') {
    // no appIconPath here: with it the taskbar keeps the app's plain icon and never shows the profile's letter
    try { win.setAppDetails({ appId: `com.geniusbridgetech.office.profile.${id}`, relaunchCommand: `"${process.execPath}"`, relaunchDisplayName: 'GBT Office' }); } catch { /* older Windows */ }
  }
  const route = `/BrowserWindow/${id}/${n}`;
  if (isDev) win.loadURL(`${process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173'}/#${route}`);
  else win.loadFile(path.join(__dirname, '../dist/index.html'), { hash: route });
  win.once('ready-to-show', () => win.show());
  const wc = win.webContents;
  win.on('maximize', () => wc.send('window-state-changed', true));
  win.on('unmaximize', () => wc.send('window-state-changed', false));
  appKeys(wc);
  spellingMenu(wc);
  wc.setWindowOpenHandler(({ url }) => { if (isWebUrl(url)) shell.openExternal(url); return { action: 'deny' }; });
  // only the app's own pages load in it
  wc.on('will-navigate', (e, url) => { if (isWebUrl(url) && !url.startsWith(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173')) e.preventDefault(); });
  win.on('closed', () => {
    keysOn.delete(wc.id);
    if (profileWindows.get(key) === win) profileWindows.delete(key);
    if (id === 'incognito' && !windowsOf('incognito').length) {
      const ses = session.fromPartition(INCOGNITO_PARTITION);
      ses.clearStorageData().catch(() => { }); ses.clearCache().catch(() => { }); ses.clearAuthCache().catch(() => { });
      downloads = downloads.filter((d) => !d.incognito || d.state === 'progressing'); tellDownloads();
    }
  });
  return true;
}
// Open (or bring forward) a profile's window; "main" is the Browser in the app's own window
// Auto Apply: a candidate's own Google Chrome profile. Google does not allow signing in inside apps (the GBT Browser
// included), so the candidate's Gmail is signed in in real Chrome, one separate Chrome folder per candidate, named
// after them. Only Google's sign-in page is opened (google.com straight away when already signed in).
const CANDIDATE_SIGNIN_URL = 'https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fwww.google.com%2F';
function chromePath() {
  const env = process.env;
  const list = process.platform === 'darwin'
    ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', path.join(app.getPath('home'), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')]
    : process.platform === 'win32'
      ? [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'))
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome'];
  return list.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
}
ipcMain.handle('candidate-chrome-open', async (e, key, name, link) => {
  if (!isAppContents(e.sender)) return { ok: false };
  const id = String(key || '');
  if (!/^[a-z0-9]{1,24}$/.test(id)) return { ok: false };
  // a job website from the candidate's list (Start Apply), or Google sign-in; web addresses only
  let url = CANDIDATE_SIGNIN_URL;
  if (link) {
    try { const u = new URL(String(link)); if (!/^https?:$/.test(u.protocol)) return { ok: false }; url = u.href; } catch { return { ok: false }; }
  }
  const exe = chromePath();
  if (!exe) { await shell.openExternal(url); return { ok: true, chrome: false }; }
  const dir = path.join(app.getPath('userData'), 'candidate-chrome', id);
  try {
    fs.mkdirSync(dir, { recursive: true });
    // first time: give the Chrome profile the candidate's name (Chrome shows it on its profile button)
    const state = path.join(dir, 'Local State');
    const label = String(name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'Candidate';
    if (!fs.existsSync(state)) fs.writeFileSync(state, JSON.stringify({ profile: { info_cache: { Default: { name: label, is_using_default_name: false } } } }));
    const child = require('child_process').spawn(exe, [`--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', url], { detached: true, stdio: 'ignore' });
    child.on('error', () => { });
    child.unref();
    return { ok: true, chrome: true };
  } catch {
    await shell.openExternal(url);
    return { ok: true, chrome: false };
  }
});
// Auto Apply: the candidates' Chrome profiles made here (one Chrome folder each), with the name Chrome shows
const candidateChromeRoot = () => path.join(app.getPath('userData'), 'candidate-chrome');
const chromeProfileName = (key) => {
  try { const s = JSON.parse(fs.readFileSync(path.join(candidateChromeRoot(), key, 'Local State'), 'utf8')); return String(s?.profile?.info_cache?.Default?.name || ''); } catch { return ''; }
};
const listCandidateChrome = () => {
  let keys = [];
  try { keys = fs.readdirSync(candidateChromeRoot()).filter((k) => /^[a-z0-9]{1,24}$/.test(k)); } catch { /* none yet */ }
  return keys.map((key) => ({ key, name: chromeProfileName(key) || key }));
};
ipcMain.handle('candidate-chrome-list', (e) => (isAppContents(e.sender) ? { chrome: !!chromePath(), list: listCandidateChrome() } : { chrome: false, list: [] }));
// Is a Google account signed in in a candidate's Chrome profile? Google's sign-in cookies (names only, values are never
// read) tell it; the account's email comes from Chrome's own profile files when Chrome knows it.
ipcMain.handle('candidate-chrome-status', (e, key) => {
  if (!isAppContents(e.sender)) return null;
  const id = String(key || '');
  if (!/^[a-z0-9]{1,24}$/.test(id)) return null;
  return chromeState(id);
});
function chromeState(id) {
  const dir = path.join(candidateChromeRoot(), id, 'Default');
  let signedIn = false;
  let email = '';
  const db = [path.join(dir, 'Network', 'Cookies'), path.join(dir, 'Cookies')].find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
  if (db) {
    // a copy is read, so Chrome's own file (open while Chrome runs) is never touched
    const tmp = path.join(app.getPath('temp'), `gbt-cc-${id}-${Date.now()}.db`);
    try {
      fs.copyFileSync(db, tmp);
      const { DatabaseSync } = require('node:sqlite');
      const d = new DatabaseSync(tmp, { readOnly: true });
      const row = d.prepare("SELECT COUNT(*) AS n FROM cookies WHERE (host_key = '.google.com' OR host_key LIKE '%.google.%') AND name IN ('SID', '__Secure-1PSID', '__Secure-3PSID', 'SAPISID')").get();
      d.close();
      signedIn = Number(row?.n || 0) > 0;
    } catch { /* unreadable: counted as not signed in */ }
    try { fs.unlinkSync(tmp); } catch { /* already gone */ }
  }
  try {
    const pref = JSON.parse(fs.readFileSync(path.join(dir, 'Preferences'), 'utf8'));
    email = String((pref.account_info || []).find((a) => a && a.email)?.email || '');
  } catch { /* no Chrome files yet */ }
  if (!email) {
    try { email = String(JSON.parse(fs.readFileSync(path.join(candidateChromeRoot(), id, 'Local State'), 'utf8'))?.profile?.info_cache?.Default?.user_name || ''); } catch { /* none */ }
  }
  return { signedIn: signedIn || !!email, email };
}
// a Chrome profile for a candidate: the one already named after them, or a new one (made now, Chrome opens it later)
ipcMain.handle('candidate-chrome-create', (e, name) => {
  if (!isAppContents(e.sender)) return null;
  const label = String(name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'Candidate';
  const same = listCandidateChrome().find((p) => p.name.trim().toLowerCase() === label.toLowerCase());
  if (same) return { ...same, created: false };
  const key = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const dir = path.join(candidateChromeRoot(), key);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Local State'), JSON.stringify({ profile: { info_cache: { Default: { name: label, is_using_default_name: false } } } }));
    return { key, name: label, created: true };
  } catch { return null; }
});
// "Open in Chrome" from the GBT Browser: the page opens in real Google Chrome (sites whose bot check turns away a
// browser inside an app pass there), in a Chrome profile of its own for this Browser profile: same name and colour,
// and the first time the Browser's bookmarks too. Google does not let a sign-in move from one browser to another, so
// the first time Google's sign-in opens in a second tab with the Browser profile's Gmail address already filled in; Chrome keeps
// the sign-in after that.
const GOOGLE_ACCOUNTS = 'https://accounts.google.com/ListAccounts?gpsia=1&source=ChromiumBrowser&json=standard';
async function browserGoogleEmail(partition) {
  try {
    const r = await session.fromPartition(partition).fetch(GOOGLE_ACCOUNTS, { method: 'POST' });
    if (!r.ok) return '';
    // ["gaia.l.a.r", [["gaia.l.a", 1, "Name", "someone@gmail.com", …], …]]: the first signed-in account
    const m = /"([^"\s@]{1,64}@[^"\s@]{1,190}\.[a-z]{2,24})"/i.exec(await r.text());
    return m ? m[1] : '';
  } catch { return ''; }
}
const chromeColor = (hex) => (/^#[0-9a-f]{6}$/i.test(String(hex || '')) ? (0xff000000 | parseInt(hex.slice(1), 16)) | 0 : null);
function seedChromeProfile(dir, label, color, bookmarks) {
  const def = path.join(dir, 'Default');
  fs.mkdirSync(def, { recursive: true });
  const state = path.join(dir, 'Local State');
  if (!fs.existsSync(state)) fs.writeFileSync(state, JSON.stringify({ profile: { info_cache: { Default: { name: label, is_using_default_name: false } } } }));
  const pref = path.join(def, 'Preferences');
  const c = chromeColor(color);
  if (!fs.existsSync(pref) && c !== null) fs.writeFileSync(pref, JSON.stringify({ browser: { theme: { user_color: c, color_variant: 1 } } }));
  // bookmarks only into a new profile: never over the ones made in Chrome since
  const bm = path.join(def, 'Bookmarks');
  const list = (Array.isArray(bookmarks) ? bookmarks : []).filter((b) => b && /^https?:\/\//i.test(String(b.url || ''))).slice(0, 300);
  if (!fs.existsSync(bm) && list.length) {
    const now = String((Date.now() + 11644473600000) * 1000); // Chrome counts microseconds from 1601
    let n = 4;
    const node = (b) => ({ id: String(n++), guid: require('crypto').randomUUID(), type: 'url', date_added: now, name: String(b.title || b.url).slice(0, 120), url: String(b.url) });
    const folder = (id, name, children) => ({ id, guid: require('crypto').randomUUID(), type: 'folder', name, date_added: now, date_modified: now, children });
    fs.writeFileSync(bm, JSON.stringify({ version: 1, roots: { bookmark_bar: folder('1', 'Bookmarks bar', list.map(node)), other: folder('2', 'Other bookmarks', []), synced: folder('3', 'Mobile bookmarks', []) } }));
  }
}
ipcMain.handle('work-chrome-open', async (e, key, name, color, link, partition, bookmarks) => {
  if (!isAppContents(e.sender)) return { ok: false };
  const id = String(key || '');
  if (!/^[a-z0-9]{1,24}$/.test(id)) return { ok: false };
  let url;
  try { const u = new URL(String(link)); if (!/^https?:$/.test(u.protocol)) return { ok: false }; url = u.href; } catch { return { ok: false }; }
  const exe = chromePath();
  if (!exe) { await shell.openExternal(url); return { ok: true, chrome: false }; }
  const dir = path.join(candidateChromeRoot(), id);
  const label = String(name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'Main';
  const open = [url];
  let email = '';
  try {
    seedChromeProfile(dir, label, color, bookmarks);
    // not signed in to Google in this Chrome profile yet: Google's sign-in too, with the Browser's Gmail filled in
    const part = String(partition || '');
    if (!chromeState(id).signedIn && /^persist:gbt-work-browser(-p[a-z0-9]{1,24})?$/.test(part)) {
      email = await browserGoogleEmail(part);
      // Google only goes back to its own pages after signing in, so the sign-in opens as a second tab next to the page
      if (email) open.push(`https://accounts.google.com/ServiceLogin?Email=${encodeURIComponent(email)}&continue=${encodeURIComponent('https://www.google.com/')}`);
    }
    const child = require('child_process').spawn(exe, [`--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', ...open], { detached: true, stdio: 'ignore' });
    child.on('error', () => { });
    child.unref();
    return { ok: true, chrome: true, signIn: !!email, email };
  } catch {
    await shell.openExternal(url);
    return { ok: true, chrome: false };
  }
});
// Live capture: a picture of this computer's main screen, sent to Live capture only while the app is open
// (nothing runs once the app is closed). The Mac asks once for Screen Recording permission.
ipcMain.handle('screen-capture-frame', async (e, width, quality) => {
  if (!isAppContents(e.sender) || BrowserWindow.fromWebContents(e.sender) !== mainWindow) return { error: 'bad' };
  const { desktopCapturer, screen: displays } = require('electron');
  const w = Math.min(1600, Math.max(320, parseInt(width, 10) || 640));
  const q = Math.min(85, Math.max(30, parseInt(quality, 10) || 55));
  try {
    const primary = displays.getPrimaryDisplay();
    const ratio = primary.size.height / primary.size.width || 0.625;
    const list = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: Math.round(w * ratio) }, fetchWindowIcons: false });
    const src = list.find((x) => String(x.display_id) === String(primary.id)) || list[0];
    if (!src || src.thumbnail.isEmpty()) return { error: 'permission' };
    return { image: src.thumbnail.toJPEG(q).toString('base64') };
  } catch (err) {
    return { error: /get sources/i.test(String(err)) ? 'permission' : 'failed' };
  }
});
// Save a page as a PDF file (Resume → Download PDF). The main window does not open pop-ups, so the page is drawn in a
// hidden window with scripts off, turned into an A4 PDF and saved where the person chooses.
ipcMain.handle('save-html-pdf', async (e, html, fileName) => {
  if (!isAppContents(e.sender) || typeof html !== 'string' || html.length > 5 * 1024 * 1024) return { error: 'bad' };
  const name = `${String(fileName || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'document'}.pdf`;
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf8').toString('base64')}`);
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'none' } });
    const owner = BrowserWindow.fromWebContents(e.sender) || undefined;
    const r = await dialog.showSaveDialog(owner, { defaultPath: path.join(app.getPath('downloads'), name), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    await require('fs').promises.writeFile(r.filePath, pdf);
    return { ok: true, path: r.filePath };
  } catch (err) {
    return { error: String(err?.message || err) };
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
});
// Screen Recording permission: 'granted' | 'denied' | 'not-determined' (Mac); other systems need none
ipcMain.handle('screen-capture-status', (e) => {
  if (!isAppContents(e.sender)) return 'denied';
  if (process.platform !== 'darwin') return 'granted';
  // The developer copy runs as "Electron", a different app to macOS, so GBT Office's permission never covers it and the
  // gate would block it forever. Staff always run the packaged app, which keeps the gate; in dev, Capture just has no picture
  // until Electron itself is allowed in Screen & System Audio Recording.
  if (!app.isPackaged) return 'granted'; // not isDev: an env var must never let the real app skip the gate
  try { return require('electron').systemPreferences.getMediaAccessStatus('screen'); } catch { return 'granted'; }
});
// asks once: a first capture makes the Mac show its own "allow screen recording" question
ipcMain.handle('screen-capture-ask', async (e) => {
  if (!isAppContents(e.sender)) return false;
  try { await require('electron').desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 16, height: 16 } }); } catch { /* not allowed yet */ }
  return true;
});
// the Mac applies a new Screen Recording permission only after the app opens again
ipcMain.on('app-restart', (e) => {
  if (!isAppContents(e.sender)) return;
  allowClose = true;
  app.relaunch();
  app.exit(0);
});
ipcMain.on('screen-capture-permission', (e) => {
  if (isAppContents(e.sender) && process.platform === 'darwin') shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
});

// Capture → Watch websites: which website is in front on this computer, so the server can check the admins' watch list.
// Mac: the app in front; for a browser, the address and title of its open tab (the Mac asks the person once whether
// GBT Office may read the browser). Windows: the program and the title of the window in front (no address there).
// Returns { app, url, title } or null.
const SITE_BROWSERS_MAC = { 'Google Chrome': 'chrome', 'Google Chrome Beta': 'chrome', 'Brave Browser': 'chrome', 'Microsoft Edge': 'chrome', 'Arc': 'chrome', 'Chromium': 'chrome', 'Vivaldi': 'chrome', 'Opera': 'chrome', 'Safari': 'safari', 'Safari Technology Preview': 'safari' };
const runQuiet = (cmd, args, ms = 3000) => new Promise((done) => {
  require('child_process').execFile(cmd, args, { timeout: ms, windowsHide: true, maxBuffer: 64 * 1024 }, (err, out) => done(err ? '' : String(out || '').trim()));
});
let siteShell = null; // Windows: one hidden PowerShell that answers "which window is in front", kept open
let siteWaiting = [];
const winFrontWindow = () => new Promise((done) => {
  try {
    if (!siteShell || siteShell.exitCode != null) {
      const ps = `Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class GbtFront { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); }
"@
while ($true) { $line = [Console]::In.ReadLine(); if ($line -eq $null) { break }
  try { $h = [GbtFront]::GetForegroundWindow(); $sb = New-Object System.Text.StringBuilder 512; [void][GbtFront]::GetWindowText($h, $sb, 512)
    $p = 0; [void][GbtFront]::GetWindowThreadProcessId($h, [ref]$p); $n = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName
    [Console]::Out.WriteLine(($n + [char]9 + $sb.ToString()) -replace "[\r\n]", " ") } catch { [Console]::Out.WriteLine("") }
  [Console]::Out.Flush() }`;
      siteShell = require('child_process').spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
      siteShell.stdin.write(`${ps}\n`);
      let buf = '';
      siteShell.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); const w = siteWaiting.shift(); if (w) w(line); }
      });
      siteShell.on('exit', () => { siteShell = null; siteWaiting.splice(0).forEach((w) => w('')); });
    }
    const t = setTimeout(() => { const i = siteWaiting.indexOf(answer); if (i >= 0) siteWaiting.splice(i, 1); done(''); }, 4000);
    function answer(line) { clearTimeout(t); done(line); }
    siteWaiting.push(answer);
    siteShell.stdin.write('?\n');
  } catch { done(''); }
});
app.on('will-quit', () => { try { siteShell?.kill(); } catch { /* gone */ } });
ipcMain.handle('active-site', async (e) => {
  if (!isAppContents(e.sender)) return null;
  try {
    if (process.platform === 'darwin') {
      const asn = await runQuiet('/usr/bin/lsappinfo', ['front']);
      const name = (await runQuiet('/usr/bin/lsappinfo', ['info', '-only', 'name', asn])).match(/=\s*"([^"]*)"/)?.[1] || '';
      const kind = SITE_BROWSERS_MAC[name];
      if (!kind) return { app: name, url: '', title: '' };
      const tab = kind === 'safari' ? 'current tab of front window' : 'active tab of front window';
      const titleOf = kind === 'safari' ? 'name' : 'title';
      const out = await runQuiet('/usr/bin/osascript', ['-e', `tell application "${name}" to if (count of windows) > 0 then return (URL of ${tab}) & linefeed & (${titleOf} of ${tab})`]);
      const [url = '', title = ''] = out.split('\n');
      return { app: name, url: url.slice(0, 1000), title: title.slice(0, 300) };
    }
    if (process.platform === 'win32') {
      const [app = '', title = ''] = (await winFrontWindow()).split('\t');
      return { app: app.slice(0, 120), url: '', title: title.slice(0, 300) };
    }
  } catch { /* not readable now */ }
  return null;
});
ipcMain.handle('work-browser-open-window', (e, id, newWindow) => {
  if (!isAppContents(e.sender)) return false;
  const pid = String(id || '');
  if (pid === 'main' && !newWindow) {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    showWindow(mainWindow);
    mainWindow.webContents.send('work-browser-show');
    return true;
  }
  if (!PROFILE_ID.test(pid)) return false;
  return openProfileWindow(pid, BrowserWindow.fromWebContents(e.sender), !!newWindow);
});
// A profile window's title (the system's window list and the Dock show it)
ipcMain.on('work-browser-window-title', (e, title) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win && win !== mainWindow && isAppContents(e.sender)) win.setTitle(String(title || 'GBT Browser').slice(0, 120));
});

ipcMain.on('work-browser-window-icon', (e, dataUrl, name, badgeUrl) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win === mainWindow || !isAppContents(e.sender)) return;
  const url = String(dataUrl || '');
  if (!url.startsWith('data:image/png;base64,') || url.length > 400000) return;
  const img = nativeImage.createFromDataURL(url);
  if (img.isEmpty()) return;
  win.setIcon(img);
  // Windows: the profile's coloured letter as a badge on the taskbar button, like Chrome
  if (process.platform === 'win32') {
    try {
      const b = String(badgeUrl || '');
      const badge = b.startsWith('data:image/png;base64,') && b.length < 100000 ? nativeImage.createFromDataURL(b) : null;
      if (badge && !badge.isEmpty()) win.setOverlayIcon(badge.resize({ width: 32, height: 32 }), `Profile ${String(name || '').slice(0, 40)}`);
    } catch { /* the window icon still carries the letter */ }
  }
  const key = [...profileWindows.entries()].find(([, w]) => w === win)?.[0] || '';
  const id = key.split('/')[0];
  if (process.platform === 'win32' && id && id !== 'main') {
    try { win.setAppDetails({ appId: `com.geniusbridgetech.office.profile.${id}`, relaunchDisplayName: `GBT Office – ${String(name || 'Profile').slice(0, 40)}` }); } catch { /* older Windows */ }
  }
});

// ---------------- IPC Handlers ----------------
// The title bar's buttons act on the window they are in (the app's window or a browser profile's window)
const senderWindow = (e) => { const w = isAppContents(e.sender) ? BrowserWindow.fromWebContents(e.sender) : null; return w && !w.isDestroyed() ? w : null; };
ipcMain.on('window-minimize', (e) => {
  const w = senderWindow(e);
  if (w) w.minimize();
});

ipcMain.on('window-maximize', (e) => {
  const w = senderWindow(e);
  if (w) {
    if (w.isMaximized()) {
      w.unmaximize();
    } else {
      w.maximize();
    }
  }
});

ipcMain.on('window-close', (e) => {
  const w = senderWindow(e);
  if (w) w.close();
});

// Is the app the window the person is working in right now? (the work browser only counts time while it is)
ipcMain.handle('window-is-focused', (e) => { const w = BrowserWindow.fromWebContents(e.sender); return !!w && w.isFocused() && !w.isMinimized(); });

ipcMain.handle('window-is-maximized', (e) => {
  const w = senderWindow(e);
  return w ? w.isMaximized() : false;
});

ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.on('open-external', (event, url) => {
  if (url && (url.startsWith('http:') || url.startsWith('https:'))) {
    shell.openExternal(url);
  } else if (/^mailto:/i.test(String(url || '')) && String(url).length < 4000) {
    // Share by email: a new message in the computer's mail app
    shell.openExternal(url);
  } else if (/^(tel|callto):\+?[0-9]{5,16}$/.test(String(url || ''))) {
    // Calling: hand a phone number to the calling app installed on this computer (digits only)
    shell.openExternal(url);
  }
});

const shownNotifications = new Set(); // keep a reference so macOS click events still arrive
// Urgent alert: flash the window (Windows/Linux taskbar) and keep the Dock icon bouncing (Mac) until the app is looked at
let attentionBounce = null;
const stopAttention = () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(false);
  if (attentionBounce != null && app.dock) { app.dock.cancelBounce(attentionBounce); attentionBounce = null; }
};
ipcMain.on('request-attention', (event, on) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!on) return stopAttention();
  if (mainWindow.isFocused()) return;
  mainWindow.flashFrame(true);
  if (process.platform === 'darwin' && app.dock && attentionBounce == null) attentionBounce = app.dock.bounce('critical');
  mainWindow.once('focus', stopAttention);
});

ipcMain.on('show-notification', (event, { title, body, route, silent, urgent, reply } = {}) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({
    title: String(title || 'GBT Office').slice(0, 120),
    body: String(body || '').slice(0, 300),
    silent: !!silent,
    // urgent (a request waiting on an Admin or Manager): stays on screen until clicked
    ...(urgent ? { urgency: 'critical', timeoutType: 'never' } : {}),
    // chat: a Reply box right in the notification (Mac); the app locks and sends the answer
    ...(reply && process.platform === 'darwin' ? { hasReply: true, replyPlaceholder: 'Reply…' } : {}),
    icon: path.join(__dirname, '../public/icon.png')
  });
  shownNotifications.add(n);
  const forget = () => shownNotifications.delete(n);
  n.on('close', forget);
  n.on('reply', (_e, text) => {
    forget();
    if (mainWindow && !mainWindow.isDestroyed() && typeof route === 'string' && /^\/[A-Za-z0-9/_?=&-]*$/.test(route) && String(text || '').trim()) {
      mainWindow.webContents.send('notification-reply', { route, text: String(text).slice(0, 4000) });
    }
  });
  n.on('click', () => {
    forget();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      // only app-internal paths, e.g. /GBTConnect?c=12
      if (typeof route === 'string' && /^\/[A-Za-z0-9/_?=&-]*$/.test(route)) mainWindow.webContents.send('notification-open', route);
    }
  });
  n.show();
  if (process.platform === 'darwin' && app.dock && mainWindow && !mainWindow.isFocused()) app.dock.bounce('informational');
});

// ---------------- App Lifecycle ----------------
app.whenReady().then(() => {
  workPasswords.setup({ isAppContents, partitionOf: (ses) => { const name = hardened.get(ses); return name && name !== INCOGNITO_PARTITION ? name : ''; } });
  workAutofill.setup({ isAppContents, whereOf: workPasswords.whereOf });   // cards, contact info, identity docs, travel
  workExtensions.setup({ mainWindow: () => mainWindow, sessions: () => [...hardened.entries()].filter(([, name]) => name !== INCOGNITO_PARTITION), isAppContents });
  workRemote.setup({ isAppContents }); // remote connect (view + control a staff PC) and PC activity
  workAutoApply.register({ lockSession, isAppContents, icon: path.join(__dirname, '../public/icon.png') }); // Auto Apply: Claude applies in the candidate's own profile
  hardenWorkBrowser();
  setupSpelling();
  if (process.platform === 'darwin' && app.dock) {
    const iconPath = path.join(__dirname, '../public/icon.png');
    const icon = nativeImage.createFromPath(iconPath);
    if (!icon.isEmpty()) {
      app.dock.setIcon(icon);
    }
  }

  // Shows the update loader first; opens the main window when there is nothing to install.
  startWithUpdateCheck({ openApp: createWindow, mainWindow: () => mainWindow });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// macOS / Linux: the computer is shutting down
app.whenReady().then(() => { try { powerMonitor.on('shutdown', () => { allowClose = true; }); } catch { /* not on this system */ } });
// macOS App Nap would freeze the app while it is minimized or hidden (no messages, no alerts); the screen may still sleep
app.whenReady().then(() => { try { powerSaveBlocker.start('prevent-app-suspension'); } catch { /* not on this system */ } });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Company time zone (Admin setting): run the whole app window on it, so every clock, calendar and date
// in the page follows the company's zone instead of this computer's.
let companyTimeZone = '';
const applyCompanyTimeZone = (wc) => {
  if (!companyTimeZone || !wc || wc.isDestroyed()) return;
  try {
    if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
    wc.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: companyTimeZone }).catch(() => { /* zone not known */ });
  } catch { /* DevTools may hold the debugger; dates then use this computer's zone */ }
};
ipcMain.on('set-company-time-zone', (e, tz) => {
  if (!isAppContents(e.sender)) return;
  const z = String(tz || '').slice(0, 64);
  if (!/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(z)) return;
  companyTimeZone = z;
  applyCompanyTimeZone(e.sender);
});

// ─── Developer tools are not allowed ───
// The menu has no "Toggle Developer Tools", the shortcuts do nothing, and if the tools are forced open anyway
// (or the app was started with a debugging switch) the page reports it, the account is flagged as suspicious and
// this device is signed out. Developers of the app itself can set GBT_ALLOW_DEVTOOLS=1.
const ALLOW_DEVTOOLS = process.env.GBT_ALLOW_DEVTOOLS === '1';
const DEBUG_SWITCHES = ['--inspect', '--inspect-brk', '--remote-debugging-port', '--remote-debugging-pipe', '--remote-allow-origins'];
const debugLaunch = process.argv.some((a) => DEBUG_SWITCHES.some((f) => String(a).startsWith(f)))
  || ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk'].some((sw) => { try { return app.commandLine.hasSwitch(sw); } catch { return false; } });

/** Tell the app's own windows (not the web pages in the work browser) that the tools were forced open. */
const securityAlert = (kind) => {
  BrowserWindow.getAllWindows().forEach((w) => {
    try { if (!w.isDestroyed() && isAppContents(w.webContents)) w.webContents.send('security-alert', kind); } catch { /* closed */ }
  });
};

if (!ALLOW_DEVTOOLS) {
  app.on('web-contents-created', (event, contents) => {
    contents.on('before-input-event', (e, input) => {
      const k = String(input.key || '').toLowerCase();
      const mac = input.meta && input.alt && ['i', 'j', 'c'].includes(k);
      const pc = input.control && input.shift && ['i', 'j', 'c'].includes(k);
      if (input.key === 'F12' || mac || pc) e.preventDefault();
    });
    contents.on('devtools-opened', () => {
      try { contents.closeDevTools(); } catch { /* already closed */ }
      securityAlert('DEVTOOLS');
    });
  });
  app.whenReady().then(() => {
    const mac = process.platform === 'darwin';
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(mac ? [{ role: 'appMenu' }] : [{ label: 'File', submenu: [{ role: 'quit' }] }]),
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
      { role: 'windowMenu' },
    ]));
    if (debugLaunch) {
      // started with a debugging switch: report once the app page has loaded
      const tell = () => setTimeout(() => securityAlert('DEBUG_LAUNCH'), 1500);
      if (mainWindow) mainWindow.webContents.once('did-finish-load', tell); else setTimeout(() => securityAlert('DEBUG_LAUNCH'), 5000);
    }
  });
}
