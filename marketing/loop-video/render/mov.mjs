// Saves the finished loop video as a QuickTime .mov for editors and Keynote:
// ../final/magiccut-loop_1080p.mp4 -> ../final/magiccut-loop_1080p.mov, streams copied as they are (H.264 High 1080p60 + AAC),
// so the .mov is frame-for-frame and sample-for-sample the shipped film: same length, same seamless loop.
// Then it proves that: the decoded video and audio of both files must hash the same.
// Usage: node mov.mjs [in.mp4] [out.mov]
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import ffmpeg from 'ffmpeg-static';

const here = (p) => new URL(p, import.meta.url).pathname;
const [src = here('../final/magiccut-loop_1080p.mp4'), dst = here('../final/magiccut-loop_1080p.mov')] = process.argv.slice(2);

function ff(args) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout + r.stderr;
}

ff(['-loglevel', 'error', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-tag:v', 'avc1', '-movflags', '+faststart', '-f', 'mov', dst]);

const hash = (file, stream) => /MD5=(\w+)/.exec(ff(['-loglevel', 'error', '-i', file, '-map', `0:${stream}:0`, '-f', 'md5', '-']))[1];
const facts = (file) => {
  const info = ff(['-i', file, '-map', '0:v:0', '-f', 'null', '-']);
  return { duration: info.match(/Duration: ([^,]+)/)[1], frames: [...info.matchAll(/frame=\s*(\d+)/g)].at(-1)[1] };
};
const a = facts(src);
const b = facts(dst);
console.log('mp4', a, (statSync(src).size / 1e6).toFixed(2), 'MB');
console.log('mov', b, (statSync(dst).size / 1e6).toFixed(2), 'MB');
const same = hash(src, 'v') === hash(dst, 'v') && hash(src, 'a') === hash(dst, 'a');
console.log('decoded video and audio identical:', same);
if (!same || a.frames !== b.frames || a.duration !== b.duration) process.exit(1);
