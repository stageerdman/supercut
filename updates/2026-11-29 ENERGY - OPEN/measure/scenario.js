// The energy target's scenario on current main (Q1 hardware preview + B2 720p proxy): import the 1 h 4K test video,
// open it, make 20 edits; then the same once the proxy exists. Every step is the app's own ffmpeg command, argument
// for argument (proxy: proxy/plan.rs, preview clip + join: preview/plan.rs, waveform: audio.rs, thumbnail:
// store/thumb.rs, words: the app's own `--transcribe`), run the way the app runs it (what runs at once, what waits).
// CPU-seconds per job from /usr/bin/time -l (user + sys). No `top` sampling here: it would cost CPU itself.
// Usage: node scenario.js. Needs media/hour-4k-hevc.mov (node make-video.js). Results: stdout + results-scenario.json.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { FFMPEG } = require('./sample');
const { SRC, OUT, ENC, clipArgs } = require('./q1');

const APP = '/Applications/Magic Cut.app/Contents/MacOS/supercut';
const DIR = path.join(OUT, 'scenario');
const PROXY = path.join(DIR, 'proxy.mp4');
const HOUR = 3600.0;
const FPS = 30;
const QUIET = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'];
const WORKERS = 8; // preview/mod.rs render_clips: cores, at most 8 (this Mac: 8)

// proxy/plan.rs, as in b2.js.
const proxyArgs = () => [...QUIET, ...ENC.hw.decode, '-i', SRC, '-map', '0:v:0', '-map', '0:a:0?',
  '-vf', 'scale=1280:720,setsar=1,format=yuv420p', '-fps_mode', 'passthrough', ...ENC.hw.encode,
  '-force_key_frames', 'expr:gte(t,n_forced)', '-c:a', 'copy', '-movflags', '+faststart', '-f', 'mp4', PROXY];
