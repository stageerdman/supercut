// After `npm run release -- <version>`: is the shared DMG what a new person gets, and does the app it holds see the
// live update feed?
// Run (repo root): node "updates/2026-12-06 CHECK FOR UPDATES IN SETTINGS - OPEN/check-shared-dmg.js" <version>
//                  [--older <dmg of an earlier release>]
// 1. The live site serves latest.json at <version>, MagicCut.dmg byte for byte as dist/MagicCut_<version>.dmg, and
//    FIRST-OPEN.txt.
// 2. The app, copied out of the mounted DMG into a clean folder (dist/clean-install/), passes codesign, carries this
//    checkout's frontend, reads <version>, and stays up with its window for 10 s (it opens).
// 3. Its --check-for-updates (the Settings button's path, no window) reaches the live feed: exit 0, prints null
//    (up to date, nothing installed).
// 4. With --older: that release, installed clean (dist/older-install/), runs the same check against the live feed,
//    finds <version>, installs it in place and then reads <version>. Grab the older DMG from the site's
//    MagicCut.dmg before releasing: the site only keeps the newest.
const { execFileSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const { frontendId, appBuildId } = require(path.join(root, 'scripts', 'build-id'));
const SITE = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'))
  .plugins.updater.endpoints[0].replace(/\/latest\.json$/, '');
const APP_NAME = 'Magic Cut.app';

const log = (msg) => console.log(`[check] ${msg}`);
const quiet = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim();
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const binaryOf = (app) => path.join(app, 'Contents', 'MacOS', 'supercut');
const versionOf = (app) =>
  quiet('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleShortVersionString', path.join(app, 'Contents', 'Info.plist')]);

async function checkSite(version, dmg, failures) {
  const manifest = await (await fetch(`${SITE}/latest.json`, { cache: 'no-store' })).json();
  log(`live latest.json: ${manifest.version}`);
  if (manifest.version !== version) failures.push(`live latest.json is ${manifest.version}, expected ${version}`);
  const update = await fetch(manifest.platforms['darwin-aarch64'].url, { method: 'HEAD' });
  if (!update.ok) failures.push(`update bundle answers ${update.status}`);
  const live = Buffer.from(await (await fetch(`${SITE}/MagicCut.dmg`)).arrayBuffer());
  log(`live MagicCut.dmg: ${live.length} bytes`);
  if (sha256(live) !== sha256(fs.readFileSync(dmg))) failures.push('live MagicCut.dmg differs from the local DMG');
  if (!(await fetch(`${SITE}/FIRST-OPEN.txt`)).ok) failures.push('FIRST-OPEN.txt is not served');
}

/** Copies the app out of `dmg` into a fresh dist/<folder>/, as dragging onto Applications does; returns its path. */
function installClean(dmg, folder) {
  const dir = path.join(root, 'dist', folder);
  const app = path.join(dir, APP_NAME);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const mount = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-cut-check-'));
  quiet('hdiutil', ['attach', dmg, '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount]);
  try {
    quiet('ditto', [path.join(mount, APP_NAME), app]);
  } finally {
    quiet('hdiutil', ['detach', mount, '-force']);
    fs.rmSync(mount, { recursive: true, force: true });
  }
  log(`installed into ${app}`);
  return app;
}

function checkApp(app, version, failures) {
  quiet('codesign', ['--verify', '--deep', '--strict', app]);
  const plist = versionOf(app);
  log(`app reads ${plist}, codesign valid`);
  if (plist !== version) failures.push(`app reads ${plist}, expected ${version}`);
  if (appBuildId(app) !== frontendId(path.join(root, 'src'))) failures.push("app does not carry this checkout's frontend");
}

/** Runs the app's binary; resolves with exit code and output, or 'running' if it is still up after `ms` (then stops it). */
function run(app, args, ms) {
  return new Promise((resolve) => {
    const child = spawn(binaryOf(app), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const out = { stdout: '', stderr: '' };
    child.stdout.on('data', (d) => (out.stdout += d));
    child.stderr.on('data', (d) => (out.stderr += d));
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: 'running', ...out });
    }, ms);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, ...out });
    });
  });
}

async function checkNew(version, dmg, failures) {
  const app = installClean(dmg, 'clean-install');
  checkApp(app, version, failures);

  const opened = await run(app, [], 10_000);
  log(`opened with its window: ${opened.code === 'running' ? 'still up after 10 s' : `exited ${opened.code}`}`);
  if (opened.code !== 'running') failures.push(`app exited ${opened.code} on open: ${opened.stderr.trim().split('\n').pop()}`);

  const check = await run(app, ['--check-for-updates'], 120_000);
  log(`--check-for-updates: exit ${check.code}, printed ${check.stdout.trim() || '(nothing)'}`);
  if (check.code !== 0 || check.stdout.trim() !== 'null') failures.push(`check should exit 0 and print null (up to date)`);
}

async function checkOlder(version, olderDmg, failures) {
  const app = installClean(olderDmg, 'older-install');
  const before = versionOf(app);
  log(`older install reads ${before}`);
  if (before === version) failures.push(`--older DMG is already ${version}`);

  const check = await run(app, ['--check-for-updates'], 300_000);
  const found = check.code === 0 ? JSON.parse(check.stdout.trim() || 'null') : null;
  log(`older --check-for-updates: exit ${check.code}, found ${found?.version ?? '(nothing)'}`);
  if (found?.version !== version) failures.push(`older install should find ${version}: ${check.stderr.trim().split('\n').pop()}`);

  const after = versionOf(app);
  log(`older install now reads ${after}`);
  if (after !== version) failures.push(`older install reads ${after} after updating, expected ${version}`);
}

function parseArgs(argv) {
  const [version, flag, older] = argv;
  if (!version || (flag && (flag !== '--older' || !older))) {
    throw new Error('usage: check-shared-dmg.js <version> [--older <dmg>]');
  }
  return { version, older };
}

async function main(argv) {
  const { version, older } = parseArgs(argv);
  const dmg = path.join(root, 'dist', `MagicCut_${version}.dmg`);
  const failures = [];
  await checkSite(version, dmg, failures);
  await checkNew(version, dmg, failures);
  if (older) await checkOlder(version, older, failures);

  const olderNote = older ? ', an older install finds and installs it' : '';
  log(failures.length ? `FAIL: ${failures.join('; ')}` : `PASS: ${version} served live, opens from a clean install, sees the feed${olderNote}`);
  process.exit(failures.length ? 1 : 0);
}

main(process.argv.slice(2)).catch((err) => {
  console.error(`[check] failed: ${err.message}`);
  process.exit(1);
});
