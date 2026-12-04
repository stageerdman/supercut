// Side-by-side frames of the source film and the standalone re-encode (top: source, bottom: re-encode), so a person
// can see the UI text is as crisp. Writes shots/frames-<t>s.png (git-ignored). Run after build.mjs.
// Usage: node marketing/page/standalone/frames.mjs [seconds …]   (default: 1 12 24)
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ffmpeg = createRequire(resolve(here, '../../loop-video/render/package.json'))('ffmpeg-static');
const src = resolve(here, '../../loop-video/final/magiccut-loop_1080p.mp4'), enc = resolve(here, 'media/film.mp4');
mkdirSync(resolve(here, 'shots'), { recursive: true });
const times = process.argv.slice(2).length ? process.argv.slice(2) : ['1', '12', '24'];
for (const t of times) {
  const out = resolve(here, `shots/frames-${t}s.png`);
  const r = spawnSync(ffmpeg, ['-hide_banner', '-y', '-ss', t, '-i', src, '-ss', t, '-i', enc,
    '-filter_complex', '[0:v]fps=30,trim=end_frame=1[a];[1:v]trim=end_frame=1[b];[a][b]vstack', '-frames:v', '1', out], { encoding: 'utf8' });
  if (r.status !== 0) { console.error(r.stderr.slice(-800)); process.exit(1); }
  console.log('  · ' + out.replace(here + '/', ''));
}
