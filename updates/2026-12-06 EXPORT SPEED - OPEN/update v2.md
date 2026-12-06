# Export speed — update v2

Feature: **[H] Boost Export Speed** (f-h-boost-export-speed).
Goal: export a long Magic Cut edit about 2× faster (MP4) and 3.5× faster (ProRes) than today (19.5 / 37.8 min per
hour of video), with picture quality nobody can tell apart and cuts still frame-exact.

v1 (this folder) measured the baseline and ran the spike; this v2 is the build. Why each setting: `wiki.md`.

## Phases

1. **Baseline + spike** — DONE (v1). `npm run bench:export`, `spike.mjs`, numbers in v1 and `wiki.md`.

2. **MP4: x264 `slow` → `veryfast`, CRF 14 kept** — NEXT.
   - Change: `Format::pictures` in `src-tauri/src/export/plan.rs`.
   - Tests: the plan test pins the MP4 settings (`-preset veryfast -crf 14 -profile:v high`); the engine test
     `the_export_keeps_exactly_the_kept_frames_…` still checks every output frame is the right source frame, the
     sound the same length, no click at a join.

3. **ProRes: hardware encoder with a CPU fallback** — TODO.
   - Change: each format lists its picture settings best first (ProRes: `prores_videotoolbox -profile:v hq`, then
     today's `prores_ks`). The export probes once per run with a 2-frame encode in the export's pixel format and uses
     the first that works; the last is the CPU encoder and is never probed. One export never mixes two encoders (the
     join copies the picture). The choice is logged with the export's trace.
   - Reuse: the preview's probe (`preview::plan::probe_args`, now taking the settings) and a shared
     `preview::encodes` check.
   - Tests: the plan test pins the order and settings; `the_first_picture_that_works_here_is_used…` checks this
     Mac picks the hardware ProRes, a broken ffmpeg falls back to the CPU encoder, and an unknown encoder in the
     list is skipped; the ProRes engine test now checks frame-exactness too (every output frame = the right source
     frame), plus `prores (HQ)` and PCM 24-bit in the file.

4. **Verify on real footage and re-bench** — TODO.
   - A real recording cut with the new and old settings, compared with VMAF (same tool and pairing as the spike).
   - `npm run bench:export` again, compared with the v1 baseline.
   - Tests: the full `npm test` suite.

5. **Optional: VideoToolbox H.264 as a "busy Mac" path** — not planned (slower than x264 veryfast on an idle M3).

6. **Parked: smart cut** — see `wiki.md`.

## Results

See "Status" below; filled in as phase 4 runs.

## Decisions

- One probe per export, not cached: it costs well under a second against minutes of export, and stays right if the
  ffmpeg or the Mac changes.
- MP4 keeps x264 (no hardware path): x264 veryfast beat VideoToolbox H.264 on the M3 at the same quality.
- Workers stay at 4 (more did not help in the spike).

## Status

- Roadmap written; phase 2 next.
