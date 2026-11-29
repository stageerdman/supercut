// Q1 before/after: the shipped clip args (src-tauri/src/preview/plan.rs, Encoder::Software vs Encoder::Hardware) on
// the 1 h 4K test video. One 300 s clip each, the 8-at-once pattern each, then quality: frame counts and SSIM of the
// hardware clip against the software one. Results to stdout and results-q1.json.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { FFMPEG, measure, measureAll } = require('./sample');

const SRC = path.join(__dirname, 'media', 'hour-4k-hevc.mov');
const OUT = path.join(__dirname, 'media', 'out');
const VF = 'fps=30,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2';
const ENC = {
  sw: { decode: [], encode: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', '30'] },
  hw: { decode: ['-hwaccel', 'videotoolbox'], encode: ['-c:v', 'h264_videotoolbox', '-b:v', '3M', '-g', '30'] },
};

// plan.rs clip_args, argument for argument.
const clipArgs = (enc, ss, frames, out, src = SRC) => ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-threads', '2',
  ...ENC[enc].decode, '-ss', ss.toFixed(3), '-i', src, '-an', '-vf', VF, '-frames:v', String(frames),
  ...ENC[enc].encode, '-f', 'mp4', out];

const eight = (enc) => Array.from({ length: 8 }, (_, i) =>
  [FFMPEG, clipArgs(enc, i * 450, 37.5 * 30, path.join(OUT, `q1-${enc}-${i}.mp4`))]);

function stderrOf(args) {
  return spawnSync(FFMPEG, ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8' }).stderr;
}

const frameCount = (file) => Number([...stderrOf(['-i', file, '-map', '0:v', '-c', 'copy', '-f', 'null', '-'])
  .matchAll(/frame=\s*(\d+)/g)].pop()?.[1]);

const ssim = (a, b) => Number((stderrOf(['-i', a, '-i', b, '-lavfi', 'ssim', '-f', 'null', '-'])
  .match(/All:([\d.]+)/) || [])[1]);

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const clip = (enc) => path.join(OUT, `q1-${enc}.mp4`);
  const results = [];
  for (const enc of ['sw', 'hw']) results.push(await measure(`300 s clip, ${enc}`, FFMPEG, clipArgs(enc, 0, 9000, clip(enc))));
  for (const enc of ['sw', 'hw']) results.push(await measureAll(`8 clips at once, ${enc}`, eight(enc)));
  const quality = {
    label: 'quality', framesSw: frameCount(clip('sw')), framesHw: frameCount(clip('hw')),
    ssimHwVsSw: ssim(clip('hw'), clip('sw')),
    sizeMB: { sw: +(fs.statSync(clip('sw')).size / 1e6).toFixed(1), hw: +(fs.statSync(clip('hw')).size / 1e6).toFixed(1) },
  };
  console.log(JSON.stringify(quality));
  results.push(quality);
  fs.writeFileSync(path.join(__dirname, 'results-q1.json'), JSON.stringify(results, null, 1));
}

if (require.main === module) main();

module.exports = { SRC, OUT, ENC, clipArgs, frameCount, ssim, stderrOf };
