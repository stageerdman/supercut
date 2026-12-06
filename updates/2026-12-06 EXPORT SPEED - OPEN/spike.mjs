// Export speed spike: the export engine's segment → join pipeline (src-tauri/src/export/plan.rs) rebuilt in node with
// swappable picture settings, so encoders, presets, worker counts, hardware decode and smart cut can be timed side by
// side on the same edit, and their picture checked against a lossless render of it (VMAF, 0–100, 95+ = can't tell).
//
// Needs the edit `npm run bench:export` leaves in .bench/spans.json (run it once first).
//   node "updates/2026-12-06 EXPORT SPEED - OPEN/spike.mjs" [minutes=2] [variant,variant,...]
// Picture only (the sound is the same in every variant and costs ~1 s). Results append to .bench/spike.jsonl.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const ff = createRequire(path.join(root, 'package.json'))('ffmpeg-static');
const bench = path.join(root, '.bench');
const work = path.join(bench, 'spike');
const minutes = Number(process.argv[2] || 2);
const only = process.argv[3]?.split(',');

function run(args, { quiet = true } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(ff, ['-hide_banner', '-nostdin', '-y', ...(quiet ? ['-loglevel', 'error'] : []), ...args]);
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => (code === 0 ? ok(err) : fail(new Error(`ffmpeg ${args.join(' ')}\n${err.slice(-2000)}`))));
  });
}

async function pool(items, workers, job) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, async () => {
    while (next < items.length) { const i = next++; await job(items[i], i); }
  }));
}

// The edit: the bench's spans, the first `minutes` of kept video.
const all = JSON.parse(fs.readFileSync(path.join(bench, 'spans.json'), 'utf8'));
const spans = [];
for (let kept = 0, i = 0; kept < minutes * 60 && i < all.length; i++) { spans.push(all[i]); kept += all[i].e - all[i].s; }
const src = spans[0].path;
const report = await run(['-i', src], { quiet: false }).catch((e) => e.message);
const [, W, H] = report.match(/Video:.*?, (\d+)x(\d+)/);
const FPS = Number(report.match(/([\d.]+) fps/)[1]);
const first = (x) => Math.round(x.s * FPS);
const frames = (x) => Math.max(1, Math.round(x.e * FPS) - first(x));
const total = spans.reduce((n, x) => n + frames(x), 0);

const vf = (pix) => `fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=${pix},tpad=stop_mode=clone:stop_duration=0.5`;

// One frame range [a, a+n) of the source, encoded: exactly as the engine's segment_args.
function encode(v, a, n, out) {
  const seek = Math.max(0, a - 0.25) / FPS;
  return run([...(v.decode || []), '-ss', seek.toFixed(6), '-i', src, '-an', '-vf', vf(v.pix), '-frames:v', String(n), ...v.picture, '-f', v.mux, out]);
}

