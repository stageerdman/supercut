# Core features — the first-visitor test

Columbo · 2026-12-01 · Tests Steve's rows (`features.md`) and Shutter's rendered stills (`images/01–03`), with Jony's
spec (`pictures.md`) as the reference.
**Method: reasoned, not observed.** No real visitors saw these. I read each row the way several imagined first-time
visitors would, in their moment, looking at the **still** (the first thing that loads, and all a Reduce Motion or
slow-connection visitor ever sees). The scores are judgements with reasons. The 5-second check in `pictures.md` D is
what turns them into facts.

## Summary

- **Rank: 1 Best take (strong) · 3 Every cut (the right promise, the weakest picture) · 2 Delete a word (clear but
  familiar, and the still under-sells it) · 4 Mic (no picture, so it can't ship as a row yet).**
- **Row 1 is the section's wow.** The coral strike through the false start, the bright retake beside it and the
  app's own reason on top tell the whole story in one glance, even with the sound off and no text read. Keep it as
  it is. One word to fix in the description.
- **Row 3 carries the most important promise on the page** ("the AI won't cut what it shouldn't": the user's main
  fear) **but its picture doesn't show a choice.** It shows coral stripes with green frames, a big coral ✓ and
  "6 of 6". A stranger sees *approved*, not *your call*. No words, no "put back", nothing that says video. The
  description also has a real ambiguity: "Press ✓ to **keep it**" can read as "keep the words".
- **Row 2's still doesn't show an action.** Without the motion it is a faint grey strike on "um" above a grey hatch
  labelled "0.8 s". The link between text and timeline is there, but you have to look for it. Descript users will
  think "seen it"; CapCut users get the aha only if the motion plays.
- **Row 4: decide whether there are three rows or four.** Without a picture, the row breaks the set. Three strong rows
  beat four uneven ones (the brief allows 3–5).

## Scope

**In:** the four rows (one-liner, description, picture still) and the closing line, read by someone who has just
watched (or skipped) the hero film and scrolls down. Desktop at 600 px picture width and a 375 px phone.
**Out:** the motion clips (I judged the stills; each clip ends on its still, and many visitors never see the motion),
page layout and type, the headline (tested in `marketing/one-liner/aha-test.md`), and the download or sign-in part.

## How first visitors read a feature section

| Behaviour | Likelihood | Frequency | Reason |
|---|---|---|---|
| **Picture first, headline second, description only if hooked** | 9 | 9 | Apple-style rows train this: the eye lands on the big image, then the bold line. Most visitors never read the grey text. |
| **Scan the four headlines only, on the way to the price or download** | 8 | 8 | Visitors who are already sold, or in a hurry, on their phone. The headlines have to work as a list on their own. |
| **Look for "will it ruin my video?"** | 8 | 7 | The user model's main fear. Visitors who know CapCut's or Descript's auto-cuts look for proof of control. Row 3 is the answer they hunt for. |
| **Compare with the tool they know ("Descript does this")** | 7 | 7 | The target user knows CapCut and Descript. Familiar features get a nod, not a wow; new ones get read. |
| **See only stills (Reduce Motion, Low Power, video blocked, fast scroll)** | 6 | 8 | iPhone Low Power Mode blocks autoplay; fast scrollers pass before 50 % in view. I scored it lower because I'm unsure how many visitors this is. The still has to tell the story alone. |
| **Zoom into a picture to read it** | 3 | 3 | Rare. If a picture needs it, most visitors miss the point. |

## The rows

### 1 · Say it twice. Post it once. — rank 1, strong

**Picture (aha 9/10, wow 8/10).** The best of the set. The eye goes: coral strike → bright words → tooltip. The
visitor reads it as "it crossed out my first try and kept the redo" in about two seconds. The coral reads as "cut"
without any legend. The real app tooltip is proof, not decoration: "it knows *why*". The wow is the feeling that it
*understood* the restart, not just the silence.
- Minor: the tooltip says "redone in **next line**", but the retake sits on the *same* visual line, right after the
  strike. A careful reader blinks for a moment. It's the app's own string, so leave it: few visitors will notice.
- Minor: a lot of black above and below (the card is about a third of the canvas). It's fine beside text, but it's the
  smallest-looking of the three, and it's the hero. Not worth breaking the shared canvas for.

**One-liner (clarity 7/10, beside the picture 9/10).** Alone, "say it twice" is a small puzzle (my headline test
flagged twice/once). Beside this picture the puzzle solves itself, and solving it *is* the aha. Keep it here. No
cross-posting misread is likely when struck text sits next to it.

**Description (clarity 8/10).** Plain, specific, good order. One fix:
- "A 'no, no' you meant stays in." A first visitor can't parse it: whose "no, no"? Why would it go? It answers a fear
  the visitor doesn't have yet. **Suggest:** "Say something twice on purpose, and it stays." Or cut the sentence.

### 3 · Every cut, your call. — rank 2, right promise, weak picture

**One-liner (clarity 9/10, emotional pull 9/10).** The strongest line for the user's main fear. Keep it.

**Picture (aha 4/10, wow 4/10).** What a stranger sees in the still:
- **Coral stripes with green frames.** Mixed signals: the stripes say "danger/removed", the frames say "OK". Without
  knowing the app's language, "approved cut" isn't obvious. It could read as "flagged" or "errors".
- **The loudest thing is the coral ✓ button.** Coral meant "Magic cut this" in picture 1; here it is a button.
- **"6 of 6"** reads as "finished", which is fine, but it's grey and the last thing the eye reaches.
- **No choice is visible.** The headline says *your call*, but there's only ✓. Nothing shows the other option, putting
  the words back. To a fearful visitor, "approve everything" looks like rubber-stamping, not control.
- **No words and no video.** Unlike pictures 1 and 2, there isn't one word to anchor on ("2.6 s", a lone "is", a
  half-hidden "1.0" under a badge, a clipped "i" and ":28" at the edges). Nothing says this is about *your video*.

