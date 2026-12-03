# Loop video render

Renders the MagicCut loop video v2 (`../storyboard.md`) from the real footage and the real app. Nothing is mocked
up: the app beats are the real app (`src/`) running in Chromium, fed the real transcript and the cuts that really make
the user's final cut through a stand-in for the Tauri bridge; the footage beats are the real recording (`raw.mov`)
and the user's own cut (`raw – cut.mp4`), played as it is.

## Run it

```
npm run css                 # at the repo root, once per checkout (src/app.css is gitignored; else the app is unstyled)
cd marketing/loop-video/render
npm install                 # Playwright + ffmpeg-static (once); npx playwright install chromium if asked
node prep.mjs               # work/raw.webm (player proxy), work/waveform.json (real peaks), work/foot/ (footage layer)
node frames.mjs             # beats 2-7 (3.70-15.80 s) -> work/frames/ (726 frames)
node frames.mjs --overlays  # captions + end super layers -> work/overlays/
node encode.mjs             # -> work/out/ (master .mkv, 1080p .mp4 and .webm, poster .jpg)
node check.mjs              # duration, frames and size read from the mp4 + contact sheets in work/check/
                            # copy work/out/ mp4, webm, poster into ../final/ (the deliverable folder)
node mov.mjs                # ../final/…mp4 -> ../final/…mov (streams copied; checks both decode the same)
```

`../final/` holds the final film (see its README). The `.mov` is the v2 film in a QuickTime container: H.264 High
1080p60 + AAC, 25.13 s, 1508 frames, 6.93 MB, decoding identical to the MP4. Not ProRes: it would be about 1.3 GB without adding detail.

Last render (v2): 25.13 s, 1508 frames at 60 fps, 1920x1080; MP4 6.93 MB (H.264 High, faststart), WebM 4.43 MB (VP9);
sound -16.3 LUFS, true peak -1.4 dBFS. `node measure.mjs [file]` prints where the app beats move and hold (the pacing
table in update v2.md). `node frames.mjs --range 7.85 8.4` re-renders only part of work/frames/ after a small change.

Needs `../footage/raw.mov` (43.6 s, OBS, voice on audio track 1) and `../footage/raw – cut.mp4` (the user's cut, 10.13 s), both kept out of git. Check single frames with
`node frames.mjs --at 6.3 9.8` (to `work/stills/`) and `node sheet.mjs out.jpg a.png b.png ...` (contact sheet).

## Files

| File | What |
|---|---|
| `data/words.json` | Parakeet's words and speech spans for raw.mov (the app's own model) |
| `data/magic-run.json`, `.md` | The real Magic run on those words (3 runs gave the same 6 cuts) |
| `data/clean-words.json`, `data/film-cuts.json` | The user's cut transcribed and aligned to raw.mov (`align.mjs`); the 9 cuts that make it |
| `seed.mjs` | Builds the demo project from the data; the fake Tauri bridge |
| `film.mjs` | The timeline: beats, camera targets, events, supers, captions from the clean file's words |
| `director.html` | The stage: app iframe as a window on black, camera, footage layer, pause button, pointer, supers, captions |
| `frames.mjs` | Drives the app and writes the app frames; `--overlays` writes the caption layers |
| `encode.mjs` | ffmpeg: raw beat + app frames + the user's cut + sound + captions -> outputs |
| `layout.mjs`, `seam.mjs`, `footprobe.mjs` | Dev aids: the app's rects, the loop seam stills, a file's streams |
| `server.mjs` | Static server (repo root + director), with byte ranges so the player can seek |
| `probe.mjs`, `sheet.mjs` | Dev aids |

## Remaking the data

`data/` came from the app's real-videos harness (`src-tauri/src/autocut/real_videos.rs`): a clip list with the line
`raw|<absolute path to raw.mov>|0|44`, then `REAL_CLIPS=<path to that list> npm run real-videos` from the repo root.
Copy `raw.words.json` to `data/words.json` and `raw.run1.json` / `.md` to `data/magic-run.*`.

## Where the film (v2) differs from the storyboard, and why

- **9 cuts, 8 blocks, ~186 ms apart.** The board planned six cuts 260 ms apart. The cut list that really makes
  `raw – cut.mp4` (`data/film-cuts.json`) has 9 cuts; the first two touch (test line + false start), so the app
  draws them as one block. 8 blocks land in the same 9.70–11.00 s window, one every 186 ms.
- **Three words stay unstruck.** The app strikes every word whose timing overlaps a cut by half, so it also strikes
  "evening.", "The" and the second "I" (pause cuts overlap Parakeet's stamps for them). All three are heard in the
  user's file, so the film shows them plain and only folds away the words the file really drops:
  "So test. So today I wanna mm sorry, let me start again.", "no, okay um the trick is" and "um".
- **Timeline at 1.45×, transcript at 2.6×** (the board said ~2×): at 2× the 8 blocks (app x 16–1297) don't fit
  the frame; 2.6× makes the transcript's small text read on a phone and still keeps its lines above the super band.
- **The run answers at 9.30 s**, mid-glide with the toolbar off screen; its result (blocks, strikes, the status
  line's final text, the length readout) is held back and shown landing block by block from 9.70 s.
- **Magic's own run differs from the user's cut**: it cut "um the" but kept "no, okay … trick is". The film shows
  the user's cuts (the ones that make the final footage); see `updates/2026-12-01 LOOP VIDEO - OPEN/wiki.md`.
- **The footage layer.** Beats 2–3 and 7 draw the full-resolution footage (`work/foot/`, from `prep.mjs`) over the
  player's picture rect so the frozen frame and the clean file's first 0.8 s stay sharp as the camera moves.
