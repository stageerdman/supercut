// Dev aid: prints ffmpeg's stream info for a footage file and saves one still per N seconds to work/footprobe/.
// node footprobe.mjs <file> [everySeconds]
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import ffmpeg from 'ffmpeg-static';

const [file, every = '2'] = process.argv.slice(2);
const out = new URL('./work/footprobe/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const info = spawnSync(ffmpeg, ['-hide_banner', '-i', file], { encoding: 'utf8' });
console.log(info.stderr);
spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vf', `fps=1/${every},scale=480:-2`, out + 'f%03d.jpg']);
console.log('stills in', out);
