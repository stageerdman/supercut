// Prints the CLI version and help, to see which flags exist.
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
const bin = `${homedir()}/.local/bin/claude`;
for (const a of [["--version"], ["--help"]]) {
  const r = spawnSync(bin, a, { encoding: "utf8" });
  console.log(r.stdout || r.stderr || r.error);
}
