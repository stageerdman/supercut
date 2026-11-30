# AI TOOLS — update v1

Feature: [H] AI Tools (f-improved-ai). Research: `research-toolset.md` (Elon Engineer, 2026-11-30).

## Goal
Give Magic Cut's AI real editing tools instead of only the transcript text: real pauses, repeated phrases, false
starts and fillers, and operations beyond "drop a whole line" (cut words, shorten pauses). Every AI action still
lands as cuts (one "Magic Cut" undo step), is reviewable in Review, and is recorded in the Magic Trace.

## Decisions
- **Tools run in the app, results go in the question.** The research shows the facts are cheap and exact in code and
  every live tool call is another slow model trip. So the first toolset are app-side tools (Rust, `autocut/facts/`)
  whose results Claude reads as short tags per line and a pause table. Same one `claude -p` call, richer prompt and
  schema. A live MCP server (`supercut --mcp`) is a later phase, for chat-style requests.
- **Claude never writes times.** It answers with line ids, word positions inside a line, and one pause rule. The app
  turns that into frame-exact cuts.
- **"Run analysis code safely" = one built-in operation, `shorten_pauses(min_s, keep_s)`,** run by the app. No shell,
  no Bash for Claude. A sandboxed expression language waits for a real need the operations can't express.
- **Pauses come from the audio (Silero speech runs), never from word gaps** (AUDIO PAUSES wiki). No speech runs on a
  part (an old transcript) → no pause facts for it, and Claude is told nothing about pauses there.
- **Every cut carries a kind:** `retake`, `false_start`, `fumble`, `filler`, `pause`, `other`. Review and the trace can
  then group by kind.
- **Dry run before apply:** the engine checks its own cut set (counts and seconds per kind, warnings for an edge
  inside speech) and returns it with the proposal and in the run record.

## Phases

### Phase 1 — Facts (the app-side tools)
`src-tauri/src/autocut/facts/`: `pauses` (silences between speech runs, between or mid sentence), `repeats`
(word n-grams said again within 20 s, also inside a line), `false_starts` (a line with no end mark, followed by a
pause, whose next line starts the same way), `fillers` (a per-language list of filler words). `PartWords` carries the
part's speech runs; the UI sends them.
**Tests:** unit tests per fact on hand-made words and speech runs (stutters, "the the", emphasis across 30 s not
flagged, mid- vs between-sentence pause, missing speech runs → no pauses).

### Phase 2 — The question and the operations
Prompt: each numbered line shows its words' positions where a fact points at them, plus tags
(`[filler 3]`, `[repeat 1-3=4-6]`, `[false start]`, `[pause after 1.4 s]`), and the rules explain the operations.
Schema (`claude/picks.rs`): keep/drop/check as today, drop gains a `kind`; new `cut_words: [{line, from, to, kind,
reason}]` and optional `shorten_pauses: {min_s, keep_s}`. `decide` turns them into cuts: word cuts from word times,
pause cuts from the pause facts (never inside a dropped line), the last-take rule unchanged.
**Tests:** parse rejects bad word ranges and unknown lines; word and pause cuts get exact times; pause cuts skip
dropped lines; keep_s is clamped to ≥ 0.15 s; the end-to-end fake-Claude test returns all three cut kinds.

### Phase 3 — Dry run, trace, Review
`autocut/dry_run.rs`: per-kind count and seconds, total cut, warnings (a cut edge inside a speech run = a clipped
word; overlapping cuts merged). The run record (`record::Run`) keeps the facts summary and the dry run, so a trace
shows what Claude was told. The UI applies the proposal as today (`withMagicRun`, one undo step); cuts keep their
`kind` for Review.
**Tests:** dry run counts and warnings; the run record serialises facts and dry run; JS: a pause cut without words
flows through `withMagicRun` and the trace like a line cut.

### Phase 4 — Sections (long videos)
Split at the longest pauses into sections of about 5–8 minutes; one call per section (2 at a time), all given the
global repeat groups; results merged and renumbered.
**Tests:** a 30-minute synthetic transcript splits into 4–6 sections at pauses, merges back to one cut set.

