# Missed-speech mark: Eraser's cuts

Author: Eraser · 2026-12-06 · Input: Jony's v3 spec, `design/unrecognised-words.md`.
**Rauno builds only from "APPROVED final spec" at the end of this file.** Where it and Jony's file disagree, this
file wins.

## Goal
"Show me where something I said wasn't caught; let me hear it, then cut it or type it."

Test that must pass: a new user understands the mark at a glance, with no explanation.

## Step count (main path)
Most missed bits are junk and get cut (user model A20/A21), so the cut path is the one to make shortest.

| # | Step | Mark | Why |
|---|---|---|---|
| 1 | See the `missed` capsule while reading | Keep | The whole point. One word, already familiar from `[inaudible]` in transcripts. |
| 2 | Read the hover to learn what it is and what to do | **Cut** | The label says what it is; the actions are the same as for a word. Reading a tooltip is a step. |
| 3 | Click: selects + plays from 1 s before | Keep (merged) | One click does three things: select, seek, play. The 1 s lead-in saves a second listen. |
| 4 | ⌫ cuts it | Keep | Same key as words. Undo is ⌘Z, so no "are you sure?". |
| — | (rare path) Type the words + Return | Keep | Typing a letter opens the field holding that letter: no separate "open" step. |

**Before: 4 steps (glance, read hover, click, ⌫). After: 3 (glance, click, ⌫).** Writing it in: glance, click,
type, Return. There's nothing left to cut without a guess, and the guess is gone (Jony's cut, which I agree with).

## Cuts to Jony's v3
Jony's spec was already lean on steps; what's left is extra **words and states**. Each one I've cut is something
the new user would otherwise have to read or learn.

| # | Jony's v3 | Cut to | Why |
|---|---|---|---|
| C1 | Hover: `Missed speech. Click to play it, ⌫ to cut it, or type what was said.` | `Missed speech · 4:12`, the same as a word's hover (a word's hover is just its time) | A user manual in a tooltip. The actions are the word actions, and the label already does the explaining. The hover only spells out "missed" in two words. |
| C2 | Cut hover: its own `Cut · Missed speech — ⌫ brings it back` wording | `Missed speech · ` + the word cut hover (`cutTitle`) | No second wording for the same state. One function, already tested. |
| C3 | Spoken name: `Missed speech at 4:12. We didn't catch what was said. Press Space to play, Backspace to cut, or type what was said.` (+ `Cut. Backspace restores.`) | `Missed speech`, `Missed speech, cut`, `Missed speech, cut by Magic` (the word rule, `wordLabel`) | A word's spoken name has no time and no instructions, and VoiceOver users already know the word keys. A 25-word name on every mark makes the transcript slow to listen through. |
| C4 | Its own hover look: `raised` fill **and** outline up to 70 % | `hover:bg-raised` only, as words | A hover state that only appears on marks is one more thing to look at, and it tells the user nothing new. |
| C5 | Selected: accent fill **and** accent outline | `bg-accent/20` only, as words | Same as C4. Selection already reads clearly from the fill. |
| C6 | Lit: label **and** outline accent | `text-accent` only, as words | Same as C4. |
| C7 | Status on cut: `Cut missed speech` | Whatever cutting a word already shows. No status of its own | It's one more message to read, and the strike-through already shows the cut. |
| C8 | Right-click: its own list (`Write What's Said… ↩` · `Cut ⌫`) | The same menu a selected word gets, unchanged | The mark isn't a special object, so it gets no menu of its own and needs no extra code. |

That's 8 cuts and nothing added.

## Kept on purpose (and why they're not cuts)
- **Label `missed`, never a guess, never a length.** It's the one word that passes the glance test (A2 checks it
  with a real user).
- **Increase Contrast outline (1.5 px, 100 %).** It's for accessibility, so it stays.
- **Strip label `missed` when the block is ≥ 44 px wide.** Without it, the strip block is an unexplained box,
  which fails the glance test. Narrower blocks show the outline only.
- **2 px minimum width and a 24 px hit area on the strip.** Without them the mark would vanish or be hard to
  click. That costs nothing on screen.
