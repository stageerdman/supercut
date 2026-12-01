// Does the waveform/transcript decode (src-tauri/src/audio.rs: `-i X -vn -ac 1 -ar R -f f32le -`, no timestamps) keep
// a sound track that starts later (or earlier) than the picture? QuickTime / iPhone .MOV files often have one.
// Makes a 6 s .mov whose picture starts at 0 and whose only beep is at 2.000 s of the file's own clock, with the sound
// track shifted by DELAY (an edit list / start_time, as the player honours it), then finds the beep:
//   - in the decode the app does now        (expect 2.000 + DELAY if timestamps were kept)
//   - in the fixed decode (-map 0:a:0 + aresample=async=1:first_pts=0: silence-padded / trimmed to the file's 0)
//   - in a proxy-like transcode (what the player plays), decoded the fixed way
// Usage: node late-audio.js [outDir]  Results: JSON on stdout.
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const FFMPEG = require('ffmpeg-static');

const R = 8000;
const out = process.argv[2] || path.join(require('os').tmpdir(), 'late-audio');
fs.mkdirSync(out, { recursive: true });

function ff(args) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { maxBuffer: 2 ** 31 });
  if (r.status) throw new Error(r.stderr.toString());
  return r.stdout;
}

/** Seconds of the loudest 10 ms in a mono f32le buffer. */
function beepAt(buf) {
  const s = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
  let best = 0, at = 0;
  for (let i = 0; i < s.length; i++) if (Math.abs(s[i]) > best) { best = Math.abs(s[i]); at = i; }
  // onset: first sample above half the peak
  for (let i = 0; i < s.length; i++) if (Math.abs(s[i]) > best / 2) return { onset: +(i / R).toFixed(4), seconds: +(s.length / R).toFixed(3) };
  return { onset: at / R, seconds: s.length / R };
}

const now = (f) => beepAt(ff(['-i', f, '-vn', '-ac', '1', '-ar', String(R), '-f', 'f32le', '-']));
const fixed = (f) => beepAt(ff(['-i', f, '-map', '0:a:0', '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(R), '-f', 'f32le', '-']));

/** Real files (node late-audio.js --real <file>...): old vs fixed decode, their lengths and the lag between them. */
if (process.argv[2] === '--real') {
  const env = (buf) => {
    const s = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
    const p = [];
    for (let i = 0; i < s.length; i += R / 100) { let m = 0; for (let j = i; j < i + R / 100 && j < s.length; j++) m = Math.max(m, Math.abs(s[j])); p.push(m); }
    return p;
  };
  for (const f of process.argv.slice(3)) {
    const cut = ['-t', '300'];
    const a = env(ff([...cut, '-i', f, '-vn', '-ac', '1', '-ar', String(R), '-f', 'f32le', '-']));
    const b = env(ff([...cut, '-i', f, '-map', '0:a:0', '-vn', '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(R), '-f', 'f32le', '-']));
    let best = -Infinity, lag = 0;
    for (let L = -100; L <= 100; L++) {
      let c = 0;
      for (let i = 200; i < Math.min(a.length, b.length) - 200; i++) c += a[i] * b[i + L];
      if (c > best) { best = c; lag = L; }
    }
    console.log(JSON.stringify({ file: path.basename(f), oldSeconds: a.length / 100, fixedSeconds: b.length / 100, fixedLaterByMs: lag * 10 }));
  }
  process.exit(0);
}

const results = [];
for (const delay of [0, 0.35, 1.0, -0.2]) {
  const f = path.join(out, `late-${delay}.mov`);
  // sound: 6 s of silence with a 0.1 s 1 kHz beep at 2.0 s of its own clock -> heard at 2.0 + delay in the file.
  ff([
    '-f', 'lavfi', '-i', 'color=c=gray:s=320x240:r=30:d=6',
    '-itsoffset', String(delay), '-f', 'lavfi', '-i', `aevalsrc='if(between(t,2,2.1),sin(2*PI*1000*t),0)':s=48000:d=6`,
    '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', f,
  ]);
  const proxy = path.join(out, `late-${delay}-proxy.mp4`);
  ff(['-i', f, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libx264', '-c:a', 'aac', proxy]);
  const probe = spawnSync(FFMPEG, ['-hide_banner', '-i', f], { encoding: 'utf8' }).stderr.split('\n').filter((l) => /Stream|start:/.test(l)).map((l) => l.trim());
  results.push({ delay, expectedOnset: 2 + delay, appDecodeNow: now(f), fixedDecode: fixed(f), proxyFixedDecode: fixed(proxy), proxyAppDecodeNow: now(proxy), probe });
}
console.log(JSON.stringify(results, null, 1));
