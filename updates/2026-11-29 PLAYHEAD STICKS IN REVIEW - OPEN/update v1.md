# Playhead sticks in review, cuts played over — update v1 (2026-11-29)

## The report
While reviewing cuts and adjusting their edges: the playhead runs for a second, sticks, then unsticks with a pause;
and review playback plays straight over cuts again (after the 0.1.7 / 0.1.8 fixes).

## How it was reproduced
`repro/` drives the real `src/ui/player.js` + `src/ui/review-play.js` in real WebKit (Playwright), wired as
`src/main.js` wires them: live cuts, edge drags that seek on every move, review windows, Space / R, an optional
rendered preview, and a CPU-heavy ffmpeg render in the background (like the preview render after an edit). The test
source has 20 s keyframes, like a screen recording. Every media element is muted, and a silence guard stops the run if
any element is not silent. Each display frame it records the picture's source time (from requestVideoFrameCallback),
the playhead and the cuts. It checks: no frame inside a cut is shown ("cut played"), the playhead never stands still
while playing ("stuck"), and the picture matches the playhead.

Run: `PORT=3277 RUNS=2 node "updates/2026-11-29 PLAYHEAD STICKS IN REVIEW - OPEN/repro/repro.mjs"`
(`ONLY=<part of a name>`, `NICE=19` renders the load at the lowest priority, `PRIME=0` turns off fix 4, `TRACE=all FROM= TO=` prints frames.)

## Causes (with evidence)
1. **A twin that froze took over → the cut was played.** The hidden twin video can run its clock on while its decoder
   is frozen (seen: clock 126.9, picture 126.47, inside the cut [120, 127], for 3 s). The twin was judged ready by its
   clock alone, so it was swapped in, and the old `pictureTime` only knew frames of the element its loop watched. After
   the swap the playhead ran on the raw clock over a frozen frame inside the cut. **This is "cuts ignored".**
2. **After an edge drag the twin can't get ready** (the cut changed under 3 s before it), so the player seeks.
   The old `pictureTime` returned the seek target at once, so the playhead was ahead of the picture (cosmetic, but it
   looks like a jump and then a hold).
3. **Review windows always started on the source**, even with a fresh preview: `seek(i, t, play)` never used the
   preview. A far seek on a 20 s-keyframe file while playing under render load freezes the picture for 0.4–2.2 s, and
   the playhead (which follows the picture) holds. **This is "runs, sticks, unsticks".**
4. **Moving to the next stop (›) is a far seek too**, with or without a preview: measured stuck 367–1250 ms at the new
   window start (117.20 s) under render load.
5. Lowering the render's CPU priority does **not** help: with `NICE=19`, 0/8 load runs pass, stuck 367–1168 ms. The
   cost is the far-seek decode, not CPU share. (Caveat: WKWebView likely decodes on VideoToolbox hardware.)

## Fixes (all in `src/ui/player.js`, plus `review-play.js` / `review-session.js` for 4)
1. One persistent frame-callback chain per video (source, twin, preview): every video's last shown frame is always
   known. The playhead follows the **visible video's own** frame (`pictureTime`, `previewPicture`), including right
   after a swap.
2. The twin only takes over if its picture is moving with its clock (`moving()`: last frame within 0.15 s of its
   clock). A frozen twin is not swapped in; the player seeks instead.
3. During our own jump over a cut, the playhead holds at the frame before the cut until the picture crosses. During
   your seek it shows where you clicked.
4. Playing from a spot (a review window start) goes through `viaPreview()` like Play does: the preview is used when it
   has the spot (1 s keyframes, no far seek).
5. **Priming:** when a stop's window plays, the session tells the player where the next stop starts
   (`windowPlay.prime` → `player.prime(i, t)`). While no cut needs the twin, it waits there, paused, with its frame decoded.
   Then › is a swap, not a seek. If the guess is wrong (you went back, or an edit moved it), it falls back to the old
   seek.
6. The preview playhead's one-frame lead is not allowed to cross a join (a frame of lead there showed as the whole cut).

## Numbers (repro, WebKit)
| State | Runs passing | Cut played | Stuck |
|---|---|---|---|
| Baseline (0.1.8), RUNS=1 | 3 / 14 | yes | yes |
| Fixes 1–4 | 20 / 28 | 0 | 6 (all under render load) |
| Fixes 1–6 | **28 / 28** | **0** | **0** |
| Fixes 1–6 but `PRIME=0` (load scenarios only) | 6 / 8 | 0 | stuck 466 ms at 117.20 |

## Not covered
- Jumping to a stop that isn't primed (going back, clicking a stop out of order) with no preview yet and a heavy render
  still does a far seek on the source. It can still hold the picture for 0.4–1.2 s. The playhead stays honest (it
  holds with the picture) and no cut is played.
- Suggestion for the render side (`src-tauri/src/preview`): fewer workers (cores/2) or pausing the preview render
  while playing would shorten that last case. Niceing the render would not (measured above).

## How to keep it from coming back
- `npm test` covers it: `test/cut-playback.test.mjs` checks that a review window starts in the preview, that a primed
  twin is swapped in without a seek, and that a twin primed somewhere else falls back to a seek. The existing twin-sync
  and review tests still pass.
- The WebKit repro above is the real-engine check: run it after any change to `player.js`, `twin-sync.js`,
  `preview-play.js` or `review-*.js`. Expect 28/28.
