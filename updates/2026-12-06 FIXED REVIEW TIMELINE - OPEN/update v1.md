# Fixed review timeline: v1

Feature: `f-ux-update-fixed-timeline-view` ("UX Update: Fixed timeline view in Review").
Spec: `design/review-timeline.md` (changes `design/cut-review.md` v4 in four places).

## Goal
While reviewing cuts, the timeline holds still: each review block sits centred with 2.5 s of video each side, and the
view never pages while it plays. Close cuts are one block. ⌫ on a selection cuts it and the cut joins the block. The
block's cuts stand out. Zoom goes one level finer, the same in review and out.

## Root cause (why it jumps)
`src/ui/timeline.js` `paintPlayhead` pages the view when the playhead passes 90 % during playback. In review that
fires after a hand zoom-in, at the video's start/end (the frame can't centre), and for windows ending on the 90 % line.

## Phases
Each phase ends with its tests green (`npm test`) and one focused commit.

### Phase 1: one finer zoom (`timeline-geometry.js`)
- `MAX_PPS` 300 → 600. Confirm review and normal mode share the one zoom (`z`, slider, ⌘+/−, pinch, buttons).
- Look at 600 pt/s: ruler ticks, words-by-zoom, `bitFor`. Add a 0.05 s tick step only if needed.
- **Tests:** `test/timeline.test.mjs` / `timeline-frame.test.mjs`: `zoomOf(600, fit) === 1`, `zoomFor` reaches 600 for a
  short stretch on a wide view and never passes it, `tickStep(600)` is a step ≥ 64 pt.

### Phase 2: blocks and the window (`review.js`, pure)
- `LEAD = TAIL = 2.5`; `CLOSE = LEAD + TAIL` (windows touch → one block); drop `MAX_GROUP`; add `MAX_BLOCK = 30` s
  (a join that would push the window past it starts a new block).
- `reviewWindow`: no shift at the video's start/end; clamp to [0, total] instead (`edge` stays for the counter's tooltip).
- **Tests:** `test/review.test.mjs`: five cuts 1 s apart → one block "1–5"; two joins 4.9 s apart → one block, 5.1 s →
  two; a chain over 30 s splits; window is join−2.5 … join+2.5; a head trim plays 0 … 2.5, a tail trim ends at the end;
  update tests that assumed 3 s / 3 cuts.

### Phase 3: the still view (`timeline.js`, `review-control.js`)
- `paintPlayhead` never pages while review is on (a `reviewing` flag the control sets on start / leave); remove the
  "+1" patch. Normal paging back on Stop review.
- `changed()`: re-frame only when the current block's stretch is no longer fully in view.
- **Tests:** `test/timeline-frame.test.mjs` (fake DOM): reviewing, a playhead past 90 % and past 100 % leaves
  `scrollLeft` unchanged; not reviewing, it pages as before. `test/review-control.test.mjs`: start sets reviewing,
  leave clears it; a hand zoom then playback → no frame call; ▶ with the block out of view → one frame call.

### Phase 4: the block stands out (`cut-view.js`, `timeline.js`)
- `cutView(c, { review: 'current' | 'other' | null })`: current = 2 pt `text` outline, full hatch, label ", under
  review"; other = 50 % opacity. `follow()` no longer selects the block's first cut; the timeline gets the block's
  cut ranges from `view().cuts`.
- **Tests:** `test/cut-blocks.test.mjs` / `review-bar`-style DOM checks: current, other and null render as specced; an
  approved current cut keeps its badge; `test/review-control.test.mjs`: entering review selects nothing.

### Phase 5: ⌫ cuts during review (`review-control.js`, `review-session.js`, `main.js`)
- `reviewKey(e, { hasSelection })`: ⌫ / Delete is `putBack` only with nothing selected; else null → the app's
  `cutSelection()`, then `review.changed()`.
- The session holds the current block by its first cut's key across edits; cuts made during review are `added` and
  join every filter's set. A grown approved block: ✓ turns plain (the new cut has no verdict).
- **Tests:** `test/review-session.test.mjs`: a cut 1 s from the current block joins it (same `at`, count "7–8 of 39");
  a cut 20 s away becomes its own later block, also under Magic / Unapproved; the current block survives a regroup
  before it; `test/review-control.test.mjs`: ⌫ with words selected → null (app cuts), without → putBack.

### Phase 6: the real thing
- `npm run install-app` from up-to-date main; review a real recording: play 10 blocks with a hand zoom-in on two, one
  near the start and end, cut words during review, check nothing pages and the highlight reads.
- Update `design/cut-review.md` to point at `design/review-timeline.md` for these four rules; record findings in
  `wiki.md`; set the feature to shipped; close the update.
- **Tests:** full `npm test`; the review e2e (if present) passes with the new 2.5 s windows.

## Status
- [x] Spec: `design/review-timeline.md` (Jony, 2026-12-06)
- [x] Roadmap: this file
- [x] Phase 1 · [x] Phase 2 · [x] Phase 3 · [x] Phase 4 · [x] Phase 5 · [x] Phase 6 (docs, wiki, full `npm test`, `npm run build`)
- [ ] Hand check on a real recording (play 10 blocks, zoom in by hand, near start/end, cut words in review): not
  done by the build agent, which can't drive the app's UI. Close this update once it passes.

## Decisions
- No custom "fixed timeline" mode: the user asked for none. The fix is to stop paging in review and frame each block
  a bit wider than it plays (80 %, already v4's rule).
- No cut-count limit on a block; a 30 s window cap is the one guard (assumption A1 in the spec).
- ⌫ follows the selection, as everywhere in the app; review stops making a selection of its own.
- Highlight without a new colour: white outline on the block, other cuts at 50 %.
