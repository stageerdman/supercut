// Real recordings, no truth: every spot candidate A flags, with the evidence the other candidates give on it.
//   re-hear alone (B): the spot ± PAD heard on its own; words starting inside the spot = recovered.
//   re-hear in context: the spot ± 2 s heard; words starting inside it — a second opinion.
//   C: lowest P(blank) on uncovered frames in the spot; D: weak words in the whole transcript.
// Usage: node analyze.js out/<name>.json [...]   → prints a table per recording, writes out/<name>.spots.json
const fs = require('node:fs');
const asr = require('./asr');
const d = require('./detect');

const PAD = 0.25;

async function heardIn(samples, s, e, pad, from = s, to = e) {
  const a = Math.max(0, Math.round((s - pad) * asr.RATE)), b = Math.min(samples.length, Math.round((e + pad) * asr.RATE));
  const off = a / asr.RATE;
  const h = await asr.hear(samples.subarray(a, b));
  return asr.words(h.tokens).map((w) => ({ ...w, s: w.s + off, e: w.e + off })).filter((w) => w.s >= from - 0.08 && w.s < to);
}

(async () => {
  const total = { spots: 0, secs: 0, alone: 0, ctx: 0, both: 0, neither: 0, cHit: 0 };
  for (const f of process.argv.slice(2)) {
    const r = JSON.parse(fs.readFileSync(f, 'utf8'));
    const samples = asr.decode(r.file);
    const A = d.vadGaps(r.speech, r.words);
    const C = d.blankDips(r.frames, r.words);
    const D = d.weakWords(r.words);
    console.log(`\n# ${r.file.split('/').pop()}  ${r.words.length} words, A ${A.length} spots (${A.reduce((a, x) => a + x.e - x.s, 0).toFixed(1)} s), C ${C.length} dips, D ${D.length} weak words (<0.5)`);
    const spots = [];
    for (const sp of A) {
      const alone = await heardIn(samples, sp.s, sp.e, PAD);
      const ctx = await heardIn(samples, sp.s, sp.e, 2);
      const fr = r.frames.filter((x) => x.t >= sp.s && x.t < sp.e && !x.emitted);
      const minBlank = fr.length ? Math.min(...fr.map((x) => x.pBlank)) : null;
      const v = d.vadIn(r.vad, sp.s, sp.e);
      const cHit = C.some((c) => d.overlaps(c, sp));
      const o = { ...sp, dur: sp.e - sp.s, vad: v.mean, minBlank, cHit, alone: alone.map((w) => w.w), aloneP: alone.map((w) => +w.p.toFixed(2)), ctx: ctx.map((w) => w.w) };
      spots.push(o);
      total.spots++; total.secs += o.dur;
      if (alone.length) total.alone++;
      if (ctx.length) total.ctx++;
      if (alone.length && ctx.length) total.both++;
      if (!alone.length && !ctx.length) total.neither++;
      if (cHit) total.cHit++;
      console.log(`${sp.s.toFixed(2).padStart(8)} ${o.dur.toFixed(2)}s vad ${v.mean.toFixed(2)} minPblank ${minBlank == null ? '  - ' : minBlank.toFixed(2)} C${cHit ? '+' : '-'} | alone: ${o.alone.join(' ') || '∅'} ${o.aloneP.length ? '(' + o.aloneP.join(',') + ')' : ''} | ctx: ${o.ctx.join(' ') || '∅'}`);
    }
    const cOnly = C.filter((c) => !A.some((a) => d.overlaps(a, c)));
    console.log(`C dips outside A: ${cOnly.length}`);
    for (const c of cOnly.slice(0, 15)) {
      const alone = await heardIn(samples, c.s, c.e, PAD);
      console.log(`   C ${c.s.toFixed(2)} ${(c.e - c.s).toFixed(2)}s min ${c.min.toFixed(2)} vad ${d.vadIn(r.vad, c.s, c.e).mean.toFixed(2)} | alone: ${alone.map((w) => w.w).join(' ') || '∅'}`);
    }
    fs.writeFileSync(f.replace(/\.json$/, '.spots.json'), JSON.stringify({ A: spots, C, D }, null, 1));
  }
  console.log('\nTOTAL', JSON.stringify(total));
})();
