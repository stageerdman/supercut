// Snapping wired into the timeline (timeline.js against the fake DOM): design/cut-snapping.md. Edges and drawn
// selections attach to words, pauses, other cuts, the video's ends; the guide shows only while attached; ⌥ frees,
// also when pressed or let go mid-drag; ⌥← / ⌥→ on a focused edge steps one frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument, px } from './fake-dom.mjs';
import { layout, xAt, MAX_PPS } from '../src/ui/timeline-geometry.js';
import { TRACK } from '../src/ui/waveform-view.js';
import { FRAME } from '../src/ui/bit.js';

const PARTS = [{ id: 1, name: 'talk.mov', duration: 100 }];
const WORDS = [{ w: 'hello', s: 10, e: 11 }, { w: 'world', s: 20, e: 21 }];
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

async function rig() {
  globalThis.document = makeDocument();
  const { createTimeline } = await import('../src/ui/timeline.js');
  const root = document.createElement('div');
  root.clientWidth = 800;
  const cuts = [{ part: 1, s: 30, e: 32, by: 'you' }, { part: 1, s: 40, e: 42, by: 'you' }];
  const live = [], commits = [], selections = [];
  const timeline = createTimeline(root, {
    parts: () => PARTS, cuts: () => cuts, words: () => WORDS, waveform: () => undefined, lengths: () => ({}),
    playhead: () => ({ i: 0, t: 0 }), current: () => 0, max: 1,
    onSeek() {}, onLive: (l) => live.push(l), onCommit: (l, label) => commits.push({ l, label }), onToggle() {},
    onRemove() {}, onDragStart() {}, onSelect: (s) => selections.push(s),
  });
  timeline.render();
  timeline.zoomTo(1); // MAX_PPS: 8 pt of reach is a few hundredths of a second
  timeline.paintCuts(); // the settle repaint: handles once cuts are wide enough
  const content = root.children[0];
  const X = (t) => xAt(layout(PARTS, MAX_PPS), 0, t);
  const T = (pt) => pt / MAX_PPS; // points → seconds at this zoom
  const guide = content.children.find((n) => n.dataset.snapGuide != null);
  const edge = (cut, side) => content.querySelector(`[data-cut="${cut}"] [data-edge="${side}"]`);
  const partEdge = (side) => content.querySelector('[data-layer="0"]').querySelector(`:scope > [data-edge="${side}"]`);
  const key = (type, altKey = type === 'keydown') => document.listeners[type]?.forEach((f) => f({ key: 'Alt', type, altKey }));
  return { timeline, content, cuts, live, commits, selections, X, T, guide, edge, partEdge, key };
}

test('an edge dragged near a neighbour cut attaches to it (guide on its x) and they join on release', async () => {
  const r = await rig();
  r.edge(0, 'e').fire('pointerdown', { clientX: r.X(32) });
  r.content.fire('pointermove', { clientX: r.X(40) - 5 }); // 5 pt short of the next cut's start
  const c = r.live.at(-1).find((x) => x.s === 30);
  assert.ok(near(c.e, 40) || near(c.e, 42), `attached: ${c.e}`);
  assert.ok(r.guide && !r.guide.classes.has('hidden'), 'guide shows');
  assert.ok(Math.abs(px(r.guide, 'left') - (r.X(40) - 0.5)) < 0.01, 'guide on the cut edge');
  r.content.fire('pointerup');
  assert.ok(r.guide.classes.has('hidden'), 'guide hides on release');
  const joined = r.commits.at(-1).l.filter((x) => x.part === 1);
  assert.deepEqual(joined.map((x) => [x.s, x.e]), [[30, 42]], 'one cut');
});

test('⌥ held: the edge follows the pointer exactly, no guide', async () => {
  const r = await rig();
  r.edge(0, 's').fire('pointerdown', { clientX: r.X(30) });
  r.content.fire('pointermove', { clientX: r.X(21) + 5, altKey: true }); // 5 pt after "world" ends
  const c = r.live.at(-1).find((x) => near(x.e, 32));
  assert.ok(near(c.s, 21 + r.T(5), 1e-4), `free: ${c.s}`);
  assert.ok(r.guide.classes.has('hidden'));
});

test('⌥ pressed mid-drag frees the edge without a move; let go, it attaches again', async () => {
  const r = await rig();
  r.edge(0, 's').fire('pointerdown', { clientX: r.X(30) });
  r.content.fire('pointermove', { clientX: r.X(21) + 4 }); // 4 pt after "world" ends
  const start = () => r.live.at(-1).find((x) => near(x.e, 32)).s;
  assert.ok(near(start(), 21), `attached to the word end: ${start()}`);
  const moves = r.live.length;
  r.key('keydown');
  assert.equal(r.live.length, moves + 1, 're-run without a pointer move');
  assert.ok(r.guide.classes.has('hidden'), 'freed at once');
  assert.ok(near(start(), 21 + r.T(4), 1e-4), `at the pointer: ${start()}`);
  r.key('keyup');
  assert.ok(!r.guide.classes.has('hidden'), 'attached again');
  assert.ok(near(start(), 21));
});

test('a trim from the part start attaches to a word start', async () => {
  const r = await rig();
  r.partEdge('s').fire('pointerdown', { clientX: r.X(0) });
  r.content.fire('pointermove', { clientX: r.X(10) - 6 });
  const trim = r.live.at(-1).find((x) => x.s === 0);
  assert.ok(near(trim.e, 10), `attached: ${trim.e}`);
});

test('drawing a selection: both ends attach; ⌥ at the press frees both', async () => {
  const r = await rig();
  const y = TRACK.top + 10;
  r.content.fire('pointerdown', { clientX: r.X(10) + 3, clientY: y });
  r.content.fire('pointermove', { clientX: r.X(21) - 6, clientY: y });
  let s = r.timeline.selection;
  assert.ok(near(s.s, 10) && near(s.e, 21), `attached: ${s.s}–${s.e}`);
  assert.ok(!r.guide.classes.has('hidden'));
  r.content.fire('pointerup');
  assert.ok(r.guide.classes.has('hidden'));

  r.content.fire('pointerdown', { clientX: r.X(10) + 3, clientY: y, altKey: true });
  r.content.fire('pointermove', { clientX: r.X(21) - 6, clientY: y, altKey: true });
  s = r.timeline.selection;
  assert.ok(near(s.s, 10 + r.T(3), 1e-4) && near(s.e, 21 - r.T(6), 1e-4), `free: ${s.s}–${s.e}`);
  assert.ok(r.guide.classes.has('hidden'));
});

test('⌥→ on a focused edge moves it one frame, with no guide',async () => {
  const r = await rig();
  r.edge(0, 'e').fire('keydown', { key: 'ArrowRight', altKey: true });
  assert.ok(near(r.live.at(-1).find((x) => x.s === 30).e, 32 + FRAME), 'one frame');
  assert.ok(r.guide.classes.has('hidden'), 'nudges show no guide');
});
