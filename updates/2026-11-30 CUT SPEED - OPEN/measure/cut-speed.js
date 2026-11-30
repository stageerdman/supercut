// Cut speed spike: how long one cut takes to reach a playable preview today, and with grid chunks (F1) whose pieces
// carry their own sound so the join is a pure copy (F2). A synthetic 15-min proxy-like file (1112x720 H.264 from
// VideoToolbox, keyframe every 1 s, AAC 48 kHz stereo, like proxy/plan.rs makes), 22 cuts made one by one. Every
// ffmpeg command is the app's own (preview/plan.rs clip_args, join_args) or the candidate's; clips render 8 at once
// as preview/mod.rs render_clips does. Wall times from Date.now around the processes.
// Usage: node cut-speed.js [chunkSeconds=4]. Results: stdout + results-cut-speed.json.
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const FFMPEG = '/Applications/Magic Cut.app/Contents/MacOS/ffmpeg';
const DIR = path.join(__dirname, 'media');
const SRC = path.join(DIR, 'proxy-15min.mp4');
const LEN = 900;
const FPS = 30;
const [W, H] = [1112, 720];
const C = Number(process.argv[2] || 4); // grid chunk, seconds
const WORKERS = 8;
const CUTS = 22;
const QUIET = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];

const frames = (s, e) => Math.max(1, Math.round((e - s) * FPS));
const f6 = (n) => n.toFixed(6);
const VF = `fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2`;
const ENC = ['-c:v', 'h264_videotoolbox', '-b:v', '3M', '-g', '30'];

function run(args) {
  return new Promise((ok, no) => {
    const p = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => (code === 0 ? ok() : no(new Error(`ffmpeg ${code}: ${err.slice(0, 400)}`))));
  });
}
async function pool(jobs) {
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, async () => {
    while (k < jobs.length) await jobs[k++]();
  }));
}
const timed = async (f) => { const t = Date.now(); await f(); return (Date.now() - t) / 1000; };

// --- today: one clip per span (picture only), join = concat copy + the whole sound through a graph, PCM, faststart.
const T = path.join(DIR, 'today');
const clipFile = (x) => path.join(T, `clip-${Math.round(x.s * 1000)}-${frames(x.s, x.e)}.mp4`);
const clipArgs = (x, out) => [...QUIET, '-threads', '2', '-hwaccel', 'videotoolbox', '-ss', x.s.toFixed(3), '-i', SRC,
  '-an', '-vf', VF, '-frames:v', String(frames(x.s, x.e)), ...ENC, '-f', 'mp4', out];
function soundGraph(spans) {
  let g = `[1:a]aresample=48000,aformat=channel_layouts=stereo,asplit=${spans.length}${spans.map((_, j) => `[u${j}]`).join('')};`;
  spans.forEach((x, j) => {
    const d = frames(x.s, x.e) / FPS;
    g += `[u${j}]atrim=start=${f6(x.s)}:duration=${f6(d)},asetpts=PTS-STARTPTS,apad=whole_dur=${f6(d)}[a${j}];`;
  });
  return g + `${spans.map((_, j) => `[a${j}]`).join('')}concat=n=${spans.length}:v=0:a=1[a]`;
}
async function today(spans, out) {
  const todo = [...new Map(spans.map((x) => [clipFile(x), x])).entries()].filter(([f]) => !fs.existsSync(f));
  const clips = await timed(() => pool(todo.map(([f, x]) => () => run(clipArgs(x, f)))));
  const list = path.join(T, 'list.txt');
  const graph = path.join(T, 'graph.txt');
  fs.writeFileSync(list, spans.map((x) => `file '${clipFile(x)}'\n`).join(''));
  fs.writeFileSync(graph, soundGraph(spans));
  const join = await timed(() => run([...QUIET, '-f', 'concat', '-safe', '0', '-i', list, '-i', SRC, '-filter_complex_script', graph,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'pcm_s16le', '-movflags', '+faststart', '-f', 'mov', out]));
  const encoded = todo.reduce((t, [, x]) => t + frames(x.s, x.e) / FPS, 0);
  return { newClips: todo.length, encodedS: +encoded.toFixed(1), clips: +clips.toFixed(2), join: +join.toFixed(2) };
}

