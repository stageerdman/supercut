// Repro: "in cut review, while adjusting edges, the playhead runs a second, sticks, unsticks; and playing goes
// straight over cuts". Real WebKit (Playwright), the real src/ui/player.js + review-play.js wired like src/main.js
// (page.html), a long screen-recording-like .mov (20 s keyframes), the preview rendered by the app's own Rust
// renderer for the starting cuts (an edit makes it stale, as in the app), and optionally the preview render's load:
// as many ffmpegs as the app runs at once (preview/mod.rs: one per core, up to 8, each libx264 veryfast, 2 threads).
// node repro.mjs   env: SRC (a video of yours), ONLY (part of a scenario name), RUNS (default 3), PORT (default
//   3277), HEADED=1, TRACE=1 (marks) | all.
// Fails when, more than GRACE ms after a press, while playing:
//   cut played   the picture or the playhead is inside a cut (past its first 0.15 s) for more than CUT ms
//   stuck        the playhead stands still more than STUCK ms
//   off / freeze as in the VIDEO NOT PLAYING repro: picture and playhead over MATCH s apart; picture still > FREEZE ms
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { availableParallelism, setPriority } from 'node:os';
import { join, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = join(here, '../../..');
const media = join(here, 'media');
const ff = join(repo, 'node_modules/ffmpeg-static/ffmpeg');
const RUNS = Number(process.env.RUNS || 3);
const GRACE = 700, MATCH = 0.3, FREEZE = 500, STUCK = 300, CUT = 120;
// The user's project: a cut at the very start, a short one, a long one, and two more later on.
const CUTS = [[0, 10.248], [18.809, 21.43], [30.321, 88.833], [120, 125], [140, 150]].map(([s, e]) => ({ part: 1, s, e, by: 'you' }));

// SILENT: test media never carries sound (anullsrc); the page mutes every media element (SILENCE GUARD) and the run
// stops at once if any is not silent.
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

// The preview render's load, for `ms`: the app's ffmpegs (plan.rs clip_args), output thrown away, no sound read.
const renders = new Set();
function busy(src, ms) {
  const n = Math.min(8, Math.max(1, availableParallelism()));
  for (let k = 0; k < n; k++) {
    const p = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '2', '-ss', String(10 + k * 20), '-i', src, '-an',
      '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', '30', '-f', 'null', '-'], { stdio: 'ignore' });
    // NICE=19: the render at the lowest CPU priority (a proposed fix: the app would spawn its ffmpegs niced).
    if (process.env.NICE) try { setPriority(p.pid, Number(process.env.NICE)); } catch {}
    renders.add(p);
    p.on('exit', () => renders.delete(p));
    setTimeout(() => p.kill('SIGKILL'), ms);
  }
}
const stopRenders = () => { for (const p of renders) p.kill('SIGKILL'); };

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

// Cut 1 is [18.809, 21.43]; cut 3 [120, 125]; cut 4 [140, 150]. A drag ends a second before the join (paused);
// Space (toggle) plays on from there over the edited cut.
const both = (name, steps) => [
  { name: `${name} (source)`, steps },
  { name: `${name} (preview ready at start)`, steps: [['preview', 1], ...steps] },
];
const SCENARIOS = [
  ...both('review a stop', [['show', 12], ['loaded'], ['review', 1], ['wait', 6500]]),
  ...both('review, drag the end edge later, Space', [['show', 12], ['loaded'], ['review', 1], ['wait', 1500], ['drag', 1, 'e', 23, 600], ['wait', 300], ['toggle'], ['wait', 4000]]),
  ...both('review, drag the start edge earlier, Space', [['show', 12], ['loaded'], ['review', 1], ['wait', 1500], ['drag', 1, 's', 17.5, 600], ['wait', 300], ['toggle'], ['wait', 4000]]),
  ...both('review, drag, Space, drag again, Space', [['show', 12], ['loaded'], ['review', 1], ['wait', 1500], ['drag', 1, 'e', 22.5, 400], ['toggle'], ['wait', 2500], ['drag', 1, 'e', 24, 400], ['toggle'], ['wait', 3000]]),
  ...both('review stop 3, drag, R replays', [['show', 100], ['loaded'], ['review', 3], ['wait', 1500], ['drag', 3, 'e', 127, 500], ['review', 3], ['wait', 6500]]),
  ...both('review while the preview renders', [['show', 12], ['loaded'], ['busy', 14000], ['review', 1], ['wait', 6500], ['review', 3], ['wait', 6500]]),
  ...both('drag, Space while the preview renders', [['show', 100], ['loaded'], ['review', 3], ['wait', 1500], ['drag', 3, 'e', 127, 500], ['busy', 12000], ['wait', 400], ['toggle'], ['wait', 4000], ['review', 4], ['wait', 6500]]),
];

