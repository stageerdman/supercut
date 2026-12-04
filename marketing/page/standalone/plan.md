# Magic Cut: the standalone page plan

Steve · 2026-12-04 · The build brief for Shutter. Roadmap and tests:
`updates/2026-12-04 STANDALONE PAGE - OPEN/update v1.md`.

## The vision in one line
**One file you can send.** Someone gets `index.html` in a message, double-clicks it, and sees exactly the page we
signed off: the film plays, the three proofs play, nothing is missing. No folder, no zip, no "keep these files
together".

## What stays the same
Everything the visitor sees. The source of truth is still `marketing/page/index.html` and the copy block in
`marketing/page/plan.md`. The standalone file is **built from** that page, never edited by hand. Same words, layout,
motion, Reduce Motion behaviour, closing surprise. `node marketing/page/check.mjs` on the source page must stay
green (48/48) the whole time.

## The output
- `marketing/page/standalone/index.html`: the one file. Committed (it's the deliverable).
- `marketing/page/standalone/build.mjs`: reads the source page and the assets, writes the file. Re-run it whenever
  the source page or an asset changes.
- `marketing/page/standalone/media/`: the re-encoded film (build cache, git-ignored).

---

## Every outside file the page pulls in today

The source page has **no outside CSS, scripts or fonts** (CSS and JS are inline, type is the system font). So the
list is media only: 20 references to 17 distinct files (12.5 MB).

| # | Use | Today (relative to `marketing/page/`) | Size | In the standalone file |
|---|---|---|---|---|
| 1 | Hero film | `../loop-video/final/magiccut-loop_1080p.webm` | 4.43 MB | **Dropped** (MP4 plays everywhere) |
| 2 | Hero film | `../loop-video/final/magiccut-loop_1080p.mp4` | 6.93 MB | **Re-encoded** to ≤ 3.0 MB (below), embedded |
| 3 | Hero poster | `../loop-video/final/magiccut-loop_poster.jpg` | 107 KB | Re-saved as WebP ≤ 60 KB, embedded |
| 4–6 | Row 1–3 motion | `../core-features/images/0N-*.webm` | 202 KB | **Dropped** |
| 7–9 | Row 1–3 motion | `../core-features/images/0N-*.mp4` | 158 KB | Embedded as is |
| 10–12 | Row 1–3 still (poster + picture) | `../core-features/images/0N-*.webp` | 184 KB | Embedded as is, once each |
| 13–15 | Row 1–3 still fallback | `../core-features/images/0N-*.png` | 439 KB | **Dropped** (`<img>` uses the WebP) |
| 16 | Closing icon | `../../src-tauri/icons/128x128@2x.png` | 6.6 KB | Embedded as is |
| 17 | Favicon | `../../src-tauri/icons/32x32.png` | 0.8 KB | Embedded as is |
| | Fonts, CSS, scripts | none outside the file | 0 | nothing to do |

**Why one format each:** the reader has a Mac (the page says macOS 13+). Safari, Chrome and Firefox on macOS 13 all
play H.264/AAC MP4 and show WebP. A second copy of every clip only doubles the file. One format, chosen for
"plays everywhere", is the simpler answer.

## Size budget

| Part | Raw | In the file (base64, ×4/3) |
|---|---|---|
| Hero film, MP4 | ≤ 3.00 MB | ≤ 4.00 MB |
| Hero poster, WebP | ≤ 0.06 MB | ≤ 0.08 MB |
| Row clips, 3 × MP4 | 0.16 MB | 0.21 MB |
| Row stills, 3 × WebP | 0.18 MB | 0.25 MB |
| Icon + favicon | 0.01 MB | 0.01 MB |
| HTML, CSS, JS | 0.02 MB | 0.02 MB |
| **Whole file** | | **≤ 4.6 MB target, 5.0 MB hard cap** |

5 MB opens in a blink from disk, fits any mail or chat attachment limit, and AirDrops instantly. Today the same page
with its folder is 12.5 MB of media spread over 17 files.

### The film re-encode (the only real work on media)
The film is 25.13 s, 1920 × 1080, 60 fps, 6.9 MB. Its picture is app UI with small text, so keep **1080p** (the hero
frame is ~2000 device pixels wide on a Retina laptop; 720p would blur the transcript text). Save bits elsewhere:
- 60 → **30 fps** (the motion is cursor, highlights and cuts; 30 is smooth for that);
- H.264 High, `-preset veryslow`, `-tune animation`, start at `-crf 24`, `-pix_fmt yuv420p`, `-movflags +faststart`;
- audio AAC 96 kb/s stereo (it's one voice).

Use the ffmpeg from `marketing/loop-video/render/node_modules/ffmpeg-static` (already a dependency; run
`npm install --prefix marketing/loop-video/render` if it's missing). Tune CRF until **both** hold:
size ≤ 3.0 MB **and** SSIM ≥ 0.97 against the source (ffmpeg `ssim` filter, source resampled to 30 fps). If they
can't both hold, quality wins up to 3.5 MB; say so in the update. Duration within 0.05 s of the source, with an audio
track (the closing button plays the film with sound).

## How it's embedded

- **Images** (poster, stills, icon, favicon): plain `data:image/webp;base64,…` / `data:image/png;base64,…` in the
  same `poster`, `srcset`, `src` and `href` attributes. They work with no JS and in every browser.
- **Videos** (film + 3 row clips): **not** `data:` URLs in `src`. Safari is unreliable at seeking and range-loading
  multi-MB `data:` video. Instead each clip sits once in the file as
  `<script type="application/octet-stream" id="m-film">BASE64</script>` (at the end of `<body>`, so the page's
  markup and CSS parse first). A small loader in `<head>` turns a block into a `Blob` (`atob` → `Uint8Array` →
  `new Blob([...], {type:'video/mp4'})`) and returns a `blob:` URL, decoded once and cached.
  - The `<video>` elements lose their `<source>` children. The film's `src` is set from the loader **in the
    existing inline script right after the film, before it calls `play()`**. That script runs before the
    base64 blocks are parsed, so the loader has to wait for `DOMContentLoaded` before it decodes, then set
    `src` and play. Each row clip's `src` is set where the page already does `v.preload = 'auto'; v.load()`.
  - The `<picture>` fallback inside each row video stays, with one WebP `<img>` (no `<source>`, no PNG) and the
    same alt text.
- `build.mjs` works on the source HTML by exact, named replacements (one per reference in the table above) and
  **fails** if any `../` path, `.webm` or `.png` reference (except the two icons, embedded as `data:`) is left.
  Output is deterministic: the same inputs give a byte-identical file.

## Done means
The roadmap's phases are ticked, both checks are green (`check.mjs` on the source page, `check.mjs --standalone` on
the built file), the file is ≤ 5.0 MB, and Steve has opened the file **copied alone to a new folder** in Safari and
Chrome at laptop and phone sizes, played the film with sound, and signed it off.
