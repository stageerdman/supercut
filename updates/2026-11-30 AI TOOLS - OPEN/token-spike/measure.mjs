// Token spike: runs the exact Magic Cut call (src-tauri/src/claude/ask.rs + autocut/prompt.rs + claude/picks.rs)
// and leaner variants on one sample transcript, and prints what each call cost and what it answered.
// Usage: node measure.mjs [variant ...]   (no args = all). Writes results.json next to this file.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const bin = `${homedir()}/.local/bin/claude`;

// autocut::prompt::RULES, copied verbatim.
const RULES = "You edit spoken video transcripts. You get numbered lines. Decide for every line whether to keep it or drop it, and give every drop a short reason (a few words the user reads next to the cut; the user never sees line numbers, so don't mention them). Drop: earlier takes of a line that was said again (keep the last take), false starts, and obvious fumbles (a line abandoned midway, a stumble that is said again right after). Keep everything else, even casual speech: never drop something that isn't said again. Lines that look like takes of one line are listed after the transcript. They are hints: lines that only sound alike but say different things both stay. Answer with line numbers only.\n\nYou may also list a few lines under check, where the user should listen or decide: two takes nearly as good as each other, a line you almost cut or almost kept (an aside, a tangent), or speech you couldn't make out. Never use check to explain a cut. Zero is the normal answer: at most one per 3 minutes of speech and never more than 5. Each why is one plain line under 70 characters that says what to do, like \"Two good takes. I kept the second. Listen to both?\" Leave color out unless the user's rules ask for a note colour (yellow, red, blue, violet or teal).\n\nThe app measured some facts and shows them as tags after a line: [filler 2,5] (words 2 and 5 are fillers), [repeat 1-2=3-4] (words 1–2 said again as 3–4), [false start] (likely abandoned, said again next), [pause 1.4 s after] or [pause 0.6 s after word 3] (real silence, measured on the audio). Tags are hints; you judge. Give every drop a kind: retake, false_start, fumble, filler, pause or other. In lines you keep, you may cut words with cut_words: line, from and to (word positions as counted in that line, from 1), text (exactly those words), kind and reason. Use it for fillers and stutters that add nothing; keep repetition said on purpose for emphasis, and keep fillers that carry meaning. When pauses are listed and the speech drags, ask once for shorten_pauses (for example min_s 0.8, keep_s 0.3): the app shortens every pause that long. Never list pauses one by one.";

const KINDS = ["retake", "false_start", "fumble", "filler", "pause", "other"];
const SCHEMA = {
  type: "object",
  properties: {
    keep: { type: "array", items: { type: "integer" } },
    drop: { type: "array", items: { type: "object", properties: { id: { type: "integer" }, reason: { type: "string" }, kind: { type: "string", enum: KINDS } }, required: ["id", "reason", "kind"] } },
    check: { type: "array", items: { type: "object", properties: { line: { type: "integer" }, why: { type: "string" }, color: { type: "string", enum: ["yellow", "red", "blue", "violet", "teal"] } }, required: ["line", "why"] } },
    cut_words: { type: "array", items: { type: "object", properties: { line: { type: "integer" }, from: { type: "integer" }, to: { type: "integer" }, text: { type: "string" }, kind: { type: "string", enum: KINDS }, reason: { type: "string" } }, required: ["line", "from", "to", "text", "kind", "reason"] } },
    shorten_pauses: { type: "object", properties: { min_s: { type: "number" }, keep_s: { type: "number" } }, required: ["min_s", "keep_s"] },
  },
  required: ["keep", "drop"],
};

const PROMPT = readFileSync(join(here, "sample-transcript.txt"), "utf8");

const base = ["-p", "--output-format", "stream-json", "--verbose", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--model", "sonnet", "--json-schema", JSON.stringify(SCHEMA)];
const VARIANTS = {
  // What 0.1.11 runs today.
  today: [...base, "--append-system-prompt", RULES],
  // Our rules replace Claude Code's default system prompt.
  system: [...base, "--system-prompt", RULES],
  // ...and no user/project/local settings, no skills.
  lean: [...base, "--system-prompt", RULES, "--setting-sources", "", "--disable-slash-commands"],
  // ...and safe mode: no CLAUDE.md, plugins, hooks, output styles.
  safe: [...base, "--system-prompt", RULES, "--setting-sources", "", "--disable-slash-commands", "--safe-mode"],
};

function run(name, args) {
  const cwd = join(tmpdir(), "supercut-claude-spike");
  mkdirSync(cwd, { recursive: true });
  const env = { ...process.env, PATH: `${dirname(bin)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin` };
  delete env.ANTHROPIC_API_KEY;
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(bin, args, { cwd, env });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.stdin.end(PROMPT);
    child.on("close", (code) => {
      const lines = out.split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return { raw: l }; } });
      const init = lines.find((l) => l.type === "system" && l.subtype === "init") || {};
      const result = lines.find((l) => l.type === "result") || {};
      const assistants = lines.filter((l) => l.type === "assistant").map((l) => l.message?.usage);
      const u = result.usage || {};
      resolve({
        name, code, seconds: (Date.now() - t0) / 1000, stderr: err.trim().slice(0, 500),
        model: init.model, tools: init.tools, mcp: init.mcp_servers, plugins: init.plugins, slash: (init.slash_commands || []).length,
        skills: (init.skills || []).length, agents: init.agents, outputStyle: init.output_style, memory: init.memory_paths,
        turns: result.num_turns, isError: result.is_error, subtype: result.subtype,
        input: u.input_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens, output: u.output_tokens,
        context: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
        cost: result.total_cost_usd, modelUsage: result.modelUsage, perCall: assistants,
        answer: result.structured_output, resultText: result.is_error ? result.result : undefined,
      });
    });
  });
}

const pick = process.argv.slice(2);
const names = pick.length ? pick : Object.keys(VARIANTS);
const file = join(here, "results.json");
const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
for (const n of names) {
  const r = await run(n, VARIANTS[n]);
  all.push({ at: new Date().toISOString(), ...r });
  const { answer, modelUsage, perCall, ...short } = r;
  console.log(JSON.stringify(short, null, 1));
  console.log("perCall", JSON.stringify(perCall));
  console.log("modelUsage", JSON.stringify(modelUsage));
  console.log("answer", JSON.stringify(answer));
}
writeFileSync(file, JSON.stringify(all, null, 1));
