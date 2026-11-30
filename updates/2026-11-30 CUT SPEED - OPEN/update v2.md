# Cut speed: no more waiting 1–3 s after each cut — update v2 (measured plan)

Goal: after a cut is added or changed, the cut plays right in about half a second (today: 1–3 s on a cut-up
video, 10–57 s on the first cuts of a long one), and the player never drops back to the source to wait.

All numbers: this Mac (Apple M3), the app's own ffmpeg, a synthetic 15-min 1112x720 H.264 proxy-like file
(keyframe every 1 s, AAC), 22 cuts made one by one (`measure/cut-speed.js`, `measure/join.js`,
`measure/drift.js`; raw results in `measure/results-*.json`). Wall seconds.

## 1. Where the time goes today (per cut)

| Step | Today | Why |
|---|---|---|
| Debounce (`src/ui/preview.js` `WAIT`) | 0.4 s | waits for a drag to end, also for a single click |
| Clip re-encode (`preview/plan.rs clip_args`) | median 9.2 s, max 56 s | a cut splits its span into two NEW clips and each re-encodes its whole length: the cost is the length of the span the cut lands in |
| Join (`plan.rs join_args`) | median 1.3 s, max 3.2 s | rewrites the whole 15-min file (481 MB) every edit: |
| — sound graph (whole sound decoded again, `atrim` per span → PCM) | 0.97 s | grows with video length |
| — `+faststart` (second pass over the file) | 0.29 s | not needed for a local file |
| — picture concat copy | 0.28 s | |
| Player (`src/ui/player.js:321`) | — | on an edit it leaves the preview and plays the source, seeking over each cut (0.3–1 s still picture per seek) until the next play |
| **Total** | **median 10.3 s, mean 16.5 s, max 57 s** | the user's real log (561 s video, later edits): 0.7 s join-only, 1.8–3.4 s with a clip |

The two big costs both grow with the wrong thing: the re-encode with the span's length, the join with the whole
video's length. Neither grows with the cut, which is ≤ 4 s.

## 2. The fixes, measured, best first

| Rank | Fix | Per-cut time | Gain | Effort / risk |
|---|---|---|---|---|
| 1 | **Grid pieces (F1)**: a span's picture is pieces on a fixed 4 s grid of the source (head, whole chunks, tail). Whole chunks are the same file in every edit, so a cut only re-encodes the ≤ 2 pieces it touches (≤ 8 s of video), in parallel. | clips median **0.47 s**, max 0.61 s (from 9.2 / 56 s) | the big one: −95 % median, −99 % worst | medium, Rust only (`plan.rs` pieces + names) |
| 2 | **Window join (F5, new)**: right after the pieces, join only the pieces within ±60 s of the cut into a small preview whose map covers just those parts; the full join follows in the background and replaces it. The player already falls back to the source outside a preview's map. | **0.13 s** (32 pieces, 124 s) vs 0.93 s full grid join, 1.39 s today's join; ±20 s: 0.05 s | removes the last cost that grows with video length | small–medium: Rust returns two previews; `preview.js` keeps the newest that covers the playhead |
| 3 | **Sound inside each piece, join = pure copy, no faststart (F2)** | full join 0.93 s (from 1.39 s), window join possible at all | −0.46 s and no whole-sound decode | small; needs the trim fix below |
| 4 | **No debounce for a discrete cut (F3)**: 400 ms → 0 for a click/key/AI cut, 150 ms only while dragging an edge | **−0.4 s** | free | tiny. Energy note: the 2026-11-29 ENERGY report asked for a *longer* wait (Q5) because each render was huge; with pieces a thrown-away render is ≤ 8 s of video, so waiting no longer pays |
| 5 | **Stay in the old preview (F4)**: on an edit keep playing the old preview and skip the new cut in it by a seek, instead of leaving to the source | hides the ~0.6 s left | perceived only; a seek still holds 0.3–0.4 s | small, player-side |
| — | Fewer, longer pieces (C = 10 s) | full join ~0.4 s (fewer files) but ≤ 20 s re-encoded per cut | worse trade than the window join | not chosen |
| — | Copy the proxy's own GOPs / HLS or MSE playlist (no render) | ~0 | | rejected: needs identical SPS and exact CFR; MSE/HLS in WKWebView is the riskiest path |
| — | More parallel encoders | 0 | VideoToolbox is the bottleneck (first preview 56 s one ffmpeg vs 58 s with 8) | rejected |

**Recommended: 1 + 2 + 3 + 4 together, then 5.** End to end per cut on the 15-min file:
**today median 10.3 s (max 57 s) → median 0.59 s (max 0.76 s)** measured, see §3.

### Bug found on the way: 10.7 ms of sound lost per piece
`-frames:v N` stops the whole output when the picture reaches N frames, with the last 512 sound samples still
queued: every piece came out 191 488 samples instead of 192 000; 232 pieces → the joined sound 1.34 s short and
drifting. Ending the picture with the `trim=end_frame=N` filter instead (no `-frames:v`) gives 192 000 exactly, and
20 joined pieces 3 840 000 exactly (`drift.js`). Today's clips carry no sound, so the app is not hit today, but
any piece-with-sound design must use the trim.

## 3. End-to-end measurement (F1 + F2 + window join, trim fix)

