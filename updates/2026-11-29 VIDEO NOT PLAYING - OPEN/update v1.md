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

## Status
- [ ] Phase 1 reproduce
- [ ] Phase 2 fix
- [ ] Phase 3 tests
- [ ] Phase 4 ship