// --- candidate: a span is head + whole grid chunks + tail; each piece holds its own PCM sound; join = copy.
// v2: pieces end their picture with trim=end_frame (not -frames:v, which stopped the output with 512 sound samples
// still queued: 10.7 ms lost per piece, 1.34 s over 232), and the per-cut join is a WINDOW (pieces within ±WIN s of
// the cut in the edit); the full join is timed apart as the background step.
const G = path.join(DIR, `grid-${C}b`);
const WIN = 60;
const GRID_ONLY = process.argv[3] === 'gridonly'; // today's clips are cached from an earlier run: its times would lie
function pieces(x) {
  const cuts = [x.s];
  for (let g = Math.ceil(x.s / C + 1e-9) * C; g < x.e - 1e-9; g += C) cuts.push(g);
  cuts.push(x.e);
  const out = [];
  for (let k = 0; k + 1 < cuts.length; k++) if ((cuts[k + 1] - cuts[k]) * FPS >= 0.5) out.push({ s: cuts[k], e: cuts[k + 1] });
  return out;
}
const pieceFile = (p) => path.join(G, `piece-${Math.round(p.s * 1000)}-${frames(p.s, p.e)}.mov`);
const pieceArgs = (p, out) => {
  const d = f6(frames(p.s, p.e) / FPS);
  return [...QUIET, '-threads', '2', '-hwaccel', 'videotoolbox', '-ss', p.s.toFixed(3), '-i', SRC,
    '-vf', `${VF},trim=end_frame=${frames(p.s, p.e)}`, ...ENC,
    '-af', `aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${d},atrim=duration=${d}`,
    '-c:a', 'pcm_s16le', '-f', 'mov', out];
};
async function grid(spans, out, at) {
  const all = spans.flatMap(pieces);
  const todo = [...new Map(all.map((p) => [pieceFile(p), p])).entries()].filter(([f]) => !fs.existsSync(f));
  const clips = await timed(() => pool(todo.map(([f, p]) => () => run(pieceArgs(p, f)))));
  let window = null;
  let winPieces = 0;
  if (at != null) { // the pieces whose place in the edit is within ±WIN s of the cut
    let t = 0;
    const near = [];
    for (const p of all) { const d = frames(p.s, p.e) / FPS; if (t + d > at - WIN && t < at + WIN) near.push(p); t += d; }
    const wl = path.join(G, 'window.txt');
    fs.writeFileSync(wl, near.map((p) => `file '${pieceFile(p)}'\n`).join(''));
    winPieces = near.length;
    window = +(await timed(() => run([...QUIET, '-f', 'concat', '-safe', '0', '-i', wl, '-c', 'copy', '-f', 'mov', out.replace('.mov', '-w.mov')]))).toFixed(2);
  }
  const list = path.join(G, 'list.txt');
  fs.writeFileSync(list, all.map((p) => `file '${pieceFile(p)}'\n`).join(''));
  const join = await timed(() => run([...QUIET, '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-f', 'mov', out]));
  const encoded = todo.reduce((t, [, p]) => t + frames(p.s, p.e) / FPS, 0);
  return { pieces: all.length, newClips: todo.length, encodedS: +encoded.toFixed(1), clips: +clips.toFixed(2), window, winPieces, join: +join.toFixed(2) };
}
// Where the cut lands in the edit (seconds of kept video before it).
const placeOf = (spans, a) => spans.reduce((t, x) => t + (x.s < a ? frames(x.s, Math.min(x.e, a)) / FPS : 0), 0);

// Each stream's decoded length: the last time= of a null decode of that stream alone.
function lengthOf(file, stream) {
  const err = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', '-i', file, '-map', `0:${stream}`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const t = [...err.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
  return t ? +(Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3])).toFixed(3) : null;
}

