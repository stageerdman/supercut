# Unrecognised words: see them, let Magic see them, cut or keep them

Author: Jony · 2026-12-06 · Status: ready to build. Plan: `updates/2026-12-06 DETECT UNRECOGNISED WORDS - OPEN/update v2.md`.
Evidence: Elon's report, `updates/2026-12-06 DETECT UNRECOGNISED WORDS - OPEN/wiki.md`.
Builds on `design/missed-words.md`, which defines unheard speech, the `…` pill, the dotted strip block, ⌫ and
writing. This file **changes** that spec in four places (listed at the end) and adds what Magic sees.
Checked against `design/user-model.md`: goal 2 (trust every cut: speech must never look like silence, and Magic must
not walk past a missed phrase), goal 1 (done tonight: no new chores, no counter to clear), A20/A21 (most unheard bits
are junk and get cut).

## User goal
"If the app didn't catch something I said, don't hide it, and don't nag me. Show me where it is, tell me what it
probably was, and let me cut it or keep it in one key. And Magic shouldn't pretend it isn't there."

Two jobs, ranked: **cut** it (frequent, usually an "um" or half a word) ≫ **notice the one that matters** (rare,
a real phrase in a line you keep). Writing what was said stays possible and stays rare.

## What the research changes
- Unheard spots come in two kinds. Short ones (0.3–0.8 s) are **often not real**: 13–86 % of them. Long ones, or
  ones a second listen gets words from, are **mostly real**: 41–93 %. They must not look the same.
- Conversations give 6–7 short spots a minute. Drawn as bordered pills, the transcript would read as a row of
  boxes. So short spots must be **quieter than the text** around them.
- A second listen with 2 s of context gives a plausible guess for a real phrase. That guess is what lets you decide
  **by reading**, without listening, the same way people judge cuts by the struck text (user model, cut review).

