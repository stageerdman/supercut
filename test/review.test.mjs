// Cut review (design/cut-review.md): stops, windows and progress, run without a window: `npm run test:ui`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withMagic, normalize, restoreRange, moveEdge, cutRange } from '../src/ui/cuts.js';
import { emptyTrace, newRun, withRun } from '../src/ui/trace.js';
import {
  reviewCuts, inSet, setCounts, stops, stopCount, removed, reviewWindow, stretchOf, checked, openingStop, nextUnchecked,
  step, progress,
} from '../src/ui/review.js';

const PARTS = [{ id: 1, duration: 60 }];
const L = { 1: 60, 2: 30 };
const prop = (s, e, part = 1, more = {}) => ({ line: 1, part, from: 0, to: 0, s, e, reason: 'Filler', source: 'rule', ...more });
const you = (s, e, part = 1) => ({ part, s, e, by: 'you' });
const run = (proposals, { before = [], checks = [], lines = [] } = {}) =>
  newRun({ cuts: proposals, notes: checks, run: { lines, groups: [], answer: {} } }, { id: 'run-1', at: 1, before });
const traced = (proposals, opts) => withRun(emptyTrace(), run(proposals, opts), [], [1, 2]);
const magicCut = (proposals, before = []) => withMagic(before, proposals, L);

/** The stops of a run of proposals, as Magic left them. */
function setup(proposals, parts = PARTS, before = []) {
  const trace = traced(proposals, { before });
  const cuts = magicCut(proposals, before);
  const items = reviewCuts(trace, cuts, parts);
  return { trace, cuts, items, list: stops(items, parts, cuts) };
}
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

const r3 = (spans) => spans.map((x) => ({ ...x, s: +x.s.toFixed(3), e: +x.e.toFixed(3) }));

test('a cut in the middle plays 2.5 s either side of its join, skipping the cut', () => {
  const { cuts, list } = setup([prop(20, 22)]);
  const w = reviewWindow(list[0], PARTS, cuts);
  close(w.from, 17.5); close(w.to, 22.5);
  assert.equal(w.edge, null);
  assert.deepEqual(r3(w.spans), [{ part: 1, s: 17.5, e: 20 }, { part: 1, s: 22, e: 24.5 }]);
});

test('at the start the window starts at 0:00 and is just shorter: no shifting, the cut stays put', () => {
  const { cuts, list } = setup([prop(1, 2)]);
  const w = reviewWindow(list[0], PARTS, cuts);
  assert.deepEqual([w.from, w.to, w.edge], [0, 3.5, 'start']);
  assert.deepEqual(r3(w.spans), [{ part: 1, s: 0, e: 1 }, { part: 1, s: 2, e: 4.5 }]);
});

test('at the end the window ends at the end and still starts 2.5 s before the join', () => {
  const { cuts, list } = setup([prop(57, 58)]);
  const w = reviewWindow(list[0], PARTS, cuts);
  close(w.from, 54.5); close(w.to, 59);
  assert.equal(w.edge, 'end');
  assert.deepEqual(w.spans.at(-1), { part: 1, s: 58, e: 60 });
});

test('a window across two parts plays them in play order', () => {
  const parts = [{ id: 2, duration: 30 }, { id: 1, duration: 60 }]; // part 2 plays first
  const { cuts, list } = setup([prop(1, 2, 1)], parts);
  const w = reviewWindow(list[0], parts, cuts);
  close(w.from, 28.5); close(w.to, 33.5);
  assert.deepEqual(r3(w.spans), [{ part: 2, s: 28.5, e: 30 }, { part: 1, s: 0, e: 1 }, { part: 1, s: 2, e: 4.5 }]);
});

test('a 40 s cut and a 0.3 s cut each get the same 5 s window around the join', () => {
  for (const [s, e] of [[10, 50], [20, 20.3]]) {
    const { cuts, list } = setup([prop(s, e)]);
    const w = reviewWindow(list[0], PARTS, cuts);
    close(w.to - w.from, 5);
    assert.deepEqual(w.spans.map((x) => [x.s, x.e].map((t) => +t.toFixed(3))), [[s - 2.5, s], [e, e + 2.5]]);
    close(removed(list[0]), e - s);
  }
});

test('five fillers 1 s apart are one block, no cut limit; every cut in it skipped', () => {
  const five = setup([20, 21, 22, 23, 24].map((s) => prop(s, s + 0.4)));
  assert.deepEqual(five.list.map((s) => [s.first, s.last]), [[1, 5]]);
  assert.equal(stopCount(five.list[0], 5), 'Cuts 1–5 of 5');
  assert.equal(reviewWindow(five.list[0], PARTS, five.cuts).spans.length, 6);
  assert.equal(stopCount(setup([prop(20, 21)]).list[0], 1), 'Cut 1 of 1');
});

test('windows that touch join: joins 4.9 s apart are one block, 5.1 s apart are two', () => {
  assert.equal(setup([prop(10, 11), prop(15.9, 16.5)]).list.length, 1, 'joins at 10 and 14.9');
  assert.equal(setup([prop(10, 11), prop(16.1, 16.5)]).list.length, 2, 'joins at 10 and 15.1');
});

