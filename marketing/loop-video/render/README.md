# Loop video render

Renders the MagicCut loop video (`../storyboard.md`) from the real footage and the real app. Nothing is mocked up:
the app shots are the real app (`src/`) running in Chromium, fed the real transcript and the real Magic run through a
stand-in for the Tauri bridge; the footage shots are the real recording, cut on the run's real joins.

## Run it

```
cd marketing/loop-video/render
npm install                 # Playwright + ffmpeg-static (once); npx playwright install chromium if asked
node prep.mjs               # work/raw.webm (player proxy) + work/waveform.json (real peaks)
node frames.mjs             # app shots 2-8 -> work/frames/ (about 3 min)
node frames.mjs --overlays  # captions + end super layers -> work/overlays/
node encode.mjs             # -> work/out/ (master .mkv, 1080p .mp4 and .webm, poster .jpg)
node check.mjs              # duration, frames and size read from the mp4 + contact sheets in work/check/
node mov.mjs                # ../web/…mp4 -> ../magiccut-loop_1080p.mov (streams copied; checks both decode the same)
```

`../magiccut-loop_1080p.mov` is the shipped v1.1 film in a QuickTime container: H.264 High 1080p60 + AAC, 29.47 s,
1768 frames, 7.26 MB, decoding identical to the web MP4. Not ProRes: transcoding the 1.9 Mb/s MP4 to ProRes would
make it about 1.5 GB (too large for git) without adding any detail.

Last render: 29.47 s, 1768 frames at 60 fps, 1920x1080; MP4 7.26 MB (H.264 High, faststart), WebM 5.34 MB (VP9);
sound −16.4 LUFS, true peak −1.2 dBFS. A frame rendered alone (`--at`) matches the same frame of a full run by eye
(not byte for byte: video decoding and font rasterising vary by a few pixels).

Needs `../footage/raw.mov` (kept out of git; 43.6 s, OBS, voice on audio track 1). Check single frames with
`node frames.mjs --at 6.3 9.8` (to `work/stills/`) and `node sheet.mjs out.jpg a.png b.png ...` (contact sheet).

## Files

| File | What |
|---|---|
| `data/words.json` | Parakeet's words and speech spans for raw.mov (the app's own model) |
| `data/magic-run.json`, `.md` | The real Magic run on those words (3 runs gave the same 6 cuts) |
| `seed.mjs` | Builds the demo project from the data; the fake Tauri bridge |
| `film.mjs` | The timeline: shots, events, supers, captions, the clean cut's spans |
| `director.html` | The stage: app iframe as a window on black, camera, pointer, tooltip, supers, captions |
| `frames.mjs` | Drives the app and writes the app frames; `--overlays` writes the caption layers |
| `encode.mjs` | ffmpeg: raw shot + app frames + clean cut + sound + captions -> outputs |
| `server.mjs` | Static server (repo root + director), with byte ranges so the player can seek |
| `probe.mjs`, `sheet.mjs` | Dev aids |

## Remaking the data

`data/` came from the app's real-videos harness (`src-tauri/src/autocut/real_videos.rs`): a clip list with the line
`raw|<absolute path to raw.mov>|0|44`, then `REAL_CLIPS=<path to that list> npm run real-videos` from the repo root.
Copy `raw.words.json` to `data/words.json` and `raw.run1.json` / `.md` to `data/magic-run.*`.

## Where the film differs from the storyboard, and why

- The real clean take is 15.3 s long (the storyboard planned about 9 s), so the app shots are shorter (3.7-14.2 s)
  and the clean cut starts in shot 8, inside the player, as the window falls away. Total 29.5 s.
- The clean cut starts at the first kept word. The app's export also keeps the 8 s of silence before the first word,
  which no one would post.
- Magic kept "The trick is no, okay": the film shows what the real run cut, as the storyboard asks.
- The counter reads "1–2 of 6" (the real run has 6 cuts; the first two are reviewed together).
- Shot 7: frames.mjs lifts the export popover to z-index 20. In the app the popover and the transcript divider are
  both z-10 and the divider comes later in the DOM, so its 1 px hairline draws across the popover (an app bug).
- Supers take an optional `x` (centre on screen) and `y` (top, with `top: true`) in film.mjs; shot 4's sits on the
  dark wall left of the speaker's head.
