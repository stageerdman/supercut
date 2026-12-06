// Ground truth by simulation: real words the transcript got clearly (p ≥ 0.9) are "mumbled" in the audio
// (quieter + muffled), the whole app pipeline runs again, and the words Parakeet now drops are known misses at
// known times. Then each detector's recall on them, and what it flags that isn't one of them.
// Usage: node sim.js out/<name>.json <level> [max seconds]
//   level: soft (−12 dB, lowpass 1500 Hz) | mid (−20 dB, 800 Hz) | hard (−28 dB, 500 Hz)
const fs = require('node:fs');
const asr = require('./asr');
const d = require('./detect');

const LEVELS = { soft: [-12, 1500], mid: [-20, 800], hard: [-28, 500] };
const EVERY = 6; // s between targets
const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

async function heardIn(samples, s, e, pad) {
  const a = Math.max(0, Math.round((s - pad) * asr.RATE)), b = Math.min(samples.length, Math.round((e + pad) * asr.RATE));
  const h = await asr.hear(samples.subarray(a, b));
  return asr.words(h.tokens).map((w) => ({ ...w, s: w.s + a / asr.RATE, e: w.e + a / asr.RATE })).filter((w) => w.s >= s - 0.08 && w.s < e);
}

(async () => {
  const [file, level, maxS] = process.argv.slice(2);
  const [db, hz] = LEVELS[level];
  const base = JSON.parse(fs.readFileSync(file, 'utf8'));
  let samples = asr.decode(base.file);
  if (maxS) samples = samples.subarray(0, Math.round(+maxS * asr.RATE));
  const end = samples.length / asr.RATE;

  // Targets: clear words (p ≥ 0.9, ≥ 3 letters), one per EVERY s, not touching the previous target.
  const targets = [];
  base.words.forEach((w, i) => {
    if (w.e > end - 1 || w.p < 0.9 || norm(w.w).length < 3) return;
    if (targets.length && w.s - targets.at(-1).s < EVERY) return;
    const next = base.words[i + 1];
    targets.push({ w: w.w, s: w.s, e: Math.min(w.e, next ? next.s : w.e) });
  });

  // Mumble each target: filtered copy, cross-faded in with 20 ms ramps.
  const muffled = asr.filter(samples, `lowpass=f=${hz},lowpass=f=${hz},volume=${db}dB`);
  const out = Float32Array.from(samples);
  const R = Math.round(0.02 * asr.RATE);
  for (const t of targets) {
    const a = Math.round(t.s * asr.RATE), b = Math.round(t.e * asr.RATE);
    for (let i = a - R; i < b + R; i++) {
      if (i < 0 || i >= out.length) continue;
      const m = i < a ? (i - (a - R)) / R : i >= b ? (b + R - i) / R : 1;
      out[i] = (1 - m) * samples[i] + m * muffled[i];
    }
  }

  const r = await asr.transcribe(out);
  const A = d.vadGaps(r.speech, r.words);
  const D = d.weakWords(r.words);
  const C = d.blankDips(r.frames, r.words);
  // Spots the unaltered audio also has are about the real recording (see analyze.js), not this test.
  const baseA = d.vadGaps(base.speech.filter((x) => x.s < end), base.words.filter((w) => w.s < end));

  const rows = [];
  for (const t of targets) {
    const inside = r.words.filter((w) => w.s < t.e - 0.04 && w.e > t.s + 0.04);
    const fate = inside.some((w) => norm(w.w) === norm(t.w)) ? 'kept' : inside.length ? 'changed' : 'dropped';
    const span = { s: t.s - 0.1, e: t.e + 0.1 };
    const a = A.find((x) => d.overlaps(x, span));
    let back = [];
    if (fate === 'dropped' && a) back = await heardIn(out, a.s, a.e, 0.25);
    rows.push({
      ...t, fate, vadMax: d.vadIn(r.vad, t.s, t.e).max, A: !!a, aDur: a ? a.e - a.s : null, B: back.length > 0, Bexact: back.some((w) => norm(w.w) === norm(t.w)),
      C: C.some((x) => d.overlaps(x, span)), D: D.some((x) => d.overlaps(x, span)),
    });
  }
  const n = (f) => rows.filter(f).length;
  const dropped = rows.filter((x) => x.fate === 'dropped');
  const changed = rows.filter((x) => x.fate === 'changed');
  const newA = A.filter((x) => !targets.some((t) => d.overlaps(x, { s: t.s - 0.1, e: t.e + 0.1 })) && !baseA.some((b) => d.overlaps(b, x)));
  const res = {
    file: base.file.split('/').pop(), level, seconds: end, targets: rows.length,
    kept: n((x) => x.fate === 'kept'), changed: changed.length, dropped: dropped.length,
    droppedVadHeard: dropped.filter((x) => x.vadMax >= 0.5).length,
    recall: {
      A: dropped.filter((x) => x.A).length, B: dropped.filter((x) => x.B).length, Bexact: dropped.filter((x) => x.Bexact).length,
      C: dropped.filter((x) => x.C).length, D_changed: changed.filter((x) => x.D).length,
    },
    otherNewA: newA.length, aSpots: A.length, baseASpots: baseA.length,
  };
  console.log(JSON.stringify(res));
  fs.writeFileSync(file.replace(/\.json$/, `.sim-${level}.json`), JSON.stringify({ res, rows }, null, 1));
})();
