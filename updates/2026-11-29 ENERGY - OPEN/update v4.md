# Energy v4: no preview while there is nothing to cross, and a join that doesn't re-encode the sound

**Goal:** a real editing session under 300 CPU-s, with room to spare. After Q1 + B2 the scripted session
(`measure/session.js`) costs 107 CPU-s; two items are pure waste (findings.md, "Session measured"):
1. **The first preview on load (~43 CPU-s, 40 %).** With no cuts the preview is one span: the whole video. Playing it
   is playing the video itself, so the render buys nothing. Play the proxy (or the source) directly.
2. **The join re-encodes all the sound on every edit (~12 CPU-s, 11 %).** The picture is already copied; the sound
   is cut from the source and encoded to AAC again each time. Stop paying for that, to the frame and in sync.

Playback, cut skipping and export must behave exactly as before: no playhead freeze, no ignored cut.

## Phases
1. **Plan (this file).**
2. **No preview without a cut** (`src/ui/preview.js`): `wanted()` is null when the edit is one span that keeps a
   whole part (nothing to cross); the player then plays the part itself (`playOf`: swap, proxy, source), as it does
   while a preview is being made. More than one part still gets a preview (crossing parts is a switch, like a cut).
   *Tests:* no cut → no render asked, `current()` null; the first cut → a render; undoing it → none again.
3. **Spike: where the join's CPU goes** (`measure/join-sound.js`, outside the app): today's join vs the variants on
   a 198 s 720p proxy-like clip with the user's 3 cuts; CPU-s and picture/sound lengths for each.
4. **Join without the AAC re-encode** (`src-tauri/src/preview/plan.rs`, `mod.rs`), the variant the spike picks.
   *Tests:* args; a real ffmpeg run: picture and sound the same length as the map, to the frame, after several cuts.
5. **Ship:** `npm test`, the app builds, `npm run install-app`; the saving in `findings.md`.

## Decisions
- Fix 1 keys on the kept spans, not on "no cut objects": a cut that removes nothing (outside the part) is no cut.
- A swapped sound with no cut needs no preview either: `playOf` already plays the swap's file.
- Phase 3 (spike, `measure/results-join-sound.json`, 198 s clip, 3 cuts, want 127.1 s):
  | join variant | CPU-s | picture s | sound s |
  |---|---|---|---|
  | today: picture copy + sound to AAC | 1.30 | 127.06 | 127.08 |
  | picture copy + sound as PCM in .mov | **0.22** | 127.06 | 127.09 |
  | picture copy alone (floor) | 0.05 | 127.06 | — |
  | AAC per clip + copy join | 0.10 | 127.06 | 127.08 |
  Picked **PCM in .mov**: the same filter graph as today (so the same sync), only the encoder changes. The per-clip
  AAC variant is cheaper on paper but adds an AAC encode to every clip render and joins AAC at its 1024-sample
  frames, with encoder priming at each boundary: a sync risk at every cut. Rejected.
- Cost of PCM: ~11.5 MB of disk per kept minute; the cache keeps 2 previews and is cleared on app start.

## Status
- Phases 1–4 done: `7470dd8` (no preview without a cut), `8c2bc57` (PCM join). UI and Rust tests pass, incl. the
  real-ffmpeg lengths test.
- Phase 5: findings.md updated, app built and installed.
- Not checked by an automated test: the app's WebView playing a PCM-in-mov preview (AVFoundation plays lpcm in mov
  natively).