What would make it land, for whoever owns the picture (my reading of what visitors need, not a design):
1. **Show one word-level decision.** The struck words of the cut being reviewed, visible (the transcript, or the
   cut's own words), so "cut" means "these words".
2. **Show both options.** ✓ and the app's real "Restore ⌫" hint (Shutter notes it is on screen at 0 ms). That hint
   in the still would say "your call" by itself.
3. **Stop on a mixed result if the real run allows it:** some cuts green, one put back. Then the visitor *sees* a
   choice was made. (Only if it's a real state of the app, per the honesty rule.)
4. **Counter:** "6 of 6" is fine. "All done", if the app shows it, is warmer and matches the description.

**Description (clarity 6/10).** Two real problems:
- "Press ✓ to **keep it** or put the words back": "it" is the cut, but a visitor thinking about their words reads
  "keep it" as *keep the words*. That's the opposite meaning, on the trust row. **Suggest:** "Press ✓ to accept the cut,
  or put the words back."
- "**Review** steps through each cut… plays **the join**": "Review" reads as a proper noun nobody has introduced, and
  "the join" is editor's language. **Suggest:** "It walks you through each cut and plays the moment around it, so you
  hear exactly what changed."
- Small: "approved cuts turn green until it says All done" — "until" sounds as if they stop being green.
  **Suggest:** "…each one you accept turns green, until it says All done."

### 2 · Delete a word. It's gone from the video. — rank 3, clear but familiar

**One-liner (clarity 9/10, wow 5/10).** Instantly clear. For the target user, who knows Descript, it's the expected
feature, not a discovery. That's fine: it's here to make row 1 trustworthy ("and you can do it yourself too"). Don't
expect it to wow.

**Picture (aha 6/10 with motion, 4/10 still only, wow 4/10).**
- **The still shows a result, not an action.** The deleted "um" is a thin grey strike in grey text: the lowest-contrast
  thing in the frame, and it's the hero. The ⌫ key cap, which says "you pressed Delete", is gone by the still.
- **The link is there but quiet.** "um" sits above the hatch, but the hatch is labelled "0.8 s", not "um", and it is
  grey on grey. A visitor has to work out that the box *is* the word. At 375 px the hatch is faint.
- **Text and timeline don't match.** The line reads "And then I um I let it cut.", the timeline reads "then I … 0.8 s
  0.6 s it cut." "I let" seems to be missing from the track. An attentive visitor (the ones who *do* look) gets a
  small "huh?".
- **Coral lines run along the track** (its top and bottom edges). The spec keeps this row grey ("your cut") on
  purpose, but coral still shows up, and on this page coral means "Magic cut".
- An odd empty gutter with a thin divider sits left of the sentence in the top card. It reads as a leftover.

What visitors need from it: to *see* the press and the disappearance as one event. Keeping the key cap in the hero
frame (or another clear "you did this" mark) would make the still work on its own. Making the word on the timeline
legible as "um" (or at least the hatch visibly the same width as the word above) is what sells the link.

**Description (clarity 7/10).**
- "with the pause around them **tidied**": vague. **Suggest:** "and the pauses around them close up."
- "press **it** again and they're back": the mental model says Delete twice deletes *more*. This is surprising, which
  is good, but "it" is unclear. **Suggest:** "Changed your mind? Press Delete again and they're back."

### 4 · Your good mic, lined up by itself. — not ready

**One-liner (clarity 7/10).** Clear to creators who own a mic. "Lined up" is the right plain word for sync.
"Your good mic" assumes they have one; that's fine for this audience.
**Description (clarity 7/10).** "No clap, no sync button" lands with people who have synced before and means nothing
to those who haven't. That's acceptable. "Just watch the lips" is unclear: is it an instruction or a promise?
**Suggest:** "…check the lips, and nudge a frame if you like."
**Picture: missing.** A row without a picture in an Apple-style set looks unfinished, and the visitor trusts the
other three a little less. **Recommendation from the visitor's side:** ship three rows, and mention the mic swap in
one line near the closing line ("Recorded on a separate mic? Drop it in; it lines up by itself.") until a real
recording exists. Whether to do that is Steve's and the user's call.

### Closing line — keep

"Transcribed on your Mac. Your video never leaves it." Precise and calming, and it answers the second fear (privacy)
right where the fearful visitor finishes reading. A sharp visitor may then wonder what Magic Cut *does* send. The
first-run notice covers that, and it isn't for this section.

## Ranking

| Rank | Row | Headline alone | Picture still | Description | Overall |
|---|---|---|---|---|---|
| 1 | Best take | 7 | **9** | 8 | **Strong: the wow** |
| 2 | Every cut | **9** | 4 | 6 | Right promise, fix picture and "keep it" |
| 3 | Delete a word | 9 | 4 (6 with motion) | 7 | Clear, under-sold still |
| 4 | Mic | 7 | — | 7 | Not shippable as a row yet |

## Key insights

1. **The still is the picture.** Many visitors never see the motion, and every picture is judged on its last frame.
   Rows 2 and 3 tell their story in the motion and leave a quiet result in the still. Row 1 works because its result
   *is* the story.
2. **Words are the anchor.** The picture with the most readable words (row 1) is the clearest; the one with none
   (row 3) is the most abstract. Visitors understand *their words struck out* faster than any shape on a timeline.
3. **The trust row has to show a choice.** "Your call" is proven by a visible alternative, not by a green tick.
4. **Coral is doing two jobs on this page:** "Magic cut" in row 1, but also a button (row 3) and a track edge (rows 2
   and 3). Visitors learn colour from the first picture, so every other coral thing is a small misread.

## Open questions

- Does the real app show "All done" or a "Restore ⌫" state that picture 3's still could end on, without staging?
- Is the timeline missing "I let" in picture 2 a render quirk or the app's real labelling at that zoom?
- Three rows or four, while the mic picture waits?
- Confirm all of this with five real strangers, stills only, muted (`pictures.md` D). My scores are reasoned, not
  observed.
