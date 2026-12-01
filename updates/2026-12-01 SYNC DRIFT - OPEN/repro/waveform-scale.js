// Two questions per recording, measured the way the app does it.
// 1. Scale: the waveform is the loudest sample per 1/100 s (waveform.rs) and the timeline draws every bar as
//    peak / loudest-peak-of-the-part (waveform-view.js bars()). How tall is normal speech then, in points?
// 2. Timing: does the audio the player hears (the proxy: stream copy of the audio into an mp4, proxy/plan.rs) sit at the
//    same time as the audio the waveform and the transcript are made from (a raw decode of the source, audio.rs)?
//    Cross-correlation of 8 s windows at the start, middle and end; offset in ms (+ = proxy later).
// Usage: node waveform-scale.js <file> [seconds-to-read]   Writes a temp proxy next to os.tmpdir(), removes it.
const { spawnSync } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');
const FFMPEG = require('ffmpeg-static');

const RATE = 8000, PER = 100, HALF = 30; // half = TRACK.h / 2 - 6 in waveform-view.js

function decode(file, limit) {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', file];
  if (limit) args.push('-t', String(limit));
  args.push('-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-');
  const r = spawnSync(FFMPEG, args, { maxBuffer: 2 ** 31 });
  if (r.status) throw new Error(r.stderr.toString());
  const b = r.stdout;
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4));
}

function peaks(s) {
  const step = RATE / PER, out = new Uint8Array(Math.ceil(s.length / step));
  for (let i = 0; i < out.length; i++) {
    let m = 0;
    for (let j = i * step; j < Math.min(s.length, (i + 1) * step); j++) m = Math.max(m, Math.abs(s[j]));
    out[i] = Math.round(Math.min(1, m) * 255);
  }
  return out;
}

const q = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const db = (v) => (v > 0 ? +(20 * Math.log10(v / 255)).toFixed(1) : -Infinity);

function scale(pk) {
  const sorted = Array.from(pk).sort((a, b) => a - b);
  const top = Math.max(1, sorted[sorted.length - 1]);
  const floor = q(sorted, 0.2); // room noise: the quietest fifth
  // "Speech": hundredths clearly above the noise floor (4x = +12 dB).
  const speech = sorted.filter((p) => p > Math.max(2, floor * 4));
  const med = q(speech, 0.5), p90 = q(speech, 0.9);
  const loud = sorted.filter((p) => p >= top * 0.9).length;
  return {
    top, topDb: db(top), noiseFloor: floor, speechShare: +(speech.length / sorted.length).toFixed(2),
    speechMedian: med, speechMedianDb: db(med), speechP90: p90,
    p99: q(sorted, 0.99), p999: q(sorted, 0.999),
    hundredthsNearTop: loud,
    barPtSpeechMedian: +(med / top * HALF).toFixed(1), barPtSpeechP90: +(p90 / top * HALF).toFixed(1),
    barPtIfScaledByP99: +(Math.min(1, med / q(sorted, 0.99)) * HALF).toFixed(1),
  };
}

// Lag (in samples, + = b later than a) that best lines up b[from..] with a[from..], searched within ±max.
function lag(a, b, from, len, max) {
  let best = 0, bestV = -Infinity;
  let ea = 0;
  for (let i = 0; i < len; i++) ea += a[from + i] * a[from + i];
  for (let L = -max; L <= max; L++) {
    let v = 0, eb = 0;
    for (let i = 0; i < len; i++) {
      const j = from + i + L;
      if (j < 0 || j >= b.length) continue;
      v += a[from + i] * b[j];
      eb += b[j] * b[j];
    }
    const n = v / Math.sqrt(ea * eb || 1);
    if (n > bestV) { bestV = n; best = L; }
  }
  return { ms: +(best / RATE * 1000).toFixed(2), corr: +bestV.toFixed(3) };
}

function timing(file, src, limit) {
  const out = path.join(os.tmpdir(), `sync-probe-${process.pid}.mp4`);
  // The proxy's audio handling exactly (map, -c:a copy, faststart mp4); the video is copied too: re-encoding it
  // with -fps_mode passthrough keeps every pts, and the audio side is the one that matters here.
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', file];
  if (limit) args.push('-t', String(limit));
  args.push('-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'copy', '-c:a', 'copy', '-movflags', '+faststart', '-f', 'mp4', out);
  const r = spawnSync(FFMPEG, args, { maxBuffer: 1 << 26 });
  if (r.status) throw new Error(r.stderr.toString());
  const prx = decode(out, limit);
  fs.unlinkSync(out);
  const len = 8 * RATE, max = RATE / 2; // 8 s windows, ±500 ms
  // Windows start where there is sound (the loudest 8 s near each spot), so the correlation has something to hold.
  const at = (frac) => Math.max(0, Math.min(src.length - len - max, Math.floor(src.length * frac)));
  return {
    sourceSeconds: +(src.length / RATE).toFixed(3), proxySeconds: +(prx.length / RATE).toFixed(3),
    start: lag(src, prx, at(0.02), len, max),
    middle: lag(src, prx, at(0.5), len, max),
    end: lag(src, prx, at(0.97) , len, max),
  };
}

const [file, lim] = process.argv.slice(2);
const limit = lim ? Number(lim) : 0;
const src = decode(file, limit);
const pk = peaks(src);
console.log(JSON.stringify({ file: path.basename(file), seconds: +(src.length / RATE).toFixed(1), scale: scale(pk), timing: timing(file, src, limit) }, null, 1));
