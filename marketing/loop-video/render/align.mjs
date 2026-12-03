// Align the user's clean file ("raw – cut.mp4") to raw.mov by its audio.
// Input: work/real/raw.wav and work/real/cut.wav (16 kHz mono, made by the
// app's real harness), work/real/*.words.json (the app's own transcripts).
// For each 40 ms hop of the clean audio we find the raw offset where a 0.3 s
// window matches best (normalised cross-correlation). Runs of a constant
// offset are the kept source spans; the gaps between them are the cuts.
// Output: data/clean-cut.json, data/clean-words.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const real = path.join(here, 'work/real');

function readWav(file) {
  const b = fs.readFileSync(file);
  let p = 12, fmt, data;
  while (p < b.length) {
    const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { ch: b.readUInt16LE(p + 10), rate: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') { data = b.subarray(p + 8, p + 8 + size); break; }
    p += 8 + size + (size & 1);
  }
  if (fmt.bits !== 16) throw new Error('need 16-bit wav');
  const n = data.length / 2 / fmt.ch, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = data.readInt16LE(i * 2 * fmt.ch) / 32768;
  return { rate: fmt.rate, s: out };
}

const raw = readWav(path.join(real, 'raw.wav'));
const cut = readWav(path.join(real, 'cut.wav'));
if (raw.rate !== cut.rate) throw new Error('rates differ');
const R = raw.rate;
const W = Math.round(0.3 * R), HOP = Math.round(0.04 * R);

function ncc(a, ai, b, bi) {
  let ab = 0, aa = 0, bb = 0;
  for (let k = 0; k < W; k += 2) { const x = a[ai + k], y = b[bi + k]; ab += x * y; aa += x * x; bb += y * y; }
  return aa < 1e-6 || bb < 1e-6 ? 0 : ab / Math.sqrt(aa * bb);
}
function energy(a, ai) { let e = 0; for (let k = 0; k < W; k += 4) e += a[ai + k] ** 2; return e / (W / 4); }

// Coarse search on a 2 kHz copy (whole raw), then refine ±12 samples at full rate.
const D = 8;
const dec = a => { const o = new Float32Array(Math.floor(a.length / D)); for (let i = 0; i < o.length; i++) { let s = 0; for (let k = 0; k < D; k++) s += a[i * D + k]; o[i] = s / D; } return o; };
const rawD = dec(raw.s), cutD = dec(cut.s), WD = Math.floor(W / D);
function nccD(ai, bi) {
  let ab = 0, aa = 0, bb = 0;
  for (let k = 0; k < WD; k++) { const x = cutD[ai + k], y = rawD[bi + k]; ab += x * y; aa += x * x; bb += y * y; }
  return aa < 1e-9 || bb < 1e-9 ? 0 : ab / Math.sqrt(aa * bb);
}
const hops = [];
for (let ci = 0; ci + W < cut.s.length; ci += HOP) {
  if (energy(cut.s, ci) < 1e-5) { hops.push({ t: ci / R, off: null, c: 0 }); continue; }
  let best = -1, bd = 0; const cd = Math.floor(ci / D);
  for (let rd = 0; rd + WD < rawD.length; rd++) { const c = nccD(cd, rd); if (c > best) { best = c; bd = rd; } }
  best = -1; let bi = bd * D;
  for (let ri = Math.max(0, bd * D - 12); ri <= bd * D + 12; ri++) { const c = ncc(cut.s, ci, raw.s, ri); if (c > best) { best = c; bi = ri; } }
  hops.push({ t: ci / R, off: (bi - ci) / R, c: best });
}

// Group confident hops into runs of the same offset (±15 ms).
const good = hops.filter(h => h.off !== null && h.c > 0.6);
const runs = [];
for (const h of good) {
  const r = runs[runs.length - 1];
  if (r && Math.abs(h.off - r.off) < 0.015) { r.hops.push(h); r.t1 = h.t; r.off = median(r.hops.map(x => x.off)); }
  else runs.push({ off: h.off, t0: h.t, t1: h.t, hops: [h] });
}
function median(a) { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }
const solid = runs.filter(r => r.hops.length >= 4);

// Each run covers clean time [t0, t1+W]; boundaries between runs sit where the
// offset jumps. Find each boundary sample-exactly: the switch point b that
// minimises squared error of clean vs raw(offset A) before b and raw(offset B)
// after b, searched over the window between the two runs (±0.4 s).
const cutDur = cut.s.length / R;
function boundary(A, B) {
  const lo = Math.max(0, Math.round((A.t1 - 0.1) * R)), hi = Math.min(cut.s.length - 1, Math.round((B.t0 + W / R + 0.1) * R));
  const oa = Math.round(A.off * R), ob = Math.round(B.off * R);
  const ea = [0], eb = [0];
  for (let i = lo; i < hi; i++) { ea.push(ea[ea.length - 1] + (cut.s[i] - (raw.s[i + oa] ?? 0)) ** 2); eb.push(eb[eb.length - 1] + (cut.s[i] - (raw.s[i + ob] ?? 0)) ** 2); }
  let best = Infinity, bi = lo; const n = hi - lo;
  for (let k = 0; k <= n; k++) { const e = ea[k] + (eb[n] - eb[k]); if (e < best) { best = e; bi = lo + k; } }
  return bi / R;
}
const bounds = solid.slice(1).map((r, i) => boundary(solid[i], r));
const spans = solid.map((r, i) => {
  const a = i === 0 ? 0 : bounds[i - 1];
  const b = i === solid.length - 1 ? cutDur : bounds[i];
  return { cleanIn: +a.toFixed(3), cleanOut: +b.toFixed(3), srcIn: +(a + r.off).toFixed(3), srcOut: +(b + r.off).toFixed(3), offset: +r.off.toFixed(3), hops: r.hops.length, meanCorr: +(r.hops.reduce((s, h) => s + h.c, 0) / r.hops.length).toFixed(3) };
});
const rawDur = raw.s.length / R;
const cuts = [{ srcIn: 0, srcOut: spans[0].srcIn, len: spans[0].srcIn, atClean: 0, edge: 'head' }];
for (let i = 1; i < spans.length; i++) cuts.push({ srcIn: spans[i - 1].srcOut, srcOut: spans[i].srcIn, len: +(spans[i].srcIn - spans[i - 1].srcOut).toFixed(3), atClean: spans[i].cleanIn });
const last = spans[spans.length - 1];
cuts.push({ srcIn: last.srcOut, srcOut: +rawDur.toFixed(3), len: +(rawDur - last.srcOut).toFixed(3), atClean: last.cleanOut, edge: 'tail' });

// Words: the clean transcript, plus the raw words that fall in a cut.
const rawWords = JSON.parse(fs.readFileSync(path.join(real, 'raw.words.json'), 'utf8')).words;
const cutWords = JSON.parse(fs.readFileSync(path.join(real, 'cut.words.json'), 'utf8')).words;
// Match the clean transcript to the raw one (same word, nearest in time once
// the clean time is mapped back to raw through its span). Whisper's word edges
// drift by up to ~0.3 s, so we match words, not timestamps. Raw words with no
// match are the ones the user's cut removed.
const norm = w => w.toLowerCase().replace(/[^a-z']/g, '');
const toRaw = t => { const sp = spans.find(s => t >= s.cleanIn && t < s.cleanOut) ?? spans[spans.length - 1]; return t + sp.offset; };
const n = rawWords.length, m = cutWords.length;
const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
const score = (i, j) => norm(rawWords[i].w) !== norm(cutWords[j].w) ? -Infinity : 1 - Math.min(0.9, 0.1 * Math.abs((rawWords[i].s + rawWords[i].e) / 2 - toRaw((cutWords[j].s + cutWords[j].e) / 2)));
for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1], dp[i + 1][j + 1] + score(i, j));
const kept = new Set(), cleanToRaw = [];
for (let i = 0, j = 0; i < n && j < m;) {
  if (dp[i][j] === dp[i + 1][j + 1] + score(i, j)) { kept.add(i); cleanToRaw[j] = i; i++; j++; }
  else if (dp[i][j] === dp[i + 1][j]) i++; else j++;
}
if (kept.size !== m) console.warn(`only ${kept.size}/${m} clean words matched`);
const raw2 = rawWords.map((w, i) => ({ ...w, kept: kept.has(i) }));
cutWords.forEach((w, j) => { w.raw = cleanToRaw[j]; });

const out = { file: 'footage/raw – cut.mp4', source: 'footage/raw.mov', cleanDuration: +cutDur.toFixed(3), spans, cuts };
fs.writeFileSync(path.join(here, 'data/clean-cut.json'), JSON.stringify(out, null, 2) + '\n');
fs.writeFileSync(path.join(here, 'data/clean-words.json'), JSON.stringify({ clean: cutWords, raw: raw2 }, null, 2) + '\n');
console.log(JSON.stringify(spans, null, 1));
console.log('cuts', cuts);
console.log('raw words kept:', raw2.filter(w => w.kept).map(w => w.w).join(' '));
console.log('raw words cut :', raw2.filter(w => !w.kept).map(w => `${w.w}@${w.s}`).join(' '));
console.log('weak hops:', hops.filter(h => h.off !== null && h.c <= 0.6).map(h => h.t.toFixed(2) + ':' + h.c.toFixed(2)).join(' '));
