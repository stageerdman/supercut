# Core-feature pictures: render

Renders the feature pictures (spec: `../pictures.md`) from the **real app**. `src/index.html` runs in Chromium on
the loop video's demo seed: the real words, the real Magic run, and the real footage
(`../../loop-video/render/work/raw.webm`, which must exist; the loop-video render makes it). Each frame crops the
app's own pixels into cards on `stage.html`. The only things added are the overlays the spec names: picture 1's
tooltip (its text is read from the app) and the ⌫ key cap in pictures 2 and 3.

Before the first run in a fresh checkout: `npm install` and `npm run css` at the repo root (the app's `src/app.css`
is build output; without it the app renders unstyled).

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
| `NN-name.mp4` / `.webm` | the motion, 1200 × 960, 60 fps, 3 s (picture 3: 4 s), no audio (H.264 faststart / VP9) |

- `01-best-take`: Magic strikes the false start; the real tooltip on "sorry,".
- `02-delete-a-word`: click "um", press ⌫ (the key cap stays to the end), and the word and its stretch of the
  waveform are cut together.
- `03-every-cut` (4 s): in cut review, ✓ turns stop 3–5's cuts green, then ⌫ puts the "um" back: the end is
  "All done · 5 of 6 approved", with the struck words, green cuts and the restored word all in view.

The track cards are cropped inside the timeline's part frame: its coral ring (the current part) is not a cut.

## What is staged

- The view: window sizes, the zoom and scroll of the timeline (set with the app's own zoom slider and scroll),
  playback paused at each step, and CSS transitions turned off so frames are exact.
- Picture 1: the strike is revealed word by word (inline style) to animate the app's own end state.
- The cards, the padding in each panel's own colour, the tooltip and the key cap.
- Picture 3: the playhead parked at 5 s (out of every crop); Esc after the restore clears the selection (the app
  otherwise keeps a stale "Restore ⌫" chip over the restored word).

Everything else (text, cuts, hatches, badges, counters, the hint) is the app's own pixels. Where the app differs
from the spec, see "As rendered" in `../pictures.md`.
