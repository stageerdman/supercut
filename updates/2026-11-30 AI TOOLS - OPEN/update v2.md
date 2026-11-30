# AI TOOLS — update v2: apply the tool review

Feature: [H] AI Tools. v1 (`update v1.md`) built the toolset; Elon's review (`review-tools.md`) judged it tool by
tool. v2 applies those verdicts, one phase at a time.

## Goal
Magic's AI edits properly with the right context and fewer, clearer tools: every tool it sees has a plain
description of when and how to use it, the app does what it can measure itself, and each call costs less.

## Top rule
Never break editing. Existing cuts, undo, Review, notes and export keep working. Every phase ends with
`npm test` green **and** `EVAL_RUNS=2 npm run eval` with **wrong = 0, broken = 0** and accuracy not below the
baseline (0.987 mean of 0.994 / 0.980). A drop gets fixed before the next phase starts.

## Phases

### Phase 1 — Token fix (`claude/ask.rs`)
`--system-prompt` instead of `--append-system-prompt`; add `--setting-sources ""` and `--disable-slash-commands`.
Measured in the spike: 8,907 → 2,273 context tokens per turn, same keep/drop set.
**Tests:** the args test asserts the three flags (and still no `--bare`). Eval: tokens down, accuracy holds.

### Phase 2 — `keep` goes: kept = not dropped (`claude/picks.rs`, `decide.rs`)
Schema loses `keep`. `parse` checks drop ids are known and once each; every other line stays. The last-take
rule works from "not dropped". Removes the "decided [..] for sentences 1–N" failure.
**Tests:** a missing line now stays (no error); unknown or doubled drop ids are refused; the last-take rule
tests keep passing on drop-only answers.

### Phase 3 — Pauses become the app's job (`ops.rs`, `prompt.rs`, settings)
`shorten_pauses` leaves the schema and RULES. The app tightens pauses from the user's setting
("Tighten pauses": off / natural 1.0 → 0.4 s / tight 0.6 → 0.25 s; default natural), saved next to the
custom rules. Pause tags shown to Claude: only silences ≥ 1.5 s inside a sentence, as a stumble hint.
**Tests:** each setting gives the right pause cuts; pause cuts still skip dropped lines and other cuts; the
setting round-trips on disk; only long mid-sentence pauses are tagged. Eval: pauses cut ≥ baseline.

### Phase 4 — Kinds from the app (`picks::Kind`, `decide.rs`)
App sets `retake` (line in a take group), `filler` (tagged filler), `pause`. Claude picks only
`stumble / filler / other`; `false_start` and `fumble` read as `stumble` (old answers and traces still load).
**Tests:** kind mapping per source; old kind names still parse.

### Phase 5 — Clear descriptions, one fact per thing (`picks::schema`, `prompt.rs`, `facts`)
A `description` on every schema field (texts from the review), RULES trimmed by the same amount. `[false start]`
tag folded into the group list ("2, 3 (2 broken off)"). Repeats: the stutter-vs-emphasis line. Check: "don't
flag emphasis you kept".
**Tests:** every schema field has a description; the group list marks broken-off takes; RULES still carry
the check rarity rules and custom rules still win.

### Phase 6 — `cut_fillers` (`picks.rs`, `ops.rs`)
`cut_fillers: true` makes the app cut every tagged filler in a kept line; `keep_words` lists the exceptions.
Claude stops echoing each "um" in `cut_words`.
**Tests:** tagged fillers become filler cuts; exceptions stay; a filler in a dropped line isn't cut twice.
Eval: filler cases still right, output tokens down.

### Phase 7 — Dry run tells the truth, and shows
"Edge inside speech" only for line and pause cuts (a word cut is inside speech by design). The done line in
the app shows the totals.
**Tests:** a filler cut gives no warning; a line cut ending mid-speech does. JS: the done line text.

### Phase 8 — Release
Update the docs (README of eval, v1 notes on repeats), bump the version, `npm run install-app`, release on the
update site, check Start opens the new build.

## Status
- [x] Phase 1 — Token fix
- [x] Phase 2 — `keep` goes
- [x] Phase 3 — Pauses are the app's job
- [x] Phase 4 — Kinds from the app
- [x] Phase 5 — Descriptions (in RULES; schema descriptions measured worse, see note)
- [x] Phase 6 — `cut_fillers` (app cuts tagged fillers; prompt unchanged, see note)
- [x] Phase 7 — Dry run
- [x] Phase 8 — Release: 0.1.12 on the update site (magiccut.erdman.xyz) and installed in /Applications

## What to look at next
- Case 02's "Then the eggs go." is missed in about half of the runs; worth a case of its own.
- Restarts could become app cuts like fillers (multi-word `[repeat]` is never emphasis), which would take the
  stutter-vs-emphasis call off Claude, the wording that failed in phases 5 and 6.

