# Cut speed: no more waiting 1–3 s after each cut — update v1

Goal: after a cut is added or changed, the preview with that cut plays at once (target ≤ 0.3 s from click to the
new preview, and the player never jumps back to the source to wait).

## Where the time goes today (code + the app's own log)

One edit, from click to "the cut plays right":

1. **Debounce** — `src/ui/preview.js` `WAIT = 400` ms before a render even starts.
2. **Clip re-encode** — Rust `preview` (`src-tauri/src/main.rs`) → `preview/mod.rs render()`: every kept span whose
   (start, frames) changed gets a NEW clip. A cut inside span X makes two new clips, X1 and X2, and each one
   re-encodes its WHOLE length from the proxy (`h264_videotoolbox`, `-threads 2`, fps/scale/pad). The cost grows with
   the length of the span the cut lands in, not with the cut: a cut in a 5-minute span re-encodes ~5 minutes.
3. **Join** — `preview/plan.rs join_args`: the concat demuxer copies every clip's picture, but the sound of the WHOLE
   edit is decoded again from the proxy through a filter graph (`atrim` per span) into PCM, then `+faststart`
   rewrites the whole file once more. The cost grows with the length of the whole video, on every edit.
4. **Player** — `src/ui/player.js:321`: as soon as the edit changes, the player leaves the preview and plays the
   source (proxy), seeking over each cut (WebKit freezes ~0.3–1 s per seek); the new preview is only used at the
   next play/seek.

Real log (`logs/magic-cut.log`, "Pecka Final.mov", 561 s, 1112x720 proxy, Hardware): join-only edits 0.7 s at
13–16 spans; edits with 1 new clip 1.8–3.4 s; early edits (long spans) 8–33 s. That is the user's 1–3 s.

## The fix (to be confirmed by the spike in `measure/`)

- **F1 grid chunks** — a span's picture is no longer one clip but pieces on a fixed time grid of the source (every
  C seconds, e.g. 4 s): a head piece up to the first grid line, whole grid chunks, a tail piece. Whole chunks are the
  same file whatever the edit, so they stay cached; a cut only re-encodes the ≤ 2 pieces it touches (≤ 2·C s of video,
  in parallel). Same encoder for every piece → the join stays the concat copy it is today. Bonus: the first preview
  of a long video renders in parallel chunks instead of one long ffmpeg.
- **F2 sound per piece, join = pure copy** — each piece carries its own sound cut to its own frames (PCM), so the join
  decodes nothing; no `+faststart` (a local file the app plays itself).
- **F3 debounce** — 400 ms → 0 for a discrete cut (button, key, AI cut); keep a short wait only while dragging an edge.
- **F4 stay in the preview** — on an edit the player keeps playing the old preview and jumps over the new cut in it
  (a seek inside the preview) until the new preview is ready, instead of leaving to the source.

Rejected for now: copying the proxy's own GOPs into the preview (needs a CFR proxy with the exact clip encoder's
settings and identical SPS — fragile in WebKit); an MSE/HLS playlist of proxy GOPs (no render at all, but mid-GOP
starts still need re-encoded heads, and MSE in WKWebView is the riskiest path).

## Phases

### Phase 1 — measure (this spike)
`measure/cut-speed.js`: a synthetic 15-min 1112x720 H.264 proxy-like file (keyframe every 1 s, AAC), 20+ cuts made
one by one; for each cut, time today's pipeline and the F1+F2 pipeline, check picture and sound length to the frame.
Tests: results in `measure/results-cut-speed.json`; both pipelines' outputs have picture = sound = wanted length
(±1 frame).

### Phase 2 — grid chunks (F1) in `preview/plan.rs` + `preview/mod.rs`
`pieces(span)` → head/chunks/tail on the grid (in whole frames at 30 fps, sum of pieces = the span's frames);
`clip_name` keyed by piece; `render` makes missing pieces, joins all pieces. Bump `VERSION`.
Tests: unit — pieces are whole frames, sum to `frames(span)`, a cut changes ≤ 2 piece names per side, a whole chunk's
name doesn't depend on the span around it; integration (`render_for_measure`-style) — a 60 s source, 5 cuts, the
preview's picture and sound lengths equal `placed()` to the frame; each cut renders ≤ 4 new pieces.

### Phase 3 — sound per piece, join = copy (F2)
Each piece also holds its PCM sound (`atrim` of its own frames, `apad`), the join is `-c copy`, no `+faststart`.
Tests: unit — join args have no filter graph and no `faststart`; integration — sound in step to the sample at every
cut (same check as `join-sound.js` c), a 15-min preview joins in < 0.15 s.

### Phase 4 — UI: no debounce for discrete cuts (F3), stay in the old preview (F4)
`preview.js`: `render()` right away for a discrete edit, 150 ms for drags. `player.js`: on an edit while the preview
plays, keep it and skip the new cut inside it via the old map until the new preview swaps in (same time position).
Tests: node unit tests for preview.js timing (fake timers) and for the skip mapping in the player; app log shows
click → new preview ≤ 0.3 s for a cut in a long span.

### Phase 5 — release
Version bump, build, install, update site; real check on a 15-min recording with 20 cuts (app log times per edit).
Tests: `npm test` + `cargo test`; log shows every cut ≤ 0.3 s; close the update folder.
