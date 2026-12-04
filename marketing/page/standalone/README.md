# Magic Cut: the one-file page

`index.html` here is the whole presentation page in one file: the hero film, the three feature clips, every still,
the app icon and the favicon are built in. Send it on its own, double-click it, it works offline.

**Never edit `index.html` by hand.** It is built from `../index.html` (the source page) by `build.mjs`.
The plan behind it: `plan.md`.

## Rebuild (after the source page or any picture/video changes)

```sh
npm install --prefix marketing/loop-video/render        # once: ffmpeg + Playwright
node marketing/page/standalone/build.mjs                # writes marketing/page/standalone/index.html
```

Step 1 re-encodes the film to 1080p30 H.264 + AAC (≤ 3.0 MB, SSIM ≥ 0.97 vs the source) and the poster to WebP
(≤ 60 KB) into `media/` (git-ignored cache, redone only when a source changes; the first run takes several minutes).
Step 2 inlines everything and writes the file. Same inputs give a byte-identical file. The build fails if the source
page changed in a way it doesn't know (each replacement must match exactly once) or if any outside reference is left.

`node marketing/page/standalone/build.mjs --media` runs only step 1 and prints the film/poster report.
`node marketing/page/standalone/frames.mjs [seconds …]` writes source-over-re-encode frame pairs to `shots/` for an
eye check of the film's text.

Last build (2026-12-04): film CRF 27 → 2.76 MB, SSIM 0.9936, 25.10 s (source 25.11 s), AAC 96 kb/s; poster WebP
53 KB; the whole file **4.54 MB**.

## Check

```sh
npx --prefix marketing/loop-video/render playwright install chromium webkit   # once
node marketing/page/check.mjs --standalone            # Chromium
node marketing/page/check.mjs --standalone --webkit   # WebKit (Safari's engine)
```

The check copies the built file alone into a fresh temp folder, opens it with the network off, and runs every check
of the source page plus: every reference is a `data:` URL, no outside path is left, the file is ≤ 5.0 MB, the film and
all three clips play from their embedded bytes, every picture decodes, and a rebuild gives the same bytes.
Shots land in `shots/chromium/` and `shots/webkit/` (git-ignored).

## How it's put together

- Pictures are `data:image/webp|png;base64,…` in their usual `poster`, `src` and `href` attributes.
- Videos (one MP4 each, no WebM) sit once at the end of the file as
  `<script type="application/octet-stream" id="m-…">`. A small loader in `<head>` (`media(id)`) turns a block into a
  `blob:` URL. The film gets its `src` once the page is parsed; each row clip gets its `src` when it scrolls near.