// audio.rs (the waveform's sound) and store/thumb.rs, as in ffmpeg-phases.js.
const waveArgs = () => [...QUIET, '-i', SRC, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-y', path.join(DIR, 'wave.f32')];
const thumbArgs = () => [...QUIET, '-ss', '1800', '-i', SRC, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '4', path.join(DIR, 't.jpg')];

// preview/plan.rs: frames, seconds, clip_name key, sound_graph, join_args.
const frames = (x) => Math.max(1, Math.round((x.e - x.s) * FPS));
const seconds = (x) => frames(x) / FPS;
const clipKey = (x) => `${path.basename(x.path)}-${Math.round(x.s * 1000)}-${frames(x)}`;
const f6 = (n) => n.toFixed(6);
function soundGraph(spans) {
  const srcs = [...new Set(spans.map((x) => x.path))];
  let g = '';
  srcs.forEach((src, k) => {
    const uses = spans.map((x, j) => (x.path === src ? j : -1)).filter((j) => j >= 0);
    g += `[${k + 1}:a]aresample=48000,aformat=channel_layouts=stereo,asplit=${uses.length}${uses.map((j) => `[u${j}]`).join('')};`;
  });
  spans.forEach((x, j) => {
    const d = seconds(x);
    g += `[u${j}]atrim=start=${f6(x.s)}:duration=${f6(d)},asetpts=PTS-STARTPTS,apad=whole_dur=${f6(d)}[a${j}];`;
  });
  return g + `${spans.map((_, j) => `[a${j}]`).join('')}concat=n=${spans.length}:v=0:a=1[a]`;
}
function joinArgs(cache, spans) {
  const list = path.join(cache, 'list.txt');
  const graph = path.join(cache, 'graph.txt');
  fs.writeFileSync(list, spans.map((x) => `file '${path.join(cache, clipKey(x) + '.mp4')}'\n`).join(''));
  fs.writeFileSync(graph, soundGraph(spans));
  const srcs = [...new Set(spans.map((x) => x.path))];
  return [...QUIET, '-f', 'concat', '-safe', '0', '-i', list, ...srcs.flatMap((s) => ['-i', s]),
    '-filter_complex_script', graph, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart', '-f', 'mp4', path.join(cache, 'preview.mp4')];
}

// One process under /usr/bin/time -l: { wall, cpu, rssMB }.
function run(cmd, args) {
  const t0 = Date.now();
  let err = '';
  const child = spawn('/usr/bin/time', ['-l', cmd, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.on('data', (d) => (err += d));
  return new Promise((resolve, reject) => child.on('exit', (code) => {
    if (code !== 0) return reject(new Error(`${path.basename(cmd)} exit ${code}: ${err.slice(-600)}`));
    const num = (re) => Number((err.match(re) || [])[1]);
    resolve({ wall: (Date.now() - t0) / 1000, cpu: num(/([\d.]+) user/) + num(/([\d.]+) sys/) });
  }));
}

const sum = (rs) => ({ wall: rs.reduce((s, r) => s + r.wall, 0), cpu: rs.reduce((s, r) => s + r.cpu, 0) });

// preview/mod.rs render: the clips not in the cache, WORKERS at once, then the join. Returns its CPU split.
async function preview(cache, spans, enc = 'hw') {
  fs.mkdirSync(cache, { recursive: true });
  const t0 = Date.now();
  const seen = new Set();
  const todo = spans.filter((x) => !seen.has(clipKey(x)) && seen.add(clipKey(x)) && !fs.existsSync(path.join(cache, clipKey(x) + '.mp4')));
  const clips = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(WORKERS, todo.length) }, async () => {
    while (next < todo.length) {
      const x = todo[next++];
      clips.push(await run(FFMPEG, clipArgs(enc, x.s, frames(x), path.join(cache, clipKey(x) + '.mp4'), x.path)));
    }
  }));
  const join = await run(FFMPEG, joinArgs(cache, spans));
  return {
    clips: todo.length, clipSeconds: +todo.reduce((s, x) => s + seconds(x), 0).toFixed(1),
    clipCpu: +sum(clips).cpu.toFixed(1), joinCpu: +join.cpu.toFixed(1), cpu: +(sum(clips).cpu + join.cpu).toFixed(1),
    wall: +((Date.now() - t0) / 1000).toFixed(1),
  };
}

// timeline: the kept spans of one hour-long part once `cuts` ([s, e) each) are taken out.
function kept(media, cuts) {
  const out = [];
  let at = 0;
  for (const [s, e] of [...cuts].sort((a, b) => a[0] - b[0])) {
    if (s > at) out.push({ path: media, s: at, e: s });
    at = Math.max(at, e);
  }
  if (at < HOUR) out.push({ path: media, s: at, e: HOUR });
  return out;
}

// 20 cuts of 5 s, one every 175 s (a pause, a retake...). `order`: the order they are made in.
const CUTS = Array.from({ length: 20 }, (_, k) => [90 + 175 * k, 95 + 175 * k]);
const ORDERS = {
  'front to back': CUTS.map((_, k) => k), // reading the transcript top to bottom
  scattered: CUTS.map((_, k) => (k * 7) % 20), // jumping around
};

async function edits(cache, order, label) {
  const made = [];
  const steps = [];
  for (const k of order) {
    made.push(CUTS[k]);
    steps.push(await preview(cache, kept(PROXY, made)));
  }
  const r = { label, edits: steps.length, cpu: +steps.reduce((s, x) => s + x.cpu, 0).toFixed(1),
    clipSeconds: Math.round(steps.reduce((s, x) => s + x.clipSeconds, 0)),
    joinCpu: +steps.reduce((s, x) => s + x.joinCpu, 0).toFixed(1),
    wall: +steps.reduce((s, x) => s + x.wall, 0).toFixed(1), cacheGB: +(dirBytes(cache) / 1e9).toFixed(2), steps };
  log(r);
  return r;
}

const dirBytes = (d) => fs.readdirSync(d).reduce((s, f) => s + fs.statSync(path.join(d, f)).size, 0);
const RESULTS = path.join(__dirname, 'results-scenario.json');
// RESUME=1: keep the proxy and the results so far (phase A), run phase B only.
const results = process.env.RESUME && fs.existsSync(RESULTS) ? JSON.parse(fs.readFileSync(RESULTS)).slice(0, 2) : [];
function log(r) {
  console.log(JSON.stringify({ ...r, steps: r.steps && r.steps.map((x) => x.cpu) }));
  results.push(r);
  fs.writeFileSync(RESULTS, JSON.stringify(results, null, 1));
}
const timedJob = async (fn) => { const t0 = Date.now(); const r = await fn(); return { ...r, wall: +((Date.now() - t0) / 1000).toFixed(1) }; };

async function main() {
  if (!process.env.RESUME) await phaseA();
  await phaseB();
}

async function phaseA() {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(DIR, { recursive: true });

  // A. Import + open. main.js addVideos: waveform and proxy start at once; the part's length arrives and
  // preview.changed() renders the whole hour as one span from the SOURCE (proxy::ready is false until the proxy is
  // done). Words: the Generate button (on demand), run here beside them as the energy scenario counts them.
  const t0 = Date.now();
  const [proxy, wave, thumb, first, words] = await Promise.all([
    timedJob(() => run(FFMPEG, proxyArgs())),
    timedJob(() => run(FFMPEG, waveArgs())),
    timedJob(() => run(FFMPEG, thumbArgs())),
    timedJob(() => preview(path.join(DIR, 'cache-a'), kept(SRC, []))),
    timedJob(() => run(APP, ['--transcribe', SRC])),
  ]);
  const r = (x) => ({ cpu: +x.cpu.toFixed(1), wall: x.wall });
  log({ label: 'A. import + open (all at once, as the app runs them)', wall: +((Date.now() - t0) / 1000).toFixed(1),
    proxy: r(proxy), waveform: r(wave), thumbnail: r(thumb), firstPreviewFromSource: first, transcription: r(words),
    cpu: +(proxy.cpu + wave.cpu + thumb.cpu + first.cpu + words.cpu).toFixed(1) });

  // A. 20 edits. The proxy is ready now, so every span reads it: a new path, so no clip of the first preview is of use.
  await edits(path.join(DIR, 'cache-a'), ORDERS['front to back'], 'A. 20 edits, front to back (from the proxy)');
  fs.rmSync(path.join(DIR, 'cache-a'), { recursive: true, force: true }); // disk only: the app keeps them till next launch
}

async function phaseB() {
  // B. Next launch: preview::clear wiped the clips (main.rs), the proxy is kept. Opening the project as it was before
  // the edits: the whole hour as one span from the proxy. Then 20 edits: front to back is the same work as A's edits
  // (same proxy, same cuts, the open's one clip is of no use to them), so only the other order runs here.
  for (const d of ['cache-a', 'cache-b', 'cache-c', 'cache-d']) fs.rmSync(path.join(DIR, d), { recursive: true, force: true });
  log({ label: 'B. open with the proxy made (whole hour, one span, from the proxy)', ...(await preview(path.join(DIR, 'cache-b'), kept(PROXY, []))) });
  fs.rmSync(path.join(DIR, 'cache-b'), { recursive: true, force: true });
  await edits(path.join(DIR, 'cache-c'), ORDERS.scattered, 'B. 20 edits, scattered (from the proxy)');
  fs.rmSync(path.join(DIR, 'cache-c'), { recursive: true, force: true });

  // B'. Reopening the edited project (its 20 cuts made): 21 kept spans from the proxy, rendered once.
  log({ label: "B'. reopen the edited project (21 spans from the proxy)", ...(await preview(path.join(DIR, 'cache-d'), kept(PROXY, CUTS))) });
  fs.rmSync(path.join(DIR, 'cache-d'), { recursive: true, force: true });
}

// SMOKE=1: a 2-span preview of 4 s from the source, to check the commands before the hour-long run.
const smoke = () => preview(path.join(DIR, 'smoke'), [{ path: SRC, s: 0, e: 2 }, { path: SRC, s: 5, e: 7 }]).then((x) => console.log(x));
if (require.main === module) (process.env.SMOKE ? smoke() : main()).catch((e) => { console.error(e); process.exit(1); });

module.exports = { APP, QUIET, ENC, run, preview, proxyArgs, timedJob };
