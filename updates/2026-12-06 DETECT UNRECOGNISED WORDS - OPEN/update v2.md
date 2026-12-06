# Detect unrecognised words — v2 (build)

Goal (Pixel, feature f-detect-unrecognised-words): speech the transcript missed shows in the transcript and on the
timeline, Magic sees it, and the user can cut it or keep it. v1 (research, Elon) is done: `update v1.md`, `wiki.md`.

Lead: Jony. Builders: Uncle Bob (Rust, pure JS model), Jony (views).

## Read before building
- `design/unrecognised-words.md`: the spec (two strengths, look, actions, what Magic sees, the second listen).
- `design/missed-words.md`: the base it changes (pill, strip block, ⌫, writing). Its list of changes is at the end of
  the new spec.
- `wiki.md` here: the numbers behind 0.3 / 0.5 / 0.8 s and ±2 s.

## This update takes over from MISSED WORDS
`updates/2026-11-22 MISSED WORDS - OPEN/update v1.md` Phase 2 (pills and blocks) is built here as Phases 3–4.
Its Phase 5 (on-demand `recognize`) is **dropped**: the second listen during transcription replaces it.

## Backend contract (Uncle Bob)

### 1. The transcript gains `heard`
```rust
// transcribe.rs
pub struct Transcript { pub text, pub words, pub speech, pub seconds,
    /// Second listen: words heard in unheard spots ≥ 0.5 s. Only spots where new words came back.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub heard: Vec<Heard>,
}
// new: src-tauri/src/heard.rs
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Heard { pub s: f64, pub e: f64, pub text: String }   // s, e = the spot, ms-rounded
```
JSON reaching the UI: `transcript.heard: [{ s, e, text }]`, absent on old transcripts (= `[]`).

### 2. Spots, in Rust, identical to `unheard.js`
`heard::spots(speech: &[Span], words: &[Word]) -> Vec<Span>`: each speech run minus word time, pieces ≥ 0.3 s
(`MIN_UNHEARD`, same rule and 1e-9 tolerance as `src/ui/unheard.js`). One fixture,
`test/fixtures/unheard-cases.json` (`[{ speech, words, want }]`), is read by both the JS test and a Rust test, so the
two can't drift.

### 3. The second listen
`heard::listen(rec: &mut dyn SpeechRecognizer, samples: &[f32], words: &[Word], spots: &[Span]) -> Vec<Heard>`:
- Only spots ≥ `LISTEN_MIN` = 0.5 s.
- Window: `[s − 2.0, e + 2.0]` clamped to the samples. `rec.recognize(window)`, `shift` to file time,
  `merge_tokens`.
