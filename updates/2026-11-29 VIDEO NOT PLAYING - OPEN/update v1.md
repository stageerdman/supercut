# Video not playing / playhead jumping — v1

## Goal
Pressing play always plays, and the picture and the playhead always show the same moment.

User report: sometimes playback starts but the picture doesn't move, or the playhead jumps to random places while the
video shows a different part.

## Roadmap
1. **Reproduce (research).** A real-WebKit harness (Playwright, like `updates/2026-11-24 SMOOTH PLAYBACK - OPEN/measure`)
   that drives the real `src/ui/player.js` on a long, screen-recording-like `.mov` (long GOP, 200 s) and records every
   shown frame and the playhead. Scenarios: play right after load, play across cuts, play from inside a cut (the
   user's project starts with a cut at 0), seek while playing, seek while still loading, preview becoming ready.
   Check: picture moves within a short time of play; |picture time − playhead time| stays small.
2. **Fix the causes** in the player, not the symptom.
3. **Tests** for each cause in `npm test` (fake-DOM unit tests in `test/`, run by `test:ui`).
4. **Ship:** full `npm test`, `npm run install-app`, bump to 0.1.8, `npm run release`, check the installed app updates
   itself (like 0.1.7).

## Evidence so far
- The user's real project (app data `projects/gva6ahztfxxm`): `AI Studio.mov`, 198 s, cuts 0–10.25, 18.8–21.4,
  30.3–88.8. Their log shows preview renders of **17–51 s** for this file (8–9 s for others). So for the first
  half-minute after opening or editing, play runs on the source + twin, not the preview.
- Suspects found by reading `player.js`:
  - Playing with the preview never moves the source; until the preview shows its first frame at the play spot, the
    source's old paused frame is what you see. Since 0.1.7 playing from inside a cut starts past it, so that old
    frame is from inside the cut (a different moment than the playhead).
  - The preview stays hidden until a frame at ≥ T − 1/60 s is presented; a file whose frames are sparse (screen
    recordings are variable frame rate) or a stalled load keeps it hidden while its sound and clock (so the playhead)
    run.

## What was wrong (plain words)
Reproduced in real WebKit with `repro/repro.mjs` (the real `src/ui/player.js`, a 200 s screen-recording-like `.mov`
with a keyframe every 20 s, the user's own cuts; it records the frame on screen and the playhead every display frame).
Play right after load, play once loaded, play across cuts: all fine. **Seeking while playing** broke, two ways:

- **A. Your seek lost to our own cut-jump.** When play reaches a cut, the player seeks past it. If you clicked the
  timeline while that jump was still landing, the "seek done" event was taken as *ours*, so the smooth play clock
  never reset; it only moves forward while playing, so the playhead stayed far ahead. Seen: playhead at **95.25 s**
  while the picture showed **151.30 s** and stood still for 1.3 s.
- **C. The playhead ran ahead of the picture after a seek.** On a long-keyframe file WebKit's clock (`currentTime`)
  starts running at once after a seek, while the decoder is still working its way to the frame. The playhead followed
  the clock, so it ran **0.35–0.9 s** ahead of a picture that hadn't moved yet ("the video doesn't play").
- **B. (found by reading, same family)** Playing the preview from inside a cut showed the source's old frame from
  inside the cut until the preview's first frame arrived.

## Fix (`src/ui/player.js`)
- A: a seek you make (`seek`, `step`) marks itself as yours at that moment and resets the play clock and the jump
  state, whatever jump is pending.
- C: while playing, the playhead reads the **frame on screen** (`requestVideoFrameCallback` media time), allowed at most
  one frame (50 ms) past it — never WebKit's clock running alone. It holds while the picture catches up after a seek.
- B: playing the preview from inside a cut puts the source on the far side of the cut first.
- When the hidden twin takes over at a cut, its frame counts as the frame on screen at once, so the playhead is there
  immediately (no hold on the old twin's last frame).

## Silence rule (hard)
No test may make a sound. The harness uses silent media (`anullsrc`), checks every file with `volumedetect` before
playing, forces every media element `muted` at volume 0 (prototype overrides in `page.html`, no AudioContext), and
stops the run if `window.loud()` reports anything.

## Tests (in `npm test`)
- `test/play-sync.test.mjs`: your seek during a pending cut-jump resets the playhead; the playhead holds on the shown
  frame while the clock runs on after a seek; preview play from a cut shows the far side.
- `test/cut-playback.test.mjs`, `twin-sync`, `jumps`: unchanged, still pass (play across cuts, play from a cut at 0).
- The real-WebKit harness stays in `repro/` (≈5 min, not in `npm test`: it needs Playwright's WebKit and a 200 s
  render).

## Before / after (real WebKit, 3 runs each scenario)
- Before: 13/18 pass. After fix A only: 14/18. After A + B + C + twin fix: 13/13 (1 run each, silent;
  an earlier 3-run pass of the first scenarios was 6/6).

## Status
- [x] Phase 1 reproduce
- [x] Phase 2 fix
- [x] Phase 3 tests
- [x] Phase 4 ship: 0.1.8 released to magiccut.erdman.xyz (latest.json 0.1.8); /Applications app reinstalled from it