## What I removed, and why
| Removed | Why |
|---|---|
| A counter, badge or "N unheard" summary | Nothing to clear. Junk gets cut by Magic or ignored. The rare spot that matters reaches you as a Magic note, in the ⌥→ loop you already use. |
| A "next unheard" key or filter | Same reason. Notes are the to-do list. One loop, not two. |
| The on-demand `recognize` command ("Listening…" on double-click) | The second listen now happens once, during transcription, for every spot that's long enough. The guess is there before you look, so no waiting state, no "heard nothing" state and no extra command. |
| A visible length ("1.4 s") on the pill | It's a number to read, not a decision. Length goes in the tooltip and the accessible name. Long spots are already shown as strong. |
| A separate "accept the guess" button | Return already opens the field, and now it opens holding the guess. Return again writes it in. |
| A low-confidence underline on wrong-sounding words (Elon's D) | It catches 1 in 5 and wrongly flags 1 in 20 good words. A hint that's wrong that often teaches people to ignore hints. |
| Showing Magic every short spot | Each one costs tokens, and most are breaths or word edges running long. Magic sees only strong spots. |

## Two strengths
Pure, derived, never stored (`src/ui/unheard.js`). A spot is a piece of a speech run with no word on it, ≥ 0.3 s
(today's `unheard()`).

| Strength | When | Means |
|---|---|---|
| **Faint** | 0.3 s ≤ length < 0.8 s, and no guess | "maybe something here" |
| **Strong** | length ≥ 0.8 s, **or** the second listen heard new words in it | "something was said here" |

`guess` = the second listen's words for the spot (see "The second listen"), or none. A strong spot may have a guess;
a faint one never does (a guess makes it strong).

## Look

### Transcript panel
| | Faint | Strong, no guess | Strong, with guess |
|---|---|---|---|
| Shows | `…` | `…` in a dotted pill | `ale to` in a dotted pill, italic |
| Colour | `textSecondary` 60 % | `textSecondary` | `textSecondary` |
| Border | none | 1 pt dotted `textSecondary` 60 %, radius 9 | same |
| Size | the body font; no padding, reads like an ellipsis in the sentence | `caption` 11 pt, padding 0 6, height 18 (today's pill) | same; text up to 24 characters, then `…` |

- **Faint is punctuation.** It sits in the line like an ellipsis, so 6 a minute doesn't make the text look broken.
  It's still a real target: hover gives the `raised` fill behind it at pill size, it selects, cuts, lights.
- **Strong is the pill** from `design/missed-words.md`, unchanged, now only for spots worth noticing.
- **The guess is shown as a guess:** italic, secondary colour, inside the dotted outline. It never looks like a
  transcript word (those are upright, `text`, no border). It isn't in the transcript, Magic's lines or exports until
  you write it in.
- Hover title: "Unheard speech · 1.4 s · Probably “ale to” · Return writes it in, Backspace cuts it". Without a
  guess: "Unheard speech · 0.6 s · Type what was said, or Backspace to cut it".
- Selected, lit, cut: exactly as words and as today's pill (accent 20 % fill; accent glyph or guess while the playhead
  is inside; struck in the owner's colour when cut).

### Timeline strip
| | Faint | Strong |
|---|---|---|
| Block | dotted outline `text` 30 %, no glyph | dotted outline `text` 55 % (today's block), `…` centred when ≥ 20 pt wide |
| Guess | — | at the zoom levels that show words (`design/timeline-words-by-zoom.md`), the guess is the block's label in italic `text` 70 %, laid out like a word label; else `…` |
| Min width | none: drawn only when its own width is ≥ 3 pt | 2 pt: never invisible when zoomed out |

- Both are obstacles for word labels and selectable by click and Tab, in time order with pauses and cuts (as
  specified). Faint blocks narrower than 3 pt aren't drawn and aren't in the Tab order: zoomed out, they'd be a
  grey dust over the whole strip. The panel still has them.
- Silence stays a **filled** grey block. Nothing unheard is ever filled.

## What you do with it
No new gestures. Everything below already exists for words or pills.

| You | Faint | Strong |
|---|---|---|
| Click / ← → / Tab | selects it | selects it |
| ⌫ | cuts it with the word rule ("Cut 0.6 s unheard") | same ("Cut 1.4 s unheard") |
| Return or double-click | opens the empty field | opens the field **holding the guess, all selected**; Return writes it in ("Added “ale to”"), typing replaces it, Esc closes |
| Type a letter | opens the field holding that letter | same (the guess is dropped: you already know) |
| Right-click | Write What's Said… ↩ · Cut ⌫ | same |
| Nothing | stays, costs nothing | stays; Magic may have left a note on it |

Writing uses `writeWords` exactly as today; the written words fill the spot's time, the spot vanishes, ⌘Z brings it
back with its guess.

## What Magic sees, and how that reaches you
1. Every **strong** spot inside a line is a tag after that line, like pauses:
   `[unheard 1.4 s after word 3]`, or with a guess `[unheard 1.4 s after word 3: "ale to"]`. A spot after the line's
   last word: `[unheard 1.4 s at the end]`.
2. One rule line: if a line you keep has unheard speech, list it under `check`, with a why that says what to do
   ("Missed words here, maybe “ale to”. Listen?"). The existing cap (one per 3 minutes, never more than 5) holds.
3. Magic's checks become **notes** (today's path). So the strong spot that matters arrives in the done line
   ("· 1 note to check · ⌥→") and the ⌥→ loop. That's how you find it. Nothing new to learn.
4. Magic never cuts a spot on its own. A spot goes when Magic drops its whole line (the line's cut covers it), or
   when you press ⌫.
5. Faint spots stay invisible to Magic, on purpose (cost, and they're mostly not speech).

## The second listen (when the transcript is made)
After the words are in, for each spot ≥ **0.5 s**: hear the spot with **2 s of audio either side**; keep words that
**start inside** the spot; drop any word that's already in the transcript within 1 s of the spot (the context
re-hear often repeats neighbours). What's left is the guess. ≈ 0.15 s per spot, about 1 % of transcription time.
It's part of transcribing: same progress bar, no separate state. A spot it can't hear gets no guess; it never fails
the transcript.

A transcript made before this update has no guesses: its spots are strong by length only. Regenerate adds them.

## States
| State | Panel | Strip | Magic |
|---|---|---|---|
| No speech runs (old transcript, VAD failed) | no marks | no blocks | no tags |
| Clean speech (a monologue) | almost nothing; that's right | same | no tags |
| Faint only | `…` marks in the text | faint blocks where wide enough | nothing |
| Strong without guess | `…` pill | strong block | tag without text |
| Strong with guess | italic guess in the pill | italic label at word zoom | tag with text |
| Field open on a strong spot | guess selected in the field | selection stays | — |
| Written in | marks gone, the words in `text` | block gone, labels laid out | next run sees words |
| Cut | struck, owner's colour | under the cut block | its line's words are cut |
| Magic note on it | the note marker as today | note pin as today | — |

## Accessibility
- Names: faint "Possibly unheard speech, 0.6 seconds, at 4:12." Strong "Unheard speech, 1.4 seconds, at 4:12,
  probably “ale to”. Return writes it in, Backspace cuts it." Cut: "…, cut. Backspace restores."
- Faint marks keep a 24 × 18 pt hit area even though the glyph is small.
- Contrast: the faint `…` must reach 4.5:1 on `surface` (raise the 60 % if the tokens don't get there; check in
  Phase 3); strong text uses full `textSecondary` (≈ 7:1). The dotted border is
  decoration; the glyph, the guess and the name carry the meaning. Increase Contrast: faint at full `textSecondary`,
  borders solid 1.5 pt.
- The guess is italic **and** bordered **and** named "probably": never italic alone.

## Changes to `design/missed-words.md`
1. The `…` pill is now the **strong** look; short spots get the faint mark.
2. "Hearing it again" on double-click is **replaced** by the guess made during transcription. No `recognize` command.
3. "Letting Magic read unheard speech" (removed there) is **added back** for strong spots, as tags + check.
4. Strip blocks: faint ones aren't forced to 2 pt.

## Components
- `src/ui/unheard.js`: `spots(speech, words, heard)` → `[{ s, e, strong, guess? }]` (pure; `unheard()` stays).
  `STRONG_UNHEARD = 0.8`.
- `src/ui/transcript.js`: faint mark, strong pill, guess, field prefill.
- `src/ui/strip-view.js` / `timeline.js`: faint and strong blocks, guess label.
- `src/ui/fix-field.js`: open holding a text, all selected.
- `src/ui/magic.js`: send `heard` with each part.
- Rust: see the backend contract in the plan.
