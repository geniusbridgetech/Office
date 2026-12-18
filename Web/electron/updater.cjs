// Auto-update for the GBT Office desktop app.
//
// On start-up a small "update loader" window checks the update server.
//   - No update / server unreachable  → the app opens normally.
//   - Update found                     → it downloads with a progress bar, then the app restarts
//                                        on the new version.
// While the app is open it checks again every few hours. A found update downloads quietly and the
// user is asked to restart; if they choose "Later", it installs the next time they quit.
//
// Updates come from the "publish" URL in package.json (build.publish).

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const log = require('electron-log');
const { autoUpdater } = require('electron-updater');
const macUpdate = require('./macUpdate.cjs');

// Mac: Apple's Squirrel installs only Developer-ID-signed apps, so on a Mac the update is downloaded and installed
// by macUpdate.cjs instead (electron-updater still checks latest-mac.yml).
const MAC = process.platform === 'darwin';

const CHECK_TIMEOUT_MS = 10000;              // give up on the start-up check after 10 s
const RECHECK_EVERY_MS = 4 * 60 * 60 * 1000; // background check every 4 hours

log.transports.file.level = 'info';
autoUpdater.logger = log;
autoUpdater.autoDownload = !MAC;
autoUpdater.autoInstallOnAppQuit = !MAC;

// In development the updater is off unless GBT_TEST_UPDATES=1 (uses dev-app-update.yml).
const testInDev = process.env.GBT_TEST_UPDATES === '1';
if (testInDev) autoUpdater.forceDevUpdateConfig = true;
const updatesEnabled = app.isPackaged || testInDev;

let loaderWindow = null;
let getMainWindow = () => null;

function sendToLoader(status, extra = {}) {
  if (loaderWindow && !loaderWindow.isDestroyed()) {
    loaderWindow.webContents.send('update-status', { status, ...extra });
  }
}

let appState = { status: 'idle' }; // the newest update state, for a page that opens later (profile menu)
function sendToApp(status, extra = {}) {
  appState = { ...(status === appState.status ? appState : {}), status, ...extra };
  const win = getMainWindow();
  if (win && !win.isDestroyed()) win.webContents.send('update-status', { status, ...extra });
}

function createLoaderWindow() {
  loaderWindow = new BrowserWindow({
    width: 420,
    height: 300,
    resizable: false,
    frame: false,
    show: false,
    center: true,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'loader-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, '../public/icon.png'),
  });
  loaderWindow.loadFile(path.join(__dirname, 'update-loader.html'), {
    query: { version: app.getVersion() },
  });
  loaderWindow.once('ready-to-show', () => loaderWindow && loaderWindow.show());
  loaderWindow.on('closed', () => { loaderWindow = null; });
}

/**
 * Runs the start-up update check, then calls openApp() unless an update is being installed.
 * @param {{ openApp: () => void, mainWindow: () => (BrowserWindow|null) }} opts
 */
