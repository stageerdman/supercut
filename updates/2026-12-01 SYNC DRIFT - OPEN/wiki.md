# Sync drift — lessons

- **Never read sound as bare samples.** A sound track can start after the picture (QuickTime / iPhone .MOV edit
  lists). Any ffmpeg filter that decodes, cuts or remuxes sound must start it at the file's own 0, padding the gap
  with silence. One helper names that filter: `audio::from_zero(rate)` (`aresample={rate}:async=1:first_pts=0`).
  New sound paths reuse it; a plain `aresample=48000` is a bug waiting for a late-sound file.
- **Small per-piece errors add up.** A preview piece only 50 ms long shifts every later piece. Test the end of a
  long source, not just the first cut.
- **Measure with the app's own clock.** The sync tests read flash times from the frame timestamps of the file the
  player plays and beep times from the app's own decode, not ffmpeg's stream report.
- **Periodic test beeps can't test auto-matching** (every offset of the period matches). Swap matching needs a
  non-repeating signal; the sync tests check swap at a fixed offset instead.
- **Bump the cache VERSION when a filter changes** (preview 3, swap 2), or old previews keep the old timing.
- Words made before the fix keep their early times until the transcript is regenerated; the waveform is
  re-decoded on open and fixes itself.
