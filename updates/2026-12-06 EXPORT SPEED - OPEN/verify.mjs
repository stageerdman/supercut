// Checks a `npm run bench:export` output against its source: every cut lands on the right frame, the frame count is
// what the edit keeps, picture and sound are the same length, nothing fails to decode, and the sound level matches.
//
//   node "updates/2026-12-06 EXPORT SPEED - OPEN/verify.mjs" .bench/out.mp4 [.bench/out.mov ...]
//
// Reads .bench/spans.json (written by the bench) and the ffmpeg from src-tauri/binaries. For each span it takes the
// output's first and last frame of that span and finds which source frame, within ±2 of the expected one, it matches
// best on the moving camera tile of the fake recording (the bars around it are still). Snapping is the engine's:
// first = round(s·fps), frames = round(e·fps) − first (src-tauri/src/export/plan.rs).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');
const ff = join(root, 'src-tauri', 'binaries', 'ffmpeg-aarch64-apple-darwin');
const spans = JSON.parse(readFileSync(join(root, '.bench', 'spans.json'), 'utf8'));
const FPS = 30;
const TILE = 'crop=800:450:880:620,scale=200:112';
const SIZE = 200 * 112;

function ff_(args) {
  const r = spawnSync(ff, ['-hide_banner', '-nostdin', ...args], { maxBuffer: 1 << 30 });
  return { out: r.stdout, err: r.stderr.toString(), code: r.status };
}

/** Frame `k` (pts k/fps) of `file`, the camera tile in gray. Accurate seek keeps the first frame at or after -ss. */
function frame(file, k) {
  const ss = Math.max(0, (k - 0.25) / FPS).toFixed(4);
  const r = ff_(['-v', 'error', '-ss', ss, '-i', file, '-frames:v', '1', '-vf', TILE, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  if (r.out.length !== SIZE) throw new Error(`frame ${k} of ${file}: ${r.out.length} bytes ${r.err}`);
  return r.out;
}

const mse = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s / a.length; };

/** Decodes the whole file (picture and sound): frame count and decode errors. */
function whole(file) {
  const r = ff_(['-v', 'error', '-stats', '-i', file, '-f', 'null', '-']);
  const frames = [...r.err.matchAll(/frame=\s*(\d+)/g)].map((m) => +m[1]).pop();
  const errors = r.err.split(/[\r\n]/).filter((l) => l.trim() && !/^\s*frame=/.test(l));
  return { frames, errors };
}

function streamSeconds(file) {
  const pick = (map) => {
    const r = ff_(['-v', 'error', '-stats', '-i', file, '-map', map, '-c', 'copy', '-f', 'null', '-']);
    const t = [...r.err.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
    return t ? +t[1] * 3600 + +t[2] * 60 + +t[3] : NaN;
  };
  return { picture: pick('0:v'), sound: pick('0:a') };
}

function level(file, from, seconds) {
  const r = ff_(['-ss', String(from), '-t', String(seconds), '-i', file, '-map', '0:a', '-af', 'volumedetect', '-f', 'null', '-']);
  return +(r.err.match(/mean_volume: (-?[\d.]+)/) || [])[1];
}

for (const out of process.argv.slice(2)) {
  const source = spans[0].path;
  const plan = spans.map((x) => ({ first: Math.round(x.s * FPS), n: Math.max(1, Math.round(x.e * FPS) - Math.round(x.s * FPS)) }));
  const want = plan.reduce((a, x) => a + x.n, 0);
  const w = whole(out);
  const len = streamSeconds(out);
  console.log(`\n${out}: ${w.frames} frames (edit keeps ${want}), picture ${len.picture.toFixed(3)} s, sound ${len.sound.toFixed(3)} s, decode errors ${w.errors.length}`);
  for (const e of w.errors.slice(0, 5)) console.log('  ', e);

  let at = 0, exact = 0, checked = 0;
  const off = [];
  for (const [i, x] of plan.entries()) {
    for (const [k, f] of [[at, x.first], [at + x.n - 1, x.first + x.n - 1]]) {
      const got = frame(out, k);
      let best = 0, bestErr = Infinity, exactErr = 0;
      for (let d = -2; d <= 2; d++) {
        if (f + d < 0) continue;
        const e = mse(got, frame(source, f + d));
        if (d === 0) exactErr = e;
        if (e < bestErr) { bestErr = e; best = d; }
      }
      checked++;
      if (best === 0) exact++;
      else off.push(`span ${i} output frame ${k}: best match source ${f + best} not ${f} (mse ${bestErr.toFixed(1)} vs ${exactErr.toFixed(1)})`);
    }
    at += x.n;
  }
  console.log(`  cut edges on the right source frame: ${exact}/${checked}`);
  for (const o of off.slice(0, 10)) console.log('   ', o);

  const t = Math.min(4, plan[0].n / FPS - 0.4);
  const src = level(source, plan[0].first / FPS + 0.2, t);
  const dst = level(out, 0.2, t);
  console.log(`  sound level, first span: source ${src} dB, output ${dst} dB`);
}