test('a long chain splits where its window would pass 30 s', () => {
  const chain = setup(Array.from({ length: 10 }, (_, k) => prop(10 + 4 * k, 10.1 + 4 * k))); // joins 3.9 s apart
  assert.deepEqual(chain.list.map((s) => [s.first, s.last]), [[1, 7], [8, 10]]);
  for (const st of chain.list) assert.ok(reviewWindow(st, PARTS, chain.cuts).to - reviewWindow(st, PARTS, chain.cuts).from <= 30 + 1e-6);
});

test('your own cuts are reviewed, head and tail trims included and named', () => {
  const cuts = normalize([you(0, 2), you(20, 21), you(58, 60)], L);
  const items = reviewCuts(emptyTrace(), cuts, PARTS);
  assert.deepEqual(items.map((i) => [i.s, i.e, i.by, i.reason]), [
    [0, 2, 'you', 'Your cut · start of the video'],
    [20, 21, 'you', 'Your cut'],
    [58, 60, 'you', 'Your cut · end of the video'],
  ]);
});

test('a head trim and a tail trim are stops with the start and the end window', () => {
  const cuts = normalize([you(0, 2), you(58, 60)], L);
  const list = stops(reviewCuts(emptyTrace(), cuts, PARTS), PARTS, cuts);
  assert.deepEqual(list.map((s) => reviewWindow(s, PARTS, cuts).edge), ['start', 'end']);
  assert.deepEqual(reviewWindow(list[0], PARTS, cuts).spans, [{ part: 1, s: 2, e: 4.5 }]);
});

test("Magic's and yours together in play order; a cut Magic agreed with is counted once, as yours", () => {
  const before = [you(5, 6), you(30, 32)];
  const { items } = setup([prop(10, 11), prop(30, 32)], PARTS, before);
  assert.deepEqual(items.map((i) => [i.s, i.by]), [[5, 'you'], [10, 'magic'], [30, 'you']]);
});

test('a cut joining a Magic cut and a range of yours counts once, as Magic\'s', () => {
  const { trace, cuts } = setup([prop(10, 11)]);
  const merged = cutRange(cuts, { part: 1, s: 10.5, e: 12 }, L);
  assert.deepEqual(reviewCuts(trace, merged, PARTS).map((i) => i.by), ['magic']);
});

test('a Magic step undone as a whole leaves only your cuts', () => {
  const trace = traced([prop(10, 11)]);
  const cuts = normalize([you(20, 21)], L);
  assert.deepEqual(reviewCuts(trace, cuts, PARTS).map((i) => i.by), ['you']);
});

test('your cut put back during review stays an item, unless it is cut again', () => {
  const kept = [{ key: 'you:1:20.000', index: null, part: 1, s: 20, e: 21, by: 'you', reason: 'Your cut', restored: true }];
  assert.deepEqual(reviewCuts(emptyTrace(), [], PARTS, kept).map((i) => i.restored), [true]);
  const again = normalize([you(20, 21)], L);
  assert.deepEqual(reviewCuts(emptyTrace(), again, PARTS, kept).map((i) => i.restored), [false]);
});

test('the which-cuts sets: all, Magic\'s only, and not approved yet (unchecked and Nos)', () => {
  const { trace, cuts } = setup([prop(10, 11), prop(20, 21), prop(30, 31)], PARTS, [you(40, 41)]);
  const items = reviewCuts(trace, cuts, PARTS);
  const verdicts = { 0: { says: 'yes' }, 1: { says: 'no' } };
  const keys = (only, taken) => inSet(items, only, verdicts, taken).map((i) => i.key);
  assert.deepEqual(keys('all'), ['0', '1', '2', 'you:1:40.000']);
  assert.deepEqual(keys('magic'), ['0', '1', '2']);
  assert.deepEqual(keys('unapproved'), ['1', '2', 'you:1:40.000']);
  assert.deepEqual(keys('unapproved', new Set(['0', '2'])), ['0', '2'], 'taken: a Y does not drop it');
  assert.deepEqual(setCounts(items, verdicts), { all: 4, magic: 3, unapproved: 3 });
  assert.throws(() => inSet(items, 'mine', {}), RangeError);
});

test("Magic's cuts is empty before any run; a put-back cut is approved already", () => {
  const cuts = normalize([you(20, 21)], L);
  assert.deepEqual(setCounts(reviewCuts(emptyTrace(), cuts, PARTS), {}), { all: 1, magic: 0, unapproved: 1 });
  const proposals = [prop(10, 11)];
  const back = restoreRange(magicCut(proposals), { part: 1, s: 10, e: 11 }, L);
  assert.equal(setCounts(reviewCuts(traced(proposals), back, PARTS), {}).unapproved, 0);
});

