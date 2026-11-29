// Repro: "pressing play doesn't play the picture / the playhead jumps while the picture shows something else".
// Real WebKit (Playwright), the real src/ui/player.js, a long screen-recording-like .mov, the user's cuts, and the
// preview rendered by the app's own Rust renderer (an ignored cargo test).
// node repro.mjs   env: SRC (a video of yours; default: a made 200 s 1080p30 .mov, 20 s keyframes), ONLY (a
//   scenario name), RUNS (default 3), PORT (default 3277), HEADED=1.
// Every display frame it records the picture's source time and the playhead's. A scenario fails when, more than
// GRACE ms after you press play or seek, the two are over MATCH s apart, or the picture stands still while playing.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = join(here, '../../..');
const media = join(here, 'media');
const ff = join(repo, 'node_modules/ffmpeg-static/ffmpeg');
const RUNS = Number(process.env.RUNS || 3);
const GRACE = 700; // ms after a press the picture may take to get there
const MATCH = 0.3; // s: picture and playhead this close count as the same moment
const FREEZE = 500; // ms: a picture standing still this long while playing is a freeze
// The user's project: a cut at the very start, a short one, a long one.
const CUTS = [[0, 10.248], [18.809, 21.43], [30.321, 88.833]].map(([s, e]) => ({ part: 1, s, e, by: 'you' }));

