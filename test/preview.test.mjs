// preview.js: the rendered preview kept in step with the cuts; only the answer for the edit you have now is used.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createPreview, changedAt } from '../src/ui/preview.js';

const settle = () => new Promise((r) => setImmediate(r));

const ONE_CUT = [{ part: 1, s: 1, e: 2, by: 'you' }];

function rig({ cuts = ONE_CUT, parts = [{ id: 1, duration: 10 }] } = {}) {
  const asks = [];
  const state = { cuts, now: 0 };
  const preview = createPreview({
    invoke: (cmd, args) => new Promise((resolve, reject) => asks.push({ cmd, args, resolve, reject })),
    parts: () => parts,
    cuts: () => state.cuts,
    size: () => ({ width: 1920, height: 1080 }),
    log() {},
    now: () => state.now,
  });
  return { preview, asks, state };
}

test('preview: a click edit renders at once, the kept spans; ready, it is current', async () => {
  const { preview, asks, state } = rig();
  state.cuts = [{ part: 1, s: 2.00004, e: 3, by: 'you' }];
  preview.changed();
  assert.equal(asks.length, 1, 'no wait');
  assert.equal(asks[0].cmd, 'preview');
  assert.deepEqual(asks[0].args, { spans: [{ part: 1, s: 0, e: 2 }, { part: 1, s: 3, e: 10 }], width: 1920, height: 1080, around: null });
  assert.equal(preview.current(), null, 'still being made');
  asks[0].resolve({ file: '/p.mov', map: [], whole: true });
  await settle();
  assert.equal(preview.current().file, '/p.mov');
  assert.equal(preview.current(), preview.current(), 'the same object while the edit stays');
  assert.equal(asks.length, 1, 'whole: nothing more to ask');
});

test('preview: a drag renders once, 150 ms after its last step', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const { preview, asks } = rig();
  preview.changed({ drag: true });
  mock.timers.tick(100);
  preview.changed({ drag: true });
  mock.timers.tick(149);
  assert.equal(asks.length, 0);
  mock.timers.tick(1);
  assert.equal(asks.length, 1);
  mock.timers.reset();
});

test('preview: the next cut asks for its window first, then (once that is back) for the whole', async () => {
  const { preview, asks, state } = rig();
  preview.changed();
  asks[0].resolve({ file: '/a.mov', map: [], whole: true });
  await settle();
  state.cuts = [...ONE_CUT, { part: 1, s: 6, e: 7, by: 'you' }];
  preview.changed();
  assert.equal(asks.length, 2);
  assert.equal(asks[1].args.around, 5, 'preview second of the new cut: 1 s kept, then 4 s up to it');
  assert.equal(preview.current(), null, 'the old edit is not shown');
  assert.equal(asks.length, 2, 'the whole waits for the window (a newer render stops an older one)');
  asks[1].resolve({ file: '/w.mov', map: [{ part: 1, s: 2, e: 6, at: 0 }], whole: false });
  await settle();
  assert.equal(preview.current().file, '/w.mov', 'the window plays at once');
  assert.equal(asks.length, 3);
  assert.equal(asks[2].args.around, null, 'then the whole');
  asks[2].resolve({ file: '/b.mov', map: [], whole: true });
  await settle();
  assert.equal(preview.current().file, '/b.mov');
  assert.equal(preview.current().key, preview.current().key);
});

test('preview: one video with no cuts plays as it is, no render; the first cut renders, undoing it stops using it', async () => {
  const { preview, asks, state } = rig({ cuts: [] });
  preview.changed();
  assert.equal(preview.current(), null);
  assert.equal(asks.length, 0, 'nothing to cross: no render');
  state.cuts = ONE_CUT;
  preview.changed();
  assert.equal(asks.length, 1, 'the first cut renders');
  asks[0].resolve({ file: '/p.mov', map: [] });
  await settle();
  assert.equal(preview.current().file, '/p.mov');
  state.cuts = [];
  assert.equal(preview.current(), null, 'the cut undone: the video plays as it is');
  assert.equal(asks.length, 1);
});

test('preview: two videos with no cuts still render (the jump between them would be a seek)', () => {
  const { preview, asks } = rig({ cuts: [], parts: [{ id: 1, duration: 10 }, { id: 2, duration: 5 }] });
  preview.current();
  assert.equal(asks.length, 1);
});

test('preview: an answer for an older edit is never used', async () => {
  const { preview, asks, state } = rig();
  preview.changed();
  state.cuts = [{ part: 1, s: 5, e: 6, by: 'you' }];
  assert.equal(preview.current(), null, 'the edit moved on: a new render is asked for');
  assert.equal(asks.length, 2);
  asks[0].resolve({ file: '/old.mov', map: [] });
  asks[1].resolve({ file: '/new.mov', map: [] });
  await settle();
  assert.equal(preview.current().file, '/new.mov');
});

test('changedAt: the preview second where the new spans first differ; null when nothing moved or nothing before', () => {
  const before = [{ part: 1, s: 0, e: 4 }, { part: 1, s: 6, e: 10 }];
  assert.equal(changedAt(null, before), null);
  assert.equal(changedAt(before, before), null, 'a swapped sound: the whole');
  assert.equal(changedAt(before, [{ part: 1, s: 0, e: 3 }, { part: 1, s: 6, e: 10 }]), 3, 'end pulled in');
  assert.equal(changedAt(before, [{ part: 1, s: 0, e: 4 }, { part: 1, s: 7, e: 10 }]), 4, 'start of the next moved');
  assert.equal(changedAt(before, [{ part: 1, s: 0, e: 4 }, { part: 1, s: 6, e: 8 }, { part: 1, s: 9, e: 10 }]), 6, 'a cut inside');
  assert.equal(changedAt(before, [{ part: 1, s: 0, e: 4 }]), 4, 'the tail cut');
});

test('preview: a render that keeps failing is retried after 2, 4, 8 s, then never again', async () => {
  const { preview, asks, state } = rig();
  preview.current();
  for (const wait of [2000, 4000, 8000]) {
    asks.at(-1).reject(new Error('ffmpeg failed'));
    await settle();
    const tries = asks.length;
    state.now += wait - 1;
    preview.current();
    assert.equal(asks.length, tries, `no retry before ${wait} ms`);
    state.now += 1;
    preview.current();
    assert.equal(asks.length, tries + 1, `retried after ${wait} ms`);
  }
  asks.at(-1).reject(new Error('ffmpeg failed'));
  await settle();
  state.now += 3_600_000;
  for (let i = 0; i < 100; i++) preview.current();
  assert.equal(asks.length, 4, 'one try and three retries, no more');
});

test('preview: a new edit is tried at once, even after the old one gave up', async () => {
  const { preview, asks, state } = rig();
  preview.current();
  for (let i = 0; i < 4; i++) {
    asks.at(-1).reject(new Error('ffmpeg failed'));
    await settle();
    state.now += 60_000;
    preview.current();
  }
  assert.equal(asks.length, 4);
  state.cuts = [{ part: 1, s: 5, e: 6, by: 'you' }];
  preview.current();
  assert.equal(asks.length, 5);
  asks[4].resolve({ file: '/new.mov', map: [] });
  await settle();
  assert.equal(preview.current().file, '/new.mov');
});
