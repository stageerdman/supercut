# Magic Cut: the presentation page plan

Steve · 2026-12-03 · The build brief for Jony. Roadmap and tests:
`updates/2026-12-03 PRESENTATION PAGE - OPEN/update v1.md`.

## The vision in one line
A solo creator opens one black page and in ten seconds knows this: **I can stumble on camera, and only my best take
will be left.** Everything else on the page proves that line.

**Who it's for:** someone who talks to camera, edits on a MacBook, and knows CapCut and Descript. Their fear is that
an AI will cut something it shouldn't. **What they remember:** *Stumble all you want. Only your best take stays.*

**What it is:** one local file, `marketing/page/index.html`. It opens by double-click and makes no network
requests. No web fonts, no analytics, no URLs, no download link. Never published.

## Story order: four screens, one idea each

| # | Screen | Job | Feeling |
|---|---|---|---|
| 1 | **Hero**: one-liner, sub-line, the film | The promise, shown working | "That's me. That's my mess." |
| 2 | **Three proofs**: one row per feature | Proof, in the order of the user's evening: the mess goes → you can cut anything yourself → nothing goes without your OK | "It does what it says, and I stay in charge." |
| 3 | **Privacy line**, one quiet sentence | Removes the last doubt | "And it stays on my Mac." |
| 4 | **Closing**: the film's sign-off + the call | The payoff and the next step | "Show me again." |

Three key points, no more. Cut on purpose: a nav bar, a feature grid, pricing, testimonials, an FAQ, a footer full of
links, the mic row, rules, notes and export. None of them serve the line.

---

## Copy: final, word for word

The check script compares the page against this block. Change it here first.

```copy
[title] Magic Cut: Stumble all you want. Only your best take stays.
[meta description] Magic Cut cuts the ums, pauses and false starts out of your talking video and keeps the take you got right. You check every cut before you post.

[wordmark] Magic Cut

[hero h1, line 1, grey] Stumble all you want.
[hero h1, line 2, white] Only your best take stays.
[hero sub] Talk to camera and start over as often as you like. Magic Cut for Mac cuts the ums, pauses and false starts, and keeps the take you got right. You check every cut before you post.
[hero video label] Magic Cut demo: a talking-head recording is cut down to its best take.
[sound button] Sound on / Sound off
[pause button] Pause / Play

[row 1 h2] Say it twice. Post it once.
[row 1 body] Press ✦ Magic Cut and it reads your whole recording. It cuts the false starts, the ums and the long pauses, and it keeps the last good take of every line you said twice.

[row 2 h2] Delete a word. It's gone from the video.
[row 2 body] Your recording becomes text you can read. Select any words and press Delete: the video is cut there, and the pauses around them close up. Changed your mind? Press Delete again and they're back.

[row 3 h2] Every cut, your call.
[row 3 body] Magic Cut walks you through each cut and plays the moment around it, so you hear exactly what changes. Approve the cut, or press Delete to put the words back. Each cut you approve turns green.

[privacy] Transcribed on your Mac. Your video never leaves it.

[closing h2, line 1, grey] Record messy.
[closing h2, line 2, white] Post clean.
[closing sub] Magic Cut for Mac.
[closing button] Watch it with sound
[closing fine print] For macOS 13 or later. Magic Cut uses your Claude account to choose the cuts.
```

Copy rules (inherited, keep them): no time promise ("seconds", "instantly", "tonight", "one click" are out). Never
"nothing leaves your Mac" or "works offline". No hint of interviews or two-person calls. Say "Magic Cut" (two words)
and use the ✦ glyph as written. Name only the keys the pictures show (row 3 shows Delete, so no ✓ key). Typeset apostrophes as curly (’) on the page; the check script treats ' and ’
as the same.

**Why the fine print:** it's the honest limit (the Claude sign-in), and `features.md` says the closing part must say
it, not the rows. 13.0 is `minimumSystemVersion` in `src-tauri/tauri.conf.json`.

---

## Assets: all existing, linked relatively (no copies)

From `marketing/page/index.html`:

| Use | Path | Notes |
|---|---|---|
| Hero film, first source | `../loop-video/final/magiccut-loop_1080p.webm` | 4.4 MB, VP9 + Opus |
| Hero film, fallback | `../loop-video/final/magiccut-loop_1080p.mp4` | 6.9 MB, H.264 + AAC (Safari) |
| Hero poster | `../loop-video/final/magiccut-loop_poster.jpg` | frame 0, shown before play and under Reduce Motion |
| Row 1 still | `../core-features/images/01-best-take.webp` (+ `.png` fallback) | 2400 × 1920, 5:4 |
| Row 1 motion | `../core-features/images/01-best-take.webm` (+ `.mp4`) | 3 s, no audio, last frame = still |
| Row 2 still / motion | `../core-features/images/02-delete-a-word.{webp,png,webm,mp4}` | same |
| Row 3 still / motion | `../core-features/images/03-every-cut.{webp,png,webm,mp4}` | same |
| Closing mark | `../../src-tauri/icons/128x128@2x.png` | the app icon, shown at 96 × 96 CSS px |
| Favicon | `../../src-tauri/icons/32x32.png` | |

Don't make any new art. If an asset looks wrong on the page, the fix goes to its own pipeline
(`marketing/core-features/render/`, `marketing/loop-video/render/`), never a hand-edit.

