// The app's real pattern after a Magic Cut: up to 8 clip renders at once (preview/mod.rs workers = cores, max 8).
// Eight 37.5 s spans spread over the hour = 300 s of kept video, with today's args and with hardware decode+encode.
const path = require('path');
const { FFMPEG, measureAll } = require('./sample');

const SRC = path.join(__dirname, 'media', 'hour-4k-hevc.mov');
const OUT = path.join(__dirname, 'media', 'out');
const VF = 'fps=30,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2';
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', '30', '-f', 'mp4'];
const VT264 = ['-c:v', 'h264_videotoolbox', '-b:v', '3M', '-g', '30', '-f', 'mp4'];

const jobs = (pre, enc, tag) => Array.from({ length: 8 }, (_, i) => [FFMPEG,
  ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-threads', '2', ...pre, '-ss', String(i * 450), '-i', SRC,
    '-an', '-vf', VF, '-frames:v', String(37.5 * 30), ...enc, path.join(OUT, `p-${tag}-${i}.mp4`)]]);

(async () => {
  await measureAll('8 clips at once (app today)', jobs([], X264, 'sw'));
  await measureAll('8 clips at once (hw decode + hw encode)', jobs(['-hwaccel', 'videotoolbox'], VT264, 'hw'));
})();
