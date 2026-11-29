// B2 before/after, on top of Q1: the shipped proxy args (src-tauri/src/proxy/plan.rs, Encoder::Hardware) on the 1 h
// 4K test video. (a) the one-time proxy cost, and that its clock is the source's; (b) preview clips from the proxy vs
// the source; (c) playback decode at 1x of the proxy vs the source. Results to stdout and results-b2.json.
const fs = require('fs');
const path = require('path');
const { FFMPEG, measure, measureAll } = require('./sample');
const { SRC, OUT, ENC, clipArgs, frameCount, ssim, stderrOf } = require('./q1');

const PROXY = path.join(OUT, 'b2-proxy.mp4');

// plan.rs args, argument for argument (3840x2160 → preview::plan::frame 1280x720).
const proxyArgs = () => ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...ENC.hw.decode, '-i', SRC,
  '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'scale=1280:720,setsar=1,format=yuv420p', '-fps_mode', 'passthrough',
  ...ENC.hw.encode, '-force_key_frames', 'expr:gte(t,n_forced)', '-c:a', 'copy', '-movflags', '+faststart', '-f', 'mp4', PROXY];

const duration = (file) => {
  const [, h, m, s] = stderrOf(['-i', file]).match(/Duration: (\d+):(\d+):([\d.]+)/);
  return +(h * 3600 + m * 60 + Number(s)).toFixed(3);
};

const eight = (name, src) => Array.from({ length: 8 }, (_, i) =>
  [FFMPEG, clipArgs('hw', i * 450, 37.5 * 30, path.join(OUT, `b2-clip-from-${name}-${i}.mp4`), src)]);

// The <video> stand-in from playback.js: VideoToolbox decode in real time, picture only.
const play = (src, at) => [FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-re', ...ENC.hw.decode,
  '-ss', String(at), '-t', '60', '-i', src, '-an', '-f', 'null', '-']];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const results = [await measure('make proxy, 1 h 4K HEVC → 720p H.264 (once per import)', FFMPEG, proxyArgs())];
  const clock = {
    label: 'proxy clock', durationSource: duration(SRC), durationProxy: duration(PROXY),
    framesSource: frameCount(SRC), framesProxy: frameCount(PROXY),
    sizeMB: { source: Math.round(fs.statSync(SRC).size / 1e6), proxy: Math.round(fs.statSync(PROXY).size / 1e6) },
  };
  console.log(JSON.stringify(clock));
  results.push(clock);

  const clip = (name) => path.join(OUT, `b2-clip-from-${name}.mp4`);
  for (const [name, src] of [['source', SRC], ['proxy', PROXY]]) {
    results.push(await measure(`300 s preview clip from ${name}`, FFMPEG, clipArgs('hw', 0, 9000, clip(name), src)));
  }
  for (const [name, src] of [['source', SRC], ['proxy', PROXY]]) results.push(await measureAll(`8 clips at once from ${name}`, eight(name, src)));
  const quality = { label: 'clip quality', ssimProxyVsSource: ssim(clip('proxy'), clip('source')) };
  console.log(JSON.stringify(quality));
  results.push(quality);

  for (const [name, src] of [['source', SRC], ['proxy', PROXY]]) {
    results.push(await measureAll(`playback 60 s at 1x from ${name}`, [play(src, 0)]));
    results.push(await measureAll(`playback 60 s at 1x from ${name}, shown + twin`, [play(src, 0), play(src, 600)]));
  }
  fs.writeFileSync(path.join(__dirname, 'results-b2.json'), JSON.stringify(results, null, 1));
}

main();
