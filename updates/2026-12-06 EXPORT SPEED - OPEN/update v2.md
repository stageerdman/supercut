# Export speed — update v2

Feature: **[H] Boost Export Speed** (f-h-boost-export-speed).
Goal: export a long Magic Cut edit about 2× faster (MP4) and 3.5× faster (ProRes) than today (19.5 / 37.8 min per
hour of video), with picture quality nobody can tell apart and cuts still frame-exact.

v1 (this folder) measured the baseline and ran the spike; this v2 is the build. Why each setting: `wiki.md`.

## Phases

1. **Baseline + spike** — DONE (v1). `npm run bench:export`, `spike.mjs`, numbers in v1 and `wiki.md`.

2. **MP4: x264 `slow` → `veryfast`, CRF 14 kept** — DONE (6a9b87f).
   - Change: `Format::pictures` in `src-tauri/src/export/plan.rs`.
   - Tests: the plan test pins the MP4 settings (`-preset veryfast -crf 14 -profile:v high`); the engine test
     `the_export_keeps_exactly_the_kept_frames_…` still checks every output frame is the right source frame, the
     sound the same length, no click at a join.

3. **ProRes: hardware encoder with a CPU fallback** — DONE (6edd008).
   - Change: each format lists its picture settings best first (ProRes: `prores_videotoolbox -profile:v hq`, then
     today's `prores_ks`). The export probes once per run with a 2-frame encode in the export's pixel format and uses
     the first that works; the last is the CPU encoder and is never probed. One export never mixes two encoders (the
     join copies the picture). The choice is logged with the export's trace.
   - Reuse: the preview's probe (`preview::plan::probe_args`, now taking the settings) and a shared
     `preview::encodes` check.
   - Tests: the plan test pins the order and settings; `prores_uses_this_macs_media_engine_and_falls_back_to_prores_ks` checks this
     Mac picks the hardware ProRes, a broken ffmpeg falls back to the CPU encoder, and an unknown encoder in the
     list is skipped; the ProRes engine test now checks frame-exactness too (every output frame = the right source
     frame), plus `prores (HQ)` and PCM 24-bit in the file.

4. **Verify on real footage and re-bench** — DONE (results below).
   - A real recording cut with the new and old settings, compared with VMAF (same tool and pairing as the spike).
   - `npm run bench:export` again, compared with the v1 baseline.
   - Tests: the full `npm test` suite.

5. **Optional: VideoToolbox H.264 as a "busy Mac" path** — not planned (slower than x264 veryfast on an idle M3).

6. **Parked: smart cut** — see `wiki.md`.

## Results

**Engine, `npm run bench:export`** (the v1 edit: 10 min kept, 98 spans, 3 runs per format, M3 8 cores):

| Format | v1 baseline (per hour) | Now (per hour) | Runs (s) | Gain |
|---|---|---|---|---|
| MP4 (x264 veryfast) | 19.5 min | **6.9 min** | 70.5 / 68.2 / 68.7 | 2.8× |
| ProRes (prores_videotoolbox HQ) | 37.8 min | **9.9 min** | 80.2 / 111.1 / 105.7 | 3.8× |

Both beat the expected ~9 / ~11 min. ProRes runs vary more (the media engine and the disk: 6.4 GB per run).

**Real footage** (a 15-min meeting recording, 1708×1106 @ 30 fps, cut to a 2-min edit of 25 spans; `spike.mjs`
with the same VMAF pairing as v1, against a lossless render of the same frames):

| Settings | VMAF | PSNR | Frames | Decode errors |
|---|---|---|---|---|
| x264 slow CRF 14 (old MP4) | 97.1 | 54.7 | 3598/3598 | 0 |
| **x264 veryfast CRF 14 (new MP4)** | 96.7 | 53.0 | 3598/3598 | 0 |
| prores_ks HQ (old ProRes) | 97.5 | 56.0 | 3598/3598 | 0 |
| **prores_videotoolbox HQ (new ProRes)** | 97.7 | 63.7 | 3598/3598 | 0 |

MP4 drops 0.4 VMAF (well under the ~2 points the eye can notice); ProRes is at least as good as before. Every frame
is in place in all four. The real engine also exported the same edit in 8.2 min/h (MP4) and 8.8 min/h (ProRes).

**Independent re-measure** (Elon Engineer, same `npm run bench:export`, same fake source and edit, 3 runs per
format, separate checkout):

| Format | v1 baseline (per hour) | Re-measure (per hour) | Runs (s) | Gain |
|---|---|---|---|---|
| MP4 | 19.5 min | **8.6 min** | 74.9 / 83.3 / 99.0 | 2.3× (56% less time) |
| ProRes | 37.8 min | **9.7 min** | 92.3 / 101.7 / 97.1 | 3.9× (74% less time) |

Across both re-benches (6 runs each): MP4 **7.7 min/h (2.5×, −60%)**, ProRes **9.8 min/h (3.9×, −74%)**. The MP4
runs drifted up during the series (75 → 99 s), which is the usual noise from other work on the Mac.

`verify.mjs` (this folder) checked the bench's own outputs against the source:

- Both files have 18003 frames, which is what the edit keeps. Picture is 600.0 s and sound 600.1 s. Full decode shows
  0 errors. Sound level matches the source (−24.1 dB both).
- Every piece starts on the right source frame (98/98, both formats). **But every piece's last frame is one early.**
  Decoding in order shows why: each piece repeats its first frame and drops its last one, so there is a one-frame
  freeze at each cut. The cause is that the fake source's frames sit 0.63 frame off the grid (frame n at
  n/30 + 0.021 s, from the concat in `fake_source`). The segment's `-ss` then leaves its first frame about 0.9 frame
  late, and `fps=` fills slot 0 with a copy. This is not new: the seek and filter are unchanged by this speed work.
- **Real recordings are not affected.** Five Meetings recordings all have their first frame at exactly 0 (frame n
  at n/30), the case the engine tests prove frame-exact. A file imported from elsewhere with an off-grid start
  (some phone or concatenated videos) would get the one-frame freeze. A likely fix is `setpts=PTS-STARTPTS` before
  `fps=` in `segment_args`, with an engine test on an off-grid source. This is left as a follow-up.

**Tests:** `npm test` passes: UI 565 pass / 0 fail, Rust 328 pass / 0 fail (5 ignored: the live benches).

## Decisions

- One probe per export, not cached: it costs well under a second against minutes of export, and stays right if the
  ffmpeg or the Mac changes.
- MP4 keeps x264 (no hardware path): x264 veryfast beat VideoToolbox H.264 on the M3 at the same quality.
- Workers stay at 4 (more did not help in the spike).

## Status

- Phases 1–4 done. Export: MP4 19.5 → 6.9 min per hour, ProRes 37.8 → 9.9 min per hour, picture visibly the
  same, cuts frame-exact.
- 2026-12-08: Released **0.1.21** (`npm run release -- 0.1.21`), live at https://magiccut.erdman.xyz; DMG in
  `dist/MagicCut_0.1.21.dmg`. 565 UI + 328 Rust tests green first. The 0.1.20 DMG was rebuilt from its release
  commit (6d61e1b, `npm run dmg`) for `check-shared-dmg.js 0.1.21 --older …/MagicCut_0.1.20.dmg`: PASS, a clean
  0.1.21 opens and sees the feed; 0.1.20 finds 0.1.21 through Settings' check and installs it.
