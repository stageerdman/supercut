# Sync drift: transcript, waveform and playback — root cause and fix

## What the user sees
1. While playing, the video shows speech but the waveform under the playhead is flat.
2. Clicking a word jumps to a spot where the word is heard, but the waveform there doesn't show it.

## Root cause (fixed)
**The waveform and the transcript read the sound without its timestamps.** `src-tauri/src/audio.rs`
decoded with `-vn -ac 1 -ar R -f f32le -`. Raw samples have no clock, so a sound track that starts *later* than the
picture (QuickTime screen recordings and iPhone .MOV often have one, stored as an edit list) was glued to time 0.
The player and the proxy keep the delay. The result: the waveform and every word are **early by exactly that
delay**, with the same offset from the start to the end of the video. Both symptoms follow from this:
- (1) the waveform shows the speech *before* the playhead reaches it, so it's flat where you hear speech;
- (2) a word click seeks to the early time, so playback starts a little before the word and you hear it soon after,
  while the waveform under the playhead has already moved past it.

Proof (`repro/late-audio.js`, a 6 s .mov with a beep at 2.000 s and a delayed sound track):

| Sound track delay | Player hears beep at | Old decode (waveform/words) | Fixed decode |
|---|---|---|---|
| 0 s | 2.000 s | 2.000 s | 2.000 s |
| +0.35 s | 2.350 s | **2.022 s (−328 ms)** | 2.350 s |
| +1.0 s | 3.000 s | **2.022 s (−978 ms)** | 3.000 s |
| −0.2 s | 1.800 s | 1.800 s | 1.800 s |

The proxy keeps the delay (fixed decode of the proxy: 2.349 s / 2.999 s), so the player really plays it late.

**Fix:** decode with `-map 0:a:0 -af aresample=async=1:first_pts=0`: sample 0 is the file's time 0 (pads silence
for a late track, fills holes with silence as the player does). Used by the waveform, the transcript and the audio
swap's sync. Tests: `audio::tests::a_sound_track_that_starts_late_keeps_its_place`, `a_file_in_step_decodes_as_before`.
On a real in-sync meeting (`2026-11-30 Sales Training.mov`, first 5 min) the fixed decode is identical: same length,
0 ms lag.

## Second, small cause (fixed)
The rendered preview's map started each kept span at the cut's exact second, while its pieces start on the nearest
frame. Measured on Pecka Final's 17 real cuts: sound and playhead ±16.5 ms off at each cut (no build-up). Fix in
`src-tauri/src/preview/plan.rs` `placed_in`: the map starts on the frame. Test:
`the_map_starts_a_span_on_the_frame_its_pieces_start_on`.

## Measured clean (not the cause)
- Proxy sound vs source: 0 ms at start, middle and end of a 76 min call.
- No holes in audio timestamps, constant 30 fps, AAC priming −44 ms (handled), transcript length = video length.
- Preview picture: 0 frames off at every one of 17 cuts.
- Waveform scale: speech bars 6–30 pt of 30 (visible). Map, playhead and bars are linear in time.
- Player clock (play-clock.js, ≤150 ms lead while gliding), playhead placement, preview mapping: no offset.

## What's left
- The user's own files (`~/Desktop/Work Presentation/Pecka Final.mov`) can't be reached and Pecka Final.mov is now
  gone, so the late sound track is proven on a repro, not on their file. All the OBS meeting recordings are in sync.
- Transcripts already made from a late-track file keep the early times until regenerated (the waveform is read again
  on load). Regenerating the words fixes them.
