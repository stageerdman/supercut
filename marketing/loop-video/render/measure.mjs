// Step 4b: measure the pacing in the rendered file (Phase 4 of update v2.md). Decodes the film small and grey at
// 60 fps, takes the mean change between frames and prints every stretch where the picture moves and every hold where
// it doesn't (in the app beats 2-7; footage beats 1 and 8 always move: he talks). The pacing table is read from it.
// Usage: node measure.mjs [file] [threshold, grey levels per pixel, default 0.15]
import { spawnSync } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';
import { FPS, BEATS } from './film.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const [file = here('work/out/magiccut-loop_master.mkv'), th = '1.5'] = process.argv.slice(2);
const W = 192, H = 108;
const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `fps=${FPS},scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
if (r.status !== 0) throw new Error(String(r.stderr));
const buf = r.stdout;
const n = Math.floor(buf.length / (W * H));
// The change from 4 frames (67 ms) back: the mean in each 12x12 tile, the largest tile wins, so a small thing
// landing (a cut block or a word fading in 200 ms) counts as much as a camera move. Strict: a hold reads ~0.05 s
// shorter than it is (a change still shows for 3 frames after it ends).
const T = 12;
const L = 4;
const diff = [0];
for (let f = 1; f < n; f++) {
  const g = Math.max(0, f - L);
  let top = 0;
  for (let ty = 0; ty < H; ty += T) {
    for (let tx = 0; tx < W; tx += T) {
      let s = 0;
      for (let y = ty; y < ty + T; y++) for (let x = tx; x < tx + T; x++) s += Math.abs(buf[f * W * H + y * W + x] - buf[g * W * H + y * W + x]);
      top = Math.max(top, s / (T * T));
    }
  }
  diff.push(top);
}
console.log(`${n} frames, ${(n / FPS).toFixed(3)} s`);

// Stretches: frame f "moves" if it differs from frame f-1 by more than th.
const segs = [];
for (let f = 1; f < n; f++) {
  const moving = diff[f] > Number(th);
  const last = segs.at(-1);
  if (last && last.moving === moving) last.to = f;
  else segs.push({ moving, from: f, to: f });
}
const s = (f) => (f / FPS).toFixed(2);
for (const b of BEATS) {
  console.log(`\nbeat ${b.n} ${b.name}: ${b.from.toFixed(2)}-${b.to.toFixed(2)} (${(b.to - b.from).toFixed(2)} s)`);
  if (b.n === 1 || b.n === 8) continue; // footage: he talks throughout (and it is 30 fps, so every other frame repeats)
  for (const g of segs) {
    const a = Math.max(g.from, Math.round(b.from * FPS));
    const z = Math.min(g.to + 1, Math.round(b.to * FPS));
    if (z - a < 1) continue;
    const peak = Math.max(...diff.slice(a, z));
    console.log(`  ${g.moving ? 'moves' : 'holds'} ${s(a)}-${s(z)} ${((z - a) / FPS).toFixed(2)} s${g.moving ? ` (peak ${peak.toFixed(2)})` : ''}`);
  }
}