`measure/cut-speed.js 4 gridonly` on the same 15-min file, the same 22 cuts, 4 s pieces with sound inside
(trim=end_frame), the new picture rebuilt by a ±60 s window join, and the full join done afterwards in the background.
"Per cut" = new pieces (clips) + window join = time until the edited spot plays right. Cold cache only: 21 cuts
(1–13 from a first run that was stopped, 15–22 from the rerun; cut 14 had been cached, so it is left out).

| per cut, seconds | median | mean | max |
|---|---|---|---|
| **today** (whole-file preview rebuild, results-cut-speed-4s.json) | 10.27 | 16.5 | 57.1 |
| **new: pieces + window join** | **0.59** | **0.56** | **0.76** |
| of that: new pieces (1–2 per cut, 0.8–6.4 s of video) | 0.43 | 0.42 | 0.59 |
| of that: window join (18–39 pieces) | 0.14 | 0.14 | 0.17 |
| full join in the background (22 cuts) | 0.90 | 1.01 | 3.27 (one outlier) |

Final length after 22 cuts (want 845.53 s): picture 846.0 s (frame rounding), **sound 845.58 s** — before the trim
fix the sound was 844.19 s (1.34 s short, drifting); now it is within 0.05 s. With the 400 ms debounce removed (F3)
the user waits about 0.6 s instead of 10 s — about 17× faster on the median, 75× on the worst cut.

## 4. Phases (each ends with tests)

### Phase 1 — measure (done)
`measure/cut-speed.js` (today vs grid, per cut), `join.js` (join breakdown, window join), `drift.js` (sound
samples per piece). Tests: results JSON in `measure/`; final grid preview picture = sound = wanted length ±1 frame.

### Phase 2 — grid pieces with their own sound (F1 + F2), Rust `preview/plan.rs` + `preview/mod.rs`
`pieces(span)` → head / whole 4 s chunks / tail in whole frames (sum = `frames(span)`); `piece_args` = today's
`clip_args` + PCM sound of exactly its frames (`apad`+`atrim`), picture ended by `trim=end_frame` (not
`-frames:v`); `.mov`; name keyed by (VERSION, path, start ms, frames, size, encoder); join = concat `-c copy`, no
graph, no `+faststart`. Bump `VERSION`.
Tests: unit — pieces are whole frames and sum to the span; a cut changes ≤ 2 piece names; a whole chunk's name
doesn't depend on the span around it; join args have no filter graph and no faststart. Integration — a 60 s
source, 5 cuts: preview picture and sound lengths equal `placed()` to the frame, sound sample count exact; each cut
renders ≤ 4 new pieces.

### Phase 3 — window preview first, full preview behind it (F5)
`preview` command gains `around` (edit time of the cut): render the missing pieces, join the window (±60 s, whole
parts' pieces) → answer `{file, map}` at once, then join the full preview and answer again (event). `preview.js`
keeps the newest preview for the edit; `current()` returns it; `player.js viaPreview` already falls back to the
source where the map has no spot. Tests: Rust — window preview's map covers exactly its pieces; node — preview.js
takes the window then the full answer, drops answers for older edits; the player plays from the source outside the
window's map.

### Phase 4 — UI: no debounce for discrete cuts (F3), stay in the old preview (F4)
`preview.js changed({drag})`: render at once for a discrete edit, 150 ms for drags. `player.js:321`: on an edit
while the preview plays, keep it and skip the new cut via the old map until the new preview swaps in at the same
edit time. Tests: node unit tests with fake timers (render starts at 0 ms for a click, once after a drag); skip
mapping in the player.

### Phase 5 — release and real check
Version bump, build, install, update site; a real 15-min recording, 20+ cuts; the app log times each edit (click →
window preview ready). Tests: `npm test` + `cargo test`; log shows every cut ≤ 0.8 s and the median ≤ 0.6 s;
close the update folder.

## 4b. What shipped (0.1.13, released and installed 2026-11-30)
- [x] Phase 2 — grid pieces with their own sound, copy-only join; drift fix; extra-frame fix (fps start_time=0).
- [x] Phase 3 — `around`: window preview first (±60 s), whole preview after; player plays the window and moves on
  to the whole preview (or the source) at its end.
- [x] Phase 4 — F3: a click or key edit renders at once, 150 ms only while dragging. F4 (keep playing the old
  preview on an edit) **not done**: the source plays on as before, so a short jump can still show at an edit.
- [x] Phase 5 — 0.1.13 on magiccut.erdman.xyz and in /Applications. Timing test on the shipped code
  (`preview::tests::cut_speed_on_a_15_min_recording`, ignored; run by name): 15-min source, 22 cuts one by one,
  edit → window preview **median 0.49 s, worst 0.54 s** (VideoToolbox). Before: median 10.3 s, worst 57 s.
  The whole preview after each cut: 0.55–0.62 s, in the background. First open of a 15-min file: 48.9 s (225 pieces).
  Caveat: the source is generated, not a real recording; the app log line `preview … window a-b s, in X s` times
  real use.

## 5. Next floor (not in this plan)
What's left per cut is ~0.25 s of ffmpeg + VideoToolbox start-up per piece and the encode of ≤ 4 s. Later options:
copy the piece's tail instead of re-encoding it (the tail of a cached chunk cut at a frame needs no encode with no
B-frames), and re-encode only from the cut to the next keyframe (≤ 1 s); or a long-lived encoder process. Expected
~0.3 s per cut.
