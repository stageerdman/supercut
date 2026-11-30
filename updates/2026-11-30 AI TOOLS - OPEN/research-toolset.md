# The Magic Cut AI toolset: research and ranking

Author: Elon Engineer · 2026-11-30 · Feature: [H] AI Tools (f-improved-ai)

## The answer in short
Most of the new tools shouldn't be tools Claude calls. They should be **facts the app works out in Rust before it
asks**: pauses taken from the real audio, repeated phrases, likely false starts, filler words, speech that has no words
on it. Claude reads these as short tags next to each line, gives back a **cut set** in a fixed format, and the app checks
it in a **dry run**, then applies it as **one undo step**. A long video is sent **section by section**. Live tool calls
(an MCP server) and "run code" come later, and only for chat-style requests.

## Where we are today (from the code)
- `autocut/`: words → lines (a line breaks at `.?!` or a 1 s gap) → `similar::groups` (LCS of 2+ words) → **one**
  `claude -p` call with `--tools ""`, Sonnet, `--json-schema` → keep/drop per line → `decide` enforces "keep the
  last take" → cuts cover whole lines.
- So Claude sees **only text and line numbers**. It never sees pauses, how loud a line is, or ums inside a line
  (issues.txt: "um"s inside kept lines stay, and the pause before a cut stays).
- The app already has the audio facts: Silero speech runs (`vad.rs`, used for pauses in `timeline.js`), "unheard"
  speech (speech with no word on it, `ui/unheard.js`), the waveform, and ffmpeg.
- What we learned (AUDIO PAUSES wiki): **word timings are not pause timings.** Parakeet times are 80 ms coarse and a
  word's end runs on into the silence after it. Pauses must come from Silero, not from gaps between words.

## Starting from basics
1. Claude's judgment is the slow, costly, unreliable part. Counting and measuring is cheap and exact in code. So code
   **finds and measures**, Claude **judges**, and code **enforces and applies**. The engine wiki already says this; we
   extend it.
2. Every tool call is another trip to the model, adding seconds and re-reading the context. Facts placed in the prompt
   cost a few tokens per line and need zero extra trips.
3. Claude should never write times. It answers with ids (lines, words, pauses) and **operations**, and the app turns
   those into times. That's how cuts stay frame-exact and pass the checks.

### Questioning the requirements
- *"Run code when needed."* The real need is rules like "cut every pause over 0.8 s down to 0.3 s" without Claude
  listing 300 ranges. **One operation, `shorten_pauses(min, keep)`, run by the app**, meets that need. Giving Claude
  Bash brings permissions, risk and unpredictable output. Drop it for now and look again only if users ask for things
  the operations can't express.
- *"Feed itself section by section."* Yes, but the **app** splits the video, not Claude. Cut it at long pauses into
  sections of about 5–8 minutes with one line of overlap. Repeated-take groups are found across the whole video
  first, so a retake that crosses two sections still reaches Claude as a hint.
- *"Execute all suggested cuts at once."* `withMagic` already does this as one history step. What's missing is the
  **dry run**: a summary and warnings before the cuts are applied, and a reason kind on each cut so the review can
  accept or reject "all fillers" or "all pauses" at once.

## What others do
- **Descript (Underlord, Remove Retakes, Edit for Clarity, Shorten word gaps):** each is its own one-click action.
  The gap setting is about "over 0.7 s → 0.2–0.3 s". Users complain that filler removal leaves audible scraps and
  that retake removal cuts repetition meant for emphasis. Lessons: **check the joins**, and treat "repeated on
  purpose" as a keep.
- **Gling:** finds bad takes, silences and fillers, and **everything is a proposal you review**. That's the same
  model as our Review mode.
- **LAVE (Toronto/Meta, IUI 2024):** the agent plans, then calls a few clear functions (overview, find a clip, trim),
  and the user can always edit by hand. Lessons: **a few clear operations beat many**, and keep the human in charge.
