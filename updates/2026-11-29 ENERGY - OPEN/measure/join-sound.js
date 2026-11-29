// Phase 3 spike: where the preview join's CPU goes, and what a join that doesn't re-encode the sound costs.
// A 198.5 s 720p clip like the user's (h264 + AAC 48 kHz stereo, made here with lavfi), the session's 3 cuts, the
// picture clips made once; then each join variant timed (CPU-s from /usr/bin/time -l), its picture and sound
// lengths read back. Usage: node join-sound.js. Results: stdout + results-join-sound.json.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { FFMPEG } = require('./sample');
const { OUT, clipArgs } = require('./q1');
const { QUIET, run } = require('./scenario');

const DIR = path.join(OUT, 'join-sound');
const SRC = path.join(DIR, 'src.mp4');
const LEN = 198.467;
const FPS = 30;
const SPANS = [[10.248, 18.809], [21.430, 30.321], [88.833, LEN]].map(([s, e]) => ({ path: SRC, s, e }));

const frames = (x) => Math.max(1, Math.round((x.e - x.s) * FPS));
const seconds = (x) => frames(x) / FPS;
const f6 = (n) => n.toFixed(6);
const clipFile = (x, tag = 'v') => path.join(DIR, `clip-${tag}-${Math.round(x.s * 1000)}-${frames(x)}.mp4`);

// plan.rs sound_graph, one source.
const graph = (spans) =>
  `[1:a]aresample=48000,aformat=channel_layouts=stereo,asplit=${spans.length}${spans.map((_, j) => `[u${j}]`).join('')};` +
  spans.map((x, j) => `[u${j}]atrim=start=${f6(x.s)}:duration=${f6(seconds(x))},asetpts=PTS-STARTPTS,apad=whole_dur=${f6(seconds(x))}[a${j}];`).join('') +
  `${spans.map((_, j) => `[a${j}]`).join('')}concat=n=${spans.length}:v=0:a=1[a]`;

function listFile(spans, tag) {
  const list = path.join(DIR, `list-${tag}.txt`);
  fs.writeFileSync(list, spans.map((x) => `file '${clipFile(x, tag)}'\n`).join(''));
  return list;
}

function joinFromGraph(spans, codec, out) {
  const g = path.join(DIR, 'graph.txt');
  fs.writeFileSync(g, graph(spans));
  return [...QUIET, '-f', 'concat', '-safe', '0', '-i', listFile(spans, 'v'), '-i', SRC, '-filter_complex_script', g,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', ...codec, '-movflags', '+faststart', out];
}

// Variant c: each clip carries its own sound, cut to its frames; the join copies everything.
const clipWithSound = (x) => [...QUIET, '-threads', '2', '-hwaccel', 'videotoolbox', '-ss', x.s.toFixed(3), '-i', SRC,
  '-vf', 'fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2', '-frames:v', String(frames(x)),
  '-af', `aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${f6(seconds(x))},atrim=duration=${f6(seconds(x))}`,
  '-c:v', 'h264_videotoolbox', '-b:v', '3M', '-g', '30', '-c:a', 'aac', '-b:a', '128k', '-f', 'mp4', clipFile(x, 'av')];
const joinCopy = (spans, out) => [...QUIET, '-f', 'concat', '-safe', '0', '-i', listFile(spans, 'av'), '-c', 'copy',
  '-movflags', '+faststart', out];

const stderrOf = (args) => spawnSync(FFMPEG, ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8' }).stderr;
// Each stream's length, decoded: the last time= of a null decode of that stream alone.
const lengthOf = (file, stream) => {
  const t = [...stderrOf(['-i', file, '-map', `0:${stream}`, '-f', 'null', '-']).matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
  return t ? +(Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3])).toFixed(3) : null;
};

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  if (!fs.existsSync(SRC)) {
    await run(FFMPEG, [...QUIET, '-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=30:d=${LEN}`, '-f', 'lavfi', '-i',
      `sine=f=440:r=48000:d=${LEN}`, '-ac', '2', '-c:v', 'h264_videotoolbox', '-b:v', '3M', '-c:a', 'aac', '-b:a', '128k', SRC]);
  }
  for (const x of SPANS) await run(FFMPEG, clipArgs('hw', x.s, frames(x), clipFile(x, 'v'), SRC));
  const want = +SPANS.reduce((t, x) => t + seconds(x), 0).toFixed(3);
  const results = [];
  const measure = async (label, args, out) => {
    const r = await run(FFMPEG, args);
    const row = { label, cpu: +r.cpu.toFixed(2), wall: +r.wall.toFixed(2), want, picture: lengthOf(out, 'v'), sound: lengthOf(out, 'a') };
    console.log(JSON.stringify(row));
    results.push(row);
  };
  const out = (n) => path.join(DIR, n);
  await measure('a: today, sound re-encoded to AAC', joinFromGraph(SPANS, ['-c:a', 'aac', '-b:a', '128k', '-f', 'mp4'], out('a.mp4')), out('a.mp4'));
  await measure('b: same graph, sound as PCM in a .mov', joinFromGraph(SPANS, ['-c:a', 'pcm_s16le', '-f', 'mov'], out('b.mov')), out('b.mov'));
  await measure('b0: picture only (the copy alone)', [...QUIET, '-f', 'concat', '-safe', '0', '-i', listFile(SPANS, 'v'), '-c', 'copy', '-f', 'mp4', out('b0.mp4')], out('b0.mp4'));
  let clipSound = 0;
  for (const x of SPANS) clipSound += (await run(FFMPEG, clipWithSound(x))).cpu;
  console.log(JSON.stringify({ label: 'c: clips with their own sound (once per clip)', cpu: +clipSound.toFixed(2) }));
  await measure('c: join copies picture and sound', joinCopy(SPANS, out('c.mp4')), out('c.mp4'));
  fs.writeFileSync(path.join(__dirname, 'results-join-sound.json'), JSON.stringify(results, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
