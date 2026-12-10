// Remote connect and activity, desktop side.
//  - Lists the screens and reports how long the PC has been idle (for the activity feature).
//  - While an Admin is connected, shows an always-on-top "Admin is connected" banner that the staff member
//    always sees, even outside the app, and applies the Admin's mouse / keyboard on this PC.
//  - Moving the mouse and typing on the PC needs a small native helper (@nut-tree-fork/nut-js). It is loaded
//    only when first needed; if it is not installed or cannot load, the view still works and control does nothing.
const { BrowserWindow, desktopCapturer, screen, powerMonitor, systemPreferences, ipcMain, shell } = require('electron');

let nut = null;
let nutTried = false;
/** Load the native input helper the first time control is used. Returns null if it is not available. */
function getNut() {
  if (nutTried) return nut;
  nutTried = true;
  try {
    const n = require('@nut-tree-fork/nut-js');
    n.mouse.config.autoDelayMs = 0;
    n.keyboard.config.autoDelayMs = 0;
    nut = n;
  } catch (e) {
    console.warn('[remote] input control not available:', e.message);
    nut = null;
  }
  return nut;
}

// ---- the "Admin is connected" banner (always on top, see-through, cannot be clicked) ----
let banner = null;
function bannerHtml(name) {
  const who = String(name || 'An admin').replace(/[<>&"]/g, '');
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:transparent;overflow:hidden;font-family:-apple-system,Segoe UI,Roboto,sans-serif}
.bar{display:flex;align-items:center;gap:10px;justify-content:center;height:34px;margin:6px auto 0;width:max-content;max-width:94vw;
padding:0 16px;border-radius:999px;background:rgba(190,24,40,.96);color:#fff;font-size:13px;font-weight:600;
box-shadow:0 6px 20px rgba(0,0,0,.35)}
.dot{width:9px;height:9px;border-radius:50%;background:#fff;animation:p 1.1s infinite}
@keyframes p{0%,100%{opacity:1}50%{opacity:.25}}</style>
<div class="bar"><span class="dot"></span><span>${who} is connected to this PC — viewing and controlling</span></div>`);
}
function showBanner(name) {
  try {
    const area = screen.getPrimaryDisplay().workArea;
    if (banner && !banner.isDestroyed()) banner.close();
    banner = new BrowserWindow({
      width: area.width, height: 50, x: area.x, y: area.y, show: false,
      frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, focusable: false,
      resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      hasShadow: false, acceptFirstMouse: false, backgroundColor: '#00000000',
      webPreferences: { contextIsolation: true, sandbox: true },
    });
    banner.setIgnoreMouseEvents(true);
    try { banner.setAlwaysOnTop(true, 'screen-saver'); } catch { /* older OS */ }
    try { banner.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch { /* not on this OS */ }
    banner.loadURL(bannerHtml(name));
    banner.once('ready-to-show', () => { try { banner.showInactive(); } catch { /* closing */ } });
  } catch (e) { console.warn('[remote] banner:', e.message); }
}
function hideBanner() {
  try { if (banner && !banner.isDestroyed()) banner.close(); } catch { /* already gone */ }
  banner = null;
}

// ---- apply the admin's input on this PC (runs one event at a time) ----
let controlling = false;
let queue = Promise.resolve();
const run = (fn) => { queue = queue.then(fn).catch((e) => console.warn('[remote] input:', e.message)); return queue; };

// Map the admin's 0..1 position straight into the input library's own screen space, so it lands in the right
// place on any display (Retina / high-DPI included) without guessing the scale factor.
let nutSize = null;
async function nutScreen() {
  const N = getNut(); if (!N) return null;
  if (!nutSize) { try { nutSize = { w: await N.screen.width(), h: await N.screen.height() }; } catch { nutSize = null; } }
  return nutSize;
}
async function targetPoint(nx, ny) {
  const sz = await nutScreen();
  const b = sz || { w: screen.getPrimaryDisplay().bounds.width, h: screen.getPrimaryDisplay().bounds.height };
  return {
    x: Math.round(Math.max(0, Math.min(1, nx)) * (b.w - 1)),
    y: Math.round(Math.max(0, Math.min(1, ny)) * (b.h - 1)),
  };
}
const BTN = (n) => { const N = getNut(); return n === 2 ? N.Button.RIGHT : n === 1 ? N.Button.MIDDLE : N.Button.LEFT; };
// browser KeyboardEvent.key / code -> nut-js Key, for the keys that are not plain text
function specialKey(ev) {
  const N = getNut(); if (!N) return null;
  const K = N.Key;
  const map = {
    Enter: K.Enter, NumpadEnter: K.Enter, Tab: K.Tab, Backspace: K.Backspace, Delete: K.Delete,
    Escape: K.Escape, ' ': K.Space, Home: K.Home, End: K.End, PageUp: K.PageUp, PageDown: K.PageDown,
    ArrowLeft: K.Left, ArrowRight: K.Right, ArrowUp: K.Up, ArrowDown: K.Down,
    CapsLock: K.CapsLock,
  };
  return map[ev.key] || map[ev.code] || null;
}
function modKeys(ev) {
  const N = getNut(); if (!N) return [];
  const K = N.Key; const out = [];
  if (ev.ctrl) out.push(K.LeftControl);
  if (ev.alt) out.push(K.LeftAlt);
  if (ev.shift) out.push(K.LeftShift);
  if (ev.meta) out.push(K.LeftSuper);
  return out;
}

function applyInput(ev) {
  if (!controlling) return;
  const N = getNut();
  if (!N) return;
  run(async () => {
    if (ev.t === 'move') { const p = await targetPoint(ev.x, ev.y); await N.mouse.setPosition(new N.Point(p.x, p.y)); return; }
    if (ev.t === 'down') { const p = await targetPoint(ev.x, ev.y); await N.mouse.setPosition(new N.Point(p.x, p.y)); await N.mouse.pressButton(BTN(ev.button)); return; }
    if (ev.t === 'up') { await N.mouse.releaseButton(BTN(ev.button)); return; }
    if (ev.t === 'scroll') {
      const dy = Math.round(ev.dy || 0); const dx = Math.round(ev.dx || 0);
      if (dy > 0) await N.mouse.scrollDown(dy); else if (dy < 0) await N.mouse.scrollUp(-dy);
      if (dx > 0) await N.mouse.scrollRight(dx); else if (dx < 0) await N.mouse.scrollLeft(-dx);
      return;
    }
    if (ev.t === 'key' && ev.down) {
      const mods = modKeys(ev);
      const sp = specialKey(ev);
      // A plain character with no Ctrl/Alt/Meta: type it (keeps the right letter / symbol / language)
      if (!sp && ev.text && ev.text.length >= 1 && !ev.ctrl && !ev.alt && !ev.meta) { await N.keyboard.type(ev.text); return; }
      const key = sp || (ev.key && ev.key.length === 1 ? letterKey(ev.key) : null);
      if (!key) return;
      for (const m of mods) await N.keyboard.pressKey(m);
      await N.keyboard.pressKey(key);
      await N.keyboard.releaseKey(key);
      for (const m of mods.reverse()) await N.keyboard.releaseKey(m);
    }
  });
}
// a single letter / digit pressed together with Ctrl/Cmd (e.g. Ctrl+C) -> that key
function letterKey(ch) {
  const N = getNut(); if (!N) return null;
  const K = N.Key; const c = ch.toUpperCase();
  if (c >= 'A' && c <= 'Z') return K[c];
  if (c >= '0' && c <= '9') return K['Num' + c];
  return null;
}

/**
 * Wire the desktop side. `isAppContents` keeps these powers for the app's own windows only
 * (never a website in the work browser).
 */
function setup({ isAppContents }) {
  const own = (e) => isAppContents(e.sender);

  // How long the PC has been idle, in seconds (for the activity feature).
  ipcMain.handle('remote-idle', (e) => {
    if (!own(e)) return 0;
    try { return Math.round(powerMonitor.getSystemIdleTime()); } catch { return 0; }
  });

  // The screens of this PC, to share one of them.
  ipcMain.handle('remote-screens', async (e) => {
    if (!own(e)) return { screens: [] };
    const primary = screen.getPrimaryDisplay();
    // mac: asking for the screen list while Screen Recording is off makes macOS show its "would like to record
    // this computer's screen" box every time. Ask only once it is allowed; otherwise tell the app, which shows
    // the person how to allow it (one time).
    if (process.platform === 'darwin') {
      let st = 'granted';
      try { st = systemPreferences.getMediaAccessStatus('screen'); } catch { /* older OS */ }
      if (st !== 'granted') return { primary_id: String(primary.id), screens: [], needs_permission: true, status: st };
    }
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);
    return {
      primary_id: String(primary.id),
      screens: sources.map((s) => ({ id: s.id, name: s.name, display_id: s.display_id })),
    };
  });

  // Is this PC allowed to share its screen / be controlled? (mac asks the person once in System Settings.)
  ipcMain.handle('remote-permissions', (e, prompt) => {
    if (!own(e)) return { screen: 'unknown', input: false };
    let scr = 'granted'; let input = true;
    try { if (process.platform === 'darwin') scr = systemPreferences.getMediaAccessStatus('screen'); } catch { /* older OS */ }
    try { if (process.platform === 'darwin') input = systemPreferences.isTrustedAccessibilityClient(!!prompt); } catch { /* older OS */ }
    return { screen: scr, input, platform: process.platform };
  });

  // Open the macOS "Screen Recording" settings page so the person can allow GBT Office.
  // Touching desktopCapturer first makes macOS list GBT Office there.
  ipcMain.handle('remote-open-screen-settings', async (e) => {
    if (!own(e)) return { ok: false };
    try {
      if (process.platform === 'darwin') {
        try { await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }); } catch { /* ignore */ }
        await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
      }
      return { ok: true };
    } catch { return { ok: false }; }
  });

  // Show / hide the "Admin is connected" banner and turn control on / off together.
  ipcMain.on('remote-banner', (e, on, name) => {
    if (!own(e)) return;
    if (on) { controlling = true; nutSize = null; showBanner(name); } else { controlling = false; nutSize = null; hideBanner(); }
  });

  // One mouse / keyboard event from the admin, applied on this PC.
  ipcMain.on('remote-input', (e, ev) => {
    if (!own(e) || !ev || typeof ev !== 'object') return;
    applyInput(ev);
  });
}

function stopAll() { controlling = false; hideBanner(); }

module.exports = { setup, stopAll };