function report(name, samples) {
  const presses = samples.map((s, i) => (s.marks.some((m) => /^(play|review|toggle|drag)|play$/.test(m)) ? i : -1)).filter((i) => i >= 0);
  const pressAt = (i) => { let a = -Infinity; for (const p of presses) if (p <= i) a = samples[p].now; return a; };
  const off = [];
  let still = { since: null, pic: null }, freeze = 0, freezeAt = 0;
  let hold = { since: null, head: null }, stuck = 0, stuckAt = 0;
  let inCut = null, cut = 0, cutAt = 0;
  samples.forEach((s, i) => {
    if (!s.playing) { still = { since: null, pic: null }; hold = { since: null, head: null }; inCut = null; return; }
    const after = s.now - pressAt(i);
    if (s.pic !== still.pic) still = { since: s.now, pic: s.pic };
    if (Math.abs(s.head - (hold.head ?? NaN)) > 1e-4 || hold.head === null) hold = { since: s.now, head: s.head };
    if (!(s.cutPic || s.cutHead)) inCut = null;
    else inCut ??= s.now;
    if (after <= GRACE) return;
    const gap = s.pic === null ? Infinity : Math.abs(s.pic - s.head);
    if (gap > MATCH) off.push({ at: s.head, pic: s.pic, gap, k: s.k });
    const floor = pressAt(i) + GRACE;
    const f = s.now - Math.max(still.since, floor);
    if (f > freeze) { freeze = f; freezeAt = s.head; }
    const h = s.now - Math.max(hold.since, floor);
    if (h > stuck) { stuck = h; stuckAt = s.head; }
    if (inCut !== null) { const c = s.now - Math.max(inCut, floor); if (c > cut) { cut = c; cutAt = s.pic ?? s.head; } }
  });
  const fails = [];
  if (cut > CUT) fails.push(`cut played: ${cut.toFixed(0)} ms inside a cut (at ${cutAt.toFixed(2)} s)`);
  if (stuck > STUCK) fails.push(`playhead stuck ${stuck.toFixed(0)} ms while playing (at ${stuckAt.toFixed(2)} s)`);
  if (freeze >= FREEZE) fails.push(`picture stood still ${freeze.toFixed(0)} ms while playing (playhead at ${freezeAt.toFixed(2)} s)`);
  if (off.length) {
    const worst = off.reduce((w, o) => (o.gap > w.gap ? o : w), { gap: 0 });
    fails.push(`picture ≠ playhead in ${off.length} frames; worst: playhead ${worst.at.toFixed(2)} s, picture ${worst.pic?.toFixed(2)} s (video ${worst.k})`);
  }
  console.log(`${fails.length ? 'FAIL' : 'PASS'}  ${name}`);
  for (const f of fails) console.log(`      ${f}`);
  // TRACE=all prints every frame; FROM / TO (ms on the page clock) narrow it.
  const from = Number(process.env.FROM || 0), to = Number(process.env.TO || Infinity);
  if (process.env.TRACE) for (const s of samples) if ((s.marks.length || process.env.TRACE === 'all') && s.now >= from && s.now <= to) console.log(`      ${s.now.toFixed(0)} ${s.marks.join(',')} k${s.k} pic ${s.pic?.toFixed(3)} head ${s.head.toFixed(3)} ${s.playing ? 'playing' : 'paused'}${s.cutPic || s.cutHead ? ' IN CUT' : ''}  [t/frame: ${s.els}]`);
  return { pass: !fails.length, cut: cut > CUT, stuck: stuck > STUCK };
}

const src = process.env.SRC ? silenced(process.env.SRC) : madeSource();
const info = probe(src);
const p = rendered(src, info);
for (const f of [src, p.file]) if (!isSilent(f)) { console.error(`NOT SILENT, refusing to play: ${f}`); process.exit(2); }
const port = Number(process.env.PORT || 3277);
const server = createServer(serve(src, p.file));
await new Promise((r) => server.listen(port, r));
const browser = await webkit.launch({ headless: !process.env.HEADED });
const stop = async (code) => { stopRenders(); await browser.close().catch(() => {}); server.close(); process.exit(code); };
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop(130));
let passed = 0, total = 0, cuts = 0, stucks = 0;
for (const sc of SCENARIOS.filter((s) => !process.env.ONLY || s.name.includes(process.env.ONLY))) {
  for (let r = 0; r < RUNS; r++) {
    const page = await browser.newPage();
    page.on('console', (m) => console.log('page:', m.text()));
    await page.exposeFunction('busy', (ms) => busy(src, ms));
    const q = new URLSearchParams({ cuts: JSON.stringify(CUTS), map: JSON.stringify(p.map), duration: String(info.duration), prime: process.env.PRIME ?? '1' });
    await page.goto(`http://localhost:${port}/page.html?${q}`);
    await page.waitForFunction(() => window.ready);
    const before = await page.evaluate(() => window.loud());
    if (before.length) { console.error(`NOT SILENT before play: ${before}`); await stop(2); }
    total++;
    const samples = await page.evaluate((steps) => window.run(steps), sc.steps);
    stopRenders();
    const loud = samples.filter((s) => s.loud.length);
    if (loud.length) { console.error(`NOT SILENT while playing (${loud.length} frames): ${loud[0].loud}`); await stop(2); }
    const r2 = report(sc.name, samples);
    passed += r2.pass; cuts += r2.cut; stucks += r2.stuck;
    await page.close();
  }
}
await browser.close();
server.close();
console.log(`${passed}/${total} runs pass (cut played in ${cuts}, playhead stuck in ${stucks})`);
process.exitCode = passed === total ? 0 : 1;
