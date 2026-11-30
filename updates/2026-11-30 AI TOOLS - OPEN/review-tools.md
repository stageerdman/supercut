# Magic Cut AI tools: review, tool by tool (Elon Engineer, 2026-11-30)

Research only. Code read: `autocut/{similar,prompt,decide,ops,dry_run,notes,mod}.rs`, `autocut/facts/*`,
`claude/{picks,ask}.rs`. Evidence: the 6 token-spike runs in `token-spike/results.json` (same 16-line sample).

## How the toolset works today
One `claude -p` call. The app works out **facts** (take groups, pauses, fillers, repeats, false starts) and shows
them as tags in the numbered transcript. Claude answers one JSON object with **operations** (`keep`, `drop`,
`cut_words`, `shorten_pauses`, `check`). The app then applies **guards** (last-take rule, word-text check, dry run)
and writes the trace. The only "description" Claude gets of any tool is the prose in `prompt::RULES`; the JSON
schema in `picks::schema()` has **no `description` on any field**.

## Verdict table

| Tool | What it does | Verdict | Why | Current description OK? | Suggested description |
|---|---|---|---|---|---|
| **Take groups** (`similar::groups`) | Lists lines that look like takes of one line (≥60 % of words in order, within 6 lines) after the transcript | **Keep** | Cheap, exact, feeds the last-take rule. Core of Magic Cut | Yes ("They are hints…") | — (optional: say "the last take in a group is kept by the app unless you drop all") |
| **Pauses** (`facts/pauses`, tag `[pause 1.4 s after]`) | Real silences ≥0.3 s from Silero speech runs, tagged per line | **Improve** | Tags every pause ≥0.3 s; on a 20-min video that is hundreds of tags (~8 tokens each) whose only use is choosing one `shorten_pauses` rule. Keep only what signals a stumble | Partly: says what it is, not what to use it for | "`[pause X s after word N]` = a silence of 1.5 s or more inside a sentence, measured on the audio. Often a sign the speaker lost the thread: look at what follows." (tag only these; drop the rest from the prompt) |
| **Fillers** (`facts/fillers`, tag `[filler 2,5]`) | Marks pure hesitation sounds (um, uh, äh…) by word position | **Improve** | Good, exact list. But Claude then echoes every one back as a `cut_words` entry (~35 output tokens each), and in all 6 runs it cut every tagged filler | Yes | Add: "Tagged fillers are cut by the app when you answer `cut_fillers: true`; list only the exceptions you keep in `keep_words`." (see `cut_fillers` row) |
| **Repeats** (`facts/repeats`, tag `[repeat 1-2=3-4]`) | A 1–4-word phrase said twice in a row inside one line | **Improve** | Works, but flags emphasis ("really really") as much as stutters; in 2 runs Claude spent its scarce `check` note on it. Doc (update v1) says "within 20 s, also across lines"; code is adjacent in-line only | Partly: doesn't say how to tell a stutter from emphasis | "`[repeat 3=4]` = words said twice in a row. A doubled small word (the the, I I, we we) is a stutter: cut the first. A doubled meaning word (really really, very very) is usually emphasis: keep it, don't flag it." Fix the doc to match the code |
| **False starts** (`facts/false_starts`, tag `[false start]`) | Line with no end mark whose next line starts with the same 2 words | **Remove** (fold into take groups) | Same lines are already in a take group (the false start is the start of the retake: `similar` test `a_false_start_matches_its_retake`). Two tags for one fact; Claude still has to decide. Keep the one useful bit ("broken off") as a group annotation | Yes, but redundant | In the group list: "Look like takes of one line: 2, 3 (2 broken off)" |
| **`keep`** (schema) | Claude lists every line it keeps | **Remove** | Pure echo: kept = every line not dropped. Costs ~2–3 output tokens per line (~800 on a 300-line video), and it is what makes a whole answer get rejected ("decided [..] for sentences 1–N") when one id is missing or doubled. "Keep everything else" is already the rule, so a forgotten line defaults to the safe answer | — | (gone) "Every line you don't drop stays." |
| **`drop`** (schema: id, reason, kind) | Cuts a whole line, with a short reason the user reads | **Keep** | The main tool | Prose OK, schema has none | Schema: "Lines to cut whole: earlier takes (keep the last), false starts, fumbles said again right after. `reason`: ≤ 6 words the user reads on the cut, no line numbers." |
| **Kinds** (`retake, false_start, fumble, filler, pause, other`) | Label on every cut, for Review and the trace | **Improve** | Claude labels inconsistently: the same line 9 came back as `retake`, `fumble` and `false_start` across runs; "uh, it" as `filler` and `fumble`. "Take or leave a whole kind" in Review would then be random. Let the app set kinds it knows; fewer kinds for Claude | No: six names, no definitions | App sets: in a take group → `retake`; tagged filler → `filler`; pause → `pause`. Claude picks only: "`stumble` = a broken-off or fumbled bit said again right after; `filler` = an untagged word with no meaning here (like, you know); `other` = anything else (an aside, an outro)." Merge `false_start` + `fumble` into `stumble` |
| **`cut_words`** (line, from, to, text, kind, reason) | Cuts words inside a kept line; `text` must match or the app skips it | **Keep** | Right shape: positions, no times, verified echo. Claude used it well ("like", "It, uh,") | Prose OK, schema has none | Schema: "Words to cut from a line that stays. `from`/`to`: word positions in that line, from 1. `text`: exactly those words (the app checks). Use for stutters and untagged fillers; never for emphasis." |
| **`shorten_pauses`** (min_s, keep_s) | One rule: app shortens every pause ≥ min_s to keep_s | **Replace with a user setting** ("Tighten pauses: off / natural 1.0→0.4 s / tight 0.6→0.25 s") | Claude can't hear pacing; it picked min_s 0.8, 1.0 and 1.2 for the same sample. That's taste, not judgment — the user's preference, applied by the app. Removing it also lets the pause tags go (row 2) | Vague ("when the speech drags") | (gone from the prompt) Settings: "Shortens every silence longer than X to Y, between and inside sentences." |
| **`check`** (line, why, color) → notes | Up to 5 "listen to this" notes, ≤70 chars | **Keep** | Best-described tool; rarity rules work (0–1 per run in the sample) | **Yes** — the model for the others | — (add "don't flag emphasis you kept") |
| **Last-take rule** (`decide::keep_last_takes`) | If Claude kept an earlier take, the app moves the keep to the last take | **Keep** | Deterministic, traceable (`source: rule`) | Yes (app-side) | — |
| **Word-text check** (`ops::word_cut`) | Refuses a word cut whose words differ from `text`, or in a dropped line | **Keep** | Cheap hallucination guard | Yes | — |
| **Dry run** (`dry_run::check`) | Totals per kind, seconds cut, warnings (edge inside speech, overlaps, skipped asks) | **Improve** | The "edge inside speech" warning fires on nearly every word cut — a filler cut is inside a speech run by design (see the end-to-end test: one filler cut → warning). A warning that is always on gets ignored. Also not shown in the UI yet | Yes (code docs) | "Warns when a **line** or **pause** cut starts or ends while someone is talking." Skip word cuts, or check them against the neighbouring words' gap instead. Show the totals on the done line |
| **Run record / trace** (`record::Run`) | Keeps lines, groups, facts, answer, dry run | **Keep** | Needed to audit changes like the ones in this table | Yes | — |
| **Custom rules** (`prompt::system`) | User rules after the built-in ones; they win | **Keep** | Simple, tested | Yes | — |
| **The call** (`claude/ask.rs`) | `claude -p`, no tools, no MCP, JSON schema, Sonnet | **Improve** (token fix, not built yet) | Still `--append-system-prompt`: 8,907 context tokens per turn instead of 2,273 | Yes | Use `--system-prompt`, `--setting-sources ""`, `--disable-slash-commands` |

