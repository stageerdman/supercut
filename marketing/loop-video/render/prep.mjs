// Step 1 of a render: from the real footage (../footage/, kept out of git) make what the film needs in work/:
//   raw.webm       a proxy Chromium can play (the app's player in the render)
//   waveform.json  the real audio's peaks (the app's timeline waveform)
//   foot/          the footage layer for beats 2-3 and 7: the frozen raw frame (freeze.png) and the clean file's
//                  first frames (clean_000.png...), scaled as the film scales them but not cropped
// data/words.json is the real Parakeet words for raw.mov (`npm run real-videos`, see README.md); data/film-cuts.json
// is the cut list that really makes raw – cut.mp4 (align.mjs). Usage: node prep.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import ffmpeg from 'ffmpeg-static';

const here = (p) => new URL(p, import.meta.url).pathname;
export const RAW = here('../footage/raw.mov');
export const AUDIO = '0:1'; // OBS track 1: the voice
mkdirSync(here('work'), { recursive: true });

function run(args, opts = {}) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { maxBuffer: 1 << 30, ...opts });
  if (r.status !== 0) throw new Error(String(r.stderr));
  return r.stdout;
}

if (!existsSync(RAW)) throw new Error('missing footage: ' + RAW);

if (!existsSync(here('work/raw.webm'))) {
  console.log('proxy work/raw.webm');
  run(['-i', RAW, '-map', '0:v:0', '-map', AUDIO, '-vf', 'scale=1280:-2', '-c:v', 'libvpx-vp9', '-b:v', '3M', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-c:a', 'libopus', '-b:a', '96k', here('work/raw.webm')]);
}

console.log('waveform work/waveform.json');
const rate = 8000;
const perSecond = 50;
const pcm = run(['-i', RAW, '-map', AUDIO, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-']);
const f = new Float32Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 4));
const hop = rate / perSecond;
const raw = [];
for (let i = 0; i < f.length; i += hop) {
  let m = 0;
  for (let j = i; j < Math.min(f.length, i + hop); j++) m = Math.max(m, Math.abs(f[j]));
  raw.push(m);
}
const top = [...raw].sort((a, b) => a - b)[Math.floor(raw.length * 0.995)] || 1;
const peaks = raw.map((m) => Math.round(Math.min(1, m / top) * 1000) / 1000);
writeFileSync(here('work/waveform.json'), JSON.stringify({ seconds: f.length / rate, perSecond, peaks }));

// film.mjs builds the seed, which reads work/waveform.json: import it only now.
const { FREEZE_SRC, CLEAN_FILE, GROW } = await import('./film.mjs');
if (!existsSync(CLEAN_FILE)) throw new Error('missing footage: ' + CLEAN_FILE);
mkdirSync(here('work/foot'), { recursive: true });
console.log('footage layer work/foot/');
const scale = 'scale=1920:-2:flags=lanczos,setsar=1';
run(['-ss', String(FREEZE_SRC), '-i', RAW, '-frames:v', '1', '-vf', scale, here('work/foot/freeze.png')]);
run(['-i', CLEAN_FILE, '-frames:v', String(Math.ceil((GROW[1] - GROW[0]) * 30) + 1), '-vf', scale, '-start_number', '0', here('work/foot/clean_%03d.png')]);
console.log('done');
