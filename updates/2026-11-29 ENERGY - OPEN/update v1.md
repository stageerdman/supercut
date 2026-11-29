# Energy: why Magic Cut heats the Mac

**Goal:** find where the energy goes with a 1-hour video (user saw Activity Monitor energy impact ~6000 vs ~300
for a heavy browser), with hard numbers per phase, and hand the top energy users to Elon for the report.

**Machine:** Apple M3, 8 cores, 16 GB, macOS 26.6.1, on battery.

## Phases
1. Read the code for every place work runs (done; findings below).
2. Make a silent 1 h test video (TTS speech looped, never played aloud).
3. Measure each phase with the app's own commands and the bundled ffmpeg (`/Applications/Magic Cut.app/Contents/MacOS/ffmpeg`):
   CPU seconds, wall time, `top` POWER (= Activity Monitor energy impact), GPU use from `ioreg`.
4. Write the ranked list in `findings.md`.

## Status
- Phase 1 done. Phase 2 next.

## Code findings so far (to be measured)
- **Preview render on every edit** (`src-tauri/src/preview/plan.rs` `clip_args`, `src/ui/preview.js`): 400 ms after
  any edit, and as soon as a project opens, every kept span not yet cached is re-encoded with **software** libx264
  (`veryfast`, 720p30) after **software** decode of the source (no `-hwaccel videotoolbox`), up to 8 ffmpegs at once.
  With no cuts the one span is the whole video. User's own log (`magic-cut.log`): a 198 s clip took **27.8 s and
  51.3 s** per preview render (1 span); a 1 h video is ~18× that, every time a new span appears.
- **Three `<video>` elements** on the full-resolution source (`src/ui/player.js`): shown, twin (plays hidden ahead of
  cuts), preview. The twin decodes the source a second time while playing near cuts.
- Playback loops: `requestVideoFrameCallback` + `requestAnimationFrame` glide only while playing (they stop on pause).
- Waveform (`audio.rs` `decode_at`) and transcription decode the whole audio through ffmpeg once each.
