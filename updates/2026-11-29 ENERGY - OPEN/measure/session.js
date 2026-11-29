// A short real-use session, the way the user measured the ~2,800 CPU-s: load a video, the editor opens, make a few
// cuts, play a bit. The user's own project (app data, "AI Studio"): one 198.5 s video, 3 cuts. Here the same length
// cut from the 4K HEVC test video, the same 3 cuts, then 30 s of playback. Run twice, back to back:
//   before: the app before Q1 + B2 (software HEVC decode + libx264 preview, everything from the 4K source);
//   now:    current main (VideoToolbox preview; the 720p proxy made at import, the preview and player read it once made).
// Every step is the app's own ffmpeg command (see scenario.js); words (on demand now) are measured once, apart.
// Usage: node session.js (about 5 min). Results: stdout + results-session.json.
const fs = require('fs');
const path = require('path');
const { FFMPEG } = require('./sample');
const { APP, QUIET, ENC, run, preview, timedJob } = require('./scenario');

const MEDIA = path.join(__dirname, 'media');
const HOUR_SRC = path.join(MEDIA, 'hour-4k-hevc.mov');
const SRC = path.join(MEDIA, 'session-4k-hevc.mov');
const DIR = path.join(MEDIA, 'out', 'session');
const LEN = 198.467; // the user's video
const CUTS = [[0, 10.248], [18.809, 21.430], [30.321, 88.833]]; // the user's 3 cuts, made one at a time
const PLAY = 30;

const kept = (media, cuts) => {
  const out = [];
  let at = 0;
  for (const [s, e] of [...cuts].sort((a, b) => a[0] - b[0])) {
    if (s > at) out.push({ path: media, s: at, e: s });
    at = Math.max(at, e);
  }
  if (at < LEN) out.push({ path: media, s: at, e: LEN });
  return out;
};
const proxyArgs = (out) => [...QUIET, ...ENC.hw.decode, '-i', SRC, '-map', '0:v:0', '-map', '0:a:0?',
  '-vf', 'scale=1280:720,setsar=1,format=yuv420p', '-fps_mode', 'passthrough', ...ENC.hw.encode,
  '-force_key_frames', 'expr:gte(t,n_forced)', '-c:a', 'copy', '-movflags', '+faststart', '-f', 'mp4', out];
const waveArgs = (d) => [...QUIET, '-i', SRC, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', path.join(d, 'wave.f32')];
const thumbArgs = (d) => [...QUIET, '-ss', '100', '-i', SRC, '-frames:v', '1', '-vf', 'scale=320:-2', '-q:v', '4', path.join(d, 't.jpg')];
// the <video> element's work, as in playback.js: VideoToolbox decode in real time, picture only
const playArgs = (src) => ['-hide_banner', '-loglevel', 'error', '-nostdin', '-re', ...ENC.hw.decode,
  '-ss', '100', '-t', String(PLAY), '-i', src, '-an', '-f', 'null', '-'];

const c = (x) => +x.cpu.toFixed(1);

async function session(label, now) {
  const d = path.join(DIR, label);
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(d, { recursive: true });
  const enc = now ? 'hw' : 'sw';
  const proxy = path.join(d, 'proxy.mp4');
  const t0 = Date.now();
  // Load: waveform + thumbnail (+ proxy now) start at once; the first preview (no cuts: the whole video) starts as soon
  // as the length is known, from the source (now too: the proxy isn't made yet).
  const [px, wave, thumb, open] = await Promise.all([
    now ? timedJob(() => run(FFMPEG, proxyArgs(proxy))) : Promise.resolve({ cpu: 0, wall: 0 }),
    run(FFMPEG, waveArgs(d)), run(FFMPEG, thumbArgs(d)),
    preview(path.join(d, 'cache'), kept(SRC, []), enc),
  ]);
  // The cuts, one at a time, each re-rendering what it changed: from the proxy now, from the source before.
  const media = now ? proxy : SRC;
  const cuts = [];
  for (let k = 1; k <= CUTS.length; k++) cuts.push(await preview(path.join(d, 'cache'), kept(media, CUTS.slice(0, k)), enc));
  const play = await run(FFMPEG, playArgs(media));
  const r = {
    label, wall: +((Date.now() - t0) / 1000).toFixed(1),
    proxy: c(px), waveform: c(wave), thumbnail: c(thumb), openPreview: c(open),
    cuts: cuts.map(c), cutsTotal: +cuts.reduce((s, x) => s + x.cpu, 0).toFixed(1),
    cutsJoinCpu: +cuts.reduce((s, x) => s + x.joinCpu, 0).toFixed(1), playback: c(play),
  };
  r.cpu = +(r.proxy + r.waveform + r.thumbnail + r.openPreview + r.cutsTotal + r.playback).toFixed(1);
  return r;
}

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  if (!fs.existsSync(SRC)) await run(FFMPEG, [...QUIET, '-i', HOUR_SRC, '-t', String(LEN), '-c', 'copy', SRC]);
  const results = [];
  const out = (r) => { console.log(JSON.stringify(r)); results.push(r); fs.writeFileSync(path.join(__dirname, 'results-session.json'), JSON.stringify(results, null, 1)); };
  out(await session('before (no Q1, no B2)', false));
  out(await session('now (Q1 + B2, current main)', true));
  const w = await run(APP, ['--transcribe', SRC]);
  out({ label: 'words for the video (Generate / Magic; on demand now)', cpu: c(w), wall: +w.wall.toFixed(1) });
}

main().catch((e) => { console.error(e); process.exit(1); });