- **OpenEdit and the Resolve/Premiere MCP servers:** one tool per editor function (100–200 tools). Fine for driving
  a big editor, but Anthropic's tool-writing guidance warns that **many overlapping tools confuse agents** and waste
  context. Keep the tool list small and the outputs short.
- **Disfluency research (Smooth-LLaMa 2025, SSDM 2.0):** good results come from **audio cues plus imperfect text
  with timings**. That supports adding audio facts to the text.
- **Breaths (Auphonic):** a trained model; by default it **mutes breaths rather than cutting them**. For us, breaths
  are already outside Silero's speech, so they fall inside pauses and leave when a pause is shortened.
- **Claude Code headless:** custom tools can be added with `--mcp-config` plus a narrow `--allowedTools
  "mcp__magic__*"` (local stdio server). A broken server shows up in `system/init` `mcp_server_errors`, and startup
  can wait up to 30 s (MCP_TIMEOUT). It works, but it's slower and has more moving parts than one structured call.

## The toolset, ranked

Reliability is for this Mac and our stack (Rust, Parakeet word times, Silero VAD, ffmpeg, `claude -p`).

### Must have (the first set)

| # | Tool | What it does | In → out | Why | Reliability |
|---|---|---|---|---|---|
| 1 | **Pauses** | Lists every silence between Silero speech runs: length, and whether it falls between sentences or mid-sentence. Adds the operation `shorten_pauses(min_s, keep_s, where)`. | speech runs + words → `[{id, s, e, len, kind}]`; the app applies the operation | The user's #1 request, and the most cut time in a talking-head video | **High.** Silero is already proven in the app. Mid-sentence is judged from punctuation, which is medium. Very quiet speech can be called silence, so keep_s ≥ 0.15 s. |
| 2 | **Repeated phrases** | Finds n-grams of 2+ words said again within ~20 s, inside a line and across lines ("I want to I want to", "the the"). Words are matched lowercase, without punctuation. | words → `[{phrase, at:[word ids]}]` | Catches stutters and short retakes that the line-level `similar` misses | **High** (exact text matching). Claude judges emphasis versus fumble. |
| 3 | **False starts** | Flags a line that ends without a sentence mark and is followed by a pause, when the next line starts the same way, plus very short lines that break off. | lines + pauses → tags on lines | Parakeet punctuates false starts oddly, so a code hint beats Claude guessing | **Medium.** It's a hint; Claude decides. |
| 4 | **Fillers** | A per-language list (um, uh, eh, hmm, ehm, ee…), plus **unheard speech**: speech with no word on it (Parakeet often drops fillers). Cut operation on single words. | words + unheard runs → `[{word id, kind}]` | Fillers inside kept lines are today's open gap | **Listed words: high. Unheard runs: medium** (could be a soft real word). Needs a spike to measure how many fillers Parakeet writes. |
| 5 | **Cut-set operations** | One output format for Claude: `drop_line(id)`, `drop_words(from,to)`, `shorten_pauses(...)`, `keep(id, why)`, `check(...)`, each with a reason **kind** (retake, false start, filler, pause, off-topic). | Claude's answer → cut list | Ids, not times: exact, checked, reviewable by kind | **High.** Same as today's schema check, extended. |
| 6 | **Dry run and join check** | Before applying: count and seconds per kind, new length, and warnings (a cut edge inside Silero speech = a clipped word; a join under 80 ms; a cut over a user rule). Snaps each edge to the quietest 10 ms within ±100 ms. Then applies as one step ("Magic Cut"). | cut list + speech runs + waveform → summary, warnings, adjusted cuts | Stops "audible scraps" (Descript's complaint) and makes one-click apply safe | **High.** It all comes from data we already store. |
| 7 | **Sections** | Splits a long video at its longest pauses into sections of about 5–8 minutes. One call per section (they can run 2 at a time), all getting the global repeat groups. Results merged. | lines → sections → cut sets | Long recordings get proper attention and stay within the 300 s limit | **High.** Plain code. The risk is a retake across a section edge, which the global groups cover. |

How they fit together: Rust works out 1–4 and writes them as short tags on each numbered line (for example
`12: So today I want to [no end mark, 1.4 s pause, starts like 13]`, plus a pause table). Claude answers with 5.
Code runs 6. Each section of 7 repeats the same steps.

### Later

| # | Tool | What it does | Why later | Reliability |
|---|---|---|---|---|
| 8 | **Take scorer** | For each group of takes: fillers, speech rate, loudness (ffmpeg `ebur128`), and whether it's complete. Lets Claude pick the **best** take instead of always the last. | Needs 4 and 9 first; "keep the last take" is a safe default | Medium |
| 9 | **Loudness per line** | ebur128 short-term loudness per line: mumbled, off-mic or clipped lines. | A useful signal, but rarely a reason to cut on its own | High (measuring); medium (meaning) |
| 10 | **Sounds in pauses** | Energy inside a Silero pause (a breath, click, cough, laugh): flag it, or mute instead of cut. | Shortening pauses already removes most of these | Medium |
| 11 | **MCP query tools** | `supercut --mcp` as a stdio server with 3–4 tools: `lines(from,to)`, `find(text)`, `pauses(filter)`, `propose(ops)`. | For chat requests ("cut every mention of the sponsor"). Slower; adds startup and permission risk | High plumbing; latency of 5–30 s |
| 12 | **Visual cues** | ffmpeg scene-change detection plus a few frames to Claude: out of frame, looking away, a slide changing. | Costly (images), and talking-head videos rarely need it | Medium |
| 13 | **Run code** | A sandboxed expression over the project's JSON (no shell), for rules the operations can't express. | Wait until users hit a real limit of the operations | High if sandboxed; never give Bash |

## Recommended first set
**1 Pauses, 2 Repeated phrases, 3 False starts, 4 Fillers, 5 Cut-set operations, 6 Dry run and join check, 7 Sections.**
All are built in Rust next to `autocut/`, with no Claude tools turned on (same `claude -p` call, a richer prompt and
schema). Proposed phases:
1. Spike: measure how many fillers Parakeet writes and how often unheard runs are fillers, on `models/retakes.wav`
   plus one real take.
2. Facts module (1–4) with unit tests, and the tags added to the prompt.
3. New schema with operations, the dry run and join check (5–6), and reason kinds shown in Review.
4. Sections (7), with a test on a 30-minute sample.
5. Later, if chat-style requests need it: the MCP server (11).

## Sources
- Claude Code headless and MCP: https://code.claude.com/docs/en/headless , https://code.claude.com/docs/en/mcp
- Anthropic, Writing effective tools for agents: https://www.anthropic.com/engineering/writing-tools-for-agents
- Descript Remove Retakes / Edit for Clarity: https://www.descript.com/ai/remove-retakes , https://www.descript.com/ai/edit-for-clarity
- Descript user feedback on filler removal: https://feedback.descript.com/feature-requests/p/filler-words-dont-ignoreremove-unless-they-can-be-cleanly-removed
- Underlord review (gap settings): https://chasejarvis.com/blog/descript-underlord-ai/
- Gling: https://gling.ai/silence-remover
- LAVE paper: https://arxiv.org/abs/2402.10294
- Smooth-LLaMa (disfluencies with timings): https://arxiv.org/abs/2506.18510
- Auphonic breath removal: https://auphonic.com/blog/2023/11/29/eliminate-breathing-sounds-and-mouth-noises/
- Video-editing MCP servers overview: https://www.tella.com/blog/best-mcp-servers-for-video-editing
- In this repo: `updates/2026-11-22 AUDIO PAUSES - OPEN/wiki.md`, `updates/2026-11-20 AUTO-CUT ENGINE - OPEN/wiki.md`, `src-tauri/src/autocut/`
