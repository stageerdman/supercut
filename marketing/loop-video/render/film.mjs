// The film's timeline, shared by frames.mjs (the app shots) and encode.mjs (footage, sound, captions, assembly).
// Times are film seconds unless named "source" (seconds in raw.mov) or "clean" (seconds in the cut video).
import { buildSeed, keptSpans } from './seed.mjs';

export const FPS = 60;
export const seed = buildSeed();
export const spans = keptSpans(seed); // the clean cut, [[source s, source e], ...]
export const cleanLength = spans.reduce((n, [a, b]) => n + b - a, 0);

// Shot 1: the raw take, from just before "So today I wanna mm sorry," to just after "sorry,".
export const RAW_IN = 17.3;
export const RAW_OUT = 21.0;
export const APP_FROM = RAW_OUT - RAW_IN; // shots 2-8 are the app
export const CLEAN_AT = 14.2; // shot 8: the player starts the clean cut (and its sound)
export const APP_TO = 14.9; // shot 9: the clean cut full screen
export const END = Math.round((CLEAN_AT + cleanLength) * FPS) / FPS;

/** Clean seconds -> source seconds. */
export function cleanToSource(c) {
  for (const [a, b] of spans) {
    if (c <= b - a) return a + c;
    c -= b - a;
  }
  return spans.at(-1)[1];
}
/** Source seconds -> clean seconds (a cut moment maps to the next kept one). */
export function sourceToClean(s) {
  let c = 0;
  for (const [a, b] of spans) {
    if (s < a) return c;
    if (s <= b) return c + s - a;
    c += b - a;
  }
  return c;
}

// The app shots: camera (k = zoom on the 1440x900 app, centred on app point cx, cy).
export const SHOTS = [
  { at: APP_FROM, cam: { k: 1.04, cx: 720, cy: 450 } }, // 2 wide
  { at: 4.7, cam: { k: 2.5, cx: 1096, cy: 170 } }, // 3 the press
  { at: 5.9, cam: { k: 1.3, cx: 717, cy: 455 } }, // 4 the moment
  { at: 8.9, cam: { k: 3.1, cx: 1262, cy: 186 } }, // 5 the best take (last line clears the super)
  { at: 10.5, cam: { k: 1.0, cx: 720, cy: 490 } }, // 6 you check it
  { at: 13.1, cam: { k: 2.2, cx: 1100, cy: 200 } }, // 7 export
  { at: CLEAN_AT, cam: null }, // 8 out of the app (camera move, frames.mjs)
];

export const EV = { magic: 5.5, done: 6.05, cascadeStep: 0.1, countTo: 7.2, review: 10.9, checks: [11.6, 12.5], exportBtn: 13.45, exportGo: 13.8, progress: [13.85, 14.1], exported: 14.12 };

export const SUPERS = [
  { from: 6.4, to: 8.8, text: 'Every stumble, cut.', top: true, x: 430, y: 36 }, // on the dark wall, left of the head
  { from: 9.0, to: 10.4, text: 'Your best take, kept.' },
  { from: 10.8, to: 13.0, text: 'Every cut, your call.' },
];
export const END_SUPER = { from: 21.0, to: END - 1.0 };

// Captions: the speaker's own words, as Parakeet heard them. Shot 1 from the raw take; shot 9 from the clean cut.
const W = seed.words;
// A word is heard in the clean cut when at least 80 ms of it is kept (Parakeet stretches a word over a pause after it).
const cutWord = (w) => !spans.some(([a, b]) => Math.min(w.e, b) - Math.max(w.s, a) >= 0.08);
function captions() {
  const out = [{ from: Math.max(0.05, W[2].s - RAW_IN), to: APP_FROM, text: W.slice(2, 8).map((w) => w.w).join(' ') }];
  for (const [a, b] of [[12, 26], [27, 31], [33, 38], [39, 41], [42, 49]]) {
    const ws = W.slice(a, b + 1).filter((w) => !cutWord(w));
    const from = CLEAN_AT + sourceToClean(ws[0].s);
    const to = CLEAN_AT + sourceToClean(ws.at(-1).e) + 0.2;
    out.push({ from: Math.max(APP_TO, from), to, text: ws.map((w) => w.w).join(' ') });
  }
  for (let i = 1; i < out.length - 1; i++) out[i].to = Math.min(out[i].to, out[i + 1].from);
  out.at(-1).to = Math.min(out.at(-1).to, END - 0.3);
  return out;
}
export const CAPTIONS = captions();

// Player stills (source seconds) while reviewing: the frame just after each join the review shows.
export const JOINS = [22.6, 31.8, 35.1];
export const PAUSED_AT = RAW_OUT - 0.03; // shot 2: the same frame shot 1 left on
