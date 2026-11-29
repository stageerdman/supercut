// Picture and playhead: the same moment, and play always plays (updates/2026-11-29 VIDEO NOT PLAYING).
// Fake DOM: videos whose seeks land when the test says (emit 'seeked'), and a hand-cranked display frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keptSpans } from '../src/ui/playback.js';

const parts = [{ id: 1, path: 'a', name: 'a', duration: 200 }];
// The user's project: a cut at the very start, a short one, a long one.
const CUTS = [[0, 10.248], [18.809, 21.43], [30.321, 88.833]].map(([s, e]) => ({ part: 1, s, e, by: 'you' }));

function fakeVideo() {
  const on = {};
  const classes = new Set();
  return {
    on, paused: true, currentTime: 0, duration: 200, readyState: 4, seeking: false, playbackRate: 1, dataset: {}, src: '',
    muted: false, volume: 1, id: 'player',
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c) },
    addEventListener(k, f, o) {
      const g = o?.once ? () => { on[k] = on[k].filter((x) => x !== g); f(); } : f;
      (on[k] ??= []).push(g);
    },
    emit(k) { [...(on[k] ?? [])].forEach((f) => f()); },
    // As WebKit: 'play' / 'pause' only fire when it changes.
    play() { if (this.paused) { this.paused = false; this.emit('play'); } },
    pause() { if (!this.paused) { this.paused = true; this.emit('pause'); } },
    getAttribute: () => 'x', setAttribute() {}, removeAttribute() {}, load() {}, after(n) { this.next = n; },
    requestVideoFrameCallback(f) { this.frame = f; },
    cloneNode: () => fakeVideo(),
  };
}

let now = 0;
let frames = [];
async function rig({ preview = false, cuts = CUTS } = {}) {
  now = 0;
  frames = [];
  globalThis.window = { __TAURI__: { core: { convertFileSrc: (p) => p } } };
  globalThis.document = { getElementById: () => null };
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
  const { createPlayer } = await import('../src/ui/player.js');
  const { laidOut } = await import('../src/ui/edit-map.js');
  const video = fakeVideo();
  const map = laidOut(keptSpans(parts, cuts));
  const head = { t: null }; // the playhead as drawn each display frame (onFrame)
  const player = createPlayer(video, {
    parts: () => parts, cuts: () => cuts, onTime() {}, onPart() {}, onError() {},
    onFrame: (_, t) => { head.t = t; },
    ...(preview ? { preview: () => ({ key: 'k', file: 'p.mp4', map }) } : {}),
  });
  return { video, twin: video.next, pv: video.next.next, player, head };
}

/** One display frame `ms` later: the playing videos move on, the glide reads them. */
function frame(videos, ms = 16) {
  now += ms;
  for (const v of videos) if (!v.paused && !v.seeking) v.currentTime += ms / 1000;
  const due = frames;
  frames = [];
  due.forEach((f) => f(now));
}

/** A seek that WebKit is still doing: currentTime reads the target, the picture is not there yet. */
function seekPending(v) { v.seeking = true; }
function seekLands(v) { v.seeking = false; v.emit('seeked'); }

test('your seek back while our own jump over a cut is still seeking: the playhead goes back with you', async () => {
  const { video, player, head } = await rig({ cuts: CUTS });
  player.show(0, 15);
  player.play();
  for (let i = 0; i < 10; i++) frame([video]);
  // Playing runs into the cut at 18.809: the player seeks over it (its own seek) …
  video.currentTime = 18.81;
  player.tick();
  assert.ok(Math.abs(video.currentTime - 21.43) < 1e-6, 'jumped over the cut');
  seekPending(video);
  frame([video]);
  assert.ok(head.t > 21, `the playhead takes the jump (${head.t})`);
  // … and before it lands you click back at 12.
  player.show(0, 12, true);
  seekLands(video); // one seeked for both (the newer seek replaces the older)
  for (let i = 0; i < 5; i++) frame([video]);
  assert.ok(Math.abs(head.t - video.currentTime) < 0.1, `playhead ${head.t} = picture ${video.currentTime}`);
});

test('play with the preview ready, from the cut at 0: the source shows the spot it plays from, not the frame in the cut', async () => {
  const { video, pv, player } = await rig({ preview: true });
  player.show(0, 0);
  player.play();
  assert.ok(!pv.paused, 'the preview plays');
  // Until the preview's first frame is seen, the source is what you see: it must show the far side of the cut.
  assert.ok(Math.abs(video.currentTime - 10.248) < 1e-6, `source at ${video.currentTime}`);
  assert.ok(Math.abs(player.time - 10.248) < 1e-6, 'the playhead there too');
});

test('after a seek the picture catches up from a far keyframe while the clock runs: the playhead waits for the picture', async () => {
  const { video, player, head } = await rig({ cuts: [] });
  player.show(0, 40);
  player.play();
  frame([video]);
  player.show(0, 95, true);
  seekPending(video);
  frame([video]);
  assert.ok(Math.abs(head.t - 95) < 0.05, `the playhead goes where you clicked (${head.t})`);
  seekLands(video);
  // The decoder shows 95.0 for 30 frames while currentTime runs on.
  for (let i = 0; i < 30; i++) {
    frame([video]);
    video.frame?.(now, { mediaTime: 95 });
  }
  assert.ok(video.currentTime > 95.4, 'the clock ran on');
  assert.ok(head.t - 95 < 0.25, `the playhead held with the picture (${head.t})`);
  // The picture moves again: the playhead follows it.
  for (let i = 0; i < 30; i++) {
    frame([video]);
    video.frame?.(now, { mediaTime: video.currentTime });
  }
  assert.ok(Math.abs(head.t - video.currentTime) < 0.25, `playhead ${head.t} = picture ${video.currentTime}`);
});

test('after a seek lands no new frame comes for a while (as in WebKit): the playhead stays on the landed frame', async () => {
  const { video, player, head } = await rig({ cuts: [] });
  player.show(0, 40);
  player.play();
  for (let i = 0; i < 5; i++) {
    frame([video]);
    video.frame?.(now, { mediaTime: video.currentTime });
  }
  player.show(0, 95, true);
  seekPending(video);
  frame([video]);
  seekLands(video);
  for (let i = 0; i < 40; i++) frame([video]); // the clock runs, no frame is presented
  assert.ok(video.currentTime > 95.5, 'the clock ran on');
  assert.ok(head.t - 95 < 0.25, `the playhead held on the landed frame (${head.t})`);
  // Everything else that shows the playhead (rail, clock, transcript) reads the same spot, not WebKit's clock.
  assert.ok(player.time - 95 < 0.25, `player.time held too (${player.time})`);
});

test('a seek while playing: player.time goes there at once, not a frame later', async () => {
  const { video, player } = await rig({ cuts: [] });
  player.show(0, 40);
  player.play();
  for (let i = 0; i < 5; i++) frame([video]);
  player.show(0, 150, true);
  assert.ok(Math.abs(player.time - 150) < 1e-6, `player.time ${player.time}`);
});

test.after(() => {
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.requestAnimationFrame;
});
