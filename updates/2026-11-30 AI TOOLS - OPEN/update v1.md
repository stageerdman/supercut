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

## Next
Phase 4 (sections). The UI can show `dry_run` (totals per kind, warnings) on the done line and let Review take or
leave a whole kind; both read data that now arrives.
