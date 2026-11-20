# Desktop app auto-update

The GBT Office desktop app (Electron) updates itself from
`https://office.geniusbridgetech.com/updates/`.

- **On start-up** a small loader window checks for an update.
  No update or server offline → the app opens (it never waits more than 10 s).
  Update found → it downloads with a progress bar, installs, and the app restarts on the new version.
  "Continue without updating" opens the app and keeps downloading in the background.
- **While open** it checks every 4 hours. A new version downloads quietly, then the user is asked
  "Restart now / Later". "Later" installs it the next time they quit.
- Logs: macOS `~/Library/Logs/GBT Office/main.log`, Windows `%USERPROFILE%\AppData\Roaming\GBT Office\logs\main.log`.

## Releasing an update

1. Raise `"version"` in `package.json` (e.g. `1.0.0` → `1.0.1`). The app only updates to a **higher** version.
2. Make sure `.env.production` exists (copy of `.env.production.example`), so the build talks to the live API.
3. Build on each platform you ship:
   ```bash
   npm run electron:release
   ```
   macOS builds must be done on a Mac, Windows builds on Windows (or with Wine).
4. Upload these files from `dist-electron/` to `/var/www/gbt-office/updates/` on the server:

   | Platform | Files |
   |---|---|
   | macOS   | `latest-mac.yml`, `GBT-Office-<ver>-<arch>-mac.zip`, `…-mac.zip.blockmap`, `…-mac.dmg` (for new installs) |
   | Windows | `latest.yml`, `GBT-Office-Setup-<ver>.exe`, `GBT-Office-Setup-<ver>.exe.blockmap` |
   | Linux   | `latest-linux.yml`, `GBT-Office-<ver>-x86_64.AppImage` |

   ```bash
   scp dist-electron/latest*.yml dist-electron/GBT-Office-* user@144.31.146.244:/var/www/gbt-office/updates/
   ```
   Upload the installers **before** the `latest*.yml` files, so users never see a version whose files are missing.
5. Done — users get it the next time they open the app (or within 4 hours if it's open).

## One-time server setup (Nginx)

Add this inside the `server { listen 443 … }` block of `deploy/nginx-gbt-office.conf`,
**above** `location / { … }`, then `sudo nginx -t && sudo systemctl reload nginx`:

```nginx
# Desktop app auto-update files (kept outside the web app folder so web deploys don't delete them)
location /updates/ {
    alias /var/www/gbt-office/updates/;
    autoindex off;
    try_files $uri =404;
}
# never cache the "which version is latest" files
location ~ ^/updates/.*\.yml$ {
    root /var/www/gbt-office;
    add_header Cache-Control "no-cache";
}
```

```bash
sudo mkdir -p /var/www/gbt-office/updates
```

Check it: `curl -I https://office.geniusbridgetech.com/updates/latest-mac.yml` should return `200`
after your first upload.

## Things to know

- **macOS needs code signing.** macOS only installs updates for apps signed with an Apple
  Developer ID certificate (and notarized). Without it, the download works but installing fails, and
  Mac users must download the new `.dmg` by hand. Once you have the certificate in your Keychain,
  electron-builder signs automatically; add `"notarize": true` under `"mac"` and set
  `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` when building.
- **Windows** updates work without signing, but SmartScreen warns on first install until the app is signed.
- **The Windows "portable" .exe does not auto-update** — give users the Setup installer.
- **Mac chip type:** a build made on an Apple-silicon Mac is `arm64` only. For Intel Macs too, build with
  `npx electron-builder --mac --universal`.
- Users on a version **without** this updater (1.0.0 and older) must install the new version once by hand.

## Testing the updater locally

```bash
# 1. build a "new" version into a test folder
npm version 1.0.1 --no-git-tag-version && npm run electron:release
mkdir -p /tmp/gbt-updates && cp dist-electron/latest*.yml dist-electron/GBT-Office-* /tmp/gbt-updates/
npm version 1.0.0 --no-git-tag-version
# 2. serve it
python3 -m http.server 8765 --directory /tmp/gbt-updates
# 3. run the app in dev against it (uses dev-app-update.yml)
npm run build && GBT_TEST_UPDATES=1 npx electron .
```
The loader should show "Downloading update 1.0.1…" with progress. (In dev it can't install itself;
that part only works in a packaged, signed app.)
