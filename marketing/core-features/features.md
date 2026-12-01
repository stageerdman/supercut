# Magic Cut — core features (draft v1)

Steve · 2026-12-01 · Plan and phase checks: `updates/2026-12-01 CORE FEATURES - OPEN/update v1.md`.
Tone follows `marketing/one-liner/` (plain words, the stumble/take vocabulary, no jargon, no speed claims).

## The section in one breath
The headline promises a clean video from a messy recording. These four rows prove it, in the order of the
user's evening: **the mess goes → you take over anywhere → you check every cut → it sounds like your good mic.**
One quiet line about privacy closes it.

Who it's for: a solo creator who talks to camera, on a MacBook, editing the same evening. Knows CapCut and Descript.
Afraid the AI cuts something it shouldn't.

Every row is built and shipped today (updates: Auto-cut engine, Manual editing, Cut review mode v4, Better audio swap).

## Picture rules (all four)
The exact crops, states, timings and files are in `pictures.md` (Jony); where it differs from the briefs below, it
wins (it lists each change and why).

- **One moment, close-up.** Never the whole app window. Crop to the 2–3 elements that tell the story.
- **Real run, staged frame.** Rendered from the loop video's pipeline (`marketing/loop-video/render`), the same
  footage and the same real Magic run (`render/data/magic-run.md`: 50 words, 6 cuts). No invented words or counts.
- **Works on mute and at 600 px wide.** Text in a picture must read on a phone.
- **Same look as the film:** black backdrop, `design/visual-system.md` tokens, coral `#FF6A3D` for Magic, green
  `#34C759` for approved, SF Pro. Soft window shadow on cropped panels, radius 10.
- Each is a still (2×, WebP + PNG) and, where noted, a 3–5 s muted loop (≤ 1.5 MB) that plays when it scrolls in.

---

## 1 · Magic Cut keeps your best take

**Say it twice. Post it once.**

Press ✦ Magic Cut and it reads your whole recording, cuts the false starts, the ums and the long pauses, and keeps
the last good take of every line you said twice. A "no, no" you meant stays in.

**Picture: the restart, struck.** A macro on two transcript lines, nothing else.
"~~So today I wanna mm sorry, let me start again.~~ So today I wanna show you how I edit a whole video…"
The first take in coral strike-through, `#9EA1A8`; the kept take bright `#F2F2F3`. A small app tooltip sits on the
strike: "Magic Cut: earlier take". Loop (4 s): the line starts clean and unstruck, then the coral strike draws left
to right through the first take in 300 ms, the tooltip fades in, hold. This is the film's shot 5, held longer and
larger: the one frame that says "it knows which take is the good one".

*Alternatives:* "Stumble all you want. Only your best take stays." (if the 5-second test reads "say it twice" as
cross-posting even here) · "Your best take, kept."

---

## 2 · Edit the video by editing the words

**Delete a word. It's gone from the video.**

Your recording becomes text you can read. Select any words, press Delete, and the video is cut there, with the pause
around them tidied; press it again and they're back.

**Picture: one word, two places.** A tight crop of one transcript line above a slice of the timeline directly under
it (stacked, as if the transcript sat on the timeline; a staged layout, both real elements). The word "um" in "And
then I um I let it cut." gets selected (accent highlight), a ⌫ key cap appears beside it for 400 ms, then the word
strikes grey and, in the same frame, a hatched block lands on the waveform beneath at the same spot. Loop (3 s).
The point is the *link*: text and video change together.

*Alternatives:* "Cut words. The video follows." · "Edit your video like a document."

---

## 3 · Check every cut before you post

**Every cut, your call.**

Review steps through each cut one by one and plays the join, so you hear exactly what changed. Press ✓ to keep it or
put the words back; approved cuts turn green until it says All done.

**Picture: the check turning green.** A crop of the player's bottom edge, the review bar docked under it
(‹ ▶ ✓ › and "2 of 6"), and the timeline zoomed onto one cut. Loop (4 s): the playhead crosses the join, ✓ is
pressed (120 ms), the coral hatch on that cut turns to a green check, the counter steps "2 of 6" → "3 of 6" and the
timeline slides to the next cut. Ends on a frame where green checks line the cuts behind. No pointer needed; the
press shows on the button.

*Alternatives:* "Nothing gets cut without you." · "See every cut. Keep the ones you like."

---

## 4 · Swap in your mic's sound

**Your good mic, lined up by itself.**

Drop your mic recording anywhere on the window and Magic Cut matches it to the video by sound and swaps it in. No
clap, no sync button: just watch the lips, and nudge a frame if you want.

**Picture: two waveforms locking.** The page is muted, so the picture shows the sync. Two thin waveforms on black,
the camera's (grey, thin and noisy) on top, the mic's (coral, full and clean) below, offset by about a second.
Loop (4 s): the mic waveform slides and snaps into line with the camera's peaks (200 ms, no bounce), a hairline
joins one pair of matching peaks, then the camera waveform fades and the mic one takes its place on the track.
Status text underneath, from the app: "Mic audio lined up". Optional inset, top-left: a small crop of the
speaker's mouth on the same frame, to tie sound to lips.
Built from real waveforms (`render/work/waveform.json` for the camera; the mic file must be a real second recording
of the same take; if there isn't one, Shutter records one, never a fake offset of the same file).

*Alternatives:* "Better sound. Zero syncing." · "Drop in your mic. It lines up."

---

## Closing line (not a row)

**Transcribed on your Mac. Your video never leaves it.**

Small, centred under the four rows, `textSecondary`. True as written: transcription runs on the Mac (Parakeet);
when you press Magic Cut, only the transcript's text is sent to Claude, and the app says so on the first run. Never
shorten it to "nothing leaves your Mac" or "works offline".

---

## Considered and left out
| Feature | Why not a row |
|---|---|
| Private, on-device transcription | A reassurance, not a thing you do: it closes the section as one line. |
| Rules ("teach it your taste") | Goal #6 in the user model: used after a first disappointing run, not why people switch. |
| Notes, snapping, fixing words, missed words | Craft that keeps editing calm. Shows in the product, not on the page. |
| Export, home screen, auto-updates | Expected of any editor. |
| Two-person calls | Not today: no speaker turns. No row may hint at interviews. |

## Honest limits these words respect
- Solo talking-head video only (row 1 and 2 copy says "your recording", "you said").
- No time promise anywhere ("tonight", "seconds", "instantly" are out).
- Magic Cut needs a Claude sign-in; the page's download / setup part should say so, not this section.
- "Keeps the last good take" isn't unique (Gling does it too): we prove it, we don't claim a first.

## Next
Phase 3: 5-second stranger test of the four one-liners (text only). Phase 4: Shutter renders the four pictures.
