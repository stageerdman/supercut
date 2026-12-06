// End to end for Settings' path, without a window or Cloudflare: does an older build, asked to check now, find,
// download, verify and install a newer one? And with the server gone, does it fail plainly?
// Setup (from the repo root):
//   npm run release -- --local http://localhost:3277
//   node "updates/2026-12-06 CHECK FOR UPDATES IN SETTINGS - OPEN/e2e-check-now.js" --keep-old   (dist/e2e/old.tar.gz)
//   npm run release -- <newer> --local http://localhost:3277  (then put the version files back with git checkout)
// Run: PORT=3277 node "updates/2026-12-06 CHECK FOR UPDATES IN SETTINGS - OPEN/e2e-check-now.js" <newer>
// Runs the old app with --check-for-updates twice: offline first (nothing listening: exit 1, a plain message, app
// unchanged), then online (exit 0, the found update as JSON, Info.plist reads <newer>).
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const dist = path.join(root, 'dist');
const oldTar = path.join(dist, 'e2e', 'old.tar.gz');
const port = Number(process.env.PORT || 3277);
const appDir = path.join(dist, 'e2e', 'app');
const app = path.join(appDir, 'Magic Cut.app');

const log = (msg) => console.log(`[e2e] ${msg}`);

function keepOld() {
  const built = fs.readdirSync(path.join(dist, 'bucket')).find((d) => /^\d+\.\d+\.\d+$/.test(d));
  fs.mkdirSync(path.dirname(oldTar), { recursive: true });
  fs.copyFileSync(path.join(dist, 'bucket', built, 'MagicCut.app.tar.gz'), oldTar);
  log(`kept ${built} as ${oldTar}`);
}

const plistVersion = () =>
  execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleShortVersionString', path.join(app, 'Contents', 'Info.plist')], { encoding: 'utf8' }).trim();

/** Runs the app's --check-for-updates; resolves with its exit code and output. */
function checkNow() {
  return new Promise((resolve) => {
    const child = spawn(path.join(app, 'Contents', 'MacOS', 'supercut'), ['--check-for-updates'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const out = { stdout: '', stderr: '' };
    child.stdout.on('data', (d) => (out.stdout += d));
    child.stderr.on('data', (d) => (out.stderr += d));
    const timer = setTimeout(() => child.kill(), 180_000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, ...out });
    });
  });
}

function serveBucket() {
  const bucket = path.join(dist, 'bucket');
  const server = http.createServer((req, res) => {
    const file = path.join(bucket, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    log(`GET ${req.url}`);
    if (!file.startsWith(bucket) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

/** The last line the app wrote to stderr that isn't a log line: the plain message the person would read. */
const lastMessage = (stderr) => stderr.trim().split('\n').filter((l) => l.trim()).pop() ?? '';

async function main(want) {
  fs.rmSync(appDir, { recursive: true, force: true });
  fs.mkdirSync(appDir, { recursive: true });
  execFileSync('tar', ['-xzf', oldTar, '-C', appDir]);
  const before = plistVersion();
  log(`old app on disk: ${before}`);
  const failures = [];

  const offline = await checkNow();
  log(`offline: exit ${offline.code}, says "${lastMessage(offline.stderr)}"`);
  if (offline.code !== 1) failures.push(`offline should exit 1, got ${offline.code}`);
  if (plistVersion() !== before) failures.push('offline run changed the app');

  const server = await serveBucket();
  const online = await checkNow();
  server.close();
  const after = plistVersion();
  log(`online: exit ${online.code}, printed ${online.stdout.trim()}`);
  log(`app on disk now: ${after}`);
  if (online.code !== 0) failures.push(`online should exit 0, got ${online.code}: ${lastMessage(online.stderr)}`);
  if (!online.stdout.includes(`"${want}"`)) failures.push(`online should print the found ${want}`);
  if (after !== want || before === want) failures.push(`expected ${before} → ${want} on disk, got ${after}`);

  log(failures.length ? `FAIL: ${failures.join('; ')}` : `PASS: ${before} offline failed plainly, then found and installed ${want}`);
  process.exit(failures.length ? 1 : 0);
}

if (process.argv[2] === '--keep-old') keepOld();
else main(process.argv[2]);
