// The film's timeline (storyboard v2), shared by frames.mjs (beats 2-7: freeze, app, grow out), encode.mjs (footage,
// sound, captions, assembly), seam.mjs and check.mjs. Times are film seconds unless named "source" (seconds in
// raw.mov) or "clean" (seconds in the user's cut, raw – cut.mp4).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSeed } from './seed.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url)); // decoded: the clean file's name has spaces and a dash
export const FPS = 60;
export const seed = buildSeed();

// ---- the footage ----
export const RAW_FILE = here('../footage/raw.mov');
export const CLEAN_FILE = here('../footage/raw – cut.mp4');
export const RAW_AUDIO = '1'; // raw.mov: OBS track 1, the voice
export const CLEAN_AUDIO = '1'; // raw – cut.mp4: its one audio stream (0:1)
export const CLEAN_LENGTH = 304 / 30; // 304 frames at 30 fps (its audio runs 10.176 s; the film ends with the picture)
// Both files are 1708x1106: scale to 1920 wide (1244 high) and crop 1080, 24 px off the top, 140 off the bottom.
export const CROP = 'scale=1920:-2:flags=lanczos,crop=1920:1080:0:24,setsar=1';
export const FOOT = { w: 1920, h: 1244, y: -24 }; // the same crop, for director.html's footage layer

// ---- beats (storyboard v2 §Beats) ----
export const RAW_IN = 17.3; // a breath before "So"
export const RAW_OUT = 21.0; // just after "sorry,"
export const FREEZE_SRC = 20.97; // the raw beat's last frame (raw.mov frame 629), held through beats 2-3
export const BEATS = [
  { n: 1, name: 'The mess', from: 0, to: 3.7 },
  { n: 2, name: 'Stop.', from: 3.7, to: 5.2 },
  { n: 3, name: 'Into the app', from: 5.2, to: 6.0 },
  { n: 4, name: 'One press', from: 6.0, to: 9.0 },
  { n: 5, name: 'It cuts the video', from: 9.0, to: 12.0 },
  { n: 6, name: 'The words vanish', from: 12.0, to: 15.0 },
  { n: 7, name: 'Out of the app', from: 15.0, to: 15.8 },
  { n: 8, name: 'Clean', from: 15.8, to: null },
];
export const APP_FROM = 3.7; // frames.mjs renders 3.70-15.80 (beats 2-7)
export const CLEAN_AT = 15.0; // the clean file starts in the player (and its sound)
export const APP_TO = 15.8; // the clean file full screen
export const END = Math.round((CLEAN_AT + CLEAN_LENGTH) * FPS) / FPS;
BEATS.at(-1).to = END;

// Beat 2: the stop. Beat 3: the shrink into the player while the window fades up.
export const STOP = { dimFrom: 3.7, dimMs: 0.15, dim: 0.25, btnIn: 3.75, btnInMs: 0.18, btnOut: 5.0, btnOutMs: 0.2, shrink: [5.2, 6.0] };
// Beat 7: the clean file grows out of the player while the window falls away.
export const GROW = [CLEAN_AT, APP_TO];

// The app's camera: k = zoom on the 1440x900 app window, centred on app point (cx, cy) (layout.mjs measured the
// rects). 'player' puts the player's picture (72,52 976x632) exactly where the footage sits full screen (FOOT).
const PK = 1920 / 976;
export const TARGETS = {
  player: { k: PK, cx: 960 / PK + 72, cy: (540 + 24) / PK + 52 },
  wide: { k: 1.15, cx: 720, cy: 450 }, // the whole window
  toolbar: { k: 1.8, cx: 907, cy: 300 }, // the status line and ✦ Magic Cut, top right
  // All 8 cut blocks (app x 16-1297) and the length readout, above the super band. ~2x can't hold all 8: 1.45x.
  timeline: { k: 1.45, cx: 670, cy: 880 - 290 / 1.45 },
  transcript: { k: 2.6, cx: 1280, cy: 255 }, // the lines that hold cuts (app y 121-290), toolbar out of frame
};
export const CAM = [
  { at: 3.7, to: 'player' },
  { from: 5.2, at: 6.0, to: 'wide' }, // beat 3: the frame drops into the player
  { from: 6.9, at: 7.5, to: 'toolbar' }, // glides 600 ms
  { from: 9.0, at: 9.6, to: 'timeline' },
  { from: 12.0, at: 12.6, to: 'transcript' },
  { from: 15.0, at: 15.8, to: 'player' }, // beat 7: the player grows out to full screen
];

// Beat 4: the press. Beat 5: the cuts land. Beat 6: the words vanish.
export const EV = {
  open: 3.699, // the project is open before the window fades up (not seen)
  ptrIn: 6.2, ptrRest: 7.7, // drift in from lower right, rest on ✦ Magic Cut
  magic: 7.95, glowMs: 0.2, // press (120 ms) + soft coral glow; done by 8.15: a 0.85 s hold to 9.00
  done: 9.3, // the run answers mid-glide, toolbar off screen (its result is hidden until the cuts land)
  cutsFrom: 9.7, cutsTo: 10.95, // the cuts land left to right (last in by 11.15: a 0.85 s hold); the readout counts down in step
  vanishFrom: 12.7, vanishStep: 0.15, fadeMs: 0.2, closeMs: 0.2,
};
export const PRESS_MS = 0.12;

export const SUPERS = [
  { from: 6.3, to: 8.8, text: 'One press.' },
  { from: 9.4, to: 11.9, text: 'Every stumble, cut.' },
  { from: 12.8, to: 14.9, text: 'Only your best take stays.' },
];
export const SUPER_IN = 0.2;
export const SUPER_OUT = 0.16;
export const END_SUPER = { from: 20.8, to: 24.3 };

// ---- captions: his own words, as Parakeet heard them ----
// Beat 1 (and frozen through beat 2): raw words 2-7. Beat 8: the clean file's own words (data/clean-words.json),
// one line per phrase, each from its first word to just after its last (never past the next).
const { clean: CW } = JSON.parse(readFileSync(here('data/clean-words.json'), 'utf8'));
const W = seed.words;
function captions() {
  const out = [{ from: 0.3, to: STOP.btnOut, text: W.slice(2, 8).map((w) => w.w).join(' ') }];
  // So today I wanna show you / how I edit a whole video in one evening. / The trick is I don't edit, / I just talk, /
  // and then I, I let it cut. (He says "I" twice; Parakeet writes "I I": the comma is ours, the words are his.)
  const lines = [[0, 5], [6, 14], [15, 20], [21, 23], [24, 30]];
  for (const [a, b] of lines) {
    const ws = CW.slice(a, b + 1);
    const text = ws.map((w) => w.w).join(' ').replace(/\bI I\b/, 'I, I');
    out.push({ from: CLEAN_AT + ws[0].s, to: CLEAN_AT + ws.at(-1).e + 0.25, text });
  }
  for (let i = 1; i < out.length - 1; i++) out[i].to = Math.min(out[i].to, out[i + 1].from);
  out[1].from = Math.max(out[1].from, APP_TO); // no caption while the player grows
  out.at(-1).to = Math.min(out.at(-1).to, END - 0.3);
  return out;
}
export const CAPTIONS = captions();
