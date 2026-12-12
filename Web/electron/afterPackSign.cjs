// Mac builds: sign GBT Office.app with our own fixed certificate (made once on the build Mac, kept in ~/.gbt-signing).
//
// Why: a Mac keeps Screen Recording (and other) permissions per app signature. With ad-hoc signing every build had a
// new signature, so after each update staff were asked for Screen Recording again even though the switch looked on.
// Signed with the same certificate every time, every version counts as the same app and the permission stays.
//
// Not an Apple Developer ID: the Mac still shows "unidentified developer" on first open, as before.
// If ~/.gbt-signing is missing (another computer), the app is signed ad-hoc as before and a warning is printed.
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DIR = path.join(os.homedir(), '.gbt-signing');
const KEYCHAIN = path.join(DIR, 'gbt-signing.keychain-db');
const IDENTITY = 'GBT Office Code Signing';

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();

exports.default = async function afterPackSign(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  if (!fs.existsSync(KEYCHAIN)) {
    console.warn('  • GBT signing: ~/.gbt-signing not found, signing ad-hoc (Screen Recording will be asked again after this update)');
    run('codesign', ['--force', '--deep', '--sign', '-', app]);
    return;
  }
  const password = fs.readFileSync(path.join(DIR, 'keychain-password'), 'utf8').trim();
  run('security', ['unlock-keychain', '-p', password, KEYCHAIN]);
  // codesign finds the certificate only through the keychain search list: add ours for the signing, then put the list back
  const before = run('security', ['list-keychains', '-d', 'user']).split('\n').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean);
  try {
    run('security', ['list-keychains', '-d', 'user', '-s', ...before.filter((k) => k !== KEYCHAIN), KEYCHAIN]);
    run('codesign', ['--force', '--deep', '--sign', IDENTITY, app]); // each part keeps its own bundle id
  } finally {
    run('security', ['list-keychains', '-d', 'user', '-s', ...before.filter((k) => k !== KEYCHAIN)]);
  }
  const r = spawnSync('codesign', ['-d', '-r-', app], { encoding: 'utf8' });
  const req = `${r.stdout || ''}${r.stderr || ''}`.trim();
  console.log(`  • GBT signing: signed ${path.basename(app)} (${context.arch === 1 ? 'x64' : context.arch === 3 ? 'arm64' : 'mac'}) ${(req.match(/designated => .*/) || [''])[0]}`);
};
