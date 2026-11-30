// The Claude Code connection — the only file it needs to touch on the UI side.
// Contract: design/ai-slot.md. Rust side: the `auto_cut` command (src-tauri/src/autocut/).
import { clock } from './ui/dom.js';

// Older runs named stumbles apart; the done line counts them as one.
const KIND_NAME = { false_start: 'stumble', fumble: 'stumble' };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Pure: "2 retakes, 1 filler", most first; '' when the cuts carry no kinds. */
export function kindTotals(cuts) {
  const counts = new Map();
  for (const { kind } of cuts) {
    if (kind) counts.set(KIND_NAME[kind] ?? kind, (counts.get(KIND_NAME[kind] ?? kind) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([kind, n]) => plural(n, kind)).join(', ');
}

/** Pure: the one line shown when Magic is done. "3 cuts (2 retakes, 1 filler) · 00:42 → 00:31". Tested in test/ui.test.mjs. */
export function summary(cuts, parts) {
  if (!cuts.length) return 'No repeated takes or fumbles found. Nothing cut.';
  const total = parts.reduce((sum, p) => sum + p.seconds, 0);
  const cut = cuts.reduce((sum, c) => sum + (c.e - c.s), 0);
  const kinds = kindTotals(cuts);
  return `${plural(cuts.length, 'cut')}${kinds && ` (${kinds})`} · ${clock(total)} → ${clock(total - cut)} · ⌘Z to undo`;
}

export const runner = {
  // parts: [{ id, name, seconds, words }] → cuts: [{ part, from, to, s, e, reason }] (one per dropped line)
  // and notes: [{ part, s, e, text, color? }] (the few lines Magic wants you to check; usually none),
  // and run: the run record for Magic Trace (src/ui/trace.js); null when there was nothing to read.
  async run({ parts, onStage }) {
    onStage('Choosing the best takes');
    const { cuts, notes, run = null } = await window.__TAURI__.core.invoke('auto_cut', { parts });
    return { summary: summary(cuts, parts), cuts, notes, run };
  },
  // The Claude call can't be stopped yet (issues.txt); it ends at its time limit and Magic drops the late result.
  cancel() {},
};
