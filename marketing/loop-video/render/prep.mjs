// Step 1 of a render: from the real footage (../footage/raw.mov, kept out of git) make what the film needs in work/:
//   raw.webm       a proxy Chromium can play (the app's player in the render)
//   waveform.json  the real audio's peaks (the app's timeline waveform)
// data/words.json and data/magic-run.json are the real Parakeet words and the real Magic run for raw.mov, made with
// `npm run real-videos` (see README.md). Usage: node prep.mjs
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
console.log('done');