**Alt text** (screen readers get the story; the motion is decorative):
- Row 1: `In the transcript, the first try "So test. So today I wanna mm sorry, let me start again." is struck out; the retake "So today I wanna show you how I edit a whole video" stays. A note on the cut says: False start, redone in next line.`
- Row 2: `The word "um" is deleted from the line "And then I um I let it cut." and, at the same moment, the same spot on the video's timeline below is cut out.`
- Row 3: `Reviewing cuts: the accepted cuts on the timeline are outlined in green, the filler word "um" has been put back into its sentence, and the review reads: All done, 5 of 6 approved.`
  (This replaces the old alt in `pictures.md`, which describes picture 3 as it was before the re-render.)
- Closing icon: `""` (decorative; the words next to it say the name).

---

## Look: one system, borrowed from the hero mockup

- **Background `#000` everywhere.** The pictures' backdrop is `#000` too, so they melt into the page with no box.
- **Type:** the system font only (`-apple-system, "SF Pro Display", …`, as in the mockup). Four sizes:
  | Role | Desktop | Phone (≤ 860 px) | Weight / tracking |
  |---|---|---|---|
  | Display (hero h1, closing h2) | `clamp(36px, min(5.2vw, 8vh), 88px)` | `clamp(36px, 10.5vw, 56px)` | 700, −0.035em, lh 1.05 |
  | Row headline (h2) | `clamp(32px, 3.6vw, 56px)` | 32px | 700, −0.03em, lh 1.08 |
  | Body (sub-lines, row body) | `clamp(17px, 1.35vw, 21px)` | 17px | 400, lh 1.45 |
  | Small (privacy, fine print, wordmark) | 15–17px | 15px | 400 / 600 for the wordmark |
- **Colour:** ink `#f5f5f7`, dim `#86868b`, hairline `rgba(255,255,255,.10)`. The grey-then-white split from the hero
  repeats in the closing ("Record messy." grey, "Post clean." white), so the page opens and closes in the same voice.
  **No coral in the page's own chrome**: coral means "cut" and lives only inside the pictures.
- **Spacing:** one vertical rhythm. Each section's padding is `clamp(96px, 16vh, 200px)` top and bottom. Max text
  measure 34em.

## Layout, section by section

**1 · Hero.** Take `marketing/one-liner/hero/index.html` as is: the wordmark top-left, the centred h1 + sub, and the
film in a rounded 16:9 frame with the sound button. Change only what the page needs: the asset paths, and an
`id="film"` so the closing button can find it. Film: `autoplay muted loop playsinline preload="auto"`. Under
Reduce Motion, no autoplay: show the poster with a round play button in the centre.

**2 · Three rows.** Each row is one screen-height moment (`min-height: 80vh`, content centred vertically).
- Desktop (> 860 px): a two-column grid. **Text on the left** (columns 1–5 of 12, starting at the page's side
  padding), **picture on the right, flush to the viewport's right edge** (columns 6–12, no right padding). The card
  inside each picture bleeds off its right edge by design, so it should bleed off the screen. Same side for all three
  rows; don't alternate (see the wiki). The picture keeps 5:4 and is at most 1200 px wide; past that, the black
  backdrop simply continues.
- Phone: text first, then the picture at full viewport width (edge to edge, still flush right), 24 px apart.
- The h2 sits above the body with 16–20 px between them. No numbers, eyebrows or icons above the headline.
- Markup per picture: `<video muted playsinline preload="metadata" poster="NN.webp">` with WebM then MP4 sources,
  and inside it the `<picture>` (WebP, PNG) fallback carrying the alt.

**3 · Privacy line.** Centred, Small size, dim, about 120 px below row 3. Nothing else: no icon, no box.

**4 · Closing.** Centred, a near-full screen. Top to bottom: the app icon (96 px), the display h2 in two lines (grey /
white), the closing sub (Body, ink), the button, then the fine print (Small, dim) 24 px under it.
Button: a white pill, black text, 17px/600, 48 px tall, 28 px side padding, a play glyph (▶ drawn as SVG) before the
words. Hover: 92 % white. Focus: a 2 px white ring at 3 px offset.

## Motion: calm, few, purposeful

- **Feature pictures:** each video plays **once** when the picture is 50 % in view, then rests on its last frame
  (= the still, so nothing jumps). It replays only after it has left the viewport completely. **Never loop.**
- **Text:** each row's text fades up 12 px → 0 over 400 ms ease-out as it enters, once. Nothing else animates on
  scroll: no parallax, no pinning, no scaling.
- **Closing button:** smooth-scrolls to the hero, then sets the film to `currentTime = 0` and `muted = false`, plays
  it, and flips the sound button to "Sound off". This is the page's surprise: the visitor asked for the ending and
  gets the whole film again, with the voice, ending on *Record messy. Post clean.*, the same line they just read.
- **Reduce Motion:** no autoplay anywhere; stills only in the rows; no fades; the closing button jumps (no smooth
  scroll) and plays the film, because the visitor asked for it.

## Back of the fence
- One file, inline CSS and JS, no frameworks, no build step. Semantic: `header`, `main`, `section` with `h1` →
  `h2`, real `button`s, `lang="en"`.
- Load order: the hero poster and film first. Row videos are `preload="metadata"` and load fully when they come close
  (an IntersectionObserver with a 50 % root margin), so the first screen isn't waiting on 400 KB of row loops.
- Retina-sharp: the stills are 2400 px for a ≤ 1200 px box. The icon is the @2x file.
- Works on `file://` in Safari and Chrome. No console errors. No horizontal scroll at any width from 360 px up.
- Contrast: dim `#86868b` on black is 5.7 : 1. Never go lighter than that for text.

## Done means
The five phases in the update are ticked, `marketing/page/check.mjs` is green, and Steve has gone through the page in
Safari and Chrome at laptop and phone sizes and signed it off.
