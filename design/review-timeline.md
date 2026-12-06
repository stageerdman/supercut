# Review timeline: one still view per block (v1)

Author: Jony · 2026-12-06 · Status: **ready to build.** Feature: `f-ux-update-fixed-timeline-view`.
Plan: `updates/2026-12-06 FIXED REVIEW TIMELINE - OPEN/update v1.md`.
Changes `design/cut-review.md` (v4) in four places: the window, close cuts, ⌫, and the timeline while playing.
Everything else in v4 (the bar, the filter, Approved, Stop review, the keys not named here) stays as it is.
Checked against `design/user-model.md`: goal 2 (trust every cut without watching the whole video again) and the
user's own words on 2026-12-06 (feature text, quoted below).

## User goal
"When I review the cut, from the beginning to the end it is always in the same timeline view. The cut is always in
the middle, with two and a half seconds of video on each side. It doesn't move to the next one, because it's not
supposed to." Plus: cutting during review must work, close cuts are one review, and the cuts under review must stand out.

Their checklist, and where each lands:

| They asked | Here |
|---|---|
| Stable timeline, no jumping while reviewing | **The view never moves while a block plays** (1) |
| Cut in the middle, 2.5 s each side, view a bit longer than what plays | **The window is 2.5 s + 2.5 s; the view shows it at 80 %** (2) |
| Connected cuts form a single review block | **Blocks**: cuts whose windows touch join, however many (3) |
| A new cut made during review joins the block I'm reviewing | **⌫ on a selection cuts it**, and it joins the block (4) |
| Highlight the cuts I'm reviewing right now | **The block's cuts are marked; the rest go quiet** (5) |
| One finer zoom level, the same zoom in review and outside | **Deepest zoom ×2 (600 pt/s)**, one zoom for both (6) |

