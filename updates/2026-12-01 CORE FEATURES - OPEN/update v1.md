# Core features — update v1

Part 3 of 4 of the product presentation (1: loop video, done, `marketing/loop-video/`; 2: one-liner,
`marketing/one-liner/`; 3: this; 4: HTML prototype). Feature: `f-presentation-3-5-core-features-3`. Owner: Steve,
pictures with Shutter.

## Goal
An Apple-style feature section for the website: 3–5 core features of Magic Cut, each with a wow one-liner, a 1–2
sentence description of what it lets you do, and one picture that shows the feature at its best moment. Not a
screenshot of the whole app. The headline promises; this section proves it.

## Roadmap

### Phase 1 — Pick the features (research) ✅
Read the design specs (`design/`), the user model, the real-video report, the eval and the loop-video storyboard.
Check each candidate against the user's ranked goals and against what the app really does today.
**Check:** every feature picked is built and shipped (its update says so), serves one of the user model's top goals,
and is something a talking-head creator would miss. Nothing from a roadmap. 3–5 picks, in story order.
→ Done: four features plus one privacy line, in `marketing/core-features/features.md`.

### Phase 2 — Words and picture briefs ✅ (draft)
For each feature: one-liner, description, picture brief (one moment, one close-up, works on mute).
**Check, each one-liner:** ≤ 7 words · a stranger gets what it does without the picture · no jargon (AI, transcript,
timeline, filler, diarization, sync) · true today for a solo talking-head video · no speed number · doesn't repeat
the page headline word for word.
**Check, each description:** ≤ 2 sentences, says what *you* can do (benefit), one concrete detail that proves it.
**Check, each picture brief:** one moment, readable at 600 px wide on a phone, no full-app window, made from a real
run (no invented words or counts).
→ Done (draft): `marketing/core-features/features.md`.

### Phase 3 — Stranger test of the one-liners (next)
Show each one-liner as text only for 5 s to people who don't know the app (or Columbo's reasoned read as a stand-in,
marked as such). Ask "what does this let you do?".
**Check:** at least 4 of 5 answer close to the description. A line that fails takes its listed alternative, then
gets tested again.

### Phase 4 — Make the pictures (Shutter)
Render each picture from the loop-video replica and the same real Magic Cut run (`marketing/loop-video/render`), as a
still (2×, WebP + PNG) and, where the brief asks, a 3–5 s muted loop (MP4/H.264, ≤ 1.5 MB).
**Check:** each picture tells its feature in 2 s without the text beside it; same type, colours and grade as the
loop video (`design/visual-system.md`); every word and number on it came from the real run; sharp on a Retina
13" MacBook and on a phone.

### Phase 5 — Set it in the page (with part 4)
Lay the section out under the loop video: alternating picture / text rows on desktop, stacked on the phone.
**Check:** the whole section reads top to bottom as one story (mess cut → you edit by words → you check → it
sounds good → it stays yours); no row needs a second read; it loads with nothing broken on a 13" MacBook and an
iPhone. Then the final report in Reports holds all four parts.

## Status
- 2026-12-01: Phases 1–2 done (draft). Picks: **Say it twice. Post it once.** (Magic Cut keeps the best take) ·
  **Delete a word. It's gone from the video.** (edit by text) · **Every cut, your call.** (Cut review) ·
  **Your good mic, lined up by itself.** (Replace audio). Privacy closes the section as one line, not a row.
  Phase 3 next.

## Decisions
- **Four rows, not five.** Privacy is true and matters ("What leaves my Mac?" is a known hesitation), but it's a
  reassurance, not a thing you do. It closes the section as one quiet line.
- **Story order = the user's evening:** the mess goes (Magic), you take over where you want (words), you check
  (review), it sounds right (mic). Same order as the film, plus the mic it couldn't show on mute.
- **"Say it twice. Post it once." becomes a feature title,** not the headline: Columbo's test showed strangers misread
  it alone, but under a talking-head film and next to struck words, the context is set.
- **Left out:** notes, rules, snapping, fixing words, missed words, export, home screen, auto-updates. Real and
  useful, but they're how the app stays out of the way, not why someone switches.
