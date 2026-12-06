# Detect unrecognised words — what we measured

Spike: `spike/` (Node + onnxruntime-node, outside app code; same models as the app: Silero VAD v5, Parakeet TDT
0.6b v3 int8, the app's piece plan). Recordings: 5 from Meetings (4 Czech conversations, 1 English monologue),
≈ 35 min, 3,675 words.

## Candidates
| | Detector | How |
|---|---|---|
| A | VAD − words | speech runs minus word time, pieces ≥ 0.3 s (= `src/ui/unheard.js` today) |
| B | A + re-hear | hear each A spot again: alone (±0.25 s) and in context (±2 s), keep words that start inside it |
| C | Decoder evidence | frames where Parakeet's own P(blank) is low but no token was emitted |
| D | Weak words | words whose weakest token probability < 0.5 (mumble heard as a wrong word) |

## Truth 1: simulated mumbles (recall)
Clear words (p ≥ 0.9, ≥ 3 letters, one per 6 s) are muffled in the real audio (soft −12 dB/1.5 kHz lowpass, mid
−20 dB/800 Hz, hard −28 dB/500 Hz), the whole pipeline runs again. 142 target words over 4 conversations
(`node simall.js`, `node sumsim.js`).

| level | kept | **changed** (wrong word) | dropped | A finds dropped | B words back | B exact word | C | D flags changed |
|---|---|---|---|---|---|---|---|---|
| soft | 86 | 34 | 22 | **18/22 (82%)** | 12/22 | 2 | 0 | 9/34 (26%) |
| mid | 48 | 55 | 39 | **21/39 (54%)** | 10/39 | 2 | 0 | 10/55 (18%) |
| hard | 27 | 74 | 41 | **21/41 (51%)** | 12/41 | 1 | 0 | 14/74 (19%) |

- **A mumble is more often heard as a different word than dropped** (changed > dropped at mid/hard). No detector
  catches that well: D flags ~20% of them while flagging 5–6% of all real words.
- A's misses (4, 18, 20): VAD itself is deaf to the quietest mumbles in only 1, 4, 6 of them; the rest are covered
  by a neighbour word whose timing runs over the gap (Parakeet word edges are loose; the gap left is < 0.3 s).
  So the ceiling is word timing, not the VAD.
- Mumbling also creates new A spots elsewhere (29–38 vs 140 at baseline): neighbour words lose timing too.
- C never fired: Parakeet TDT's P(blank) is bimodal (≈ 0 or ≈ 1) and frames without a token are blank with near
  certainty. **The model does not expose "I heard speech but gave no word".** Rejected.

**What a minimum length costs** (mid, actual length of the A spot that found each dropped word): of 39 dropped,
A finds 21 at ≥ 0.3 s, 16 at ≥ 0.5 s, 11 at ≥ 0.8 s, 5 at ≥ 1.2 s. A single mumbled word is a short spot: raising
the bar to make flags trustworthy hides most single-word misses. Hence two strengths below, not one threshold.

## Truth 2: real recordings, unaltered (precision)
226 A spots, 127 s (`node analyze.js`, then `node classify.js`). Each spot re-heard alone and in context, labelled:
confirmed (both re-hears give the same word the transcript lacks nearby), new-ctx (only context does), dup (context
only gives neighbour words: timing slop), alone-only, nothing. Precision lower bound = confirmed, upper = all but dup.

| filter | spots | seconds | confirmed | new-ctx | dup | alone-only | nothing | precision |
|---|---|---|---|---|---|---|---|---|
| ≥ 0.3 s (today) | 226 | 127 | 29 | 81 | 31 | 37 | 48 | 13–86% |
| ≥ 0.5 s | 79 | 72 | 20 | 26 | 9 | 10 | 14 | 25–89% |
| ≥ 0.8 s | 27 | 40 | 11 | 7 | 2 | 4 | 3 | 41–93% |
| ≥ 1.2 s | 15 | 28 | 11 | 2 | 1 | 1 | 0 | 73–93% |

- VAD mean threshold (0.6, 0.8) barely changes anything: A spots are already inside confident speech runs.
- English monologue: 1 spot (0.32 s, nothing heard) — clean speech gives almost no spots. Conversations give
  ~6–7 spots per minute at 0.3 s, ~0.4/min at 1.2 s.
- **Re-hearing alone with a short pad hallucinates English on short Czech clips** ("Yeah.", "Uh", "totally"): with
  no context Parakeet v3 guesses the language. Re-hearing with ±2 s of context gives plausible Czech but often
  repeats the neighbour words; keep only words that start inside the spot and aren't already next to it.
- Long spots where alone and context agree are real missed phrases (1.7–4 s): these are the ones that matter.

## How Magic sees it today
`src/ui/magic.js:89` sends `speech` per part; Rust uses it only for pauses (`autocut/facts/pauses.rs`: silences
between speech runs → `[pause 1.8 s after word 3]` tags in `prompt.rs`). **Unheard speech is invisible to Magic**:
a 3 s missed phrase reads as two words side by side. The rules already ask for `check` on "speech you couldn't make
out", but Magic has no evidence to do it.

## Recommendation
1. **Keep A as the detector** (already in `unheard.js`, pure, free, the only one with real recall). Don't build C;
   D only as an optional faint underline, not a flag.
2. **Two strengths, not one threshold.** All spots ≥ 0.3 s stay the faint `…` the user can open (recall matters,
   a false one costs a glance). A spot is *strong* when ≥ 0.8 s, or when context re-hear confirms new words.
   Only strong spots count for Magic and for any "N unheard" summary.
3. **Re-hear in context, not alone**: the `recognize` command in `design/missed-words.md` should hear ±2 s and
   return words that start inside the spot, minus duplicates of the neighbour words (today's 0.3 s pad gives English
   hallucinations on Czech). Run it in the background after transcription for spots ≥ 0.5 s (≈ 0.15 s each).
4. **Show Magic the strong spots** as one more tag, placed exactly like pauses: `[unheard 1.4 s after word 3]`
   (with the re-heard words when there are some: `[unheard 1.4 s after word 3: "maybe these"]`), and one rule line:
   "speech the transcript has no words for: if it sits in a take you keep, list the line under check".
5. Pauses stay correct already: pauses come from speech runs, so unheard speech is never cut as silence.

## Released (2026-12-06)
- Shipped in **0.1.19** (`npm run release -- 0.1.19`), live at https://magiccut.erdman.xyz; DMG in
  `dist/MagicCut_0.1.19.dmg`. `check-shared-dmg.js 0.1.19 --older dist/older/MagicCut_0.1.18.dmg` (in the CHECK FOR
  UPDATES update) proves the live 0.1.18 build finds 0.1.19 through Settings' check and installs it.
- Shipped the v3 mark in **0.1.20** (`npm run release -- 0.1.20`): one "missed" capsule in the transcript and one
  outlined block on the strip; click plays. DMG in `dist/MagicCut_0.1.20.dmg`. The site keeps only the newest DMG, so
  the 0.1.19 DMG was rebuilt from its release commit (5863272, `npm run dmg`) for
  `check-shared-dmg.js 0.1.20 --older …/MagicCut_0.1.19.dmg`: PASS, 0.1.19 finds 0.1.20 and installs it.
