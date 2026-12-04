# Standalone page: update v1

Follow-up to `2026-12-03 PRESENTATION PAGE`. Owner: Steve (plan), Shutter (build).

## Goal
One self-contained `marketing/page/standalone/index.html` with every video and image built in. Send it as a single
file, double-click it, and it is the same page we signed off. The build brief is `marketing/page/standalone/plan.md`.

## Roadmap

### Phase 1: Plan (Steve) ✅
Inventory of every outside file the page loads (media only: no outside fonts, CSS or scripts), what is embedded,
dropped or re-encoded, the size budget (≤ 4.6 MB target, 5.0 MB cap), and how videos are embedded (base64 blocks →
`blob:` URLs, not `data:` video).
**Check:** every reference in `marketing/page/index.html` is in the plan's table; the sizes match the files in the
repo. → Done 2026-12-04.

### Phase 2: The film re-encode (Shutter) ✅
`build.mjs` step 1: encode `magiccut-loop_1080p.mp4` to `standalone/media/film.mp4` (1080p, 30 fps, H.264 + AAC,
faststart) and the poster to WebP.
**Test (a `--media` part of the standalone check, or printed by `build.mjs` and failing the build):**
- film ≤ 3.0 MB (≤ 3.5 MB only if 3.0 can't keep the SSIM; say so here), SSIM ≥ 0.97 vs the source at 30 fps;
- 1920 × 1080, H.264, has an AAC track, duration within 0.05 s of 25.13 s;
- poster WebP ≤ 60 KB, 1920 × 1080.
- Shutter looks at three frames side by side with the source (start, a cut, the sign-off) and the transcript text
  is as crisp.
→ Done 2026-12-04. `build.mjs` searches CRF from 24 (24: 3.95 MB, 25: 3.51, 26: 3.11, **27: 2.76 MB, SSIM 0.9936**).
1920 × 1080, 30 fps, H.264 + AAC, 25.10 s vs 25.11 s. Poster WebP q90, 53 KB. Frames at 3 s, 12 s and 24 s side by
side (`standalone/frames.mjs`): the timeline labels and transcript text are as crisp as the source.

### Phase 3: Build the one file (Shutter) ✅
`build.mjs` step 2: inline everything as the plan says and write `standalone/index.html`.
**Tests:** `node marketing/page/check.mjs --standalone` runs every existing check against the built file, with these
changes for that mode only:
- "every src/poster/href points at a file" becomes: every `src`/`poster`/`href`/`srcset` is a `data:` URL, and the
  file contains no `../`, no `.webm`/`.png`/`.jpg` path and no `http(s)://`;
- requests to `blob:` and `data:` are allowed; anything else that is not the page itself fails;
- rows expect one MP4 clip and one WebP still (no WebM, no PNG), same alt text;
- the file is ≤ 5.0 MB;
- **self-containment:** the check copies the built file alone into a fresh temp folder and runs from there.
Plain `node marketing/page/check.mjs` (the source page) stays 48/48 green. Running `build.mjs` twice gives a
byte-identical file.
→ Done 2026-12-04. `standalone/index.html` is **4.54 MB**. `check.mjs --standalone` (copied alone to a temp folder,
browser context offline): **54/54** in Chromium, including "every clip plays to its end from embedded bytes", "every
embedded picture decodes" and "a rebuild gives identical bytes". Source page: `check.mjs` still all green (it now
prints its count: 47 checks; the "48" quoted before was a miscount, no check was removed).
Note: the fallback `<img>` inside each row video carries the WebP a second time (a data: URL can't be shared with the
poster); that is +0.25 MB and still inside the 4.6 MB target.

### Phase 4: Safari (Shutter) ✅
The risk is WebKit: blob video, H.264, autoplay under `file://`.
**Tests:** the standalone check also runs its hero, rows, Reduce Motion and closing-button checks in Playwright
WebKit (`npx playwright install webkit` in `marketing/loop-video/render`): the film reaches `readyState ≥ 2` and
plays muted; each row clip plays once on scroll-in and rests on its last frame; the closing button restarts the film
with sound on. No console errors in either engine.
→ Done 2026-12-04. `check.mjs --standalone --webkit`: **54/54** in Playwright WebKit (blob: H.264 film autoplays muted
from file://, row clips play once and rest, closing button restarts with sound). Two WebKit-only details in the check:
buttons are reached with Option-Tab (Safari's default), and WebKit's "cancelled" on its own blob: range reads is
treated like Chromium's ERR_ABORTED on media. Headless WebKit full-page screenshots draw the paused film blank; the
first-screen shot shows it, so this is the screenshot, not the page.

### Phase 5: Sign-off (Steve)
Copy the file alone to a new folder (and AirDrop/mail it once to prove it sends). Open it in Safari and Chrome at
1440 × 900 and 390 × 844. Watch it top to bottom, press "Watch it with sound", toggle Reduce Motion.
**Check:** looks and behaves exactly like the source page; no typo, no missing picture, no blur on the film text.
