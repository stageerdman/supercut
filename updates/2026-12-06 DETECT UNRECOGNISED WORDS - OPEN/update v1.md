# Detect unrecognised words — v1 (research)

Goal (from Pixel, feature f-detect-unrecognised-words): find a reliable local way to detect speech the transcript
missed (mumbles Parakeet gives no word for), test candidates on real recordings, measure false positives/negatives,
recommend one, and check how Magic (the AI tools) can see these spots. Lead/research: Elon Engineer.

## What already exists (don't rebuild)
- `src-tauri/src/vad.rs` + `speech.rs`: Silero VAD v5 → `transcript.speech` runs (0.5/0.35, 0.15 s bridge).
- `src-tauri/src/pieces.rs`: Parakeet hears ≤ 30 s pieces cut in silences (fixed most whole-sentence misses).
- `src/ui/unheard.js`: `unheard(speech, words)` = speech runs minus word time, pieces ≥ 0.3 s. Derived, pure,
  **not shown anywhere yet** (MISSED WORDS Phase 2 unbuilt); used only by the write rule (`fix.js`).
- `src/ui/magic.js:89` sends `speech` to Magic per part — check what Magic's prompt/tools do with it.
- Prior findings: `updates/2026-11-22 AUDIO PAUSES - OPEN/wiki.md` (energy fails on real takes, Silero works;
  re-hearing a missed stretch alone recovers the words when it is real speech).

## Phases
1. Spike (`spike/`, Node + onnxruntime-node, outside app code): decode with ffmpeg-static, Silero VAD, Parakeet TDT
   greedy decode in Node (istupakov ONNX: nemo128.onnx preprocessor + encoder + decoder_joint) exposing per-frame
   blank probability and per-token confidence. Model: `~/Library/Application Support/xyz.supercut.editor/models/
   parakeet-tdt-0.6b-v3-int8` (nemo128.onnx must be downloaded into the spike's own models dir).
2. Candidates: A VAD − words (today's unheard.js); B A + re-hear each spot alone; C decoder evidence (frames with low
   P(blank) but no token); D low-confidence words (mumbles transcribed as wrong words).
3. Truth: (a) simulated mumbles — muffle/attenuate known real words, re-transcribe, the ones Parakeet drops are
   ground-truth misses → recall per detector; (b) real recordings unaltered → flagged spots classified by re-hearing
   (words back = confirmed miss) → precision bounds.
4. Report (file_report) + wiki.md.

## Status
- 2026-12-06: Phase 1 starting. Spike folder created.
- 2026-12-06: Phases 1–4 done. Results and recommendation in `wiki.md`; report filed. Recommendation: keep A
  (`unheard.js`) as the detector, add a "strong" level (≥ 0.8 s or confirmed by context re-hear), re-hear with ±2 s
  context instead of alone, and show strong spots to Magic as an `[unheard …]` tag. C rejected, D optional.
  Building that is the next update (not part of this research item).
- 2026-12-06: superseded by `update v2.md` (design, build roadmap, backend contract).
- Spike scripts: `run.js` (transcribe → out/), `analyze.js` + `classify.js` (real audio precision),
  `sim.js` / `simall.js` / `sumsim.js` (mumble simulation recall). `npm install` + nemo128.onnx in `spike/models/`.
