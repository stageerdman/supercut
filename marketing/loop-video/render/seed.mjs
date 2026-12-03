// The demo project the real app opens in the render: one part (the real footage, ../footage/raw.mov), its real
// Parakeet words and speech (data/words.json), the real Magic run's cuts (data/magic-run.json) and the real audio's
// waveform (work/waveform.json, from prep.mjs). Nothing here is made up: every number on screen comes from these.
import { readFileSync } from 'node:fs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
export const SECONDS = 43.567; // raw.mov length

export function buildSeed() {
  const { words, speech } = json('./data/words.json');
  const run = json('./data/film-cuts.json'); // the cuts that really make raw – cut.mp4 (align.mjs)
  const waveform = json('./work/waveform.json');
  return { words, speech, seconds: SECONDS, cuts: run.cuts, notes: run.notes ?? [], waveform };
}

/** What stays after the run's cuts: [[s, e], ...] in source seconds, from the first kept word to just after the last. */
export function keptSpans(seed, tail = 0.35) {
  const cuts = [...seed.cuts].sort((a, b) => a.s - b.s);
  const first = seed.words.find((w) => !cuts.some((c) => w.s >= c.s - 0.01 && w.e <= c.e + 0.01));
  const end = Math.min(seed.seconds, seed.words.at(-1).e + tail);
  const spans = [];
  let t = first.s;
  for (const c of cuts) {
    if (c.e <= t) continue;
    if (c.s > t) spans.push([t, Math.min(c.s, end)]);
    t = Math.max(t, c.e);
  }
  if (t < end) spans.push([t, end]);
  return spans.filter(([a, b]) => b - a > 0.02);
}

/**
 * The stand-in for the Tauri bridge (window.__TAURI__), as a script that runs before the app's own module. Every
 * command the app calls in this film answers from the seed; anything else resolves to null. The project opens from
 * Home's one card, as in the real app.
 */
export function bridgeScript(seed, { video }) {
  return `(() => {
  if (!location.pathname.includes('/src/')) return;
  const seed = ${JSON.stringify(seed)};
  const video = ${JSON.stringify(video)};
  const listeners = {};
  const now = Date.now();
  const summary = { id: 'demo', name: 'Evening video', length: seed.seconds, usedAt: now - 60000, createdAt: now - 3600000, locked: false, thumb: null };
  const doc = {
    v: 1,
    edit: { cuts: [], words: { 1: seed.words }, notes: [], dismissed: [] },
    parts: { 1: { transcript: { seconds: seed.seconds, speech: seed.speech }, heard: null, duration: seed.seconds } },
    trace: { runs: [] },
  };
  const answers = {
    close_project: () => null,
    sweep_projects: () => 0,
    list_projects: () => [summary],
    open_project: () => ({ summary, parts: [{ id: 1, path: '/footage/raw.mov', name: 'Evening video.mov', swap: null }], ui: doc }),
    claude_status: () => ({ state: 'ready' }),
    waveform: () => ({ seconds: seed.waveform.seconds, perSecond: seed.waveform.perSecond, peaks: seed.waveform.peaks }),
    proxy: () => Promise.reject('no proxy in the film'),
    preview: () => Promise.reject('no preview in the film'),
    get_rules: () => '',
    save_rules: () => null,
    get_tighten: () => null,
    token_usage: () => null,
    auto_cut: () => new Promise((ok) => { window.__magicDone = () => ok({ cuts: seed.cuts.map(({ from, to, line, ...c }) => c), notes: seed.notes, run: null }); }),
    // As Rust answers for raw.mov (1708 x 1106, 30 fps); free 0 = unknown, so the UI skips the space check.
    export_target: () => ({ folder: '/Users/demo/Movies', folderName: 'Movies', name: 'Evening video.mp4', free: 0, width: 1708, height: 1106, fps: 30 }),
    export_video: () => new Promise((ok) => { window.__exportDone = () => ok({ file: '/Users/demo/Movies/Evening video.mp4', seconds: window.__cleanSeconds || 0 }); }),
  };
  window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        const a = answers[cmd];
        try { return Promise.resolve(a ? a(args) : null); } catch (e) { return Promise.reject(e); }
      },
      convertFileSrc: () => video,
    },
    event: {
      listen: (name, cb) => { (listeners[name] ??= []).push(cb); return Promise.resolve(() => {}); },
      emit: (name, payload) => (listeners[name] ?? []).forEach((cb) => cb({ payload })),
    },
    webview: { getCurrentWebview: () => ({ onDragDropEvent: () => Promise.resolve(() => {}) }) },
    window: { getCurrentWindow: () => ({ onCloseRequested: () => Promise.resolve(() => {}) }) },
    dialog: { open: () => Promise.resolve(null) },
  };
  try { localStorage.setItem('supercut.magic.privacyShown', '1'); } catch {}
})();`;
}
