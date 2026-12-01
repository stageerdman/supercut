# Magic Cut — the four feature pictures (spec v1)

Jony · 2026-12-01 · From Steve's picture briefs in `features.md`. Renders: Shutter, with the loop video's pipeline
(`marketing/loop-video/render`: the real app in Chromium, the real footage, the real Magic run).

Each picture proves one row's headline to someone who scrolls past on mute and has never seen the app. It is the
row's evidence, not decoration: one moment, close up, the 2–3 elements that tell the story, nothing else.

| # | Row | The one moment | User-model goal it serves |
|---|---|---|---|
| 1 | Say it twice. Post it once. | The restart, struck; the retake bright | #1 clean video tonight |
| 2 | Delete a word. It's gone from the video. | One word, gone from text and timeline in the same frame | #3 throw away junk myself |
| 3 | Every cut, your call. | ✓ pressed, the cut turns green | #2 trust every cut |
| 4 | Your good mic, lined up by itself. | Two waveforms snap into line | #5 better sound |

---

## A. The shared look (all four)

One system, so the four read as one set. If a picture needs to break a rule, the rule is wrong for all four: change
it here.

### Canvas
- **1200 × 960 px, 5:4.** Same for all four, so the rows line up on the page. Displayed at most **600 × 480 CSS px**
  on desktop (the canvas is exactly the 2× asset) and full column width on a phone.
- **Backdrop `#000`**, like the film. Dark only: the app is dark only, and a light version would be a fake.
- **No push-in, no camera move.** Unlike the film, the frame is still; only the app moves. A picture beside text
  must be calm enough to read next to.

### The card (the cropped app)
- The app region is shown at scale **k** (app points → canvas px), clipped to a rounded rectangle: the **card**.
- **The card starts at x = 96 and bleeds off the right edge.** It is as tall as its content (given per picture),
  **centred vertically** on the canvas: top y = (960 − height) / 2, rounded. Visible corners: both left ones,
  **radius 24 px**; corners at the canvas edge are square. The bleed says "this is part of a bigger app" without
  showing the app. Same x, same corners in all four.
- **Edge:** 1 px hairline, white 8 % (`hairline`), inside the card. `#0E0F11` on `#000` is too close to see an edge
  without it. **Shadow:** `0 24px 64px rgba(0,0,0,.55)`: the window shadow, felt rather than seen on black.