const X264 = (preset, crf = 14) => ({ pix: 'yuv420p', mux: 'mp4', ext: 'mp4', picture: ['-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-profile:v', 'high'] });
const VARIANTS = {
  'x264-slow-w4': { ...X264('slow'), workers: 4, note: 'today (MP4)' },
  'x264-slow-w2': { ...X264('slow'), workers: 2 },
  'x264-slow-w8': { ...X264('slow'), workers: 8 },
  'x264-slow-w4-hwdec': { ...X264('slow'), workers: 4, decode: ['-hwaccel', 'videotoolbox'] },
  'x264-medium-w4': { ...X264('medium'), workers: 4 },
  'x264-fast-w4': { ...X264('fast'), workers: 4 },
  'x264-veryfast-w4': { ...X264('veryfast'), workers: 4 },
  'x264-veryfast-crf18-w4': { ...X264('veryfast', 18), workers: 4 },
  'vt-h264-q65-w4': { pix: 'yuv420p', mux: 'mp4', ext: 'mp4', workers: 4, picture: ['-c:v', 'h264_videotoolbox', '-q:v', '65', '-profile:v', 'high'] },
  'vt-h264-q75-w4': { pix: 'yuv420p', mux: 'mp4', ext: 'mp4', workers: 4, picture: ['-c:v', 'h264_videotoolbox', '-q:v', '75', '-profile:v', 'high'] },
  'vt-h264-12M-w4': { pix: 'yuv420p', mux: 'mp4', ext: 'mp4', workers: 4, picture: ['-c:v', 'h264_videotoolbox', '-b:v', '12M', '-profile:v', 'high'] },
  'vt-h264-q65-w4-hwdec': { pix: 'yuv420p', mux: 'mp4', ext: 'mp4', workers: 4, decode: ['-hwaccel', 'videotoolbox'], picture: ['-c:v', 'h264_videotoolbox', '-q:v', '65', '-profile:v', 'high'] },
  'vt-h264-q65-w2': { pix: 'yuv420p', mux: 'mp4', ext: 'mp4', workers: 2, picture: ['-c:v', 'h264_videotoolbox', '-q:v', '65', '-profile:v', 'high'] },
  'vt-hevc-q65-w4': { pix: 'yuv420p', mux: 'mp4', ext: 'mp4', workers: 4, picture: ['-c:v', 'hevc_videotoolbox', '-q:v', '65', '-tag:v', 'hvc1'] },
  'prores-ks-w4': { pix: 'yuv422p10le', mux: 'mov', ext: 'mov', workers: 4, picture: ['-c:v', 'prores_ks', '-profile:v', '3', '-vendor', 'apl0'], note: 'today (ProRes)' },
  'prores-vt-w4': { pix: 'yuv422p10le', mux: 'mov', ext: 'mov', workers: 4, picture: ['-c:v', 'prores_videotoolbox', '-profile:v', 'hq'] },
  'prores-vt-w4-hwdec': { pix: 'yuv422p10le', mux: 'mov', ext: 'mov', workers: 4, decode: ['-hwaccel', 'videotoolbox'], picture: ['-c:v', 'prores_videotoolbox', '-profile:v', 'hq'] },
  'smart-x264-slow-w4': { ...X264('slow'), workers: 4, smart: true },
  'smart-x264-veryfast-w4': { ...X264('veryfast'), workers: 4, smart: true },
};

// The source's keyframes (frame numbers), for smart cut.
let keys;
async function keyframes() {
  if (keys) return keys;
  const log = await run(['-skip_frame', 'nokey', '-i', src, '-an', '-vf', 'showinfo', '-f', 'null', '-'], { quiet: false });
  keys = [...log.matchAll(/pts_time:([\d.]+)/g)].map((m) => Math.round(Number(m[1]) * FPS));
  return keys;
}

// Smart cut: each span's whole GOPs copied as they are, only the frames before its first keyframe and after its last
// one encoded. Pieces go through MPEG-TS so every piece carries its own SPS/PPS in band.
async function pieces(v) {
  const k = await keyframes();
  const out = [];
  for (const x of spans) {
    const a = first(x), b = a + frames(x);
    const inside = k.filter((f) => f >= a && f <= b);
    if (inside.length < 2) { out.push({ kind: 'enc', a, n: b - a }); continue; }
    const [ka, kb] = [inside[0], inside[inside.length - 1]];
    if (ka > a) out.push({ kind: 'enc', a, n: ka - a });
    out.push({ kind: 'copy', a: ka, n: kb - ka });
    if (b > kb) out.push({ kind: 'enc', a: kb, n: b - kb });
  }
  return out;
}