test('the stretch to frame: a middle cut, a head trim, a window across two parts', () => {
  const mid = setup([prop(20, 22)]);
  assert.deepEqual(stretchOf(reviewWindow(mid.list[0], PARTS, mid.cuts), PARTS), { i0: 0, t0: 17.5, i1: 0, t1: 24.5, seconds: 7, gaps: 0 });
  const head = normalize([you(0, 2)], L);
  const [trim] = stops(reviewCuts(emptyTrace(), head, PARTS), PARTS, head);
  assert.deepEqual(stretchOf(reviewWindow(trim, PARTS, head), PARTS), { i0: 0, t0: 2, i1: 0, t1: 4.5, seconds: 2.5, gaps: 0 });
  const parts = [{ id: 2, duration: 30 }, { id: 1, duration: 60 }];
  const two = setup([prop(1, 2, 1)], parts);
  const s = stretchOf(reviewWindow(two.list[0], parts, two.cuts), parts);
  assert.deepEqual(s, { i0: 0, t0: 28.5, i1: 1, t1: 4.5, seconds: 6, gaps: 1 }, '1.5 s of part 2, then 0–4.5 s of part 1');
});

test('a proposal put back counts as checked and is skipped by the next-unchecked step', () => {
  const proposals = [prop(10, 11), prop(20, 21), prop(30, 31)];
  const trace = traced(proposals);
  const cuts = restoreRange(magicCut(proposals), { part: 1, s: 20, e: 21 }, L);
  const items = reviewCuts(trace, cuts, PARTS);
  const list = stops(items, PARTS, cuts);
  assert.equal(list.length, 3, 'still counted');
  assert.ok(checked(list[1], {}));
  assert.equal(nextUnchecked(list, {}, 0), 2);
  assert.deepEqual(progress(items, {}), { checked: 1, total: 3, toFix: 0 });
});

test('progress after a merge or a split of the cuts still matches the proposals', () => {
  const proposals = [prop(10, 11), prop(11.5, 12), prop(30, 31)];
  const { trace, cuts } = setup(proposals);
  const verdicts = { 0: { says: 'yes' }, 1: { says: 'no' } };
  const merged = cutRange(cuts, { part: 1, s: 10.5, e: 11.8 }, L); // joins the first two, now yours
  const split = restoreRange(cuts, { part: 1, s: 30.4, e: 30.6 }, L); // a hole in the third
  for (const now of [merged, split]) {
    assert.deepEqual(progress(reviewCuts(trace, now, PARTS), verdicts), { checked: 2, total: 3, toFix: 1 });
  }
});

test('an edge moved during review moves the join the window plays around', () => {
  const { trace, cuts } = setup([prop(20, 22)]);
  const moved = moveEdge(cuts, cuts[0], 'e', 23, L);
  const list = stops(reviewCuts(trace, moved, PARTS), PARTS, moved);
  assert.deepEqual(reviewWindow(list[0], PARTS, moved).spans, [{ part: 1, s: 17.5, e: 20 }, { part: 1, s: 23, e: 25.5 }]);
});

test('the reason names the kept take and adds the check note on that stretch', () => {
  const lines = [{ id: 1, part: 1, s: 10, e: 11, text: 'so today' }, { id: 2, part: 1, s: 12, e: 13, text: 'so today we' }];
  const p = prop(10, 11, 1, { reason: 'Earlier take', instead: 2 });
  const trace = withRun(emptyTrace(), run([p], { lines, checks: [{ part: 1, s: 9, e: 12, text: 'Two good takes' }] }), [], [1]);
  const [item] = reviewCuts(trace, magicCut([p]), PARTS);
  assert.equal(item.reason, 'Earlier take · kept “so today we” · Two good takes');
});

test('opening: first unchecked, else the first for a second pass; -1 with nothing', () => {
  const { list } = setup([prop(10, 11), prop(20, 21), prop(30, 31)]);
  assert.equal(openingStop(list, { 0: { says: 'yes' } }), 1);
  assert.equal(openingStop(list, { 0: { says: 'yes' }, 1: { says: 'no' }, 2: { says: 'yes' } }), 0);
  assert.equal(openingStop([], {}), -1);
});

test('after a verdict on the last stop review ends, even with earlier stops skipped', () => {
  const { list } = setup([prop(10, 11), prop(20, 21), prop(30, 31)]);
  assert.equal(nextUnchecked(list, { 2: { says: 'yes' } }, 2), -1);
  assert.equal(nextUnchecked(list, {}, 0), 1);
});

test('↑/↓ never wrap', () => {
  const list = [{}, {}, {}];
  assert.deepEqual(step(list, 2, 1), { i: 2, edge: 'last' });
  assert.deepEqual(step(list, 0, -1), { i: 0, edge: 'first' });
  assert.deepEqual(step(list, 1, 1), { i: 2, edge: null });
});

test('to fix counts "fix later" Nos, not put-back ones', () => {
  const { items } = setup([prop(10, 11), prop(20, 21), prop(30, 31)]);
  const verdicts = { 0: { says: 'no' }, 1: { says: 'no', how: 'restored' }, 2: { says: 'yes' } };
  assert.deepEqual(progress(items, verdicts), { checked: 3, total: 3, toFix: 1 });
});