### Phase 5 — Later
Snap cut edges to the quietest 10 ms (needs the waveform in Rust), take scorer, loudness per line, the MCP server for
chat requests, a sandboxed expression tool if users hit a limit.

## Status
- [x] Phase 1 — Facts (`autocut/facts/`: pauses from speech runs, fillers, in-line repeats, false starts)
- [x] Phase 2 — Question and operations (tags in the transcript; `drop` with kinds, `cut_words`, `shorten_pauses`)
- [x] Phase 3 — Dry run, trace, Review (`autocut/dry_run.rs`; `Proposal.dry_run`; `Run` keeps `facts` and
  `dry_run`; JS cuts keep `kind`)
- [x] Phases 1–3 released as 0.1.11 on the update site (magiccut.erdman.xyz, `latest.json` answers 0.1.11);
  Start (`npm run app`) installed it in /Applications, it opened on Home and its updater says up to date
- [ ] Phase 4 — Sections
- [ ] Phase 5 — Later

## Token audit (2026-11-30, Elon Engineer)
Spike: `token-spike/measure.mjs <variant>`, results in `token-spike/results.json` (16-line sample, Sonnet 5).
- Today each call sends **8,907 tokens** of context per model turn (2 turns: StructuredOutput call + finish). Only
  ~2.2k of it is ours (RULES + schema + transcript). Built-in tools and MCP are already off (`--tools ""`,
  `--strict-mcp-config`). The rest is Claude Code's default system prompt (~4.6k) and the user's own
  plugins/skills/slash commands/settings (~2.0k: 3 plugins, 51 skills, 87 slash commands were listed).
- **Fix:** in `claude/ask.rs` use `--system-prompt` instead of `--append-system-prompt`, and add
  `--setting-sources ""` and `--disable-slash-commands` → **2,273 tokens** (−74 %), cost −55–60 %, about 2× faster,
  same keep/drop set in two runs each. Not `--bare` (it drops subscription login).
- The "~20k" the user sees is `Usage::tokens()` summing input + output + cache read + cache write over both turns.

## Tool review (2026-11-30, Elon Engineer)
`review-tools.md`: verdict per tool. Keep: take groups, drop, cut_words, check, last-take rule, word check, trace,
custom rules. Improve: pause tags (long mid-sentence only), fillers (`cut_fillers: true`), repeats (stutter vs
emphasis; doc says "within 20 s" but code is in-line only), kinds (app-set; Claude picks stumble/filler/other), dry
run (speech warning fires on every word cut), schema descriptions. Remove: `keep` (kept = not dropped), the
`[false start]` tag (already a take group). Replace: `shorten_pauses` with a user setting.

## Editing-quality check baseline (2026-11-30, Elon Engineer)
`npm run eval` runs Magic's real engine with this Mac's Claude on `eval/cases` (8 transcripts written like real
recordings, each with a good editor's cuts) and scores right / wrong / missed / broken cuts, pauses and tokens. The
baseline (`eval/baseline.json`, 2 runs, today's tools) is:

| | run 1 | run 2 |
|---|---|---|
| accuracy | 0.994 | 0.980 |
| word cuts right | 92/92 | 83/92 (02 missed two false starts) |
| wrong cuts / broken | 0 / 0 | 0 / 0 |
| pauses cut | 4/7 | 6/7 |
| tokens | 80,053 | 80,561 (~10k per call) |
| cost | $0.23 | $0.21 |

What to watch: pauses next to a cut retake or stutter are often left in (08-mixed). False starts are not cut every
time (02, run to run). No wrong cuts so far. Any tool change must keep wrong = 0 and broken = 0. Run `npm run eval`
after each change; it prints each number next to the baseline.

## Next
Build the token fix above (Uncle Bob). Then Phase 4 (sections). The UI can show `dry_run` (totals per kind, warnings) on the done line and let Review take or
leave a whole kind; both read data that now arrives.
