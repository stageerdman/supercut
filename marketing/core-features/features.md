# Magic Cut: core features (final v2)

Steve · 2026-12-01. v1 was the draft. v2 applies Columbo's first-visitor test (`first-visitor-test.md`).
Tone follows `marketing/one-liner/`: plain words, the stumble/take vocabulary, no jargon, no speed claims.

## The section in one breath
The headline promises a clean video from a messy recording. Three rows prove it, in the order of the user's evening:
**the mess goes → you can cut anything yourself → nothing goes without your OK.** One quiet line about privacy
closes the section.

Who it's for: a solo creator who talks to camera, edits on a MacBook the same evening, and knows CapCut and
Descript. Their fear is that the AI cuts something it shouldn't. That's why row 3 exists.

All three rows describe features that are built and shipped today.

## Order on the page (final)

| # | One-liner | Picture (in `marketing/core-features/images/`) |
|---|---|---|
| 1 | Say it twice. Post it once. | `01-best-take` (.webp still, .png fallback, .mp4/.webm loop) |
| 2 | Delete a word. It's gone from the video. | `02-delete-a-word` (same four files) |
| 3 | Every cut, your call. | `03-every-cut` (same four files) |
| — | Transcribed on your Mac. Your video never leaves it. | closing line, no picture |

How to use the pictures: show the WebP still (2400 × 1920, display at 1200 × 960 or smaller) with the PNG as a
fallback. Play the 3 s muted loop (WebM, then MP4) once when the row scrolls into view, then rest on the last frame.
The last frame is the still, so there's no jump. With reduced motion turned on, show only the still.

---

## 1 · Magic Cut keeps your best take

**Say it twice. Post it once.**

Press ✦ Magic Cut and it reads your whole recording. It cuts the false starts, the ums and the long pauses, and it
keeps the last good take of every line you said twice.

**Picture:** `01-best-take`. Two transcript lines. The false start "So today I wanna mm sorry, let me start
again." gets a coral strike, the retake stays bright, and the app's own tooltip explains why.

*Changed in v2:* cut "A 'no, no' you meant stays in." A first-time visitor can't parse it (Columbo, row 1).

---

## 2 · Edit the video by editing the words

**Delete a word. It's gone from the video.**

Your recording becomes text you can read. Select any words and press Delete: the video is cut there, and the
pauses around them close up. Changed your mind? Press Delete again and they're back.

**Picture:** `02-delete-a-word`. One transcript line sits above the timeline directly beneath it. "um" is selected
and ⌫ is pressed, and the word and its stretch of video are cut together.

*Changed in v2:* "tidied" became "the pauses around them close up", and "press it again" became "Changed your mind?
Press Delete again". The still now keeps the ⌫ key visible so it shows the action, not only the result (Shutter
re-render).

---

## 3 · Check every cut before you post

**Every cut, your call.**

Magic Cut walks you through each cut and plays the moment around it, so you hear exactly what changes. Press ✓ to
accept the cut, or put the words back. Each cut you accept turns green.

**Picture:** `03-every-cut`. The words being cut, the review bar with ✓, and the app's own "Restore ⌫". Some cuts
are accepted (green) and one has its words back. That's the choice, shown.

*Changed in v2:* "Review … plays the join" became "walks you through each cut and plays the moment around it". "Press
✓ to keep it" became "Press ✓ to accept the cut", because "keep it" read as "keep the words", the opposite meaning.
The picture is being re-rendered to show the words and both choices (Shutter).

---

## Closing line (not a row)

**Transcribed on your Mac. Your video never leaves it.**

Small, centred under the three rows, `textSecondary`. This is true as written: transcription runs on the Mac
(Parakeet). When you press Magic Cut, only the transcript's text goes to Claude, and the app says so on the first
run. Never shorten it to "nothing leaves your Mac" or "works offline".

---

## Considered and left out
| Feature | Why not a row |
|---|---|
| Swap in your mic's sound ("Your good mic, lined up by itself.") | Cut in v2. The picture must show a real second mic recording locking into sync, and none exists yet. Three strong rows beat four uneven ones. It can come back as row 4 once a real mic take is recorded and rendered (spec in `pictures.md`). |
| Private, on-device transcription | A reassurance, not something you do. It closes the section as one line. |
| Rules ("teach it your taste") | Used after a disappointing first run, not the reason people switch. |
| Notes, snapping, fixing words, missed words | Craft that keeps editing calm. It shows in the product, not on the page. |
| Export, home screen, auto-updates | Every editor is expected to have these. |
| Two-person calls | Not today, because there are no speaker turns. No row may hint at interviews. |

## Honest limits these words respect
- Solo talking-head video only.
- No time promise anywhere ("tonight", "seconds" and "instantly" are out).
- Magic Cut needs a Claude sign-in. The page's download/setup part should say so, not this section.
- Keeping the last good take isn't unique (Gling does it too). We prove it; we don't claim we were first.
