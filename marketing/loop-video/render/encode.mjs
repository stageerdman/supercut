// Step 3 of a render: put the film together with ffmpeg.
//   shot 1    the raw footage, RAW_IN..RAW_OUT, full screen (cover-cropped to 16:9)
//   shots 2-8 the app frames from frames.mjs (work/frames/)
//   shot 9    the clean cut: the run's kept spans joined back to back, as the app joins them
// Sound: the raw take in shot 1, silence in the app, the clean cut's sound from the moment the player starts it.
// Captions and the end super are the PNG layers from `node frames.mjs --overlays` (work/overlays/).
// Out: work/out/magiccut-loop_master.mkv, magiccut-loop_1080p.mp4 (H.264, faststart), magiccut-loop_1080p.webm
// (VP9), magiccut-loop_poster.jpg (frame 0). Usage: node encode.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import ffmpeg from 'ffmpeg-static';
import { FPS, spans, RAW_IN, RAW_OUT, APP_FROM, APP_TO, CLEAN_AT, END, CAPTIONS, END_SUPER } from './film.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const RAW = here('../footage/raw.mov');
const AUDIO = '1'; // the raw take's audio stream
const out = here('work/out/');
mkdirSync(out, { recursive: true });

function run(args) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error('ffmpeg failed');
}

const appFrames = readdirSync(here('work/frames')).filter((f) => f.startsWith('app_')).length;
const wantFrames = Math.round((APP_TO - APP_FROM) * FPS);
if (appFrames !== wantFrames) throw new Error(`work/frames has ${appFrames} frames, want ${wantFrames}: run node frames.mjs`);

const layers = [...CAPTIONS.map((c, i) => ({ ...c, file: here(`work/overlays/cap_${i}.png`) })), { ...END_SUPER, file: here('work/overlays/end.png') }];
const n = spans.length;
const cover = 'scale=1920:-2:flags=lanczos,crop=1920:1080,setsar=1';
// Each piece of raw footage is its own seeked input (not one input split n+1 ways): a split holds every
// decoded frame for the later branches in memory, which got the encode killed on a busy machine.
const spanIn = (i) => 2 + layers.length + i;
const f = [];
f.push(`[0:v]setpts=PTS-STARTPTS,fps=${FPS},${cover},trim=duration=${APP_FROM},format=yuv420p[v1]`);
f.push(`[1:v]fps=${FPS},setsar=1,format=yuv420p[v2]`);
spans.forEach((_, i) => f.push(`[${spanIn(i)}:v]setpts=PTS-STARTPTS[c${i}]`));
f.push(`${spans.map((_, i) => `[c${i}]`).join('')}concat=n=${n}:v=1:a=0,fps=${FPS},${cover},trim=start=${APP_TO - CLEAN_AT},setpts=PTS-STARTPTS,format=yuv420p[v3]`);
f.push(`[v1][v2][v3]concat=n=3:v=1:a=0[vv0]`);
layers.forEach((l, i) => f.push(`[vv${i}][${i + 2}:v]overlay=0:0:enable='between(t,${l.from.toFixed(3)},${l.to.toFixed(3)})'[vv${i + 1}]`));
f.push(`[vv${layers.length}]trim=duration=${END},format=yuv420p[v]`);

const af = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo';
f.push(`[0:${AUDIO}]${af},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${APP_FROM - 0.03}:d=0.03[a1]`);
f.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${CLEAN_AT - APP_FROM},${af}[a2]`);
spans.forEach(([a, b], i) => f.push(`[${spanIn(i)}:${AUDIO}]${af},asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st=${b - a - 0.008}:d=0.008[ac${i}]`));
f.push(`${spans.map((_, i) => `[ac${i}]`).join('')}concat=n=${n}:v=0:a=1[a3]`);
f.push(`[a1][a2][a3]concat=n=3:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,${af},atrim=duration=${END}[a]`);

const master = out + 'magiccut-loop_master.mkv';
console.log('master', END.toFixed(2), 's');
run([
  '-ss', String(RAW_IN), '-t', String(RAW_OUT - RAW_IN), '-i', RAW,
  '-framerate', String(FPS), '-i', here('work/frames/app_%05d.png'),
  ...layers.flatMap((l) => ['-loop', '1', '-framerate', String(FPS), '-t', String(END), '-i', l.file]),
  ...spans.flatMap(([a, b]) => ['-ss', String(a), '-t', String(b - a), '-i', RAW]),
  '-filter_complex', f.join(';'), '-map', '[v]', '-map', '[a]',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '10', '-pix_fmt', 'yuv420p', '-c:a', 'flac', '-t', String(END), master,
]);

const mp4 = out + 'magiccut-loop_1080p.mp4';
for (const crf of [22, 24, 26, 28]) {
  console.log('mp4 crf', crf);
  run(['-i', master, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-maxrate', '2400k', '-bufsize', '4800k', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', '120', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', mp4]);
  if (statSync(mp4).size <= 8e6) break;
}
console.log('webm');
run(['-i', master, '-c:v', 'libvpx-vp9', '-b:v', '1800k', '-crf', '32', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '3', '-g', '120', '-c:a', 'libopus', '-b:a', '96k', out + 'magiccut-loop_1080p.webm']);
run(['-i', master, '-frames:v', '1', '-q:v', '2', out + 'magiccut-loop_poster.jpg']);
for (const file of readdirSync(out)) console.log(file, (statSync(out + file).size / 1e6).toFixed(2), 'MB');
