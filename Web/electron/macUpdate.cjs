// Mac updates without an Apple Developer ID.
//
// electron-updater hands Mac updates to Apple's Squirrel, which only installs an update when the app is signed with a
// Developer ID. Our app is not, so Squirrel refused every update ("code signature did not pass validation"): the
// update downloaded, then the old version opened again.
//
// This does the Mac install itself:
//   1. download the .zip for this Mac's chip (listed in latest-mac.yml) and check its sha512,
//   2. unzip it next to the download,
//   3. after the app quits, a small script swaps the new GBT Office.app into place and opens it again.
// If the app's folder can't be written (e.g. installed by another user), it opens the Download page instead.

const { app, net, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const log = require('electron-log');

/** The update folder: the url in app-update.yml (dev-app-update.yml when testing), as electron-updater uses. */
function feedUrl() {
  const files = [path.join(process.resourcesPath || '', 'app-update.yml'), path.join(app.getAppPath(), 'dev-app-update.yml')];
  for (const f of files) {
    try {
      const m = fs.readFileSync(f, 'utf8').match(/^url:\s*(\S+)/m);
      if (m) return m[1].replace(/\/?$/, '/');
    } catch { /* next */ }
  }
  return 'https://office.geniusbridgetech.com/updates/';
}
const DOWNLOAD_PAGE = 'https://office.geniusbridgetech.com/#/Download';

/** The running app bundle, e.g. /Applications/GBT Office.app */
const bundlePath = () => path.resolve(app.getPath('exe'), '../../..');

/** The zip in latest-mac.yml for this Mac's chip. */
function pickZip(info) {
  const files = (info && info.files) || [];
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  return files.find((f) => /\.zip$/i.test(f.url) && f.url.includes(`-${arch}-`))
    || files.find((f) => /\.zip$/i.test(f.url) && !/arm64|x64/.test(f.url));
}

/** Download `url` to `dest`, reporting progress; resolves with the sha512 (base64). */
async function download(url, dest, onProgress) {
  const res = await net.fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const hash = crypto.createHash('sha512');
  const out = fs.createWriteStream(dest);
  const reader = res.body.getReader();
  let done = 0;
  const started = Date.now();
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    const buf = Buffer.from(value);
    hash.update(buf);
    if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
    done += buf.length;
    const secs = Math.max(0.5, (Date.now() - started) / 1000);
    onProgress({ percent: total ? (done / total) * 100 : 0, transferred: done, total, bytesPerSecond: done / secs });
  }
  await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  return hash.digest('base64');
}

let ready = null;      // { version, newApp } once downloaded and unzipped
let busy = null;       // the running download (one at a time)

/** Download and unpack the update. Resolves with { version } when it can be installed. */
function prepare(info, onProgress) {
  if (ready && ready.version === info.version) return Promise.resolve(ready);
  if (busy) return busy;
  busy = (async () => {
    const file = pickZip(info);
    if (!file) throw new Error('No Mac download for this chip in latest-mac.yml');
    const dir = path.join(os.tmpdir(), `gbt-office-update-${info.version}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const zip = path.join(dir, 'update.zip');
    const url = /^https?:/.test(file.url) ? file.url : feedUrl() + encodeURIComponent(file.url);
    log.info(`Mac update: downloading ${url}`);
    const sha = await download(url, zip, onProgress);
    if (file.sha512 && sha !== file.sha512) throw new Error('The downloaded update is damaged (checksum does not match)');
    execFileSync('/usr/bin/ditto', ['-x', '-k', zip, dir]);
    fs.rmSync(zip, { force: true });
    const name = fs.readdirSync(dir).find((n) => n.endsWith('.app'));
    if (!name) throw new Error('The update has no app inside');
    ready = { version: info.version, newApp: path.join(dir, name) };
    log.info(`Mac update ${info.version} ready at ${ready.newApp}`);
    return ready;
  })().finally(() => { busy = null; });
  return busy;
}

/** Can we replace the app where it is? */
function canReplace() {
  const target = bundlePath();
  try {
    fs.accessSync(path.dirname(target), fs.constants.W_OK);
    fs.accessSync(target, fs.constants.W_OK);
    return target.endsWith('.app');
  } catch { return false; }
}

/**
 * Quit, swap the new app into place and (when `relaunch`) open it. Without write access to the app's folder,
 * opens the Download page instead so the person can install the new version by hand.
 */
function install(relaunch = true) {
  if (!ready) return false;
  const target = bundlePath();
  if (!canReplace()) {
    log.warn(`Mac update: cannot write ${target}; opening the Download page`);
    shell.openExternal(DOWNLOAD_PAGE);
    return false;
  }
  const script = path.join(path.dirname(ready.newApp), 'install.sh');
  fs.writeFileSync(script, `#!/bin/bash
# wait for GBT Office (pid $1) to quit, then put the new version in place
for i in $(seq 1 120); do kill -0 "$1" 2>/dev/null || break; sleep 0.5; done
OLD="$2"; NEW="$3"; BAK="$2.old-$$"
mv "$OLD" "$BAK" && mv "$NEW" "$OLD" && rm -rf "$BAK" || { rm -rf "$OLD"; mv "$BAK" "$OLD"; }
xattr -dr com.apple.quarantine "$OLD" 2>/dev/null
${relaunch ? 'open "$OLD"' : ''}
`, { mode: 0o755 });
  log.info(`Mac update: installing ${ready.version} into ${target}`);
  spawn('/bin/bash', [script, String(process.pid), target, ready.newApp], { detached: true, stdio: 'ignore' }).unref();
  try { global.gbtAllowQuit && global.gbtAllowQuit(); } catch { /* ignore */ }
  setTimeout(() => app.exit(0), 300);
  return true;
}

module.exports = { prepare, install, isReady: () => !!ready };