async function variant(name) {
  const v = VARIANTS[name];
  const dir = path.join(work, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const t0 = performance.now();
  let files, copied = 0;
  if (v.smart) {
    const ps = await pieces(v);
    files = ps.map((_, i) => path.join(dir, `${i}.ts`));
    await pool(ps, v.workers, async (p, i) => {
      if (p.kind === 'copy') {
        copied += p.n;
        await run(['-ss', ((p.a + 0.25) / FPS).toFixed(6), '-i', src, '-an', '-c:v', 'copy', '-frames:v', String(p.n), '-bsf:v', 'h264_mp4toannexb', '-f', 'mpegts', files[i]]);
      } else {
        const tmp = files[i].replace('.ts', '.mp4');
        await encode({ ...v, picture: [...v.picture, '-x264-params', 'repeat-headers=1'] }, p.a, p.n, tmp);
        await run(['-i', tmp, '-c:v', 'copy', '-bsf:v', 'h264_mp4toannexb', '-f', 'mpegts', files[i]]);
      }
    });
  } else {
    files = spans.map((_, i) => path.join(dir, `${i}.${v.ext}`));
    await pool(spans, v.workers, (x, i) => encode(v, first(x), frames(x), files[i]));
  }
  const list = path.join(dir, 'list.txt');
  fs.writeFileSync(list, files.map((f) => `file '${f}'\n`).join(''));
  const out = path.join(dir, `out.${v.ext}`);
  await run(['-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'copy', '-f', v.mux, out]);
  const secs = (performance.now() - t0) / 1000;
  return { name, secs, out, copied };
}

// The lossless reference: the same frames, x264 qp 0.
async function reference() {
  const file = path.join(work, `reference-${minutes}m.mkv`);
  if (fs.existsSync(file)) return file;
  const dir = path.join(work, 'reference');
  fs.mkdirSync(dir, { recursive: true });
  const v = { pix: 'yuv420p', mux: 'matroska', picture: ['-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0'] };
  const files = spans.map((_, i) => path.join(dir, `${i}.mkv`));
  await pool(spans, 4, (x, i) => encode(v, first(x), frames(x), files[i]));
  fs.writeFileSync(path.join(dir, 'list.txt'), files.map((f) => `file '${f}'\n`).join(''));
  await run(['-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-c', 'copy', file]);
  return file;
}

async function check(out, ref) {
  const decoded = await run(['-v', 'error', '-i', out, '-f', 'null', '-'], { quiet: false }).catch((e) => e.message);
  const count = await run(['-i', out, '-map', '0:v', '-c', 'copy', '-f', 'null', '-'], { quiet: false });
  const n = Number([...count.matchAll(/frame=\s*(\d+)/g)].pop()?.[1] || 0);
  // Pair frames by their number, not their time stamps: joined pieces carry their own timing, smart-cut pieces the source's.
  // The mp4/mov joins and the mkv reference start one frame apart, so pair at the frame offset that matches best (by PSNR,
  // the plain pixel error) and score VMAF there.
  const pair = (skip) => `format=yuv420p${skip > 0 ? `,trim=start_frame=${skip}` : ''},setpts=N/(${FPS}*TB)`;
  const graph = (off, metric) => `[0:v]${pair(off)}[d];[1:v]${pair(-off)}[r];[d][r]${metric}`;
  let best = { psnr: -1 };
  for (const off of [-1, 0, 1, 2]) {
    const p = await run(['-i', out, '-i', ref, '-lavfi', graph(off, 'psnr'), '-f', 'null', '-'], { quiet: false });
    const psnr = Number(p.match(/average:([\d.]+|inf)/)?.[1].replace('inf', '100'));
    if (psnr > best.psnr) best = { off, psnr };
  }
  const v = await run(['-i', out, '-i', ref, '-lavfi', graph(best.off, 'libvmaf=n_subsample=5:n_threads=8'), '-f', 'null', '-'], { quiet: false });
  const vmaf = Number(v.match(/VMAF score: ([\d.]+)/)?.[1]);
  return { vmaf, psnr: best.psnr, offset: best.off, frames_out: n,decode_errors: decoded.trim().split('\n').filter(Boolean).length };
}

fs.mkdirSync(work, { recursive: true });
const ref = await reference();
console.log(`spike: ${spans.length} spans, ${total} frames (${(total / FPS).toFixed(0)} s), ${W}x${H}@${FPS}, ${os.cpus().length} cores`);
if (process.argv.includes('--sanity')) console.log('reference vs itself:', await check(ref, ref));
for (const name of only || Object.keys(VARIANTS)) {
  const r = await variant(name);
  const mb = fs.statSync(r.out).size / 1e6;
  const q = await check(r.out, ref);
  const fps = total / r.secs;
  const line = { at: Date.now(), name, minutes, frames: total, secs: +r.secs.toFixed(2), fps: +fps.toFixed(1), hour_min: +(108000 / fps / 60).toFixed(1), mbps: +(mb * 8 / (total / FPS)).toFixed(2), copied_pct: +(100 * r.copied / total).toFixed(0), ...q };
  fs.appendFileSync(path.join(bench, 'spike.jsonl'), JSON.stringify(line) + '\n');
  console.log(`${name.padEnd(24)} ${r.secs.toFixed(1).padStart(6)} s  ${fps.toFixed(0).padStart(4)} fps  1 h → ${line.hour_min.toString().padStart(5)} min  ${line.mbps} Mb/s  VMAF ${q.vmaf?.toFixed(1)}  PSNR ${q.psnr?.toFixed(1)} (offset ${q.offset})  frames ${q.frames_out}/${total}  errors ${q.decode_errors}${r.copied ? `  copied ${line.copied_pct}%` : ''}`);
}
