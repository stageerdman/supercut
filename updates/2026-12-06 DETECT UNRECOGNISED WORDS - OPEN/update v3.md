# Detect unrecognised words — v3 (one calm, clear mark)

Goal (feature f-detect-unrecognised-words): make the missed-speech marks nicer, cleaner and easy to understand.
v2 (`update v2.md`) shipped in 0.1.19: missed speech shows, Magic sees strong spots, you can cut it or write it.
What v2 left: a bare `…` that reads as a pause, and a dotted pill holding a raw guess (`Pros20 tisíc`) that reads as
a bug. v3 replaces both, in the transcript and on the timeline, with **one** mark.

Team: Minimalist UX Pro. Captain: Columbo (fits the parts together). Research: Columbo. Design: Jony. Cuts and
approval: Eraser. Build, tests, release: Rauno.

## What stays (not touched by v3)
- The detector, the second listen, `heard`, and what Magic sees (tags, check rule): v2 Phases 1, 2, 5.
- Gestures: click / ← → / Tab select, ⌫ cuts with the word rule, Return / typing opens the field, ⌘Z.
- `spots()` in `src/ui/unheard.js` keeps its shape `[{ s, e, strong, guess? }]`; the views just stop showing
  `guess` if the approved spec drops it.

## The two activities (from the research)
1. **Notice** that something said here wasn't caught.
2. **Deal with it:** play it, then cut it or type the words.
Everything else is out (see "Out of scope").

## Roadmap
Each phase ends with tests that lock it in. "Check in the window" = someone runs the app and looks; agents can't
see the screen, so Status says when that hasn't happened.

### Phase 1 — Research (Columbo) · done
What a first-time user thinks `…` and the guess pill mean; behavior table; the two activities; does a guess earn
its place. Output: `design/unrecognised-words-research.md` (also in Reports).
Answer: `…` reads as punctuation, the guess pill reads as a bug, the guess is rarely right: **no guess on the mark**.
Tests: none (research). Check: the report has the table, the deep dives, the guess decision and the handoff.

### Phase 2 — Design and cuts (Jony, then Eraser)
Jony rewrites the mark section of `design/unrecognised-words.md`: one mark, the same in transcript and timeline,
a plain-words label / hover (what it is; play, cut, type), exact shape, colour token, text, hover and click
behaviour, reusing existing styles. Eraser trims it in `design/unrecognised-words-cuts.md` and writes the
**APPROVED final spec** section. Rauno builds only from that section.
Tests (a written check, no code): the approved spec names shape, token, label, hover text, click / hover behaviour;
it serves only the two activities; it shows no raw guess (or, if one survives, it is labelled as a guess and is never
one key from being written in); it passes "a new user gets it at a glance with no explanation".

### Phase 3 — The transcript mark (Rauno) · `src/ui/transcript.js`, `src/ui/unheard.js`
Replace the faint `…` and the strong pill with the approved mark. Remove `markClass`/`markText` branches,
tooltip and accessible-name text that no longer apply, and the guess prefill if the spec drops it (Return / typing
then opens an empty field, as on a faint mark today). Keep select, lit, cut, ⌫, Return, ⌘Z.
Tests (`test/transcript.test.mjs`, fake DOM): old-mark tests removed; marks render in word order with the new class
and label; the hover text and accessible name match the spec; no guess text in the panel (unless the spec keeps a
labelled one); lit while the playhead is inside; ⌫ cuts with the word rule and ⌘Z restores; Return opens the field
as the spec says; contrast of the mark's colour ≥ 4.5:1 on `surface` from the tokens; `test/unheard.test.mjs` still
green.
Check in the window: a Czech conversation from Meetings; read a minute: does the text read as text, and does each
mark say "something was said here"?

### Phase 4 — The timeline mark (Rauno) · `src/ui/timeline.js`, `src/ui/strip-view.js`
Replace the faint and strong dotted blocks (and the italic guess label) with the approved mark, the same look as in
the transcript. Keep: obstacle for word labels, click ↔ panel selection, Tab in time order with pauses and cuts,
never looks like silence (silence stays a filled grey block), not drawn under a cut.
Tests (`test/timeline.test.mjs`): old block tests removed; the new mark draws per spec at whole-talk and word zoom
(min width / hiding as the spec says); no guess label; `layoutLabels` stops at it; Tab order is time order;
selecting on the strip selects the panel mark and back; ⌫ on the strip = ⌫ in the panel.
Check in the window: zoom from the whole talk to words; marks never form a haze and never read as gaps.

### Phase 5 — Start opens the new build, then release 0.1.20 (Rauno)
`npm run test:ui` and `npm run test:rust` green; `npm run app` (Start) installs and opens a build that embeds this
checkout (`supercut --build-id` = `frontendId()`). Then `npm run release -- 0.1.20` with `scripts/release/`; check
with `updates/2026-12-06 CHECK FOR UPDATES IN SETTINGS - OPEN/check-shared-dmg.js 0.1.20 --older` the 0.1.19 DMG that the installed 0.1.19 finds 0.1.20 in Settings and
installs it. Update `wiki.md` § Released and this Status; mark feature f-detect-unrecognised-words.
Tests: the full suites above; the update-feed check passes.

## Out of scope (on purpose)
- Showing the second listen's guess on the mark (research: rarely right, reads as a bug, invites writing in wrong
  words).
- Two looks for faint and strong. Loudness may follow length if the spec wants it; the look is one.
- Changes to Magic's tags, rules or notes. Whether notes should still quote the guess is open (R1).
- Counters, "next missed spot" key, filters, a legend or onboarding tip.
- Thresholds (0.3 / 0.5 / 0.8 s): measured in v1, unchanged.

## Open questions
| # | Question | How we'll know |
|---|---|---|
| R1 | Should Magic's notes still quote the guess to the user? | Orchestrator decides; watch notes in real use |
| R2 | Which plain word reads best: "missed", "unheard", "not caught"? | Jony picks; ask one real user after Phase 3 |
| R3 | With no guess on screen, is the second listen still worth its time? | v2 Phase 6 counts (Magic uses it) |
| R4 | Is the mark calm at 6–7 a minute? | Phase 3 window check |

## Status
- 2026-12-06: v3 written (Columbo). Phase 1 done: `design/unrecognised-words-research.md`, filed in Reports.
  Decision: no guess on the mark. Handoff to Jony: the two activities above. Next: Phase 2 (Jony, Eraser),
  in parallel with Phases 3–5 prepared by Rauno against the approved spec.
- 2026-12-06: Phases 3–5 done (Rauno). Transcript capsule (f174d96), strip block (01c9549), old '…'/pill/dotted
  marks and their tests removed; 565 UI + 327 Rust tests green. Start installs and opens 0.1.20. Released **0.1.20**,
  live; update-feed check PASS (0.1.19 finds and installs 0.1.20). Open: R1–R4.

## Decisions
- **One mark, one meaning, everywhere**: transcript and timeline look alike.
- **No guess on the mark.** It stays in the data for Magic only.
- **Play is the main action, cut the common result, typing rare.** The mark leads to play.
- **Gestures don't change.** Same keys as words.
