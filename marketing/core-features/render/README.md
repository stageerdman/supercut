# Core-feature pictures: render

Renders the feature pictures (spec: `../pictures.md`) from the **real app**. `src/index.html` runs in Chromium on
the loop video's demo seed: the real words, the real Magic run, and the real footage
(`../../loop-video/render/work/raw.webm`, which must exist; the loop-video render makes it). Each frame crops the
app's own pixels into cards on `stage.html`. The only things added are the overlays the spec names: picture 1's
tooltip (its text is read from the app) and picture 2's key cap.

## Run

```
node marketing/core-features/render/pics.mjs            # pictures 1, 2, 3 -> ../images/
node marketing/core-features/render/pics.mjs 3          # just one
node marketing/core-features/render/pics.mjs 3 --at 0 1050 2983   # check stills only -> work/at/
```

Dependencies (Playwright Chromium, ffmpeg) are shared with the loop video (`deps.mjs`). `work/` is scratch space and
is gitignored. `probe.mjs` logs the app's geometry, which is used to choose crops.

## Out (`../images/`)

| File | What |
|---|---|
| `NN-name.png` / `.webp` | the hero still (the last frame), 2400 × 1920 (2× retina), WebP q90 |
| `NN-name.mp4` / `.webm` | the motion, 1200 × 960, 60 fps, 3 s, no audio (H.264 faststart / VP9) |

- `01-best-take`: Magic strikes the false start; the real tooltip on "sorry,".
- `02-delete-a-word`: click "um", press ⌫, and the word and its stretch of the timeline are cut together.
- `03-every-cut`: in cut review, ✓ turns the stop's cuts green and the counter moves to the next stop.

## What is staged

- The view: window sizes, the zoom and scroll of the timeline (set with the app's own zoom slider and scroll),
  playback paused at each step, and CSS transitions turned off so frames are exact.
- Picture 1: the strike is revealed word by word (inline style) to animate the app's own end state.
- The cards, the padding in each panel's own colour, the tooltip and the key cap.

Everything else (text, cuts, hatches, badges, counters, the hint) is the app's own pixels. Where the app differs
from the spec, see "As rendered" in `../pictures.md`.
