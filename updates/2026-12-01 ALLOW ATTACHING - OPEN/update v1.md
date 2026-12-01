# Allow attaching, v1

Feature: f-ux-update-allow-attaching ("UX Update: Allow attaching"). Spec: `design/cut-snapping.md`.

## Goal
While you drag a cut's edge, or draw a new cut by dragging a selection, its ends **attach** to the start or end of a
word, a pause, another cut, the video (the part's start and end) and the playhead — within 8 pt on screen at any zoom,
with a guide line, a lit target and a trackpad tap, and no flicker between close targets. **Holding ⌥ lets go**: the
end follows the pointer exactly; ⌥← / ⌥→ on a focused edge moves one frame.

Done = every phase's tests green in `npm test`, the app installed (`npm run install-app`) and a real drag checked on a
real video: attaches to a word, to a cut, to both ends; ⌥ moves freely; drawing a selection does the same.

## Starting point
Half of this exists: `snap` / `snapTargets` in `src/ui/timeline-geometry.js` snap to words, playhead and part ends
within 8 pt, and ⌥ frees an edge drag (`src/ui/edge-drag.js`, `src/ui/timeline.js` pointermove). Missing: cut and
pause targets, any sign of a snap, flicker between close targets, ⌥ on a drawn selection, ⌥ toggled mid-drag without
moving, and a one-frame keyboard step.

## Phases
1. **The rule (pure).** `snapTargets` takes words, pauses, cuts (minus the moving cut), length and playhead and
   returns ranked targets, merging any closer than a frame. `snap(t, targets, pps, { free, held })` returns
   `{ t, target }` with the hold rule (a new target must be 3 pt closer; let go beyond 8 pt). Callers updated to the
   new shape with no visible change yet.
   *Ends with tests* (`test/timeline.test.mjs`): each target kind attaches; 8 pt reach at three zooms; the moving
   cut's own edges never attract; ties go by rank; two targets 1 pt apart don't flicker across a sweep of pointer
   positions (the attached target changes at most once); free returns the exact time; clamped to the part.
2. **Edges and selections use it.** `edge-drag.js` keeps `held` and exposes `target`; the timeline passes cuts and
   pauses. The drawn selection snaps its anchor once at press and its moving end live, both freed by ⌥. ⌥
   keydown/keyup during a drag re-runs the move at the last pointer position. ⌥←/⌥→ on a focused edge = one frame.
   *Ends with tests* (fake-DOM, `test/timeline.test.mjs`): dragging an edge onto a neighbour cut's edge joins them on
   release; a trim attaches to a word; a selection's ends attach and ⌥ frees both; pressing ⌥ mid-drag frees the edge
   without a pointer move and releasing it re-attaches; ⌥→ moves a focused edge exactly 1/30 s and still makes one
   undo step; the global ⌥→ (next note) still works when no edge is focused.
3. **Showing it.** `src/ui/snap-guide.js`: the guide line (1 pt accent 70 %, ruler + strip + track; 2 pt 100 % with
   Increase Contrast), the lit word / thicker cut edge, `aria-valuetext` naming the target.
   *Ends with tests*: the guide shows at the target's x only while attached, hides on ⌥ and on release; the lit
   class lands on the right word / edge and comes off; `aria-valuetext` reads "…, at the start of 'word'".
4. **The tap.** A `haptic` Tauri command (macOS `NSHapticFeedbackManager` `alignment`; no-op elsewhere), called once
   per new target while dragging. Research first, in this folder: the smallest way to reach the API from Rust
   without new heavy crates; findings in `wiki.md`.
   *Ends with tests*: JS — the command is called exactly once per attach, never on release, ⌥ or nudges (spy);
   Rust — the command exists and returns Ok (headless no-op is fine).
5. **Check on a real video and install.** `npm run install-app` from main; drag edges and draw selections on a real
   recording at fit and deep zoom; fix anything that feels sticky or jumpy, tune numbers only with a reason written
   here. *Ends with*: the full `npm test` green and the checklist below ticked.

## Real-video checklist (phase 5)
- [ ] Edge attaches to a word start and end; guide + lit word + tap.
- [ ] Edge attaches to a neighbour cut and they join on release.
- [ ] Edge attaches to 0:00 and the end of the video.
- [ ] Edge attaches to a pause edge and to the playhead.
- [ ] Zoomed out: no flicker sweeping across dense words.
- [ ] ⌥ mid-drag frees at once; releasing re-attaches; ⌥←/⌥→ steps one frame.
- [ ] Drawing a selection: both ends attach; ⌥ frees them.

## Decisions
- Reach is **8 pt on screen** (unchanged), so it feels the same at every zoom; the hold rule (3 pt) fixes flicker
  instead of a bigger release zone, which would feel sticky.
- No snapping toggle anywhere: ⌥ is the switch. (Spec: "Deleted / not added".)
- The moving cut's own edges are never targets.
- Keyboard nudges never snap; ⌥ + arrow is the finest step (one frame).

## Status
- [x] Spec (`design/cut-snapping.md`) and this roadmap — Jony.
- [x] Phase 1 — the rule — Uncle Bob. Lives in its own module, `src/ui/snap.js` (moved out of
  `timeline-geometry.js`). Targets carry `{t, kind, side, of}` so phase 3 can light the word / cut and name it.
  Merge: a run of targets that starts less than a frame before its last member becomes the run's best-ranked one.
  Callers (`edge-drag.js`, `timeline.js`) use the new shape but still pass only words, ends and playhead, and keep
  no `held`: no visible change. Clamp now comes before snap, so an edge dragged off the part attaches to its end.
  Phase 2 passes `cuts` (with `except`), `pauses`, and keeps `held`.
- [x] Phase 2 — edges and selections — Jony. `edge-drag.js` keeps `held` and exposes `target`; `timeline.js`
  `targetsFor(i, except)` passes words, pauses, all cuts (minus the moving one), the part's ends and the playhead.
  One `dragTo(x, free)` serves pointer moves and ⌥ keydown/keyup (re-run at the last x). A drawn selection snaps its
  anchor once (on the first move past 4 pt; ⌥ at the press frees it) and its moving end live with `held`.
  ⌥←/⌥→ on a focused edge = `FRAME`. Tests: `test/timeline-snap.test.mjs` (fake DOM).
- [x] Phase 3 — showing it (guide only) — Jony. `src/ui/snap-guide.js`: one line, ruler top → track bottom, 1 pt
  accent 70 % (2 pt 100 % with Increase Contrast), on the target's x only while attached; hidden on ⌥, on release
  and for nudges. **Deleted:** the lit word and the thicker cut edge — the guide already sits on the target, words
  are drawn at 90 % so lighting them barely reads, and it would need a canvas repaint path per move. **Deferred:**
  `aria-valuetext` naming the target — keyboard nudges never snap, so a screen reader never hears an attach today.
- [x] Released as **0.1.16** (live update site; `/Applications/Magic Cut.app` installed from commit 34fa33b).
  Full `npm test` green before release: 523 UI, 306 Rust (4 ignored); cut playback skip and sync suites unchanged.
- [ ] Phase 4 — the tap (not in this release).
- [ ] Phase 5 — real video, install.