- Keep words with `w.s ≥ s − 0.08 && w.s < e`.
- Drop a kept word whose normalised text (lowercase, letters and digits only) equals any transcript word with
  `w.e > s − 1.0 && w.s < e + 1.0` (the spike's "near" set: context re-hear repeats neighbours).
- `text` = what's left, joined with spaces, trimmed. Empty → no entry.
- A recognizer error on one spot: log it (`log::warn("transcribe", …)`), skip the spot, carry on. It never fails the
  transcript.
- Called at the end of `transcribe_samples`, on the same recognizer. Progress: total = pieces + listened spots,
  so the existing bar just runs a little longer.

### 4. Magic reads strong spots
- `magic.js` sends `heard: p.transcript.heard ?? []` with each part (next to `speech`); `PartWords` gains
  `heard: Vec<Heard>` (`#[serde(default)]`).
- New `autocut/facts/unheard.rs`: `find(parts, lines) -> Vec<Unheard { part, line, after_word: Option<usize>, s, e,
  guess: Option<String> }>`: `heard::spots(part.speech, part.words)`, keep the **strong** ones (`e − s ≥ 0.8` or a
  `heard` entry overlapping it with text), placed by the same rule as pauses (move `place` from `pauses.rs` to
  `facts/mod.rs` and share it). Words here are the words Magic receives (written words included), so a spot you
  wrote into is gone.
- `prompt.rs` tags, after pauses: `unheard 1.4 s after word 3`, `unheard 1.4 s after word 3: "ale to"`,
  `unheard 1.4 s at the end` (after_word None). Guess cut to 40 characters + `…`, `"` in it replaced by `'`.
- `RULES`, one sentence appended to the tags paragraph:
  `[unheard 1.4 s after word 3: "maybe"] (speech the transcript has no words for, with what a second listen heard, if anything): if it's in a line you keep, list that line under check.`
  The check caps stay as they are.

### 5. JS model (Uncle Bob)
`src/ui/unheard.js`: `STRONG_UNHEARD = 0.8`; `spots(speech, words, heard = [])` → `[{ s, e, strong, guess? }]`:
`unheard(speech, words)`, each with `guess` = text of the `heard` entries overlapping it (joined), `strong` =
`e − s ≥ 0.8 || !!guess`. Memoised like `unheard`.

## Roadmap
Each phase ends with tests that lock it in. "Check in the window" = someone runs the app and does it by hand; agents
can't see the screen, so Status says when that hasn't happened.

### Phase 1 — Spots and the second listen in Rust (Uncle Bob)
`heard.rs` (`spots`, `listen`), `Transcript.heard`, called from `transcribe_samples`.
Tests: the shared fixture passes in Rust; a fake recognizer that returns tokens across the whole window → only words
starting inside the spot are kept; a word equal to the neighbour before/after is dropped; spots < 0.5 s are never sent
to the recognizer; one failing spot → the others still come back, transcript Ok; progress total = pieces + spots;
`heard` round-trips through serde and an old transcript JSON without it loads with `[]`. Live test (skips without
the model): on `models/en.wav`, remove one word from the words list and blank nothing else → `listen` returns that
word (or a close spelling) for its spot.

### Phase 2 — Strength in the JS model (Uncle Bob)
`spots()` in `unheard.js`; `magic.js` passes `heard`.
Tests (`test/unheard.test.mjs`): the shared fixture passes in JS; 0.79 s no guess → faint, 0.8 s → strong, 0.4 s with
a guess → strong; two `heard` entries in one spot join; a guess outside every spot is ignored; writing words over a
spot removes it (and its guess) and undo brings both back; memo returns the same array for the same inputs; the job
`magic.js` sends contains `heard`.

### Phase 3 — The panel (Jony)
Faint mark, strong pill, italic guess; hover titles; select, ←→, ⌫, lit, cut; Return / double-click opens the field
holding the guess, all selected; Return writes it ("Added “ale to”"); typing a letter drops the guess; right-click as
specified; "No speech found." becomes marks when the part has speech; accessible names; Increase Contrast.
Tests (fake DOM, like `test/transcript.test.mjs`): marks render in word order with the right class per strength;
names per strength and with/without guess; the lit state moves onto a mark while the playhead is inside it; ⌫ on a
faint and on a strong mark give the word-rule cut; Return on a strong mark → field value = guess, selected; Return
again → one history step, words in, mark gone, ⌘Z → mark and guess back; a letter → field holds the letter only;
contrast of the faint colour ≥ 4.5:1 computed from the tokens.
Check in the window: a Czech conversation from Meetings; read a minute of transcript: does the text still read as
text?

### Phase 4 — The strip (Jony)
Faint and strong blocks, faint hidden under 3 pt, guess as an italic label at word zoom, obstacle for labels, Tab
order, click ↔ panel selection.
Tests: a faint block 2.9 pt wide isn't drawn or tabbable, a strong one is drawn at 2 pt; `layoutLabels` stops at
both; the guess label uses the word-label layout and hides when it doesn't fit; Tab order is time order across
pauses, unheard and cuts; selecting on the strip selects the panel mark and back; ⌫ on the strip = ⌫ in the panel.
Check in the window: zoom from the whole talk to words; faint blocks never form a grey haze.

### Phase 5 — Magic sees strong spots (Uncle Bob)
`facts/unheard.rs`, shared `place`, tags, the rule sentence.
Tests (`prompt.rs`, `facts/unheard.rs`): a 1.4 s spot after word 3 → `[unheard 1.4 s after word 3]`; with a guess →
`: "ale to"`; at the line end → `at the end`; a 0.6 s spot without a guess → no tag; a 0.6 s spot with a guess →
tag; a spot covered by written words → no tag; a long guess is cut to 40 characters; the rules contain "unheard" and
"list that line under check"; existing prompt tests unchanged. Eval (`autocut/eval.rs`, live, skips without
Claude): on a real conversation with strong spots in kept lines, Magic returns at least one check that mentions it,
and stays within the check cap.
Check in the window: run Magic on a conversation; the done line counts the note; ⌥→ lands on the spot.

### Phase 6 — Real use, numbers, user model (Jony)
One pass on two real conversations and one monologue: count faint / strong spots, cut vs written vs left, guesses
right / wrong, Magic checks. Answer Q1–Q4 below; adjust 0.8 s / 0.5 s if the counts say so; write it into
`design/user-model.md` (A20, A21, new A50–A52) and `wiki.md`.
Tests: none new; `npm run test:ui` and `npm run test:rust` green.

## Out of scope (on purpose)
- Elon's D (low-confidence words): rejected in the spec.
- Magic cutting unheard speech on its own, or widening a cut over a neighbouring spot (MISSED WORDS Q6).
- A "next unheard" key, a counter, a filter in review.
- Listening again on demand.

## Open questions
| # | Question | How we'll know |
|---|---|---|
| Q1 | Does the faint mark keep the text readable at 6–7 spots a minute? | Phase 3 window check; ask the user |
| Q2 | Are guesses right often enough that Return-to-accept is trusted? | Phase 6 tally: right / close / wrong |
| Q3 | Is 0.8 s the right line for strong (too many notes, or real phrases missed)? | Phase 6 counts per strength |
| Q4 | Do Magic's checks on unheard spots get acted on, or ignored? | Notes resolved vs left open in the trace |

## Status
- 2026-12-06: v2 written (Jony): spec `design/unrecognised-words.md`, this roadmap and contract. Nothing built yet.
  Next: Phase 1 (Uncle Bob).
- 2026-12-06: Phases 1, 2 and 5 built (Uncle Bob). Rust: `heard.rs` (second listen, ±2 s, during
  transcription; `STRONG`, `guess`, `is_strong`), `autocut/facts/unheard.rs` (strong spots placed in lines),
  `prompt.rs` tags `[unheard 1.4 s after word 3: "…"]` + the check rule. JS: `src/ui/unheard.js` strength and
  guess; Magic sends `heard`. Magic's tools: it lists strong spots via the tags and `check`; it cuts them only
  by dropping their line (a line cut spans its first to last word, so spots inside go; a spot at a line's end
  stays, per out-of-scope). Not built: the live eval case (needs real Claude). Next: Phase 3 (Jony).
- 2026-12-06: Phases 3 and 4 built (Jony). Panel (`transcript.js`): faint `…` (80 % textSecondary: 60 % failed
  4.5:1), strong dotted pill with the italic guess, names and hover lines as specified; click, ← →, ⌫ (word
  rule), Return opens the field holding the guess, typing replaces it; cut spots struck. Strip (`strip-view.js`,
  `timeline.js`): faint dotted block at 30 % from 3 pt, strong at 55 % (min 2 pt, `…` from 20 pt, italic guess
  at word zoom when it fits); click, right-click, Tab in time order with pauses; obstacles for word labels; not
  drawn when all under a cut. No "dismiss": by design a spot just stays and costs nothing. Open: Q1 window check.

## Decisions
- **Two strengths, one detector.** Faint = 0.3–0.8 s without a guess, shown as punctuation; strong = ≥ 0.8 s or a
  guess, shown as the pill. Only strong reaches Magic.
- **The second listen runs once, during transcription**, for spots ≥ 0.5 s, with ±2 s context. It replaces the
  on-demand `recognize` (no waiting state, no extra command).
- **A guess is shown, never written in** until the user presses Return. It looks like a guess (italic, bordered,
  "probably").
- **You find what matters through Magic's notes**, not a new counter or key. One to-do loop.
- **Magic flags, it doesn't cut** unheard speech: check, not drop.
