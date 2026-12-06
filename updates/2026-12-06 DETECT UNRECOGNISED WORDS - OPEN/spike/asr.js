// The app's hearing pipeline, rebuilt in Node so the spike can see inside Parakeet:
// ffmpeg decode → Silero VAD runs (speech.rs) → ≤ 30 s pieces (pieces.rs) → Parakeet TDT greedy decode, keeping
// per-frame P(blank) and per-token confidence, which the app's parakeet-rs throws away.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ort = require('onnxruntime-node');
const ffmpeg = require('ffmpeg-static');

const RATE = 16000;
const REPO = path.resolve(__dirname, '../../..');
const MODEL = process.env.PARAKEET_DIR || '/Users/stage/Library/Application Support/xyz.supercut.editor/models/parakeet-tdt-0.6b-v3-int8';
const FRAME = 0.08; // s per encoder frame (10 ms features × 8 subsampling)

/** Any audio/video file → 16 kHz mono f32 samples. Optional ffmpeg -af filter. */
function decode(file, { from, to, af } = {}) {
  const args = ['-v', 'error'];
  if (from != null) args.push('-ss', String(from));
  if (to != null) args.push('-to', String(to));
  args.push('-i', file, '-vn', '-ac', '1', '-ar', String(RATE));
  if (af) args.push('-af', af);
  args.push('-f', 'f32le', '-');
  const r = spawnSync(ffmpeg, args, { maxBuffer: 2 ** 31 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

/** f32 samples → ffmpeg filter → f32 samples (for simulated mumbles). */
function filter(samples, af) {
  const r = spawnSync(ffmpeg, ['-v', 'error', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-af', af, '-f', 'f32le', '-'],
    { input: Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength), maxBuffer: 2 ** 31 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
  const b = r.stdout;
  const out = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  return out.length >= samples.length ? out.subarray(0, samples.length) : Float32Array.from({ length: samples.length }, (_, i) => out[i] || 0);
}

// ---- Silero VAD, as vad.rs + speech.rs ----
const WINDOW = 512, CONTEXT = 64, START = 0.5, END = 0.35, BRIDGE = 0.15;
let vadSession;
async function vadProbs(samples) {
  vadSession ||= await ort.InferenceSession.create(path.join(REPO, 'src-tauri/models/silero_vad.onnx'));
  let state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]);
  const sr = new ort.Tensor('int64', BigInt64Array.from([BigInt(RATE)]), []);
  const probs = [];
  for (let at = 0; at < samples.length; at += WINDOW) {
    const buf = new Float32Array(CONTEXT + WINDOW);
    const from = Math.max(0, at - CONTEXT);
    buf.set(samples.subarray(from, at), CONTEXT - (at - from));
    buf.set(samples.subarray(at, Math.min(samples.length, at + WINDOW)), CONTEXT);
    const out = await vadSession.run({ input: new ort.Tensor('float32', buf, [1, CONTEXT + WINDOW]), state, sr });
    probs.push(out.output.data[0]);
    state = out.stateN;
  }
  return probs;
}
function runs(probs, hop, length, start = START, end = END) {
  const out = [];
  let talking = false, s = 0;
  [...probs, 0].forEach((p, i) => {
    const now = talking ? p >= end : p >= start;
    if (!talking && now) s = i;
    if (talking && !now) {
      const run = { s: s * hop, e: Math.min(i * hop, length) };
      const last = out.at(-1);
      if (last && run.s - last.e < BRIDGE) last.e = run.e; else out.push(run);
    }
    talking = now;
  });
  return out;
}
async function speech(samples) {
  const probs = await vadProbs(samples);
  return { probs, hop: WINDOW / RATE, runs: runs(probs, WINDOW / RATE, samples.length / RATE) };
}

// ---- pieces.rs ----
const MAX_S = 30, PAD_S = 0.25, OVERLAP_S = 5;
function plan(speechRuns, n) {
  const length = n / RATE;
  const groups = [];
  for (const r of speechRuns) {
    const g = groups.at(-1);
    if (g && r.e - g.s <= MAX_S) g.e = r.e; else groups.push({ ...r });
  }
  const pieces = [];
  groups.forEach((g, k) => {
    const before = k === 0 ? 0 : (groups[k - 1].e + g.s) / 2;
    const after = k + 1 < groups.length ? (g.e + groups[k + 1].s) / 2 : length;
    let s = Math.max(g.s - PAD_S, before);
    const end = Math.min(g.e + PAD_S, after);
    let first = true;
    for (;;) {
      const e = Math.min(s + MAX_S, end);
      const last = e >= end;
      pieces.push({ s, e, lo: first ? -Infinity : s + OVERLAP_S / 2, hi: last ? Infinity : e - OVERLAP_S / 2 });
      if (last) break;
      first = false;
      s = e - OVERLAP_S;
    }
  });
  return pieces;
}

// ---- Parakeet TDT ----
let pre, enc, dec, vocab, BLANK;
async function load() {
  if (enc) return;
  pre = await ort.InferenceSession.create(path.join(__dirname, 'models/nemo128.onnx'));
  enc = await ort.InferenceSession.create(path.join(MODEL, 'encoder-model.int8.onnx'), { intraOpNumThreads: 8 });
  dec = await ort.InferenceSession.create(path.join(MODEL, 'decoder_joint-model.int8.onnx'));
  vocab = [];
  for (const line of fs.readFileSync(path.join(MODEL, 'vocab.txt'), 'utf8').split('\n')) {
    const m = line.match(/^(.*) (\d+)$/);
    if (m) vocab[+m[2]] = m[1];
  }
  BLANK = vocab.length - 1; // <blk> is last
}

function softmax(x, a, b) {
  let m = -Infinity;
  for (let i = a; i < b; i++) m = Math.max(m, x[i]);
  let sum = 0;
  for (let i = a; i < b; i++) sum += Math.exp(x[i] - m);
  return (i) => Math.exp(x[i] - m) / sum;
}

/**
 * Hears samples (one piece). Returns tokens [{id, text, s, e, p}] (s/e seconds from the piece start; p = the
 * token's probability among the vocabulary) and frames [{t, pBlank, emitted}] for every encoder frame: P(blank)
 * under the decoder state at that time (frames TDT jumps over are scored too).
 */
async function hear(samples) {
  await load();
  const f = await pre.run({
    waveforms: new ort.Tensor('float32', samples, [1, samples.length]),
    waveforms_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(samples.length)]), [1]),
  });
  const e = await enc.run({ audio_signal: f.features, length: f.features_lens });
  const out = e[enc.outputNames[0]];
  const T = Number(e[enc.outputNames[1]].data[0]);
  const D = out.dims[1], TT = out.dims[2];
  const frameAt = (t) => {
    const v = new Float32Array(D);
    for (let d = 0; d < D; d++) v[d] = out.data[d * TT + t];
    return new ort.Tensor('float32', v, [1, D, 1]);
  };
  let s1 = new ort.Tensor('float32', new Float32Array(2 * 640), [2, 1, 640]);
  let s2 = new ort.Tensor('float32', new Float32Array(2 * 640), [2, 1, 640]);
  let prev = BLANK;
  const one = new ort.Tensor('int32', Int32Array.from([1]), [1]);
  const step = async (t) => {
    const r = await dec.run({
      encoder_outputs: frameAt(t), targets: new ort.Tensor('int32', Int32Array.from([prev]), [1, 1]),
      target_length: one, input_states_1: s1, input_states_2: s2,
    });
    const x = r.outputs.data;
    const V = BLANK + 1;
    let tok = 0, dur = 0;
    for (let i = 1; i < V; i++) if (x[i] > x[tok]) tok = i;
    for (let i = 1; i < x.length - V; i++) if (x[V + i] > x[V + dur]) dur = i;
    const p = softmax(x, 0, V);
    return { tok, dur, p: p(tok), pBlank: p(BLANK), r };
  };
  const tokens = [], frames = Array.from({ length: T }, (_, t) => ({ t, pBlank: null, emitted: 0 }));
  let t = 0, emitted = 0;
  while (t < T) {
    const o = await step(t);
    if (frames[t].pBlank == null) frames[t].pBlank = o.pBlank;
    if (o.tok !== BLANK) {
      s1 = o.r.output_states_1; s2 = o.r.output_states_2; prev = o.tok;
      tokens.push({ id: o.tok, text: vocab[o.tok], s: t * FRAME, e: (t + Math.max(1, o.dur)) * FRAME, p: o.p, pBlankAtEmit: o.pBlank });
      frames[t].emitted++;
      emitted++;
    }
    if (o.dur > 0) {
      for (let k = t + 1; k < Math.min(T, t + o.dur); k++) frames[k].pBlank = (await step(k)).pBlank; // skipped frames, scored
      t += o.dur; emitted = 0;
    } else if (o.tok === BLANK || emitted >= 10) { t++; emitted = 0; }
  }
  return { tokens, frames };
}

