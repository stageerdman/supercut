# Export speed — update v1

Feature: **[H] Boost Export Speed** (f-h-boost-export-speed).
Goal: make export of a long Magic Cut edit clearly faster than today (~20 min per hour of video) without a quality
drop anyone can see, and prove it with numbers measured the same way before and after.

## Phases

1. **Baseline benchmark** — DONE. `npm run bench:export` (src-tauri/src/export/bench.rs) builds a fake recording
   calibrated to a real call recording (same size, same speed through the engine: 93 fps), cuts it like a real edit
   (~10 spans a minute), and times the real engine 3× per format.
2. **Research spike** — DONE. `spike.mjs` (this folder) rebuilds the engine's segment → join pipeline in node with
   swappable settings and times 19 variants on the same 2-minute edit, checking each output's picture against a
   lossless render (PSNR + VMAF), frame count and decode errors. Results: `.bench/spike.jsonl`, summary in the report
   and `wiki.md`.
3. **Build: faster encoder settings** — NEXT (separate checklist item). In `src-tauri/src/export/plan.rs`
   (`Format::picture`): MP4 x264 `-preset slow` → `-preset veryfast` (CRF 14 kept); ProRes `prores_ks` →
   `prores_videotoolbox -profile:v hq`, falling back to `prores_ks` if the hardware encoder fails to open (base M1
   has no ProRes engine). Check the picture on a real recording, re-run `npm run bench:export`, compare with the
   baseline below. Expected: MP4 ~20 → ~9 min per hour (×2.2), ProRes ~38 → ~11 min per hour (×3.5).
4. **Optional: VideoToolbox H.264 as a "busy Mac" path** — only if users export while doing heavy work; on an idle
   M3 it is slower than x264 veryfast.
5. **Parked: smart cut for MP4** — prototype misplaced frames; big risks (see `wiki.md`). Revisit only if phase 3
   is not enough.

## Baseline (phase 1)

M3, 8 cores, 16 GB. 10 minutes kept, 98 spans, 18 003 frames. 3 runs each.

| Format | Runs (s) | Mean | Per hour of video | Size |
|---|---|---|---|---|
| MP4 (x264 slow, CRF 14, 4 workers) | 144.3 / 234.0 / 206.8 | 195.0 s | **19.5 min** | 199 MB (2.65 Mb/s) |
| ProRes 422 HQ (prores_ks, 4 workers) | 384.9 / 378.4 / 369.5 | 377.6 s | **37.8 min** | 5 772 MB |

Matches the user's report (1 hour ≈ 20 min for MP4). The real recording "2026-12-05 14-25-34.mov" runs at the same
93 fps through the engine, so the fake source is a fair stand-in. The MP4 spread (144–234 s) comes from other
sessions sharing the Mac; compare means, and rerun when the Mac is idle for final numbers.

## Spike results (phase 2)

See `wiki.md` → "Measured" for the table.

## Decisions

- Recommendation: phase 3 first: two settings changes in one function, same pipeline, same quality, ~2.2× (MP4)
  and ~3.3× (ProRes) faster. Hardware H.264 lost to x264 veryfast on the M3; hardware decode and more workers don't
  help; smart cut is parked for its risks.

## Status

- Phases 1–2 done (this item). Phase 3 is the next checklist item.