**New tool suggested: `cut_fillers: true`** (replaces echoing each tagged filler in `cut_words`). Same pattern as
`shorten_pauses`: Claude gives one judgment, the app applies it to every tagged filler, Claude lists only the ones to
keep. Fewer output tokens, same result as all 6 sample runs.

## Top changes, in order
1. **Build the token fix in `ask.rs`** (already measured: −74 % context, −55–60 % cost, ~2× faster).
2. **Take pauses away from Claude:** `shorten_pauses` becomes a user setting; prompt keeps only long mid-sentence
   pauses (≥1.5 s) as a stumble hint. Deletes a tool, a rule paragraph and most tags.
3. **Delete `keep`** from the schema; kept = not dropped. Fewer output tokens, one failure mode gone.
4. **Kinds from the app** where it knows them; Claude picks from `stumble / filler / other`. Needed before Review
   can "take or leave a whole kind".
5. **Fix the dry-run speech warning** (line and pause cuts only), then show the dry run on the done line.
6. **Put the descriptions in the schema** (`description` per field, texts above) and trim RULES by the same amount;
   fold `[false start]` into the group list; fix the repeats doc and add the stutter-vs-emphasis line.
7. **`cut_fillers: true`** instead of one `cut_words` entry per um.

Check every change against the traces with the spike (`token-spike/measure.mjs`): same drops, fewer tokens.

## Token savings still on the table
- **Context (not built yet):** 8,907 → 2,273 tokens per turn, 2 turns per call (flags above).
- **Output is now the main cost.** In the lean runs, output was 1,126–1,741 tokens ≈ 75 % of the $0.022–0.028 per
  call (Sonnet output is 5× input). The JSON answer itself is only ~300 tokens; the rest is most likely the model's
  thinking. Worth one spike: a lower thinking budget (Claude Code's `MAX_THINKING_TOKENS` env / effort setting)
  with the same drop set — keep it only if the drops match.
- **Answer shape:** deleting `keep` (~2–3 tokens per line), `cut_fillers` instead of ~35 tokens per filler, reasons
  capped at ~6 words. On a 300-line video roughly 1–2k output tokens.
- **Prompt:** pause tags limited to long mid-sentence pauses (≈ −8 tokens per pause, hundreds on long videos);
  `[false start]` folded into groups; the `shorten_pauses` paragraph and kind list shrink RULES by ~100 tokens.
- **Not worth it:** the second turn (forced by `--json-schema`'s StructuredOutput call) is mostly cache reads at
  10 % price; the small Haiku side-call Claude Code makes (899 tokens, ~$0.001).