/** words.rs: ▁ starts a word. Keeps min token probability per word. */
function words(tokens) {
  const out = [];
  for (const k of tokens) {
    const starts = /^[ ▁]/.test(k.text) || !out.length;
    const text = k.text.replace(/^[ ▁]+/, '');
    if (!starts) { const w = out.at(-1); w.w += text; w.e = k.e; w.p = Math.min(w.p, k.p); w.n++; }
    else if (text) out.push({ w: text, s: k.s, e: k.e, p: k.p, n: 1 });
  }
  return out;
}

/**
 * The whole app pipeline on one recording's samples: speech runs, pieces, words (absolute seconds) and every
 * piece's frames (absolute seconds).
 */
async function transcribe(samples, { log } = {}) {
  const sp = await speech(samples);
  const pieces = plan(sp.runs, samples.length);
  const all = [], frames = [];
  for (const [i, pc] of pieces.entries()) {
    const a = Math.round(pc.s * RATE), b = Math.round(pc.e * RATE);
    const h = await hear(samples.subarray(a, b));
    for (const w of words(h.tokens)) {
      const s = w.s + pc.s;
      if (s >= pc.lo && s < pc.hi) all.push({ ...w, s, e: w.e + pc.s });
    }
    for (const fr of h.frames) {
      const t = pc.s + fr.t * FRAME;
      if (t >= pc.lo && t < pc.hi) frames.push({ t, pBlank: fr.pBlank, emitted: fr.emitted });
    }
    if (log) log(`piece ${i + 1}/${pieces.length} ${pc.s.toFixed(1)}–${pc.e.toFixed(1)} s`);
  }
  return { speech: sp.runs, vad: { probs: sp.probs, hop: sp.hop }, pieces, words: all, frames };
}

module.exports = { RATE, FRAME, decode, filter, speech, runs, plan, hear, words, transcribe, load };
