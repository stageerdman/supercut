// Step 3 of a render (storyboard v2): put the film together with ffmpeg.
//   beat 1     raw.mov RAW_IN..RAW_OUT, full screen (CROP)
//   beats 2-7  the app frames from frames.mjs (work/frames/), 3.70-15.80
//   beat 8     the user's own cut, raw – cut.mp4, played as it is from its 0.80 s on (its first 0.80 s are the
//              footage layer of beat 7, as it grows out of the player), same CROP
// Sound: his voice in beat 1 (30 ms fade at the freeze), two soft ticks (the pause button, the press), silence,
// then the clean file's own sound from 15.00 (when it starts in the player). About -16 LUFS.
// Captions and the end super are the PNG layers from `node frames.mjs --overlays` (work/overlays/).
// Out: work/out/magiccut-loop_master.mkv, magiccut-loop_1080p.mp4 (H.264, faststart, <= 8 MB), magiccut-loop_1080p.webm
// (VP9), magiccut-loop_poster.jpg (frame 0). Usage: node encode.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import ffmpeg from 'ffmpeg-static';
import { FPS, RAW_FILE, CLEAN_FILE, RAW_AUDIO, CLEAN_AUDIO, CROP, RAW_IN, APP_FROM, APP_TO, CLEAN_AT, END, CAPTIONS, END_SUPER, STOP, EV } from './film.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const out = here('work/out/');
mkdirSync(out, { recursive: true });

function run(args) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error('ffmpeg failed');
}

const appFrames = readdirSync(here('work/frames')).filter((f) => f.startsWith('app_')).length;
const wantFrames = Math.round((APP_TO - APP_FROM) * FPS);
if (appFrames !== wantFrames) throw new Error(`work/frames has ${appFrames} frames, want ${wantFrames}: run node frames.mjs`);

const FADE = 0.2; // the end super fades in and out; captions cut with the speech
const layers = [...CAPTIONS.map((c, i) => ({ ...c, file: here(`work/overlays/cap_${i}.png`) })), { ...END_SUPER, file: here('work/overlays/end.png'), fade: true }];
const L0 = 3; // inputs: 0 raw, 1 app frames, 2 clean file, 3.. layers
const f = [];
f.push(`[0:v]setpts=PTS-STARTPTS,fps=${FPS},${CROP},trim=duration=${APP_FROM},format=yuv420p[v1]`);
f.push(`[1:v]fps=${FPS},setsar=1,format=yuv420p[v2]`);
f.push(`[2:v]trim=start=${APP_TO - CLEAN_AT},setpts=PTS-STARTPTS,fps=${FPS},${CROP},format=yuv420p[v3]`);
f.push(`[v1][v2][v3]concat=n=3:v=1:a=0[vv0]`);
layers.forEach((l, i) => {
  const src = l.fade
    ? `[${L0 + i}:v]format=rgba,fade=t=in:st=${l.from}:d=${FADE}:alpha=1,fade=t=out:st=${(l.to - FADE).toFixed(3)}:d=${FADE}:alpha=1[l${i}]`
    : `[${L0 + i}:v]format=rgba[l${i}]`;
  f.push(src);
  f.push(`[vv${i}][l${i}]overlay=0:0:enable='between(t,${l.from.toFixed(3)},${l.to.toFixed(3)})'[vv${i + 1}]`);
});
f.push(`[vv${layers.length}]trim=duration=${END},format=yuv420p[v]`);

const af = 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo';
const gap = CLEAN_AT - APP_FROM;
// Two soft ticks: a 2 kHz sine, 30 ms, quick decay; at the pause button (beat 2) and the press (beat 4).
const tick = (at) => `between(t,${at},${at + 0.03})*exp(-(t-${at})*120)`;
const ticks = `0.12*sin(2*PI*2000*t)*(${tick(STOP.btnIn - APP_FROM)}+${tick(EV.magic - APP_FROM)})`;
f.push(`[0:${RAW_AUDIO}]${af},asetpts=PTS-STARTPTS,atrim=duration=${APP_FROM},afade=t=in:d=0.02,afade=t=out:st=${APP_FROM - 0.03}:d=0.03[a1]`);
f.push(`aevalsrc=exprs='${ticks}':s=48000:d=${gap},${af}[a2]`);
f.push(`[2:${CLEAN_AUDIO}]${af},asetpts=PTS-STARTPTS,afade=t=in:d=0.01[a3]`);
f.push(`[a1][a2][a3]concat=n=3:v=0:a=1,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,${af},atrim=duration=${END}[a]`);

const master = out + 'magiccut-loop_master.mkv';
console.log('master', END.toFixed(2), 's');
run([
  '-ss', String(RAW_IN), '-t', String(APP_FROM), '-i', RAW_FILE,
  '-framerate', String(FPS), '-i', here('work/frames/app_%05d.png'),
  '-i', CLEAN_FILE,
  ...layers.flatMap((l) => ['-loop', '1', '-framerate', String(FPS), '-t', String(END), '-i', l.file]),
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
