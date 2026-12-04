const { app, BrowserWindow, ipcMain, shell, Notification, nativeImage, session, powerMonitor, Menu, powerSaveBlocker } = require('electron');

// Minimized or behind other windows, the app must keep its live connection, so messages and alerts still pop and sound.
// Without this, Chromium slows background windows down and macOS App Nap / Windows efficiency mode put the app to sleep:
// the connection drops and messages sent meanwhile never notify.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const path = require('path');
const { startWithUpdateCheck } = require('./updater.cjs');
const workExtensions = require('./extensions.cjs');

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
  const k = String(input.key || '').toLowerCase();
  if (input.key === 'F5') return 'reload';
  if (input.control && input.key === 'Tab') return input.shift ? 'prev-tab' : 'next-tab';
  const mod = process.platform === 'darwin' ? input.meta : input.control;
  if (!mod || input.alt) return '';
  if (k === '=' || k === '+') return 'zoom-in';
  if (input.shift) return { t: 'reopen-tab', b: 'bookmarks-bar' }[k] || '';
  if (/^[1-8]$/.test(k)) return `tab-${k}`;
  return { t: 'new-tab', n: 'new-window', w: 'close-tab', l: 'focus-address', r: 'reload', f: 'find', d: 'bookmark', p: 'print', '-': 'zoom-out', '0': 'zoom-reset', '9': 'tab-last', '[': 'back', ']': 'forward' }[k] || '';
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
const hardened = new Map(); // session → partition name
function lockSession(partition) {
  const ses = session.fromPartition(partition);
  if (hardened.has(ses)) return ses;
  const allowed = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
  ses.setPermissionRequestHandler((webContents, permission, callback) => callback(allowed.has(permission)));
  ses.setPermissionCheckHandler((webContents, permission) => allowed.has(permission));
  hardened.set(ses, partition);
  workExtensions.attach(ses).catch(() => { }); // the Chrome extensions the person added
  return ses;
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
      const partition = PROFILE_PARTITION.test(String(params.partition || '')) ? params.partition : WORK_BROWSER_PARTITION;
      lockSession(partition);
      params.partition = partition;
      if (!isWebUrl(params.src) && params.src !== 'about:blank') e.preventDefault();
    });
    if (contents.getType() !== 'webview') return;
    // Inside a tab: links that want a new window open as a new tab; only web addresses load
    contents.setWindowOpenHandler(({ url }) => {
      // the new tab opens in the same profile as the page that asked for it
      // (in the window that holds the tab: the app's own window or that profile's window)
      const host = contents.hostWebContents;
      if (isWebUrl(url) && host && !host.isDestroyed()) host.send('work-browser-open-tab', url, hardened.get(contents.session) || WORK_BROWSER_PARTITION);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (e, url) => { if (!isWebUrl(url) && url !== 'about:blank') e.preventDefault(); });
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
  return true;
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
    try { win.setAppDetails({ appId: `com.geniusbridgetech.office.profile.${id}`, appIconPath: process.execPath, appIconIndex: 0, relaunchCommand: `"${process.execPath}"`, relaunchDisplayName: 'GBT Office' }); } catch { /* older Windows */ }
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
  win.on('closed', () => { keysOn.delete(wc.id); if (profileWindows.get(key) === win) profileWindows.delete(key); });
  return true;
}
// Open (or bring forward) a profile's window; "main" is the Browser in the app's own window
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

ipcMain.on('work-browser-window-icon', (e, dataUrl, name) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win === mainWindow || !isAppContents(e.sender)) return;
  const url = String(dataUrl || '');
  if (!url.startsWith('data:image/png;base64,') || url.length > 400000) return;
  const img = nativeImage.createFromDataURL(url);
  if (img.isEmpty()) return;
  win.setIcon(img);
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

ipcMain.on('show-notification', (event, { title, body, route, silent, urgent } = {}) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({
    title: String(title || 'GBT Office').slice(0, 120),
    body: String(body || '').slice(0, 300),
    silent: !!silent,
    // urgent (a request waiting on an Admin or Manager): stays on screen until clicked
    ...(urgent ? { urgency: 'critical', timeoutType: 'never' } : {}),
    icon: path.join(__dirname, '../public/icon.png')
  });
  shownNotifications.add(n);
  const forget = () => shownNotifications.delete(n);
  n.on('close', forget);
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
  workExtensions.setup({ mainWindow: () => mainWindow, sessions: () => [...hardened.entries()], isAppContents });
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
