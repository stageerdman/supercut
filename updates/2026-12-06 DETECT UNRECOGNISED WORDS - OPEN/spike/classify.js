// Labels every real-audio A spot (from analyze.js) by what re-hearing found, then precision bounds per filter.
//   confirmed  alone and in-context re-hear share a word that the transcript doesn't have within ±1 s
//   new-ctx    only context re-hear finds a word the transcript lacks nearby (plausible miss)
//   dup        everything re-heard is a neighbour word already in the transcript (timing slop → FP)
//   alone-only only the spot heard alone gives words (short clips → often English hallucination)
//   nothing    no words either way (breath, noise, or unrecoverable mumble)
// Usage: node classify.js out/<name>.json [...]
const fs = require('node:fs');
const d = require('./detect');

const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const LABELS = ['confirmed', 'new-ctx', 'dup', 'alone-only', 'nothing'];

function label(sp, words) {
  const near = new Set(words.filter((w) => w.e > sp.s - 1 && w.s < sp.e + 1).map((w) => norm(w.w)));
  const alone = sp.alone.map(norm).filter(Boolean), ctx = sp.ctx.map(norm).filter(Boolean);
  const ctxNew = ctx.filter((w) => !near.has(w));
  if (ctxNew.some((w) => alone.includes(w))) return 'confirmed';
  if (ctxNew.length) return 'new-ctx';
  if (ctx.length) return 'dup';
  if (alone.length) return 'alone-only';
  return 'nothing';
}

const all = [];
for (const f of process.argv.slice(2)) {
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  const { A } = JSON.parse(fs.readFileSync(f.replace(/\.json$/, '.spots.json'), 'utf8'));
  for (const sp of A) all.push({ rec: r.file.split('/').pop(), ...sp, label: label(sp, r.words) });
}

function table(name, keep) {
  const xs = all.filter(keep);
  const c = Object.fromEntries(LABELS.map((l) => [l, xs.filter((x) => x.label === l).length]));
  const secs = xs.reduce((a, x) => a + x.dur, 0);
  // Lower bound: only confirmed are real. Upper bound: everything except dup is real.
  const lo = xs.length ? c.confirmed / xs.length : 0, hi = xs.length ? (xs.length - c.dup) / xs.length : 0;
  console.log(`${name.padEnd(28)} n=${String(xs.length).padStart(3)} ${secs.toFixed(0).padStart(4)} s | ${LABELS.map((l) => `${l} ${c[l]}`).join(', ')} | precision ${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}%`);
}

console.log('By recording:');
for (const rec of [...new Set(all.map((x) => x.rec))]) table(rec, (x) => x.rec === rec);
console.log('\nBy filter (all recordings):');
for (const min of [0.3, 0.5, 0.8, 1.2]) for (const vad of [0, 0.6, 0.8]) table(`dur≥${min} vadMean≥${vad}`, (x) => x.dur >= min && x.vad >= vad);
fs.writeFileSync('out/classified.json', JSON.stringify(all, null, 1));
