/**
 * Copies the app installers into dist/downloads and writes dist/downloads/apps.json for the Download page.
 * Run AFTER the installers are built (so they are not packed inside the desktop app itself):
 *
 *   npm run electron:release                      # Mac installer(s) into dist-electron/
 *   npx electron-builder --win --x64 --publish never   # Windows installer
 *   (cd android && ./gradlew assembleDebug)       # Android app
 *   node scripts/make-downloads.cjs
 */
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const version = require(path.join(root, "package.json")).version;
const out = path.join(root, "dist", "downloads");
const el = path.join(root, "dist-electron");
const has = (p) => fs.existsSync(p);

const want = [
    { platform: "mac-arm64", from: path.join(el, `GBT-Office-${version}-arm64-mac.dmg`) },
    { platform: "mac-x64", from: path.join(el, `GBT-Office-${version}-x64-mac.dmg`) },
    { platform: "win-x64", from: path.join(el, `GBT-Office-Setup-${version}.exe`) },
    { platform: "linux", from: path.join(el, `GBT-Office-${version}-x86_64.AppImage`) },
    { platform: "android", from: path.join(root, "android/app/build/outputs/apk/release/app-release.apk"), as: `GBT-Office-${version}.apk` },
    { platform: "android", from: path.join(root, "android/app/build/outputs/apk/debug/app-debug.apk"), as: `GBT-Office-${version}.apk` },
];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const files = [];
for (const w of want) {
    if (!has(w.from) || files.some((f) => f.platform === w.platform)) continue;
    const name = w.as || path.basename(w.from);
    fs.copyFileSync(w.from, path.join(out, name));
    files.push({ platform: w.platform, file: name, size: fs.statSync(w.from).size });
    console.log(`+ ${w.platform.padEnd(10)} ${name}  ${(fs.statSync(w.from).size / 1048576).toFixed(1)} MB`);
}
fs.writeFileSync(path.join(out, "apps.json"), JSON.stringify({ version, built: new Date().toISOString(), files }, null, 2));
console.log(files.length ? `apps.json written (${files.length} installer${files.length === 1 ? "" : "s"})` : "No installers found: apps.json is empty");
