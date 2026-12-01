// Dev aid: a contact sheet of images (3 across, each 640x360) for a quick look. Usage: node sheet.mjs out.jpg a.png b.png ...
import { spawnSync } from 'node:child_process';
import ffmpeg from 'ffmpeg-static';

const [out, ...ins] = process.argv.slice(2);
const n = ins.length;
const rows = Math.ceil(n / 3);
const f = ins.map((_, i) => `[${i}:v]scale=640:360,setsar=1[s${i}]`).join(';');
const pads = Array.from({ length: rows * 3 - n }, (_, i) => `color=c=gray:s=640x360:d=1[p${i}]`).join(';');
const all = [...ins.map((_, i) => `[s${i}]`), ...Array.from({ length: rows * 3 - n }, (_, i) => `[p${i}]`)];
const layout = all.map((_, i) => `${(i % 3) * 640}_${Math.floor(i / 3) * 360}`).join('|');
const graph = [f, pads, `${all.join('')}xstack=inputs=${all.length}:layout=${layout}[o]`].filter(Boolean).join(';');
const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...ins.flatMap((p) => ['-i', p]), '-filter_complex', graph, '-map', '[o]', '-frames:v', '1', '-q:v', '3', out]);
if (r.status) console.log(String(r.stderr));