- Picture 2 and 4 stack two cards: both start at x = 96, both bleed right, **24 px** apart vertically; the stack (plus
  picture 4's status line) is what gets centred.
- Inside the card: only the app's own pixels (and, where listed, one staged overlay). No labels, arrows, circles,
  glows, gradients or highlights added on top.

### Scale and legibility
The rule that sets every k: **the words that carry the story must be ≥ 36 canvas px**, so they read at 600 CSS px
(≥ 18 px) and on a 375 px phone (≥ 11 px, the floor for a glance).

| What | App size | k | On canvas |
|---|---|---|---|
| Transcript (pictures 1, 2) | 15 pt | 2.6 | 39 px |
| Review bar counter, status line (pictures 3, 4) | 13 pt | 2.8 | 36 px |

### Colour (from `design/visual-system.md`, nothing new)
- `accent` coral `#FF6A3D` = **Magic and cuts only**. Never as a mood colour.
- `ok` green `#34C759` = approved, always with its ✓ glyph.
- Grey (`textSecondary` `#9EA1A8`) = yours: your cuts, struck words.
- Text `#F2F2F3`. At most three coral things in a frame (the visual system's own rule).

### The still and the motion
- **The still is the hero frame:** the last frame of the motion, the moment the story is told (the struck take, the
  word gone, the green check, the waveforms locked). It is what loads first, what Reduce Motion shows, and what the
  page shows if the video can't play.
- **The motion plays once, when the picture is 50 % in view, and rests on the hero frame.** It replays if the
  picture leaves the viewport completely and comes back. **It does not loop:** a loop that jumps from "fixed" back to
  "broken" every 4 s undoes the point and pulls the eye from the text.
- 60 fps. The app's own motion: 120 ms ease-out for presses and fades, 200 ms ease-in-out for things that move.
  Nothing bounces. Every picture starts with a 500 ms still hold (the "before"), so the change is seen as a change.
- `prefers-reduced-motion: reduce` → the still only, no video.

### Files
In `marketing/core-features/images/` (rendered by `render/pics.mjs`, see `render/README.md`), per picture `NN-name`:

| File | What |
|---|---|
| `NN-name.png`, `NN-name.webp` | The hero still, 2400 × 1920: the canvas rendered at device scale 2 (every px value in this spec doubles), so it stays sharp on 3× phones and zoomed desktops. WebP quality 90. |
| `NN-name.mp4` (H.264, faststart), `NN-name.webm` (VP9) | The motion, 1200 × 960, 60 fps, no audio track, **≤ 1.5 MB each**. Its last frame equals the still. |

Names: `01-best-take`, `02-delete-a-word`, `03-every-cut`, `04-mic-lined-up`.

**As rendered (where the real app differs from the spec; the app wins):**
- Picture 1: the real tooltip reads "Magic Cut: False start, redone in next line" (the app's own prefix included).
- Coral edge lines (pictures 2 and 3, first render): these were not cuts. They are the timeline's **current-part
  ring** (`src/ui/timeline.js` `frame()`: `ring-1 ring-accent` on the part being edited; with one part it is always
  on), a 1 px coral line along the top and bottom of the track. The track cards are now cropped inside that ring, so
  coral on a track means only a cut.
- Picture 2: "um" sits 4 s from the end of the source, so the app clamps the timeline scroll and can't put it at
  canvas x 520; the track card's crop follows "um" instead (its own pixels, not shifted). The ⌫ key cap now sits
  under "um" and stays to the last frame (pressed at 900 ms), so the still shows the action, not just the result.
  The timeline's word row is left out: it read "then I [0.8 s] [0.6 s] it cut." and seemed to skip "I let". That is
  **the app's real behaviour, not a zoom quirk**: pause blocks come from the audio's own speech runs, not from the
  words, and the audio is silent 40.0–40.6 s while the transcript times "I" at 40.38 and "let" at 40.62. The app
  draws no word label that starts inside a pause block, at any zoom. The card is the waveform only.
- Picture 3, re-rendered after the first-visitor test (the old still read "approved", not "your choice"): a 900 × 600
  window at k 2.6, **four cards**: the transcript (lines 4–5: "um the" and the filler "um", struck in Magic's coral),
  the review bar, the timeline ruler (where the app's real **"Restore ⌫"** chip sits over the current cut) and the
  waveform. Before the clip: Magic, Review cuts, Y on stop 1–2. The clip (4 s): stop "3–5 of 6" with ✓ and the
  "Restore ⌫" chip → ✓ pressed, its three cuts turn green → stop "6 of 6", the "um" (chip over it) → ⌫ (key cap
  under "um", staged like picture 2's) puts it back. The end is the app's own mixed result: **"All done · 5 of 6
  approved"**, "um the" still struck with green-outlined cuts below, "um" back in the sentence. The ✓ button isn't in
  the last frame because the app replaces the bar with "All done" once every stop is decided; ✓ and "Restore ⌫"
  are both in the motion. The playhead is parked at 5 s, out of every crop, so its coral line and coral current word
  don't appear. App quirk found: after ⌫ restores the last cut, the chip still reads "Restore ⌫" over the restored
  word until the selection clears; the render presses Esc (a real key) to clear it.
- Picture 4: not rendered. There is no real separate mic recording to show, and this spec rules out faking one.

On the page: `<video muted playsinline preload="none" poster="NN-name.webp">` with the still as poster; the
`<picture>` fallback is the still. Each has the alt text given below (the motion is decorative to a screen reader;
the alt tells the same story).

### Honesty (inherited from the film)
- **Every word, cut, count and colour comes from the app rendering the real run.** No retyped labels. If the app
  shows something other than what's written below, the app wins and this spec gets corrected.
- Staged = **layout and timing only** (where a card sits, when a key is pressed, how fast a strike draws). Each
  staged element is named in its picture.

---

## B. The pictures

The real data: `render/data/words.json` (Parakeet's words for `raw.mov`) and `render/data/magic-run.json` (50 words,
6 cuts). The whole transcript, cuts in ⟦…⟧:

> ⟦So test. So today I wanna mm sorry, let me start again.⟧ So today I wanna show you how I edit a whole video in
> one ⟦evening.⟧ The trick is no, okay ⟦um the⟧ trick is I don't edit, I just talk. And then I ⟦um⟧ I let it cut.

### 1 · The best take — `01-best-take`

**The story:** the first try is struck through in coral, the retake stays bright. "It knows which take is the good one."

**Crop.** The transcript panel's text column only (no panel header, no search, no scrollbar), **k = 2.6**, panel
width 320 pt → the text column is about 288 pt → 750 px on canvas. The card's left padding is the panel's own 16 pt
(42 px). The card shows **exactly three transcript lines**, starting with the line that holds "So test."; its bottom
edge falls 16 pt under line 3, so line 4 (which holds the struck "evening.") is never in frame. Top padding 40 pt, so
the tooltip sits inside the card. Height ≈ (40 + 3 × 22.5 + 16) × 2.6 ≈ 320 px. If the panel wraps differently,
choose the panel width (300–340 pt) that ends line 3 before "evening.".

Expected wrap at 320 pt (the app decides; confirm on render):
```
So test. So today I wanna mm sorry, let     ← all struck, coral
me start again. So today I wanna show       ← "me start again." struck; the rest bright
you how I edit a whole video in one         ← bright
```

**Hero frame (the still).**
- "So test. … let me start again." `textSecondary` `#9EA1A8` with Magic's coral strike (2 pt, the app's own).
- "So today I wanna show you how I edit a whole video in one" bright `#F2F2F3`.
- The tooltip over the word "sorry,", the app's real reason for that cut: **"False start, redone in next line"**
  (the word's `title` up to the first " · ", as the film's shot 5 does). Drawn by `director.html`'s tooltip at
  k = 2.6 (so its 11 pt text is 29 px), its arrow tip 8 px above the top of "sorry,".
- Coral count: the strikes (one cut-colour, counted once) and nothing else. No playhead word lit (the playhead sits
  before 0 s).

**Motion, 3.0 s.**
| t (ms) | What |
|---|---|
| 0–500 | Still: all three lines bright and unstruck (the transcript before Magic). |
| 500–860 | The strike draws left to right through the struck words, line 1 then line 2, 360 ms in all, linear; each word greys as the line passes it. (Staged speed; the app strikes on arrival.) |
| 1000–1120 | Tooltip fades in (120 ms ease-out). |
| 1120–3000 | Hold the hero frame. |

**Alt:** "In the transcript, the first try "So test. So today I wanna mm sorry, let me start again." is struck out;
the retake "So today I wanna show you how I edit a whole video" stays. A note on the cut says: False start, redone
in next line."

### 2 · Delete a word — `02-delete-a-word`

**The story:** one word, deleted in the text, disappears from the video at the same spot, in the same frame.
This row is the user's own editing, so it uses **your** colour, grey, not coral. Starts from the project **before
Magic runs** (no cuts at all), so the "um" is still there to delete by hand, as any user would.

**Crop: two cards, stacked** (the one staged layout in the set: both are real elements, placed so the word sits
right above its sound).
- **Top card: one transcript line,** the line holding "And then I um I let it cut.", **k = 2.6**, the line plus
  12 pt above and below (one line, no neighbours). Card height ≈ (15 × 1.5 + 24) × 2.6 ≈ 120 px.
- **Bottom card: the timeline track under it,** **k = 2.6** vertically (track 72 pt → 187 px, plus the time ruler
  above it, so the card is about 250 px tall; the stack ≈ 120 + 24 + 250 = 394 px), zoomed horizontally so
  **1 s = 240 px**. It shows about 4.3 s, around
  "um" (39.3–39.7 s).
- **Alignment:** the bottom card is shifted horizontally so the centre of the word "um" in the top card and the centre
  of "um"'s span on the timeline share one x, **x = 520**. This is the picture's whole point; check it on the frame.
- The playhead is parked outside the visible span (before it), so no coral line crosses the frame.

**Hero frame.**
- Top: "And then I ~~um~~ I let it cut." with "um" `textSecondary` and the grey 2 pt strike (your cut).
- Bottom: the grey hatch (`textSecondary` at 35 %, the app's user cut) over "um" and the half-pauses each side, as
  wide as the app makes it, never drawn by hand. The waveform under it still shows (the hatch is over it).
- No selection, no key cap left: the word is simply gone.

**Motion, 3.0 s.**
| t (ms) | What |
|---|---|
| 0–500 | Still: the line unstruck, the track with no cut. |
| 500–620 | "um" selected (the app's selection highlight, accent at the app's own selection opacity) and, together, the **⌫ key cap** fades in (staged overlay): 96 × 96 px, radius 18, `raised` `#212328`, 1 px hairline, glyph "⌫" 44 px `text`, centred 24 px right of "um"'s right edge, vertically on the line. One beat: "this word, this key". |
| 900 | The press: the key cap darkens to `surface` for 120 ms. On the same frame, in the app (real Delete): the selection clears, "um" strikes grey, the hatch lands on the timeline (120 ms fade, the app's own). |
| 1020–1200 | Key cap fades out (180 ms). |
| 1200–3000 | Hold the hero frame. |

**Alt:** "The word "um" is deleted from the line "And then I um I let it cut." and, at the same moment, the same
spot on the video's timeline below is cut out."

### 3 · Every cut, your call — `03-every-cut`

**The story:** you press ✓ and the cut turns green; the next cut comes up. A rhythm, and you're in charge.

**The real states (corrections to the brief).** The real run's review stops are "1–2 of 6" (the first two cuts are
together), then "3 of 6", then what the app shows next. An approved cut **keeps its coral hatch** and gains the
green 1.5 pt outline and the 14 pt green ✓ badge in its top-right corner (`design/cut-review.md`); the hatch does not
turn green.

**App setup.** Window **800 × 560 pt** (the app's minimum width, so the player column is narrow enough to frame
from ‹ to the counter); transcript panel open as usual (out of frame). Review running, filter **All**, stops
"1–2 of 6" already approved (Y pressed on them in the real app before the shot starts).

**Crop:** one card, **k = 2.8**: the review bar and the timeline (ruler + track), 12 pt of air above the bar, the
track's bottom edge + 12 pt below (≈ 160 pt → 450 px tall, as the app measures it). **No player.** A 168 px strip of the speaker's chest can't show a jump cut to a
muted stranger; the bar and the green badge tell the story without it. Horizontally the card's left edge is the
bar's left edge; the bar's right end (the counter) must be inside the canvas with ≥ 48 px to spare. If it isn't at
800 pt, crop the filter segment off the left instead of shrinking k.

**The timeline view is pinned (staged: view only).** In the real app every new stop re-frames the timeline so its
stretch fills 80 % of the width (`design/cut-review.md`); after ✓ that would zoom onto cuts 4–5 and could push cut 3,
the one just approved, out of frame. So for this shot the render turns off review framing and sets the view by hand,
the same before and after (no camera move, as in A):
- **Zoom: 1 s = 150 canvas px** (53.6 pt/s in the app: above fit, under `MAX_PPS` 300).
- **Scroll: 28.6 s at canvas x = 144** (48 px inside the card's left edge).
- That puts cut 3 (29.10–31.74 s) at x ≈ 218–614, its ✓ badge at its top-right near x ≈ 600, and the next stop,
  cuts 4–5 (33.69–35.03 s), at x ≈ 907–1109: both whole, 91 px clear of the right edge.
- **Playback held (staged: timing only).** The app starts the next clip at once; the render pauses it on arrival so
  the playhead rests at the next stop's start, in frame, and the video's last frame equals the still.

**Hero frame.**
- Bar: ‹ ▶ ✓ ›, the counter on the next stop (the app's text; expected "4–5 of 6").
- Timeline: cut 3 ("Long pause") with coral hatch, **green outline and ✓ badge**; to its right, cuts 4–5, coral,
  not yet decided, with the app's selected-cut ring (the next stop).
- The playhead (coral) at the next stop. Coral count: playhead, hatches, ✓ button = three. Hold to that.

**Motion, 3.0 s.** Real review; only the press and the held playback are timed by us.
| t (ms) | What |
|---|---|
| 0–500 | Still on stop "3 of 6": cut 3 ringed, no green on it yet. |
| 1000–1120 | ✓ pressed (Y): the button's own pressed state, 120 ms. No pointer: the press shows on the button. |
| 1120 | Cut 3 gains the green outline and ✓ badge (the app's 120 ms); the counter changes; the ring and playhead move to cuts 4–5. |
| 1240–3000 | Hold the hero frame. |

**Alt:** "Reviewing cuts: the check button is pressed, the cut on the timeline is marked approved with a green
check, and the review moves on to the next cut beside it."

### 4 · Your mic, lined up — `04-mic-lined-up`

**The story:** the mic recording slides into line with the camera's sound by itself. On a muted page, the sync has
to be seen, so this is the one picture that is a **visualisation**, made from real waveforms and ending on the real
app.

**Needs first:** a real second recording of the same take from a separate mic, and the app's real "Replace audio"
run on it (its found offset is the one shown). If there isn't one, Shutter records one. Never a copy of the camera
audio with a fake offset. This row's picture waits for that file; the other three don't.

**Crop: two cards, stacked**, each one real timeline track's waveform strip, **k = 2.8** vertically (track 72 pt →
200 px), horizontally **1 s = 240 px**, or wider if needed so the real offset is ≥ 160 px of slide. The same 4 s of
speech in both, chosen with clear word peaks (around "So today I wanna show you").
- **Top card, the camera:** the app's waveform from `render/work/waveform.json`, in `textSecondary` at 50 % (thin,
  noisy as it really is).
- **Bottom card, the mic:** the app's waveform drawn from the mic file, in `text` `#F2F2F3`, starting at the real
  offset (shifted right or left by what the app found).
- **Not coral.** The brief had the mic in coral, but coral means "cut" everywhere else on this page; here nothing is
  cut. Bright vs grey says "better" on its own.
- **Labels** (the one addition): in each card, top-left at 16 pt × k in, `caption` at k (31 px), `textSecondary`:
  "Camera" and the mic file's real name (e.g. "mic.wav"). Without them a muted stranger can't tell the two apart.
- Below the lower card, 24 px down, at x = 96: the status line in the app's style, `body` at k (36 px),
  `textSecondary`: **"Mic audio lined up"** (the app's string, `src/ui/audio.js`).
- Deleted from the brief: the mouth inset. At 600 px it's a few blurry pixels next to two waveforms; the words beside
  the picture say "watch the lips".

Stack height ≈ 200 + 24 + 200 + 24 + 50 (status line) ≈ 500 px, centred.

**Hero frame: the sync itself.** Both cards, peaks aligned; a **1 px vertical hairline, white 24 %** (staged overlay,
the picture's one mark) runs through one clear pair of matching peaks, from the top of the camera waveform to the
bottom of the mic waveform, across the gap; **"Mic audio lined up"** under the stack. The still alone (and Reduce
Motion) shows "these two now match", which is the claim.

**Motion, 3.0 s.**
| t (ms) | What |
|---|---|
| 0–500 | Still: both cards, the mic waveform offset. No hairline, no status line. |
| 500–700 | The mic waveform slides into line (200 ms ease-in-out, no overshoot). |
| 700–820 | The hairline fades in (120 ms) and stays. |
| 820–940 | The status line fades in (120 ms). |
| 940–3000 | Hold the hero frame. |

**Alt:** "Two sound waveforms of the same speech, the camera's thin and noisy, the mic's full and clean, slide into
line by themselves, peak on peak, and the app says: Mic audio lined up."

---

## C. What changed from the briefs, and why

| Brief said | Now | Why |
|---|---|---|
| Tooltip "Magic Cut: earlier take" (pic 1) | "False start, redone in next line" | The app's real reason for that cut. "Earlier take" isn't on screen in this run. |
| "~~So today I wanna mm sorry, let me start again.~~" | Starts "So test. …", line 4 out of frame | The real transcript starts "So test."; line 4 holds a struck "evening." that would confuse the kept take. |
| Counter "2 of 6" → "3 of 6" (pic 3) | "3 of 6" → whatever comes next | The real stops are "1–2 of 6", "3 of 6", … |
| Coral hatch "turns to" a green check (pic 3) | Hatch stays, green outline + ✓ badge appear | That's how the app marks approved. |
| Mic waveform coral (pic 4) | Bright `text`; camera grey | Coral means cut on this page. |
| Mouth inset (pic 4) | Removed | Unreadable at 600 px; the text says "watch the lips". |
| Player plays the join, then ✓ (pic 3) | No player; ✓ at 1 s | A chest strip can't show a jump cut on mute; the press and the badge are the story. |
| App re-frames each stop (pic 3) | View pinned, 1 s = 150 px | Keeps the approved cut and the next one in the same still. |
| Mic card replaces the camera card (pic 4) | Both cards stay, a hairline on the matched peaks | The still must show the sync; one waveform alone shows nothing. |
| Muted loops | Play once on scroll-in, rest on the hero frame | A loop jumps from fixed back to broken every few seconds, and pulls the eye off the text. |
| — | Fixed 1200 × 960 canvas, card at x = 96 centred vertically, bleeding right, k by legibility | One set, not four pictures; story words ≥ 36 px so they read on a phone. |

## D. Check before it ships
- Each still at **375 px** wide on a phone: the story words read without zooming (the struck take, "um", the green
  check, "Mic audio lined up").
- **5-second test,** muted, a stranger, the still only: they can say what each picture shows in their own words
  ("it crossed out the first try", "deleting the word cut the video", "I approve each cut", "it synced the mic").
- Every visible word appears in the real app's render of this run. Coral appears in at most three places per frame.
- **Picture 3's still:** cut 3's green outline and its whole ✓ badge, and all of cuts 4–5, are inside the canvas,
  each ≥ 48 px from the right edge; the counter reads the next stop.
- **Picture 4's still:** both waveforms and the hairline are in it; the hairline crosses a matching peak in each.
- The four stills side by side on one sheet (`render/sheet.mjs`): same card position, same corner, same edge, same
  black. Nothing jumps between them.
- Each video ≤ 1.5 MB, ends on a frame identical to its still, plays once, and Reduce Motion shows the still.
