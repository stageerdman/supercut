// After `npm run release -- <version>`: is the shared DMG what a new person gets, and does the app it holds see the
// live update feed?
// Run (repo root): node "updates/2026-12-06 CHECK FOR UPDATES IN SETTINGS - OPEN/check-shared-dmg.js" <version>
// 1. The live site serves latest.json at <version>, MagicCut.dmg byte for byte as dist/MagicCut_<version>.dmg, and
//    FIRST-OPEN.txt.
// 2. The app, copied out of the mounted DMG into a clean folder (dist/clean-install/), passes codesign, carries this
//    checkout's frontend, reads <version>, and stays up with its window for 10 s (it opens).
// 3. Its --check-for-updates (the Settings button's path, no window) reaches the live feed: exit 0, prints null
//    (up to date, nothing installed).
const { execFileSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const { frontendId, appBuildId } = require(path.join(root, 'scripts', 'build-id'));
const SITE = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'))
  .plugins.updater.endpoints[0].replace(/\/latest\.json$/, '');
const cleanDir = path.join(root, 'dist', 'clean-install');
const app = path.join(cleanDir, 'Magic Cut.app');
const binary = path.join(app, 'Contents', 'MacOS', 'supercut');

const log = (msg) => console.log(`[check] ${msg}`);
const quiet = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim();
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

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

function installClean(dmg) {
  fs.rmSync(cleanDir, { recursive: true, force: true });
  fs.mkdirSync(cleanDir, { recursive: true });
  const mount = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-cut-check-'));
  quiet('hdiutil', ['attach', dmg, '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount]);
  try {
    quiet('ditto', [path.join(mount, 'Magic Cut.app'), app]); // what dragging onto Applications does
  } finally {
    quiet('hdiutil', ['detach', mount, '-force']);
    fs.rmSync(mount, { recursive: true, force: true });
  }
  log(`installed into ${app}`);
}

function checkApp(version, failures) {
  quiet('codesign', ['--verify', '--deep', '--strict', app]);
  const plist = quiet('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleShortVersionString', path.join(app, 'Contents', 'Info.plist')]);
  log(`app reads ${plist}, codesign valid`);
  if (plist !== version) failures.push(`app reads ${plist}, expected ${version}`);
  if (appBuildId(app) !== frontendId(path.join(root, 'src'))) failures.push("app does not carry this checkout's frontend");
}

/** Runs the binary; resolves with exit code and output, or 'running' if it is still up after `ms` (then stops it). */
function run(args, ms) {
  return new Promise((resolve) => {
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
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

async function main(version) {
  if (!version) throw new Error('usage: check-shared-dmg.js <version>');
  const dmg = path.join(root, 'dist', `MagicCut_${version}.dmg`);
  const failures = [];
  await checkSite(version, dmg, failures);
  installClean(dmg);
  checkApp(version, failures);

  const opened = await run([], 10_000);
  log(`opened with its window: ${opened.code === 'running' ? 'still up after 10 s' : `exited ${opened.code}`}`);
  if (opened.code !== 'running') failures.push(`app exited ${opened.code} on open: ${opened.stderr.trim().split('\n').pop()}`);

  const check = await run(['--check-for-updates'], 120_000);
  log(`--check-for-updates: exit ${check.code}, printed ${check.stdout.trim() || '(nothing)'}`);
  if (check.code !== 0 || check.stdout.trim() !== 'null') failures.push(`check should exit 0 and print null (up to date)`);

  log(failures.length ? `FAIL: ${failures.join('; ')}` : `PASS: ${version} served live, opens from a clean install, sees the feed`);
  process.exit(failures.length ? 1 : 0);
}

main(process.argv[2]).catch((err) => {
  console.error(`[check] failed: ${err.message}`);
  process.exit(1);
});