// The edit: remove [a, b) from the kept spans.
function cut(spans, a, b) {
  return spans.flatMap((x) => [{ s: x.s, e: Math.min(x.e, a) }, { s: Math.max(x.s, b), e: x.e }]).filter((x) => x.e - x.s > 0.05);
}
function* cutsOf(n) { // deterministic, spread over the video, 0.4–4 s each (fillers, pauses, retakes)
  let r = 7;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < n; k++) {
    const a = +(5 + rnd() * (LEN - 15)).toFixed(3);
    yield [a, +(a + 0.4 + rnd() * 3.6).toFixed(3)];
  }
}

async function main() {
  for (const d of [DIR, T, G]) fs.mkdirSync(d, { recursive: true });
  if (!fs.existsSync(SRC)) {
    console.log('making the 15-min proxy-like source…');
    await run([...QUIET, '-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=${FPS}:d=${LEN}`, '-f', 'lavfi', '-i', `sine=f=440:r=48000:d=${LEN}`,
      '-ac', '2', ...ENC.slice(0, 4), '-force_key_frames', 'expr:gte(t,n_forced)', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', SRC]);
  }
  let spans = [{ s: 0, e: LEN }];
  const rows = [];
  const skip = { newClips: 0, encodedS: 0, clips: 0, join: 0 };
  const open = { today: GRID_ONLY ? skip : await today(spans, path.join(T, 'p.mov')), grid: await grid(spans, path.join(G, 'p.mov')) };
  console.log(JSON.stringify({ edit: 'open (first preview)', ...open }));
  let k = 0;
  for (const [a, b] of cutsOf(CUTS)) {
    spans = cut(spans, a, b);
    const row = { edit: ++k, cut: [a, b], spans: spans.length,
      today: GRID_ONLY ? { ...skip } : await today(spans, path.join(T, `p${k}.mov`)),
      grid: await grid(spans, path.join(G, `p${k}.mov`), placeOf(spans, a)) };
    row.today.total = +(row.today.clips + row.today.join).toFixed(2);
    row.grid.total = +(row.grid.clips + row.grid.join).toFixed(2);
    row.grid.fast = +(row.grid.clips + row.grid.window).toFixed(2);
    fs.rmSync(path.join(G, `p${k}-w.mov`), { force: true });
    console.log(JSON.stringify(row));
    rows.push(row);
    if (k > 1) for (const f of [path.join(T, `p${k - 1}.mov`), path.join(G, `p${k - 1}.mov`)]) fs.rmSync(f, { force: true });
  }
  const want = +spans.reduce((t, x) => t + frames(x.s, x.e) / FPS, 0).toFixed(3);
  const check = {
    want,
    today: GRID_ONLY ? null : { picture: lengthOf(path.join(T, `p${k}.mov`), 'v'), sound: lengthOf(path.join(T, `p${k}.mov`), 'a') },
    grid: { picture: lengthOf(path.join(G, `p${k}.mov`), 'v'), sound: lengthOf(path.join(G, `p${k}.mov`), 'a') },
  };
  const stat = (key, f) => {
    const v = rows.map((r) => r[key][f]).sort((x, y) => x - y);
    return { median: v[v.length >> 1], max: v[v.length - 1], mean: +(v.reduce((t, x) => t + x, 0) / v.length).toFixed(2) };
  };
  const summary = {
    chunk: C, cuts: rows.length,
    today: { total: stat('today', 'total'), clips: stat('today', 'clips'), join: stat('today', 'join'), encodedS: stat('today', 'encodedS') },
    grid: { fast: stat('grid', 'fast'), clips: stat('grid', 'clips'), window: stat('grid', 'window'), winPieces: stat('grid', 'winPieces'),
      join: stat('grid', 'join'), total: stat('grid', 'total'), encodedS: stat('grid', 'encodedS') },
  };
  console.log(JSON.stringify({ check, summary }, null, 1));
  fs.writeFileSync(path.join(__dirname, `results-cut-speed-${C}s${GRID_ONLY ? '-v2' : ''}.json`), JSON.stringify({ open, rows, check, summary }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
