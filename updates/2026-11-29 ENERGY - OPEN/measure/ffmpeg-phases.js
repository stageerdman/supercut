// Times the app's own ffmpeg work on the 1 h test video, and cheaper variants of the preview render.
// Usage: node ffmpeg-phases.js [spanSeconds=300]. Results go to stdout as JSON lines and to results-ffmpeg.json.
const fs = require('fs');
const path = require('path');
const { FFMPEG, measure, sampleWhile } = require('./sample');

const SRC = path.join(__dirname, 'media', 'hour-4k-hevc.mov');
const OUT = path.join(__dirname, 'media', 'out');
const SPAN = Number(process.argv[2] || 300);
const QUIET = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];
// Exactly src-tauri/src/preview/plan.rs clip_args for a 3840x2160 source -> 1280x720.
const VF = 'fps=30,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2';
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', '30', '-f', 'mp4'];
const VT264 = ['-c:v', 'h264_videotoolbox', '-b:v', '3M', '-g', '30', '-f', 'mp4'];

const clip = (pre, vf, enc, name) =>
  [...QUIET, '-threads', '2', ...pre, '-ss', '0', '-i', SRC, '-an', '-vf', vf, '-frames:v', String(SPAN * 30), ...enc, path.join(OUT, name)];

const runs = [
  ['preview clip (app today: sw HEVC decode + libx264)', clip([], VF, X264, 'a.mp4')],
  ['preview clip: hw decode + libx264', clip(['-hwaccel', 'videotoolbox'], VF, X264, 'b.mp4')],
  ['preview clip: hw decode + hw encode (h264_videotoolbox)', clip(['-hwaccel', 'videotoolbox'], VF, VT264, 'c.mp4')],
  ['audio decode 1 h (audio.rs, waveform; transcription does it again)', [...QUIET, '-i', SRC, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-y', path.join(OUT, 'a.f32')]],
  ['thumbnail (store/thumb.rs)', [...QUIET, '-ss', '1800', '-i', SRC, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '4', path.join(OUT, 't.jpg')]],
];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  let t = Date.now();
  const idle = await sampleWhile(() => Date.now() - t > 10000, /ffmpeg|WindowServer/);
  const results = [{ label: 'baseline (nothing of ours running)', ...idle }];
  for (const [label, args] of runs) {
    try {
      results.push({ spanSeconds: label.startsWith('preview') ? SPAN : undefined, ...(await measure(label, FFMPEG, args)) });
    } catch (e) {
      console.error(e.message);
      results.push({ label, error: e.message.slice(0, 300) });
    }
  }
  fs.writeFileSync(path.join(__dirname, 'results-ffmpeg.json'), JSON.stringify(results, null, 1));
}

main();
