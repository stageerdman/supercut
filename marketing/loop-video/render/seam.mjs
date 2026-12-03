// The loop seam check (Phase 2c): the clean file's last frames and the raw beat's first frame, both through the film's
// crop, side by side in work/check/seam.png. Usage: node seam.mjs [seconds from the clean file's end, default 0.05 0.3 0.6]
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import ffmpeg from 'ffmpeg-static';
import { RAW_IN, CROP, CLEAN_FILE, RAW_FILE, CLEAN_LENGTH } from './film.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
mkdirSync(here('work/check'), { recursive: true });
const back = process.argv.slice(2).map(Number);
const ats = back.length ? back : [0.05, 0.3, 0.6];
const run = (args) => {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args]);
  if (r.status !== 0) throw new Error(String(r.stderr));
};
const files = [];
run(['-ss', String(RAW_IN), '-i', RAW_FILE, '-frames:v', '1', '-vf', CROP, here('work/check/seam_raw_first.png')]);
for (const b of ats) {
  const f = here(`work/check/seam_clean_end-${b}.png`);
  run(['-ss', String(Math.max(0, CLEAN_LENGTH - b)), '-i', CLEAN_FILE, '-frames:v', '1', '-vf', CROP, f]);
  files.push(f);
}
const inputs = [here('work/check/seam_raw_first.png'), ...files];
run([...inputs.flatMap((f) => ['-i', f]), '-filter_complex', `${inputs.map((_, i) => `[${i}:v]scale=960:-2[s${i}]`).join(';')};${inputs.map((_, i) => `[s${i}]`).join('')}hstack=inputs=${inputs.length}`, here('work/check/seam.png')]);
console.log('work/check/seam.png: raw first |', ats.map((b) => `clean end-${b}s`).join(' | '));
