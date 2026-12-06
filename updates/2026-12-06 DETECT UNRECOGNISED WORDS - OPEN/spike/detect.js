// The candidate detectors, pure: given a transcription result (asr.transcribe) they return spots [{s, e, ...}].
// A  vadGaps:   speech runs minus word time, pieces ≥ MIN (src/ui/unheard.js today).
// C  blankDips: frames where Parakeet's own P(blank) is low yet no token covers them, joined into runs ≥ MIN.
// D  weakWords: words whose weakest token probability is under a threshold.
// B (re-hear) needs the model: see rehear() in analyze.js.
const MIN = 0.3;

function vadGaps(speech, words, min = MIN) {
  const list = [];
  for (const run of speech) {
    let at = run.s;
    for (const w of words) {
      if (w.e <= at || w.s >= run.e) continue;
      if (w.s - at >= min - 1e-9) list.push({ s: at, e: w.s });
      at = Math.max(at, w.e);
    }
    if (run.e - at >= min - 1e-9) list.push({ s: at, e: run.e });
  }
  return list;
}

function blankDips(frames, words, { below = 0.5, min = MIN, frame = 0.08 } = {}) {
  const covered = (t) => words.some((w) => t >= w.s && t < w.e);
  const out = [];
  let cur = null;
  for (const f of frames) {
    const hit = f.pBlank != null && f.pBlank < below && !f.emitted && !covered(f.t);
    if (hit) {
      if (cur && f.t - cur.e <= frame + 1e-6) { cur.e = f.t + frame; cur.min = Math.min(cur.min, f.pBlank); }
      else { if (cur) out.push(cur); cur = { s: f.t, e: f.t + frame, min: f.pBlank }; }
    }
  }
  if (cur) out.push(cur);
  return out.filter((d) => d.e - d.s >= min - 1e-9);
}

function weakWords(words, below = 0.5) {
  return words.filter((w) => w.p < below).map((w) => ({ s: w.s, e: w.e, w: w.w, p: w.p }));
}

/** Mean and max VAD probability over [s, e). */
function vadIn(vad, s, e) {
  const a = Math.floor(s / vad.hop), b = Math.max(a + 1, Math.ceil(e / vad.hop));
  let sum = 0, max = 0;
  for (let i = a; i < b; i++) { sum += vad.probs[i] || 0; max = Math.max(max, vad.probs[i] || 0); }
  return { mean: sum / (b - a), max };
}

const overlaps = (a, b) => a.s < b.e && b.s < a.e;

module.exports = { MIN, vadGaps, blankDips, weakWords, vadIn, overlaps };