## Why it jumps today (the bug, found in the code)
`timeline.js` `paintPlayhead`: while playing, when the playhead passes 90 % of the view it **pages** the view so the
playhead sits at 10 %. That's right for watching the whole video. In review it fires whenever the block isn't neatly
inside the 10–90 % band: after any hand zoom-in (the user zooms in to see detail, which they now want more of), at
the video's start or end (the scroll can't centre the frame, so the window's end lands past 90 %), and for a window
that ends right on the 90 % line (today's "+1" guard is a patch for that). Each page makes "the next part a new
beginning", and the user scrolls back.

## What I removed, and why
| Removed | Why |
|---|---|
| **Paging while reviewing** | The cause of the jump. In review the view is the block's; only a new block moves it |
| The window shifting to keep its full 6 s at the video's start or end | It puts the cut off-centre on purpose. At the edges the window is simply shorter: what exists |
| `MAX_GROUP` (at most 3 cuts in a stop) | The user: "if three, four or five interfere, we join them". A cap split a block they see as one |
| The ring on only the block's first cut (the selection) | Half-highlighting a block hides its other cuts, and a selection made by review made ⌫ ambiguous |
| ⌫ always = put the stop back | The "weird" thing the user hit: they selected words to cut and ⌫ put back the cut under review |

No new buttons, no new keys, no new settings, no new colour token.

## 1. The view never moves while a block plays
- **While review is on, playback never scrolls or zooms the timeline.** The playhead moves inside a still view.
- The view moves only when **a new block is framed**: start, ✓ / ⌫-put-back moving on, ‹ › ← →, clicking a block,
  the filter, ⌘Z going back (all as v4).
- **▶ Play / R / Space-replay**: as v4, the block is framed again only if it is not fully in view (you scrolled away).
- **You zoomed or scrolled by hand mid-block:** the view stays exactly where you put it, even if the playhead runs off
  it. You moved it on purpose (to drag an edge); ▶ brings the block back.
- **A block grew** (a new cut joined it, 4): frame it again (200 ms, as a new block) only if the grown block is not
  fully in view; else nothing moves.
- **Stop review:** normal paging comes back at once; the zoom stays (v4).
- Build note: the rule is one guard in `paintPlayhead` (`playing && !reviewing && …`); the "+1" patch goes.

## 2. The window and the frame
- **LEAD = TAIL = 2.5 s** of edited time (was 3 + 3). The window plays 2.5 s before the block's first join to
  2.5 s after its last.
- **No shifting at the ends.** Near the video's start the window starts at 0; near its end it stops at the end.
- **The frame** is the window's source stretch (cuts inside included, as v4), filling **80 % of the view**, centred:
  10 % of quiet context each side, so the view is a little longer than what plays and the playhead never reaches an
  edge. The cut sits in the middle (for one cut: exactly; for a block: the block's middle).
- Near the start or end, the scroll can't go past the content: the frame sits as close to centre as it can. Nothing
  pages (1), so that's harmless.
- Long cut (a 40 s retake): the stretch is 2.5 + 40 + 2.5 s; it fits as before (clamped at fit).

## 3. Blocks: connected cuts are one review
- A **block** is a run of cuts in the chosen set whose windows touch or overlap: each next join is **within 5 s**
  (LEAD + TAIL) of edited time after the previous one. Chains join transitively; **no cut limit**.
- **Safety cap (assumption A1):** a block's window never passes **30 s**; a join that would push it past starts a new
  block. Guards against a video where Magic cut every pause every 3 s becoming one 10-minute "block".
- ✓ approves **every cut in the block**; ⌫ (no selection) puts **every cut in the block** back. (v4 already does this
  for a stop; unchanged.)
- The counter keeps v4's form: "7 of 38", "7–11 of 40". The word "stop" stays internal; users never see it.

## 4. Cutting during review: ⌫ follows the selection
⌫ means what it always means: **act on what's selected.** Review no longer selects anything on its own (5), so:

| You press ⌫ with … | It does |
|---|---|
| **Nothing selected** | v4: put the whole block back, checked, then the next block |
| **Words or a time range selected** (transcript or timeline) | **Cut it**, the app's normal ⌫. Review stays on the same block |
| **A cut selected by a click** | The app's normal ⌫ on a cut: put that one cut back. Review stays on the block (it shrinks) |

After a cut made during review:
- **It joins the block when its join is within 5 s of the block** (3); the block grows ("7–8 of 39"), its cuts are
  all marked (5), the frame widens only if needed (1). Nothing replays on its own; ▶ / R plays the grown block.
- **Further away**, it becomes its own block in time order, under every filter (you made it while reviewing that
  set; it belongs there): you'll meet it in its place.
- Review stays on **the same block** through the edit: the session follows the block by its first cut's key, not by
  index, so a regroup never sends you elsewhere.
- The selection clears after the cut (as everywhere). ⌘Z undoes the cut (the usual undo; review stays on).
- An approved block that grows is **no longer approved as a whole**: the new cut has no ✓; ✓ turns plain again, the
  rest keep their green marks.

## 5. The cuts under review stand out
- Every cut in the current block: **2 pt `text` (near-white) outline** and its hatch at full strength (its hover look).
- Every other cut while reviewing: **50 % opacity**. They're context, not the question.
- No accent ring (accent already means Magic's cuts and the playhead; v4's three-accent rule holds). No new token.
- An approved cut in the block keeps its green ✓ badge; the white outline wins over the green one while it's under
  review, the badge says approved.
- Not reviewing: all cuts look as today.
- Accessibility: each block cut's label ends ", under review"; colour is never alone (the outline is a shape, the
  bar's counter names the cuts).

## 6. Zoom: one zoom, one level finer
- **There is one zoom** (`timeline.js`, `z` 0 = fit … 1 = deepest), the same in review and out; review frames with it
  and the slider, ⌘+ / ⌘−, pinch and the buttons all reach the same depths. Verify, don't build a second one.
- **Deepest zoom doubles: `MAX_PPS` 300 → 600 pt/s** (one frame is 20 pt at 30 fps). That's the "one more level".
- The slider still spans fit … deepest; each ⌘+ step feels the same (log scale), so there's one more step at the top.
- Words-by-zoom, ruler ticks and the edge bit (`bitFor`) already scale with pps; check they look right at 600
  (the ruler may want a `0.05` step: add it only if ticks are > 64 pt apart at 600 and look empty).

## States
| State | Timeline | Bar |
|---|---|---|
| Block playing | Still; block cuts marked, others at 50 % | v4 |
| Block ended | Still, playhead at the window's end | v4 |
| You zoomed in mid-block, playing | Still where you put it; playhead may leave view | v4 |
| ▶ after zooming away | Re-framed (200 ms) | v4 |
| Words selected, ⌫ | New cut appears marked inside the block; view still (or widens) | "7–8 of 39" |
| Words selected far away, ⌫ | New cut, unmarked (it's a later block) | "7 of 39" |
| Block at the video's start / end | Shorter window, frame as centred as scroll allows, still | v4 |
| Very long chain | Splits at 30 s | Two blocks |
| Stop review | Cuts back to normal look; paging back | Hidden |
| Reduce Motion | Frames jump | — |

## Components (each its own change, tested on its own)
- `src/ui/review.js` (pure): `LEAD = TAIL = 2.5`, `CLOSE = LEAD + TAIL`, no `MAX_GROUP`, `MAX_BLOCK = 30` s window cap;
  `reviewWindow` without the end shift.
- `src/ui/review-session.js`: hold the current block by key across edits; `added` keys (cuts made during review)
  join every filter's set; `view().cuts` = the block's cut ranges for the timeline.
- `src/ui/review-control.js`: `reviewKey` gets `hasSelection`: ⌫ is `putBack` only with nothing selected; no auto
  selection in `follow()`; `changed()` re-frames when the current block's stretch left the view.
- `src/ui/timeline.js`: `paintPlayhead` never pages while reviewing; `reviewing(cuts|null)` paints marked / quiet cuts.
- `src/ui/cut-view.js`: `cutView(c, { …, review: 'current' | 'other' | null })`.
- `src/ui/timeline-geometry.js`: `MAX_PPS = 600`.

## Assumptions (to check)
| # | Guess | Quick check |
|---|---|---|
| A1 | 30 s is a safe cap for a block | Count blocks capped in the trace; ask if a capped one felt split |
| A2 | 2.5 s each side is enough context to judge a join | Verdict `after` times: most answers before 2.5 s past the join? |
| A3 | Users want the far-away new cut in the set, not a jump to it | Watch one session that cuts during review |
| A4 | 50 % on other cuts reads as "not now", not "disabled" | Ask the user after the first try |
