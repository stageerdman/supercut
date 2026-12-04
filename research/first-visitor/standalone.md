# First-visitor test: the one-file page, offline

Columbo · 2026-12-04 · File: `marketing/page/standalone/index.html` (4.54 MB, commit 38934ec)

## How
`node research/first-visitor/walk-standalone.mjs` copies the file **alone** into a new empty temp folder, opens it with
the **network off**, and walks it like a stranger at the same five sizes as my last test (1440×900, 1280×800, 820×1180,
390×844, 360×740), in **Chromium and WebKit** (Safari's engine). The live page (`marketing/page/index.html` with its
folders) is opened next to it at the same size for comparison. It also runs a slow phone (CPU slowed 4× and 6×).
Shots (Chromium) are in `standalone-shots/`, with the same names as `shots/` from the last test.
`probe-standalone.mjs` is the follow-up for the two flags below. I also ran `check.mjs --standalone` in both engines.

## Verdict: it looks and behaves like the live page. Ship it.
- **Looks the same.** At every size and in both engines, 12 key parts (headline, sub-line, film, pause and sound
  buttons, the three rows, privacy line, closing, icon, button) sit in exactly the same place and size as on the live
  page, to the pixel. The closing screen is pixel-identical. The first-5-seconds shots match the last test's.
- **Videos play.** The film plays from the file itself at 5 s in all 10 runs. Each row clip starts within 0.8 s of
  scrolling in, plays once and rests on its last frame. "Watch it with sound" rewinds the film and plays it with sound.
- **Pictures load.** Every picture decodes. Nothing is asked from outside: no requests and no console errors.
- **Load feels quick.** The film is moving 0.07–0.5 s after opening (Chromium; the slowest was the first cold run at
  1440) and about 0.2 s in WebKit. On the slow phone the first paint comes at 0.14 s (4×) and 0.16 s (6×), and the film
  moves at 0.33–0.37 s. Nobody will notice that it's a 4.5 MB file.
- **Checks:** `check.mjs --standalone` passes 53 of 54 in both engines. The one miss is explained in point 3 below.

## Flags (none is visible to a visitor)
1. **NOTE · Privacy screen isn't pixel-identical.** Cause: the bottom of row 3's resting frame shows on that screen.
   The live page plays the WebM copy and the one file plays the MP4 copy, so the compression differs by a few pixels.
   The privacy line on its own is pixel-identical, and the two frames look the same side by side. No fix needed.
2. **NOTE · WebKit logs one "cancelled" request.** It happens every time on "Watch it with sound": rewinding the film
   cancels a half-finished read of the film's own in-file bytes. This is normal seek behaviour. Nothing shows on screen
   and there's no console error. No fix needed.
3. **SHOULD (team, not visitor) · The up-to-date check fails in a fresh checkout.** `check.mjs --standalone` counts
   "the file is up to date with the source page" as **failed** when the git-ignored media cache
   (`standalone/media/`) is missing, and that's true of every new checkout. Fix: report it as *skipped* (not failed)
   when the cache is missing. Or run `node marketing/page/standalone/build.mjs` first, which takes a few minutes. Owner:
   Shutter.

## Watch out: how the file will really be opened (not tested here)
The file is perfect when double-clicked in a desktop browser. But people will often get it as an **email or chat
attachment and tap it on a phone**. iPhone Mail and Gmail's web preview show .html attachments in a preview pane that
may not run scripts. If so, the film and clips wouldn't load there (the stills should still show). The visitor would
see a still page with dead buttons and think it's broken. That's outside what a headless browser can test.
Open question for the team: should the sender say "download and open in your browser", or should we test it on a real
iPhone and in Gmail?
