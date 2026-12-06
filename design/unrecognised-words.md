# Unrecognised words: one mark for "you said something here we didn't catch"

Author: Jony · 2026-12-06 · Status: v3 mark spec, **approved by Eraser** with the right-click `Play` item cut and
the hover trimmed (both applied below). Eraser could only read files, so `design/unrecognised-words-cuts.md` is
still to be written from this file. Plan:
`updates/2026-12-06 DETECT UNRECOGNISED WORDS - OPEN/update v3.md`.
Input: only Columbo's handoff in `design/unrecognised-words-research.md`. Checked against `design/user-model.md`:
goal 2 (trust every cut: speech must never look like silence, junk must never look like speech), goal 1 (done
tonight: no chores, no counter), A20/A21 (most missed bits are junk and get cut).

This file **replaces** the v2 "Look" and "What you do" sections (the `…`, the dotted pill, the guess, the dotted
strip blocks). The detector, the second listen and what Magic sees stay as built in 0.1.19 (end of this file).

## User goal
Two activities, nothing else:
1. **Notice** that something said here wasn't caught.
2. **Deal with it:** play it, then cut it or type the words.

"Show me where it missed something, in words I already understand. Let me hear it in one click. Then I cut it like
any word, or type what I said."

## What I removed, and why
| Removed | Why |
|---|---|
| The bare `…` | Everyone reads it as "pause" or "trailed off" (research #1, L9 F9). Punctuation also invites ⌫ as "remove a stray character" (watch-out #13). |
| The dotted pill | Dotted outline = decoration a newcomer must learn; on the strip it reads as a gap or missing media (#6). |
| The guess, everywhere it's shown (pill, strip label, field prefill, hover, spoken name) | Right 1–2 times in 22–41; reads as a broken word or a bug (#3); costs trust in the whole transcript (#8); Return-Return writes junk in (#12). Playing answers faster and truer. The guess stays in the data for Magic only. |
| Two looks (faint `…` and strong pill) | Two looks = two meanings to learn. One mark, one meaning. |
| **Faint spots on screen** (0.3–0.8 s, no words heard on the second listen) | 13–86 % of them aren't speech at all, and there are 6–7 a minute. A mark that says "something was said here" must be true. They stay in the video, untouched, as before 0.1.19. Assumption A1 below. |
| The length ("1.4 s") in the hover and on the strip | A number to read, not a decision. The mark's width on the strip already shows length. |
| "Return writes it in, Backspace cuts it" key lists in the hover | Long hovers get skipped (#7). The hover says what it is and the three things you can do, in words. |
| "Possibly unheard" vs "Unheard" | Gone with the faint look. |

Nothing added: no icon, no colour, no counter, no new gesture, no new component.

## The mark
One shape: **a capsule with a thin solid outline and the word `missed` inside.** A named marker, like `[inaudible]`
in transcripts people already know (research, "How other tools do it"). It looks like a tag, not a letter, and
never like silence (silence is the **filled** grey block; the mark is never filled).

Shown only for **strong** spots: `spots(...)` → `strong === true` (length ≥ `STRONG_UNHEARD` 0.8 s, or the second
listen heard words in it). Logic unchanged; only the drawing changes.

### Shared look (both places)
| Property | Value |
|---|---|
| Label | `missed` (lowercase, one word, never translated into a guess, never a length) |
| Label type | `caption`: 11 px, medium, upright, not italic |
| Label colour | `textSecondary` #9EA1A8 (≈ 7:1 on `surface`) |
| Outline | 1 px **solid** `textSecondary` at 40 % |
| Fill | none (transparent) |
| Hover | fill `raised` #212328, outline `textSecondary` at 70 % |
| Selected | fill `accent` at 20 %, outline `accent` (as words and pauses today) |
| Lit (playhead inside it) | label and outline `accent` |
| Cut | label struck: `line-through decoration-2`, `textSecondary` for your cut, `accent` for a Magic cut (as words) |
| Increase Contrast | outline 1.5 px `textSecondary` at 100 % |
| Cursor | pointer |

### Transcript panel
- In the line, in time order among the words, exactly where `…` / the pill sit today.
- Height 18 px, padding 0 6 px, radius 9 px, `inline-flex items-center align-middle` (today's pill geometry; only the
  border style, the text and the italic change).
- One space of gap either side, like a word.
- Tailwind for Rauno, replacing `markClass`'s strong branch:
  `inline-flex h-[18px] items-center rounded-[9px] border border-solid px-1.5 text-[11px] font-medium align-middle
  cursor-pointer contrast-more:border-[1.5px] contrast-more:border-text-secondary`
  + `border-text-secondary/40 text-text-secondary hover:bg-raised hover:border-text-secondary/70` (rest)
  + `bg-accent/20 border-accent` (selected) · `text-accent border-accent` (lit) · the cut classes as today.
- `markText(spot)` always returns `missed`.

### Timeline strip
- A block in the part's strip lane spanning the spot's time (as today's dotted block: `absolute inset-y-0.5 z-[2]`,
  radius 3 px, the strip's block radius).
- Same outline, fill and colours as above; `missed` centred in `caption` when the block is ≥ 44 px wide
  (label width + 6 px each side); narrower: outline only, no glyph, no `…`.
- Min width 2 px: never invisible when zoomed out.
- Still an obstacle for word labels, still in Tab order with pauses, in time order. No label from the guess at any
  zoom.

## What you do with it
No new gestures except one: a click plays.

| You | It does |
|---|---|
| **Click** (transcript or strip) | Selects it, moves the playhead to **1 s before** its start, and **plays**. Already playing elsewhere: jumps there and keeps playing. The selection stays exactly on the mark (only the playhead takes the pre-roll). A click on the mark that's already selected toggles play/pause, like Space (no restart). |
| Tab / ← → | Selects it, playhead to its start; **does not** play (moving through would be noisy). |
| **Space** on a selected or focused mark | Plays / pauses, as everywhere. (Today Space is swallowed on `[role=button]`: marks must be excepted.) |
| **⌫** | Cuts it with the word rule; status "Cut missed speech". Undo ⌘Z. Cut again ⌫ restores, as words. |
| Return, double-click, or typing a letter | Opens the write field in its place, **empty** (or holding that letter). Return writes the words in (`writeWords`, as today); Esc closes. The mark vanishes, the words take its time; ⌘Z brings the mark back. |
| Right-click | `Write What's Said… ↩` · `Cut ⌫` (unchanged; no `Play` item: click already plays) |
| Nothing | It stays in the video; costs nothing. |

## Hover text (`title`)
Shown after the system delay, one line, the same in both places:

- Rest: **`Missed speech. Click to play it, ⌫ to cut it, or type what was said.`**
- Cut: **`Cut · Missed speech — ⌫ brings it back`**; a Magic cut: **`Magic Cut: {reason} · Missed speech — ⌫ brings it back`**.

## Spoken name (`aria-label`), `role="button"`
- **`Missed speech at 4:12. We didn't catch what was said. Press Space to play, Backspace to cut, or type what was said.`**
- Cut: append **`Cut. Backspace restores.`**
- Same text in the transcript and on the strip (one function, e.g. `markLabel(spot, cut)` in `unheard.js`, used by
  both; `markTitle` likewise).

## States
| State | Transcript | Strip |
|---|---|---|
| No speech runs (old transcript, VAD failed) / clean speech | no marks | no blocks |
| Only short spots (faint) | no marks | no blocks |
| Missed spot | `missed` capsule | outlined block, `missed` when ≥ 44 px |
| Hover | `raised` fill, outline 70 % | same |
| Selected | accent 20 % fill, accent outline | same |
| Playing through it | label + outline accent | same |
| Field open | the field in its place, empty | selection stays |
| Written in | mark gone; the words in `text` | block gone; labels laid out |
| Cut | struck, owner's colour | under the cut block |
| Magic note on it | note marker as today | note pin as today |

## Accessibility
- Contrast: label `textSecondary` on `surface` ≈ 7:1; on `raised` (hover) ≈ 6:1; the meaning is in the word, not in
  the outline or the colour.
- Hit area: the transcript capsule is ≥ 44 × 18 px by its label; strip blocks narrower than 24 px get a 24 px
  invisible hit area centred on them (as pauses).
- Keyboard: Tab, ← →, Space, ⌫, Return, Esc as above; focus ring `focus-visible:ring-2 ring-accent` as today.
- Reduce Motion: nothing animates.

## Assumptions (check in the Phase 3 window check)
| # | Guess | How we'll know |
|---|---|---|
| A1 | Hiding short (faint) spots loses nothing that matters: they're mostly breaths and word edges, they stay in the video, and a real one in a kept line still plays. | Count real speech in faint spots on the test files; ask one real user if they missed a phrase. |
| A2 | `missed` reads faster than `unheard` or `inaudible` for Czech users reading English UI (research R2). | Ask one real user what the mark means, with no explanation. |
| A3 | At ~1 strong spot a minute the capsules feel calm, not like a row of boxes (R4). | Look at a 20-minute conversation in the window. |
| A4 | Click-to-play doesn't annoy people who click only to select before ⌫. | Watch one session; if it does, click selects and Space plays. |

## Unchanged (backend, out of this redesign)
- `src/ui/unheard.js`: `unheard()`, `spots(speech, words, heard)` → `[{ s, e, strong, guess? }]`,
  `STRONG_UNHEARD = 0.8`, `MIN_UNHEARD = 0.3`. `guess` stays in the data; the UI never reads it.
- The second listen during transcription (spots ≥ 0.5 s, 2 s context, drop repeats of neighbours). It now only
  decides strength and feeds Magic.
- What Magic sees: strong spots as tags after their line, the `check` rule, notes via ⌥→. Whether Magic's notes
  should quote the guess is open question R1, for the orchestrator.

## Components (for Rauno)
- `src/ui/unheard.js`: add shared `markTitle(spot, cut)` and `markLabel(spot, cut)` (texts above).
- `src/ui/transcript.js`: render only strong spots; new `markClass`; `markText` → `missed`; click plays from 1 s
  before; field opens empty (drop the guess prefill).
- `src/ui/strip-view.js`: `unheardView` new look; `unheardText` → `missed` or nothing; drop faint widths
  (`FAINT_MIN`), `GUESS_PAD`, `DOTS_W`; use the shared title and label.
- `src/ui/timeline.js`: show only strong spots; click plays from 1 s before.
- `src/main.js`: Space plays/pauses on a focused mark.
