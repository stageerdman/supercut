// A fresh paused video that shows no frame is woken (muted play of one frame, back to the spot); one that shows
// a frame is left alone. Regression: 0.1.9, a dropped video stayed black until played.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFirstFrame } from '../src/ui/first-frame.js';

function fakeVideo() {
  const v = {
    paused: true, muted: false, seeking: false, currentTime: 0, readyState: 1, dataset: { path: '/a.mov' },
    frames: [], plays: 0,
    getAttribute: (k) => (k === 'src' ? 'asset://a.mov' : null),
    requestVideoFrameCallback(f) { v.frames.push(f); },
    // A frame on screen: the frame callbacks run (the player's), and `ff` hears of it as the player tells it.
    present(ff) { const fs = v.frames; v.frames = []; fs.forEach((f) => f(0, { mediaTime: v.currentTime })); ff?.framed(v); },
    play() { v.paused = false; v.plays++; return Promise.resolve(); },
    pause() { v.paused = true; },
  };
  return v;
}

function clock() {
  let due = null;
  return { setTimeout: (f) => { due = f; return 1; }, clearTimeout: () => { due = null; }, fire: () => { const f = due; due = null; f?.(); } };
}

test('a paused fresh video with no frame plays muted for one frame, then waits paused at the spot, sound back', () => {
  const v = fakeVideo(), c = clock(), logs = [];
  const ff = createFirstFrame({ ...c, log: (m) => logs.push(m) });
  ff.arm(v, 12.5);
  v.currentTime = 12.5;
  c.fire();
  assert.equal(v.plays, 1);
  assert.equal(v.muted, true);
  assert.equal(ff.active(v), true);
  v.currentTime = 12.53;
  v.present(ff);
  assert.deepEqual({ paused: v.paused, muted: v.muted, t: v.currentTime, active: ff.active(v) }, { paused: true, muted: false, t: 12.5, active: false });
  assert.match(logs[0], /no frame .*a\.mov/);
});

test('a video that shows its frame in time is left alone', () => {
  const v = fakeVideo(), c = clock();
  const ff = createFirstFrame(c);
  ff.arm(v, 0);
  v.present(ff);
  c.fire();
  assert.equal(v.plays, 0);
});

test('playing, seeking or acting before the wait is over: no waking', () => {
  const c = clock(), ff = createFirstFrame(c);
  const playing = fakeVideo();
  ff.arm(playing, 0);
  playing.paused = false;
  c.fire();
  assert.equal(playing.plays, 0);
  const cancelled = fakeVideo();
  ff.arm(cancelled, 0);
  ff.cancel();
  c.fire();
  assert.equal(cancelled.plays, 0);
});

/** The player over one dropped video, its first-frame timer held in `c` (set as it is made). */
async function player(c) {
  globalThis.window = { __TAURI__: { core: { convertFileSrc: (p) => `asset://${p}` } } };
  const painted = [];
  globalThis.document = { getElementById: () => ({ set textContent(t) { painted.push(t); }, setAttribute() {} }) };
  const v = fakeVideo(), on = {};
  Object.assign(v, {
    dataset: {}, duration: 10, volume: 1, classList: { add() {}, remove() {}, contains: () => false },
    addEventListener(k, f) { (on[k] ??= []).push(f); },
    play() { v.paused = false; v.plays++; (on.play ?? []).forEach((f) => f()); return Promise.resolve(); },
    pause() { v.paused = true; (on.pause ?? []).forEach((f) => f()); },
  });
  const { createPlayer } = await import('../src/ui/player.js');
  const real = globalThis.setTimeout;
  globalThis.setTimeout = c.setTimeout;
  try {
    const p = createPlayer(v, { parts: () => [{ id: 1, path: '/a.mov', duration: 10 }], cuts: () => [], onTime() {}, onPart() {}, onError() {} });
    return { p, v, painted };
  } finally {
    globalThis.setTimeout = real;
  }
}

test('player: a dropped video shown paused is woken for its frame, and that play is not yours', async () => {
  const c = clock(), { p, v, painted } = await player(c);
  p.show(0, 2);
  c.fire();
  assert.equal(v.plays, 1, 'woken');
  assert.equal(p.playing, false, 'not playing as far as you can tell');
  assert.deepEqual(painted, [], 'the button stays ▶');
  v.present();
  assert.deepEqual({ paused: v.paused, muted: v.muted, t: v.currentTime }, { paused: true, muted: false, t: 2 });
  p.toggle();
  assert.equal(p.playing, true, 'Play plays');
  assert.equal(v.muted, false, 'with sound');
});

test('player: Play while it wakes plays with sound, from the same video, once', async () => {
  const c = clock(), { p, v } = await player(c);
  p.show(0, 0);
  c.fire();
  p.toggle();
  assert.deepEqual({ playing: p.playing, muted: v.muted, plays: v.plays }, { playing: true, muted: false, plays: 2 });
});

test('you act while it wakes: it stops there with its sound back, and is not yours to restore', () => {
  const v = fakeVideo(), c = clock(), ff = createFirstFrame(c);
  ff.arm(v, 3);
  c.fire();
  ff.cancel();
  assert.deepEqual({ paused: v.paused, muted: v.muted, active: ff.active(v) }, { paused: true, muted: false, active: false });
  v.present(ff); // its late frame changes nothing
  assert.equal(v.currentTime, 0);
});