// SILENT: test media never carries sound. The made source has a silent audio track (anullsrc: all zeros, so the
// player's audio paths run the same); a video of yours (SRC) is copied with its sound replaced by silence. The page
// also mutes every media element (page.html, SILENCE GUARD) and the run stops at once if any is not silent.
function madeSource() {
  const file = join(media, 'source-silent.mov');
  if (existsSync(file)) return file;
  mkdirSync(media, { recursive: true });
  execFileSync(ff, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-t', '200', '-c:v', 'libx264', '-preset', 'veryfast', '-g', '600', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file]);
  return file;
}

function silenced(file) {
  const out = join(media, `silent-${basename(file)}`);
  if (existsSync(out)) return out;
  mkdirSync(media, { recursive: true });
  execFileSync(ff, ['-y', '-loglevel', 'error', '-i', file, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-shortest', out]);
  return out;
}

// Is a file's sound all silence? (ffmpeg volumedetect: max_volume -91 dB is digital silence.)
function isSilent(file) {
  const text = spawnSync(ff, ['-hide_banner', '-i', file, '-map', '0:a?', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const max = /max_volume: (-?[\d.]+|-inf) dB/.exec(text);
  return !max || max[1] === '-inf' || Number(max[1]) <= -90;
}

function probe(file) {
  const text = spawnSync(ff, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr;
  const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(text);
  const [, width, height] = /Video: .*?(\d{3,5})x(\d{3,5})/.exec(text);
  return { duration: h * 3600 + m * 60 + Number(s), width: Number(width), height: Number(height) };
}

const kept = (duration) => {
  const spans = [];
  let at = 0;
  for (const c of CUTS) { if (c.s > at) spans.push([at, c.s]); at = c.e; }
  if (at < duration) spans.push([at, duration]);
  return spans;
};

function rendered(src, { duration, width, height }) {
  const out = join(media, 'cache');
  const env = { ...process.env, MEASURE_SRC: src, MEASURE_OUT: out, MEASURE_SIZE: `${width}x${height}`,
    MEASURE_SPANS: kept(duration).map(([s, e]) => `${s.toFixed(3)}-${e.toFixed(3)}`).join(',') };
  const r = spawnSync('cargo', ['test', '--manifest-path', join(repo, 'src-tauri/Cargo.toml'), 'render_for_measure', '--', '--ignored'], { env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`preview render failed:\n${r.stdout}\n${r.stderr}`);
  return JSON.parse(readFileSync(join(out, 'preview.json'), 'utf8'));
}

const types = { '.js': 'text/javascript', '.html': 'text/html', '.mp4': 'video/mp4', '.mov': 'video/quicktime' };
const serve = (src, previewFile) => (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path === '/source' ? src : path === '/preview' ? previewFile : path.startsWith('/src/') ? join(repo, path) : join(here, basename(path));
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const size = statSync(file).size;
  const head = { 'Content-Type': types[extname(file)] ?? 'video/mp4', 'Accept-Ranges': 'bytes' };
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
  if (!m) { res.writeHead(200, { ...head, 'Content-Length': size }); createReadStream(file).pipe(res); return; }
  const a = Number(m[1]), b = m[2] ? Number(m[2]) : size - 1;
  res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
  createReadStream(file, { start: a, end: b }).pipe(res);
};

// Each: the steps the page runs (page.html). `preview` true: the rendered preview is ready from the start.
const both = (name, steps) => [
  { name: `${name} (source)`, steps },
  { name: `${name} (preview)`, steps: [['preview', 1], ...steps] },
];
const SCENARIOS = [
  ...both('play right after load, from the cut at 0', [['show', 0], ['play'], ['wait', 4000]]),
  ...both('play once loaded, from the cut at 0', [['show', 0], ['loaded'], ['wait', 500], ['play'], ['wait', 4000]]),
  ...both('play across cuts', [['show', 15], ['loaded'], ['wait', 500], ['play'], ['wait', 9000]]),
  ...both('seek while playing', [['show', 12], ['loaded'], ['play'], ['wait', 2000], ['show', 150, 1], ['wait', 2000], ['show', 95, 1], ['wait', 2000], ['show', 40, 1], ['wait', 2000], ['show', 5, 1], ['wait', 2500]]),
  ...both('seek while loading', [['show', 0], ['show', 150], ['show', 60, 1], ['wait', 3000], ['show', 170, 1], ['show', 100, 1], ['wait', 3000]]),
  ...both('seek while paused, then play', [['show', 12], ['loaded'], ['show', 120], ['wait', 50], ['play'], ['wait', 2500], ['pause'], ['show', 25], ['play'], ['wait', 2500]]),
  { name: 'preview gets ready while playing, pause, play', steps: [['show', 12], ['loaded'], ['play'], ['wait', 2000], ['preview', 1], ['pause'], ['wait', 300], ['play'], ['wait', 3000]] },
];

function report(name, samples) {
  const presses = samples.map((s, i) => (s.marks.some((m) => /^play|play$/.test(m)) ? i : -1)).filter((i) => i >= 0);
  const pressAt = (i) => { let a = -Infinity; for (const p of presses) if (p <= i) a = samples[p].now; return a; };
  const off = []; // { at, gap }
  let still = { since: null, pic: null }, freeze = 0, freezeAt = 0;
  samples.forEach((s, i) => {
    if (!s.playing) { still = { since: null, pic: null }; return; }
    const after = s.now - pressAt(i);
    if (s.pic !== still.pic) still = { since: s.now, pic: s.pic };
    if (after > GRACE) {
      const gap = s.pic === null ? Infinity : Math.abs(s.pic - s.head);
      if (gap > MATCH) off.push({ at: s.head, pic: s.pic, gap, k: s.k });
      const f = s.now - Math.max(still.since, pressAt(i) + GRACE);
      if (f > freeze) { freeze = f; freezeAt = s.head; }
    }
  });
  const pass = !off.length && freeze < FREEZE;
  const worst = off.reduce((w, o) => (o.gap > w.gap ? o : w), { gap: 0 });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
  if (off.length) console.log(`      picture ≠ playhead in ${off.length} frames; worst: playhead ${worst.at.toFixed(2)} s, picture ${worst.pic?.toFixed(2)} s (video ${worst.k})`);
  if (freeze >= FREEZE) console.log(`      picture stood still ${freeze.toFixed(0)} ms while playing (playhead at ${freezeAt.toFixed(2)} s)`);
  if (process.env.TRACE) for (const s of samples) if (s.marks.length || process.env.TRACE === 'all') console.log(`      ${s.now.toFixed(0)} ${s.marks.join(',')} k${s.k} pic ${s.pic?.toFixed(3)} head ${s.head.toFixed(3)} ${s.playing ? 'playing' : 'paused'}`);
  return pass;
}

const src = process.env.SRC ? silenced(process.env.SRC) : madeSource();
const info = probe(src);
const p = rendered(src, info);
for (const f of [src, p.file]) if (!isSilent(f)) { console.error(`NOT SILENT, refusing to play: ${f}`); process.exit(2); }
const port = Number(process.env.PORT || 3277);
const server = createServer(serve(src, p.file));
await new Promise((r) => server.listen(port, r));
const browser = await webkit.launch({ headless: !process.env.HEADED });
const stop = async (code) => { await browser.close().catch(() => {}); server.close(); process.exit(code); };
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop(130));
let passed = 0, total = 0;
for (const sc of SCENARIOS.filter((s) => !process.env.ONLY || s.name.includes(process.env.ONLY))) {
  for (let r = 0; r < RUNS; r++) {
    const page = await browser.newPage();
    page.on('console', (m) => console.log('page:', m.text()));
    const q = new URLSearchParams({ cuts: JSON.stringify(CUTS), map: JSON.stringify(p.map), duration: String(info.duration) });
    await page.goto(`http://localhost:${port}/page.html?${q}`);
    await page.waitForFunction(() => window.ready);
    const before = await page.evaluate(() => window.loud());
    if (before.length) { console.error(`NOT SILENT before play: ${before}`); await stop(2); }
    total++;
    const samples = await page.evaluate((steps) => window.run(steps), sc.steps);
    const loud = samples.filter((s) => s.loud.length);
    if (loud.length) { console.error(`NOT SILENT while playing (${loud.length} frames): ${loud[0].loud}`); await stop(2); }
    if (report(sc.name, samples)) passed++;
    await page.close();
  }
}
await browser.close();
server.close();
console.log(`${passed}/${total} runs: picture and playhead the same moment, the picture moving, whenever playing`);
process.exitCode = passed === total ? 0 : 1;
