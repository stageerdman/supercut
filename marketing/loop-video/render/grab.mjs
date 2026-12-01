// Review aid: full-size stills from a finished video at given times. Usage: node grab.mjs video.mp4 outDir 0 1.5 3 ...
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import ffmpeg from 'ffmpeg-static';

const [video, dir, ...times] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
for (const t of times) {
  const out = `${dir}/t${Number(t).toFixed(2).padStart(6, '0')}.jpg`;
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', t, '-i', video, '-frames:v', '1', '-q:v', '3', out]);
  if (r.status) console.log(String(r.stderr));
  else console.log(out);
}