## Eval log
| after | accuracy (runs) | wrong / broken | pauses | tokens / run | $ / run |
|---|---|---|---|---|---|
| baseline | 0.994 / 0.980 | 0 / 0 | 4/7 · 6/7 | ~80k | $0.22 |
| phase 1 | 0.998 / 0.990 | 0 / 0 | 6/7 · 6/7 | ~23k | $0.14 |
| phase 2 | 0.990 / 0.998 | 0 / 0 | 4/7 · 6/7 | ~22k | $0.12 |
| phase 3 | 0.988 / 0.998 | 0 / 0 | 6/7 · 6/7 | ~20k | $0.11 |
| phase 4 | 0.998 / 0.998 | 0 / 0 | 6/7 · 6/7 | ~20k | $0.11 |
| phase 5 | 0.998 / 0.998 | 0 / 0 | 6/7 · 6/7 | ~20k | $0.09 |
| phase 6 | 0.990 / 0.990 | 0 / 0 | 6/7 · 6/7 | ~20k | $0.09 |
| phase 7 | 0.998 / 0.990 | 0 / 0 | 6/7 · 6/7 | ~20k | $0.10 |

Phase 2 note: the first drop-only run scored 0.984. Claude missed the middle restart in case 02 ("you take
the flour and"). Cause: the repeat tag only looked at phrases of up to 4 words, so this 5-word restart got no
`[repeat]` hint. Phase 1 only caught it by luck. Repeats now look at up to 6 words (`facts/repeats.rs`, with a
test). Run 1 left 08's pauses unshortened because Claude asked for no `shorten_pauses`. Phase 3 fixes that by
making pauses the app's job.

Phase 3 note: the setting lives in Settings (gear) as "Tighten pauses" and in `tighten.json` beside
`rules.json`; each run's trace records which one was used. Pause cuts now say `source: rule`. The eval runs on
the default (natural), so pauses are 6/7 on every run: the one missed is case 08's 0.6 s pause, which only
"tight" would cut. The first run missed case 02's "Then the eggs go." restart and one filler (0.988); the
second scored 0.998 with nothing missed.

Phase 4 note: a dropped line is a retake when another take of it stays (`decide::line_cuts`), and a word cut
is a filler when every word in it has a filler tag (`ops::word_cuts`). Otherwise Claude's kind stands. The UI
treats kinds as plain labels, so older projects carrying `false_start` or `fumble` still review fine.

Phase 5 note — **changed from the plan, by measurement.** Field descriptions in the JSON schema made Claude
worse in every run we tried (0.990, 0.974, 0.990, 0.982): case 06 sent its fillers to `check` notes instead of
cutting them, and case 02 kept a fumble. The same rules without schema descriptions scored 0.998 twice. So the
schema stays bare, and RULES stays the one place that says when and how to use each field; a test guards that
RULES names every field and the schema has no descriptions. Rewriting the cut_words and repeat sentences
(the stutter-vs-emphasis line) also hurt: Claude read restarts like "it's really, it's really" as emphasis and
kept them (case 02 fell to 0.79–0.85). What shipped: `[false start]` is folded into the group list ("2, 3 (2
broken off)") and the tag stays only for a false start outside any group; check says "don't flag emphasis you
kept"; the pause tag says what it is for ("often the speaker lost the thread, look at what follows").

Phase 6 note — **shipped as an app-side safety net, not as a prompt change.** The app now cuts every tagged
filler (a pure hesitation sound: um, uh, äh…) in a line that stays, unless another cut covers it
(`ops::filler_cuts`, `source: rule`). No new schema field. Telling Claude "the app cuts these, leave them out"
did cut output tokens (~5.4k → ~3.9k per run), but in 3 runs out of 3 Claude then cut an emphatic "really" in
case 06 (wrong = 1). Adding "like really really" as an example fixed that and broke case 02's restarts again
(mean 0.982). So the prompt stays as in phase 5 and Claude still lists fillers. The app's cut is what makes
sure a tagged filler goes even when Claude forgets one (phase 5 had a run where case 06 cut 0/4). The gate
ran on that final state. "Then the eggs go." (case 02) is missed in about half of all runs since phase 3. It is
a full sentence said again in other words, which Claude judges differently from run to run: a case for a
later look, not a regression of one phase.

Phase 7 note: every cut now says what it takes out (`op`: line, words or pause). The "while someone is
talking" warning counts only line and pause cuts. The done line names the kinds: "4 cuts (2 fillers, 1
retake, 1 stumble) · 00:42 → 00:38 · ⌘Z to undo" (`src/ai.js` `kindTotals`).
