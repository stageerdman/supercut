// Does the rendered preview play each kept span where its map says it does?
// Builds the preview exactly like src-tauri/src/preview/plan.rs (pieces on the 4 s grid, piece_args, concat -c copy),
// from a real project's cuts applied to a recording, then per kept span measures in the joined file:
//  - sound: where the source sound at span.s really is (cross-correlation, ms, + = later than the map says)
//  - picture: where the source picture at span.s really is (motion signal of 32x18 gray frames, in frames)
// Usage: node preview-drift.js <recording> <project.json> [hw|sw]
const { spawnSync } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');
const FFMPEG = require('ffmpeg-static');

const FPS = 30, GRID = 4 * FPS, RATE48 = 48000, RATE = 8000;
const [file, proj, encArg] = process.argv.slice(2);
const enc = encArg === 'sw' ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', '30'] : ['-c:v', 'h264_videotoolbox', '-b:v', '3M', '-g', '30'];
const dec = encArg === 'sw' ? [] : ['-hwaccel', 'videotoolbox'];

function run(args, buf = 1 << 26) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { maxBuffer: buf });
  if (r.status) throw new Error(r.stderr.toString());
  return r.stdout;
}
const audio = (f) => { const b = run(['-i', f, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], 2 ** 31); return new Float32Array(b.buffer, b.byteOffset, b.length >> 2); };
// Tiny gray frames at 30 fps (the preview is 16:9 like the recordings, so no bars to mind).
const W = 32, H = 18, PX = W * H;
const frames30 = (f, t) => run(['-i', f, '-t', String(t), '-an', '-vf', `fps=${FPS},scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-'], 2 ** 31);
// Picture offset: the shift L (frames) where preview frames at+i look most like source frames s+i-L, summed over the
// window. Still frames weigh the same for every L, so the frames that change decide. `spread`: how much worse the
// next-best L is (0 = a still window, no answer).
function picLag(src, pre, si, pi, n, max) {
  const cost = [];
  for (let L = -max; L <= max; L++) {
    let d = 0;
    for (let i = 0; i < n; i++) { const a = (si + i - L) * PX, b = (pi + i) * PX; for (let j = 0; j < PX; j++) d += Math.abs(src[a + j] - pre[b + j]); }
    cost.push({ L, d: d / (n * PX) });
  }
  const sorted = [...cost].sort((x, y) => x.d - y.d);
  return { L: sorted[0].L, err: +sorted[0].d.toFixed(2), spread: +(sorted[1].d - sorted[0].d).toFixed(2) };
}

// The kept spans: the part minus its cuts (merged), as the UI sends them.
const p = JSON.parse(fs.readFileSync(proj, 'utf8'));
const cuts = p.ui.edit.cuts.map((c) => [c.s, c.e]).sort((a, b) => a[0] - b[0]);
const src = audio(file), length = Math.min(src.length / RATE, Math.max(...cuts.map((c) => c[1])) + 20); // a long call: stop 20 s past the last cut
const spans = []; let t = 0;
for (const [s, e] of cuts) { if (s > t) spans.push({ s: t, e: Math.min(s, length) }); t = Math.max(t, e); }
if (t < length) spans.push({ s: t, e: length });
const kept = spans.filter((x) => x.e - x.s > 0.001);

// plan.rs, line by line.
const frames = (x) => Math.max(1, Math.round((x.e - x.s) * FPS));
const first = (x) => Math.round(x.s * FPS);
let at = 0; const placed = [];
for (const x of kept) { placed.push({ s: x.s, e: x.s + frames(x) / FPS, at: at / FPS }); at += frames(x); }
const pieces = kept.flatMap((x) => { const out = []; let a = first(x); const end = a + frames(x); while (a < end) { const nx = Math.min((Math.floor(a / GRID) + 1) * GRID, end); out.push({ start: a, frames: nx - a }); a = nx; } return out; });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-drift-'));
// plan.rs frame(): the source's shape, short side at most 720, even sides.
const info = spawnSync(FFMPEG, ['-hide_banner', '-i', file]).stderr.toString();
const [, sw, sh] = info.match(/Video: .*?, (\d+)x(\d+)/).map(Number);
const sc = Math.min(1, 720 / Math.min(sw, sh)), even = (x) => Math.max(2, Math.round(x * sc / 2) * 2);
const size = [even(sw), even(sh)];
const files = pieces.map((pc, i) => {
  const out = path.join(dir, `piece-${i}.mov`), [w, h] = size, n = pc.frames;
  const vf = `fps=${FPS}:start_time=0,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2,trim=end_frame=${n}`;
  const af = `aresample=${RATE48},aformat=channel_layouts=stereo,apad,atrim=end_sample=${n * RATE48 / FPS}`;
  run(['-threads', '2', ...dec, '-ss', (pc.start / FPS).toFixed(6), '-i', file, '-vf', vf, ...enc, '-af', af, '-c:a', 'pcm_s16le', '-f', 'mov', out]);
  return out;
});
const list = path.join(dir, 'list.txt');
fs.writeFileSync(list, files.map((f) => `file '${f}'\n`).join(''));
const joined = path.join(dir, 'preview.mov');
run(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-f', 'mov', joined]);

const pre = audio(joined), fSrc = frames30(file, length + 1), fPre = frames30(joined, at / FPS + 1);
function lag(a, b, ai, bi, len, max) { // best L: a[ai+i] ≈ b[bi+i+L]
  let best = 0, bv = -Infinity, ea = 0;
  for (let i = 0; i < len; i++) ea += a[ai + i] ** 2;
  for (let L = -max; L <= max; L++) {
    let v = 0, eb = 0;
    for (let i = 0; i < len; i++) { const j = bi + i + L; if (j < 0 || j >= b.length) continue; v += a[ai + i] * b[j]; eb += b[j] ** 2; }
    const n = v / Math.sqrt(ea * eb || 1); if (n > bv) { bv = n; best = L; }
  }
  return { L: best, corr: +bv.toFixed(3) };
}
const rows = placed.map((k, i) => {
  const len = Math.min(k.e - k.s, 3); // look at up to the first 3 s of the span
  const a = lag(src, pre, Math.round(k.s * RATE), Math.round(k.at * RATE), Math.round(len * RATE), RATE / 5);
  // Picture: skip 6 frames in so every tried shift stays inside the span.
  const n = Math.round(len * FPS) - 12;
  const v = n > 6 ? picLag(fSrc, fPre, Math.round(k.s * FPS) + 6, Math.round(k.at * FPS) + 6, n, 6) : null;
  return { span: i, s: +k.s.toFixed(3), at: +k.at.toFixed(3), secs: +(k.e - k.s).toFixed(3), soundMs: +(a.L / RATE * 1000).toFixed(1), soundCorr: a.corr, pictureFrames: v && v.L, pictureErr: v && v.err, pictureSpread: v && v.spread };
});
console.log(JSON.stringify({ file: path.basename(file), spans: kept.length, pieces: pieces.length, mapSeconds: at / FPS, previewSoundSeconds: +(pre.length / RATE).toFixed(3), previewFrames: fPre.length / PX, rows }));
fs.rmSync(dir, { recursive: true, force: true });
