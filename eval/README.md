# Editing-quality check

How well Magic Cut's AI edits, measured the same way every time, so a change to the tools or the prompt can't quietly make editing worse.

```
npm run eval            # run every case once, print the scores next to the baseline
EVAL_RUNS=3 npm run eval
npm run eval:baseline   # 2 runs, saved as the new eval/baseline.json
```

Each run calls the real engine (`autocut::run`) with this Mac's `claude`. All cases run in parallel, which takes about 40 s and costs about $0.25 per run.
Results go to `eval/results/<UTC time>.json`. The code is in `src-tauri/src/autocut/eval.rs`. Its parser and scorer have unit tests in `npm test`. The live run is an ignored test, so it runs only from `npm run eval`.

## Cases (`eval/cases/*.txt`)

| case | what it tests |
|---|---|
| 01-retakes | the same line said 2–3 times: keep the last take |
| 02-false-starts | a sentence started, dropped, started again |
| 03-long-pauses | long silences between kept sentences |
| 04-unfinished | thoughts that trail off and are never finished |
| 05-misheard | words the speech model got wrong: they must stay |
| 06-fillers | um / uh / a doubled word; "really really" for emphasis stays |
| 07-clean | a clean take: nothing should be cut |
| 08-mixed | harder: a correction mid-sentence, repetition on purpose, a retake split by a pause, dead air |

Format: plain text. The first `# ` line says what the case tests. Words get made-up times: 0.3 s each, with 0.1 s between them. `[1.8]` is 1.8 s of silence. `{…}` wraps what a good editor cuts (words or a pause), and can span words and lines. To add a case, drop a new `.txt` file in the folder.

## What the numbers mean

- **right**: a word the editor cuts was cut (shown as right / words to cut).
- **wrong**: a word the editor keeps was cut. This is the worst error: it loses content.
- **missed**: a word the editor cuts was left in.
- **broken**: a cut goes through the middle of a word (10–90% of it covered).
- **pauses**: silences cut / silences the editor cuts. A pause counts as cut when at least half of it is gone. A pause next to a word that is cut isn't scored, because either way works. `+n` means n pauses were cut that should have stayed.
- **acc**: 1 − (wrong + missed + broken + wrong or missed pauses) / every scored word and pause.
- **tokens, $, s**: tokens and cost Claude reports, and how long each case took.

A word counts as cut when at least half of it is inside a cut. When the same word is said twice in a row ("the the"), either copy may go.

## Baseline (2026-11-30, tools as they are before the AI Tools changes)

| | run 1 | run 2 |
|---|---|---|
| accuracy | 0.994 | 0.980 |
| word cuts right | 92/92 | 83/92 |
| wrong / broken | 0 / 0 | 0 / 0 |
| pauses cut | 4/7 | 6/7 |
| tokens | 80,053 | 80,561 |
| cost | $0.23 | $0.21 |

## After the AI Tools v2 changes (0.1.12, 3 runs, `eval/results/2026-11-30T0705.json`)

| | run 1 | run 2 | run 3 |
|---|---|---|---|
| accuracy | 0.990 | 0.994 | 0.990 |
| word cuts right | 88/92 | 92/92 | 88/92 |
| wrong / broken | 0 / 0 | **2** / 0 | 0 / 0 |
| pauses cut | 6/7 | 6/7 | 6/7 |
| tokens | 19,869 | 20,137 | 19,187 |
| cost | $0.086 | $0.089 | $0.075 |

Still open: case 06 run 2 cut one "really" of "really really" and the "So" before "um" (the repeat tag fires on emphasis doubles too); case 02 misses the complete-sentence false start "Then the eggs go." in 2 of 3 runs (no tag catches it); case 08's 0.6 s pause inside "use … use" is never cut.

## After the emphasis fix (3 runs, `eval/results/2026-11-30T0721.json`)

Changes: a one-word emphasis double ("really really", "very very") gets no repeat tag and the app never cuts one copy of it; a cut around a tagged filler is trimmed back to the filler ("So um" → "um"); take groups need half the shorter line's words in order (was 0.6), so "Then the eggs go." is hinted as a take of "Then you crack three eggs…".

| | run 1 | run 2 | run 3 |
|---|---|---|---|
| accuracy | 0.998 | 0.998 | 0.998 |
| word cuts right | 92/92 | 92/92 | 92/92 |
| wrong / broken | 0 / 0 | 0 / 0 | 0 / 0 |
| pauses cut | 6/7 | 6/7 | 6/7 |
| tokens | 19,694 | 20,700 | 20,646 |
| cost | $0.088 | $0.103 | $0.103 |

Still open: case 08's 0.6 s pause inside "use … use" is never cut.

Results vary from run to run: in baseline run 2, case 02 missed two false starts. Judge a change over 2 or more runs (`EVAL_RUNS=2`), not one. A tool change must keep **wrong = 0** and **broken = 0**.