function startWithUpdateCheck({ openApp, mainWindow }) {
  getMainWindow = mainWindow;
  // the profile menu asks: is an update downloading, or ready to install? ({ enabled, current, status, version, percent })
  ipcMain.handle('update-state', () => ({ enabled: updatesEnabled, current: app.getVersion(), ...appState }));

  if (!updatesEnabled) {
    openApp();
    return;
  }

  let appOpened = false;
  let installing = false;
  let checkTimer = null;

  const openAppOnce = () => {
    if (checkTimer) clearTimeout(checkTimer);
    if (appOpened) return;
    appOpened = true;
    openApp();
    if (loaderWindow) loaderWindow.close();
  };

  createLoaderWindow();

  // "Continue without updating" button in the loader: open the app, keep downloading quietly.
  ipcMain.on('loader-skip', openAppOnce);

  autoUpdater.on('checking-for-update', () => sendToLoader('checking'));

  const installNow = () => (MAC ? macUpdate.install(true) : autoUpdater.quitAndInstall(true, true));
  let onDownloaded = null; // set below
  let onError = null;

  autoUpdater.on('update-available', (info) => {
    if (checkTimer) clearTimeout(checkTimer);
    sendToLoader('downloading', { version: info.version, percent: 0 });
    sendToApp('downloading', { version: info.version, percent: 0 });
    appState.version = info.version;
    if (MAC) {
      const progress = (p) => {
        const extra = { percent: Math.round(p.percent || 0), transferred: p.transferred, total: p.total, bytesPerSecond: p.bytesPerSecond };
        sendToLoader('downloading', extra);
        sendToApp('downloading', extra);
      };
      macUpdate.prepare(info, progress).then(() => onDownloaded(info)).catch((err) => onError(err));
    }
  });

  autoUpdater.on('update-not-available', () => {
    sendToLoader('up-to-date');
    if (appState.status !== 'ready') sendToApp('up-to-date');
    setTimeout(openAppOnce, 600);
  });

  autoUpdater.on('download-progress', (p) => {
    const extra = {
      percent: Math.round(p.percent || 0),
      transferred: p.transferred,
      total: p.total,
      bytesPerSecond: p.bytesPerSecond,
    };
    sendToLoader('downloading', extra);
    sendToApp('downloading', extra);
  });

  let asked = null; // the version the person was already asked about
  onDownloaded = async (info) => {
    if (!appOpened) {
      // Still on the loader: install straight away and restart into the new version.
      installing = true;
      sendToLoader('installing', { version: info.version });
      setTimeout(() => { if (installNow() === false) { installing = false; openAppOnce(); } }, 1200);
      return;
    }
    if (asked === info.version) return;
    asked = info.version;
    // The app is already open: ask before restarting.
    sendToApp('ready', { version: info.version });
    const win = getMainWindow();
    const { response } = await dialog.showMessageBox(win || undefined, {
      type: 'info',
      buttons: ['Restart now', 'Later'],
      defaultId: 0,
      cancelId: 1,
      title: 'Update ready',
      message: `GBT Office ${info.version} is ready to install.`,
      detail: 'Restart now to update, or it will install the next time you quit the app.',
    });
    if (response === 0) installNow();
  };
  autoUpdater.on('update-downloaded', (info) => onDownloaded(info));

  onError = (err) => {
    log.error('Update error:', err == null ? 'unknown' : (err.stack || err).toString());
    if (installing) return;
    sendToLoader('error');
    sendToApp('error');
    setTimeout(openAppOnce, 800);
  };
  autoUpdater.on('error', (err) => onError(err));

  // Mac: an update downloaded but not installed yet goes in when the person quits ("Later")
  if (MAC) app.on('will-quit', () => { if (macUpdate.isReady() && !installing) { installing = true; macUpdate.install(false); } });

  // Don't keep users waiting if the server is slow or offline.
  checkTimer = setTimeout(() => {
    log.warn('Update check timed out; opening the app.');
    openAppOnce();
  }, CHECK_TIMEOUT_MS);

  autoUpdater.checkForUpdates().catch((err) => {
    log.error('checkForUpdates failed:', err);
    openAppOnce();
  });

  setInterval(() => {
    autoUpdater.checkForUpdates().catch((err) => log.error('Background update check failed:', err));
  }, RECHECK_EVERY_MS);

  // Renderer helpers (window.electronAPI.checkForUpdates / restartToUpdate)
  ipcMain.handle('update-check', async () => {
    if (!updatesEnabled) return { enabled: false };
    try {
      const r = await autoUpdater.checkForUpdates();
      return { enabled: true, version: r && r.updateInfo ? r.updateInfo.version : null };
    } catch (e) {
      return { enabled: true, error: String(e && e.message ? e.message : e) };
    }
  });
  ipcMain.on('update-restart', () => installNow());
}

module.exports = { startWithUpdateCheck };
