// Step 4: check the output. Prints duration, frame count and size read from the file, and writes a contact sheet of
// frames at the given times (default: every shot plus both sides of the loop seam) to work/check/sheet_<n>.jpg.
// Usage: node check.mjs [file] [t1 t2 ...]
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import ffmpeg from 'ffmpeg-static';

const here = (p) => new URL(p, import.meta.url).pathname;
const [file = here('work/out/magiccut-loop_1080p.mp4'), ...ts] = process.argv.slice(2);
// v2: both sides of the freeze, each beat's mid-point and hold, the grow-out, the clean beat and both sides of the seam.
const times = ts.length ? ts.map(Number) : [0, 1.85, 3.68, 3.72, 4.45, 5.6, 7.5, 8.05, 10.5, 11.5, 13.5, 14.5, 15.4, 16.5, 19.0, 22.0, 24.9, 25.1];
mkdirSync(here('work/check'), { recursive: true });

const info = spawnSync(ffmpeg, ['-hide_banner', '-i', file, '-map', '0:v:0', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const frames = [...info.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1];
console.log(info.match(/Duration: [^,]+/)?.[0], '| frames', frames, '|', (statSync(file).size / 1e6).toFixed(2), 'MB');
console.log(info.split('\n').filter((l) => /Stream #/.test(l)).join('\n'));

const pngs = times.map((t, i) => {
  const p = here(`work/check/t_${String(i).padStart(2, '0')}.png`);
  spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(t), '-i', file, '-frames:v', '1', p]);
  return p;
});
for (let i = 0; i < pngs.length; i += 9) {
  spawnSync('node', [here('sheet.mjs'), here(`work/check/sheet_${i / 9}.jpg`), ...pngs.slice(i, i + 9)], { stdio: 'inherit' });
}
console.log('sheets in work/check/');
