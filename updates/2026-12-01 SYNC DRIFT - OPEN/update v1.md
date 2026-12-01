# Sync drift, v1

## Goal
The transcript words, the waveform and sound, the video frames and the playhead agree **within one frame across
the whole video**: in the source player, in the preview after cuts, in the export, and with swapped audio. Proven by
automated tests on long and variable-frame-rate sources, then shipped through the auto-updater.

Done = `cargo test sync_` passes on: a steady 30 fps source, a source whose sound starts 0.35 s after its picture, a
variable-frame-rate source, and a 20-minute source; each through decode, proxy, preview with cuts, export with cuts
and audio swap. Then a released version with the fix, installed by the auto-updater.

## Background
Elon's report (`report.md`) found the main cause and fixed it in `audio.rs`: the waveform and the words read the
sound as bare samples, so a sound track that starts after the picture (QuickTime / iPhone .MOV edit lists) was
glued to 0:00 and everything came early by that delay. He also fixed a 16.7 ms per-cut rounding in the preview map.

The same "sound as bare samples from its own first packet" pattern still lives in three more places that cut or
move sound. Each one throws away a late track's start delay:
1. **Preview pieces** (`preview/plan.rs` `piece_args`): `aresample=48000` with no start padding, so a piece cut
   from before the sound starts plays its sound early.
2. **Export sound** (`preview/plan.rs` `cut_sound`, used by export): `atrim` + `asetpts=PTS-STARTPTS` on a stream that
   starts late, so a span kept from before the sound starts is early by the gap.
3. **Audio swap remux** (`swap/plan.rs` `sound_filter`): a recording whose own sound starts late lands that much
   later than the offset that was measured on its padded decode.

## Phases
1. **Measure (tests first).** A shared "marks" test source: a white flash and a beep at the same known moments,
   built steady, late-sound, variable-rate and long. A meter reads flash times (from frame timestamps) and beep
   times (from the app's own decode) out of any file. Tests: each stage's flashes and beeps sit where the map says,
   within one frame. *Ends with: the failing tests that show causes 1–3.*
2. **One time base for sound.** A single helper in `audio.rs` names the filter that starts sound at the file's 0
   (`aresample=async=1:first_pts=0`); decode, preview pieces, export and swap all use it. *Ends with: phase 1's
   tests green, the existing preview/export/swap tests still green.*
3. **Long and variable-rate.** The 20-minute and variable-rate sources through proxy, preview with cuts and export:
   no build-up from start to end. *Ends with: those tests in `npm test`.*
4. **Release.** Bump the version, `npm run release`, check the installed older app updates itself, `npm run
   install-app` so Start opens the new build. *Ends with: the live `latest.json` names the new version.*

## Status
- [x] Root cause and the decode fix (Elon, `report.md`).
- [x] Phase 1 — measure. `src-tauri/src/sync_tests/` (`meter.rs` builds the marks sources and reads flash/beep
  times). Found: on a late-sound source the preview pieces ran up to 50 ms long, so every later piece and the map
  drifted (61 ms by the end of the 20-minute late+VFR source); a swapped recording whose own sound starts late
  landed 329 ms early; export was already within a frame but used its own filter.
- [x] Phase 2 — one time base for sound. `audio::from_zero(rate)` is the one filter; `audio.rs` decode,
  `preview/plan.rs` `piece_args` and `cut_sound` (export reuses it), `swap/plan.rs` `sound_filter` all use it.
  Preview cache VERSION 3 and swap VERSION 2, so old previews and swaps are rebuilt.
- [x] Phase 3 — long and variable-rate. Steady, late, variable-rate chains (source, proxy, preview + map, export),
  swap at offset 0 from a late recording, and a 20-minute late + VFR source: all within one frame, no build-up
  (~13 s in `npm run test:rust`). The swap auto-match case was dropped: periodic test beeps have no unique match.
- [x] Phase 4 — release. 0.1.15 released with `npm run release -- 0.1.15`; live `latest.json` names 0.1.15.
  `e2e-cloudflare-update.js 0.1.15`: the installed 0.1.13 found it at 0.7 s, pill told at 3.5 s, ready at 6.3 s,
  reopened as 0.1.15, codesign valid (15.9 s). The first two tries right after the deploy timed out on the download
  (no error logged; the same file then came down whole in 9.5 s). `npm run install-app` put this build in
  /Applications for Start.

## Decisions
- Judge sync against the app's own clock (frame timestamps of the file the player plays, sound decoded the way the
  waveform and the words are), not against ffmpeg's report: that is what the user sees and hears.
- One frame (1/30 s) is the bar everywhere; the tests use the coarser of the source's and the output's frame.
