// The demo project the real app opens in the render: one part, the raw take's words with times, and the cuts a
// Magic Cut run returns for it. DRAFT: until the real recording and a real run exist (storyboard Phase 2), these
// words follow the storyboard's raw script and the cuts are what Magic is meant to cut there. Once the real run
// exists, replace SCRIPT (and CUTS) with its words and cuts: every number on screen then comes from it.

// [text, cut kind or null, pause after in seconds]. Kinds: 'retake' (Earlier take), 'filler', 'pause', 'stumble'.
const SCRIPT = [
  ['So today I want to', 'retake', 0.1],
  ['um', 'filler', 0.15],
  ['sorry. Let me start again.', 'retake', 0.6],
  ['So today I want to show you how I edit a whole video', null, 0.2],
  ['in one evening.', null, 3.1, 'pause'],
  ['The trick is', 'retake', 0.15],
  ['no. Okay.', 'stumble', 0.3],
  ['The trick is, I don\'t edit. I just talk.', null, 0.4],
  ['And then I', null, 0.1],
  ['uh', 'filler', 0.1],
  ['I let it cut.', null, 0.9],
  ['Most evenings I sit down with one idea and just', null, 0.2],
  ['um', 'filler', 0.2],
  ['talk it through, start to finish.', null, 0.5],
  ['If a sentence goes wrong I don\'t stop the camera.', null, 0.3],
  ['I just say it again, a bit better', null, 0.1],
  ['like', 'filler', 0.1],
  ['the second time.', null, 2.4, 'pause'],
  ['So the first thing I do is', 'retake', 0.2],
  ['wait, let me say that better.', 'stumble', 0.4],
  ['The first thing I do is write three points on a card.', null, 0.4],
  ['Just three. Anything else is a different video.', null, 0.5],
  ['Then I hit record and', null, 0.1],
  ['uh', 'filler', 0.1],
  ['I talk to one person, not to an audience.', null, 0.6],
  ['You can hear it when someone reads a script.', null, 0.3],
  ['It sounds', 'retake', 0.1],
  ['it sounds stiff. So I don\'t read.', null, 2.8, 'pause'],
  ['The second point is light.', null, 0.3],
  ['A window is all you need, really.', null, 0.3],
  ['Face it, and', null, 0.1],
  ['um', 'filler', 0.1],
  ['keep the camera at eye level.', null, 0.6],
  ['And the third point is the one people skip:', null, 0.3],
  ['you have to post it the same night.', null, 0.4],
  ['If I wait until tomorrow', 'retake', 0.15],
  ['sorry.', 'stumble', 0.3],
  ['If I wait until tomorrow, I start fixing things nobody will ever notice.', null, 0.5],
  ['So I record, I let it cut, I check the cuts, and I post.', null, 0.4],
  ['That\'s the whole evening.', null, 1.2],
];

const WPS = 2.55; // speaking rate, words a second

/** Word timings, speech spans and Magic's cuts from SCRIPT (deterministic). */
export function buildSeed() {
  const words = [];
  const speech = [];
  const cuts = [];
  let t = 0.35;
  for (const [text, kind, pause, pauseKind] of SCRIPT) {
    const from = words.length;
    const s0 = t;
    for (const w of text.split(' ')) {
      const d = Math.max(0.16, (0.18 + w.replace(/[^\w']/g, '').length * 0.045) * (2.55 / WPS));
      words.push({ s: round(t), e: round(t + d), w });
      t += d + 0.04;
    }
    const e0 = t - 0.04;
    speech.push({ s: round(s0), e: round(e0) });
    if (kind) cuts.push({ part: 1, from, to: words.length - 1, s: round(s0 - 0.02), e: round(t + Math.min(pause, 0.3) - 0.02), kind, reason: REASON[kind] });
    if (pauseKind === 'pause') cuts.push({ part: 1, s: round(e0 + 0.35), e: round(e0 + pause - 0.25), kind: 'pause', reason: 'Long pause' });
    t += pause;
  }
  const seconds = round(t + 0.6);
  return { words, speech: merge(speech), seconds, cuts, waveform: waveform(speech, seconds) };
}

const REASON = { retake: 'Earlier take', filler: 'Filler', stumble: 'Stumble', pause: 'Long pause' };
const round = (x) => Math.round(x * 1000) / 1000;

function merge(spans) {
  const out = [];
  for (const sp of spans) {
    const last = out.at(-1);
    if (last && sp.s - last.e < 0.25) last.e = sp.e;
    else out.push({ ...sp });
  }
  return out;
}

/** A voice-like waveform: peaks where there is speech, a quiet floor elsewhere. Seeded, so every render matches. */
function waveform(speech, seconds) {
  const perSecond = 50;
  const n = Math.ceil(seconds * perSecond);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const peaks = [];
  for (let i = 0; i < n; i++) {
    const x = i / perSecond;
    const on = speech.some((sp) => x >= sp.s && x <= sp.e);
    const syll = 0.5 + 0.5 * Math.sin(x * 2 * Math.PI * 4.2 + Math.sin(x * 1.3) * 3);
    peaks.push(on ? round(Math.min(1, 0.25 + 0.55 * syll * (0.6 + 0.4 * rnd()))) : round(0.02 + 0.03 * rnd()));
  }
  return { seconds, perSecond, peaks };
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
    auto_cut: () => new Promise((ok) => { window.__magicDone = () => ok({ cuts: seed.cuts.map(({ from, to, ...c }) => c), notes: [], run: null }); }),
    export_target: () => ({ folder: '/Users/demo/Movies', folderName: 'Movies', name: 'Evening video.mp4', free: 0 }),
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
