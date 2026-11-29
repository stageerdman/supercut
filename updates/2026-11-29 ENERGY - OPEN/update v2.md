# Energy v2: build Q1, the preview render on the Mac's video hardware

**Goal:** the preview render (`src-tauri/src/preview`) decodes the source with VideoToolbox (`-hwaccel videotoolbox`)
and encodes each clip with `h264_videotoolbox`, instead of software HEVC decode + libx264. Report Q1 promised
−72 to −77 % of that job's CPU. Playback, the playhead and cut skipping must work exactly as before.

v1 (measuring, findings, report) is done: `update v1.md`, `findings.md`, `report.md`.

## Phases
1. **Plan (this file).**
2. **Encoder choice, pure** (`preview/plan.rs`): an `Encoder` (Hardware / Software). `clip_args` takes it: Hardware
   puts `-hwaccel videotoolbox` before `-i` and encodes `h264_videotoolbox` at a fixed bitrate with the same
   keyframe every 30 frames; Software stays exactly today's args. The clip's cache name carries the encoder, so a
   preview never joins clips of two encoders (`-c:v copy` needs one stream shape).
   *Tests:* args per encoder; the clip name changes with the encoder.
3. **Pick it once per run** (`preview/mod.rs`): a tiny probe encode with `h264_videotoolbox` the first time a
   preview renders; hardware if it works, else software (logged either way). Nothing else changes: same workers,
   same cache, same join.
   *Tests:* a fake ffmpeg that fails → Software; the real ffmpeg on this Mac → Hardware; the existing render test
   (picture and sound the same length as the map, to the frame) runs on the hardware path.
4. **Quality and frame exactness check** on the 1 h 4K test video: frame count per clip, SSIM against the libx264
   clip, and the joined preview's video/sound lengths.
5. **Measure before/after** with the same harness (`measure/ffmpeg-phases.js`, `measure/parallel.js`), but with the
   app's real args (the new code's args, not a copy).
6. **Ship:** `npm test`, install the new build (`npm run install-app`), note the saving in `findings.md`.

## Decisions
- Hardware encode at a fixed 3 Mb/s for the ≤720p preview (the bitrate measured in v1). It is a review copy, never
  exported; export keeps libx264.
- Software stays as the fallback (a Mac or ffmpeg without VideoToolbox), chosen once, not per clip: per-clip
  fallback could mix encoders in one join.
- No retry in software when one hardware clip fails after the probe passed: the error reaches the player, which
  already plays from the source when there is no preview.

## Status
- Phases 1–3 done: `plan.rs` `Encoder` + args + cache names; `mod.rs` `pick_encoder` / `encoder` (probe once,
  logged); render tests pass on the hardware path.
- Phases 4–5 done (`measure/q1.js`, `measure/results-q1.json`): 9000/9000 frames, SSIM 0.995; −76 % CPU for one
  300 s clip, −67 % CPU and 55 % faster for 8 at once. Details in `findings.md` "Q1 shipped: measured".
- Phase 6: `npm test`, `npm run install-app`.
