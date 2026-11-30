// Why the grid pieces' sound came out 1.34 s short over 232 pieces (cut-speed.js 4): render one 4 s piece three ways,
// count its sound samples exactly (raw s16le size / 4), and join 20 copies with the concat demuxer to see what
// survives. Usage: node drift.js. Results: stdout.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const FFMPEG = '/Applications/Magic Cut.app/Contents/MacOS/ffmpeg';
const DIR = path.join(__dirname, 'media');
const SRC = path.join(DIR, 'proxy-15min.mp4');
const OUT = path.join(DIR, 'drift');
const QUIET = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];
const VF = 'fps=30,scale=1112:720:force_original_aspect_ratio=decrease,pad=1112:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2';
const ENC = ['-c:v', 'h264_videotoolbox', '-b:v', '3M', '-g', '30'];
const S = 448.0; // a grid line, like piece-448000-120
const D = '4.000000';

const ff = (args) => spawnSync(FFMPEG, args, { encoding: 'utf8' });
const samples = (file) => {
  const raw = path.join(OUT, 'raw.pcm');
  ff([...QUIET, '-i', file, '-map', '0:a', '-f', 's16le', '-ac', '2', '-ar', '48000', raw]);
  return fs.statSync(raw).size / 4;
};
const info = (file) => ff(['-hide_banner', '-nostdin', '-i', file]).stderr.split('\n').filter((l) => /Duration|Stream/.test(l)).map((l) => l.trim());

const variants = {
  today: ['-ss', S.toFixed(3), '-i', SRC, '-vf', VF, '-frames:v', '120', ...ENC,
    '-af', `aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${D},atrim=duration=${D}`],
  startpts: ['-ss', S.toFixed(3), '-i', SRC, '-vf', VF, '-frames:v', '120', ...ENC,
    '-af', `aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,apad=whole_dur=${D},atrim=duration=${D},asetpts=PTS-STARTPTS`],
  // the picture ends by a trim filter instead of -frames:v, so the output isn't stopped while sound is still queued
  trimEnd: ['-ss', S.toFixed(3), '-i', SRC, '-vf', `${VF},trim=end_frame=120`, ...ENC,
    '-af', `aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${D},atrim=duration=${D}`],
  // sound cut from a second input opened 1 s early and trimmed by time: no reliance on where the seek lands
  window: ['-ss', S.toFixed(3), '-i', SRC, '-ss', (S - 1).toFixed(3), '-i', SRC, '-map', '0:v', '-map', '1:a', '-vf', VF, '-frames:v', '120', ...ENC,
    '-af', `aresample=48000,aformat=channel_layouts=stereo,atrim=start=1:duration=${D},asetpts=PTS-STARTPTS,apad=whole_dur=${D}`],
};

fs.mkdirSync(OUT, { recursive: true });
const res = {};
for (const [name, args] of Object.entries(variants)) {
  const piece = path.join(OUT, `${name}.mov`);
  const r = ff([...QUIET, '-threads', '2', '-hwaccel', 'videotoolbox', ...args, '-c:a', 'pcm_s16le', '-f', 'mov', piece]);
  if (r.status) { res[name] = r.stderr.slice(0, 300); continue; }
  const list = path.join(OUT, `${name}.txt`);
  fs.writeFileSync(list, `file '${piece}'\n`.repeat(20));
  const joined = path.join(OUT, `${name}-x20.mov`);
  ff([...QUIET, '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-f', 'mov', joined]);
  res[name] = { pieceSamples: samples(piece), want: 4 * 48000, x20Samples: samples(joined), want20: 80 * 48000, info: info(piece) };
}
console.log(JSON.stringify(res, null, 1));