- **Faint spots hidden.** Jony's biggest cut. Fewer marks means each one can be trusted.
- **Tab / ← → select without playing.** Playing while you move through would be noise.
- **Space is not swallowed on a mark.** Without this, play/pause would be broken on the mark.

---

## APPROVED final spec

**Approved by Eraser, 2026-12-06.** Main path: 3 steps (see it, click it, ⌫). Rauno builds exactly this; anything
not listed behaves the way a word does today.

### What's shown
- Only **strong** spots: `spots(...)` → `strong === true`. Faint spots get no mark anywhere. Detection logic is
  unchanged.
- One mark: a capsule with a **1 px solid outline**, **no fill**, and the word **`missed`** inside.
  Label type: 11 px, medium, upright. Label colour: `text-secondary`. Outline: `text-secondary` at 40 %.
- Never shown: the guess, the length, `…`, dotted outlines, "possibly".

### Transcript
- Sits in the line in time order among the words, exactly where `…` and the pill sit today, with a word space on
  each side.
- `markText(spot)` → `'missed'`.
- `markClass` (replaces both old branches):
  `inline-flex h-[18px] items-center align-middle rounded-[9px] border border-solid border-text-secondary/40 px-1.5
  text-[11px] font-medium text-text-secondary cursor-pointer contrast-more:border-[1.5px]
  contrast-more:border-text-secondary`
  plus the word states, unchanged: `wordClass({ cut, lit, selected })` (hover `bg-raised`, selected `bg-accent/20`,
  lit `text-accent`, cut strike in the owner's colour).

### Timeline strip
- A block over the spot's time in the part's strip lane: `absolute inset-y-0.5 z-[2]`, 3 px radius, the same
  outline, no fill.
- `missed` centred (11 px, medium) when the block is ≥ 44 px wide. Narrower blocks show the outline only.
- Min width 2 px. Narrower than 24 px: an invisible 24 px hit area, centred (as pauses).
- States as in the transcript: hover `bg-raised`, selected `bg-accent/20`, lit label `accent`. When cut, it sits
  under the cut block as words do.
- It still blocks word labels from overlapping it, stays in Tab order with pauses, and keeps time order.

### What you do
| You | It does |
|---|---|
| Click (transcript or strip) | Selects the mark, moves the playhead to 1 s before its start, and plays. If something is already playing, it jumps there and keeps playing. Clicking a mark that's already selected toggles play/pause (no restart). |
| Tab / ← → | Selects it and puts the playhead at its start. Doesn't play. |
| Space | Play/pause, as everywhere. Marks are excepted from the `[role=button]` Space swallow. |
| ⌫ | Cuts it by the word rule. ⌘Z undoes it; ⌫ on a cut mark restores it. |
| Return, double-click, or typing a letter | Opens the write field in its place, **empty** (or holding the typed letter). Return writes the words in (`writeWords`) and the mark goes away; Esc closes the field; ⌘Z brings the mark back. |
| Right-click | The same menu a selected word gets. Nothing added. |

### Text (one shared pair in `src/ui/unheard.js`, used by both the transcript and the strip)
- `markTitle(spot, cut)` → `'Missed speech · ' + cutTitle(cut, spot.s)`
  (gives `Missed speech · 4:12`, `Missed speech · Cut · 4:12 · Backspace brings it back`,
  `Missed speech · Magic Cut: {reason} · Backspace brings it back`).
- `markLabel(spot, cut)` → `wordLabel('Missed speech', cut)`, plus `role="button"`.
- No other text: no status message of its own, no instructions anywhere.

### Remove
The `…` mark, the dotted pill, the dotted strip blocks, the faint look and its widths (`FAINT_MIN`), `GUESS_PAD`,
`DOTS_W`, the guess prefill in the field, every UI read of `spot.guess`, and the tests that cover them.

### Unchanged
`unheard()`, `spots()`, `STRONG_UNHEARD`, `MIN_UNHEARD`, the second listen, what Magic sees, and `guess` in the
data (only Magic reads it).

### Watch later
- **A4:** if people who click only to select before ⌫ find click-to-play annoying, change it so click only selects
  and Space plays. Don't add a setting.
- **A2:** if a real user can't say what `missed` means without help, try `missed speech` inside the capsule
  before adding anything else.
- If the strip gets crowded on long conversations (A3), drop the strip label before adding any new look.
