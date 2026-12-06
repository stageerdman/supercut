// Unheard spots and their strength (design/unrecognised-words.md). Pure, no window: `npm run test:ui`.
// The fixture is shared with the Rust test in src-tauri/src/heard.rs so the two rules can't drift.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unheard, spots } from '../src/ui/unheard.js';
import { writeWords } from '../src/ui/fix.js';
import { createHistory } from '../src/ui/history.js';
import { createMagic } from '../src/ui/magic.js';

const cases = JSON.parse(readFileSync(new URL('./fixtures/unheard-cases.json', import.meta.url), 'utf8'));

test('the shared fixture: JS finds the same spots as Rust', () => {
  for (const c of cases) assert.deepEqual(unheard(c.speech, c.words), c.want, c.name);
});

const W = (w, s, e) => ({ w, s, e });
// One run 0–3 s; "hi" and "there" leave one hole between them, sized by `gap`.
const talk = (gap) => ({ speech: [{ s: 0, e: 3 }], words: [W('hi', 0, 1), W('there', 1 + gap, 3)] });

test('strength: under 0.8 s without a guess is faint, 0.8 s is strong, a guess makes a short spot strong', () => {
  const faint = talk(0.79);
  assert.deepEqual(spots(faint.speech, faint.words), [{ s: 1, e: 1.79, strong: false }]);
  const long = talk(0.8);
  assert.equal(spots(long.speech, long.words)[0].strong, true);
  const short = talk(0.4);
  assert.deepEqual(spots(short.speech, short.words, [{ s: 1, e: 1.4, text: 'ale to' }]),
    [{ s: 1, e: 1.4, strong: true, guess: 'ale to' }]);
});

test('guesses: two in one spot join; one outside every spot is ignored', () => {
  const { speech, words } = talk(0.6);
  const heard = [{ s: 1, e: 1.3, text: 'ale' }, { s: 1.3, e: 1.6, text: 'to' }, { s: 0.2, e: 0.5, text: 'stray' }];
  assert.deepEqual(spots(speech, words, heard), [{ s: 1, e: 1.6, strong: true, guess: 'ale to' }]);
});

test('writing over a spot removes it and its guess; undo brings both back', () => {
  const { speech, words } = talk(0.6);
  const heard = [{ s: 1, e: 1.6, text: 'ale to' }];
  const history = createHistory(words);
  const spot = spots(speech, words, heard)[0];
  const written = writeWords(words, { ...spot, unheard: true }, 'ale to', unheard(speech, words));
  history.push(written.words);
  assert.deepEqual(spots(speech, history.edit, heard), []);
  history.undo();
  assert.deepEqual(spots(speech, history.edit, heard), [spot]);
});

test('memo: the same inputs give the same array; another heard list gives a new one', () => {
  const { speech, words } = talk(0.6);
  const heard = [{ s: 1, e: 1.6, text: 'x' }];
  assert.equal(spots(speech, words, heard), spots(speech, words, heard));
  assert.equal(spots(speech, words), spots(speech, words), 'no heard: still memoised');
  assert.notEqual(spots(speech, words, heard), spots(speech, words));
});

test('Magic sends what the second listen heard with each part', async () => {
  const heard = [{ s: 1, e: 1.6, text: 'ale to' }];
  const parts = [
    { id: 1, name: 'a', transcript: { seconds: 3, words: [W('hi', 0, 1)], speech: [{ s: 0, e: 3 }], heard } },
    { id: 2, name: 'b', transcript: { seconds: 3, words: [W('yo', 0, 1)] } },
  ];
  let sent;
  const m = createMagic({
    runner: { run: async (job) => { sent = job.parts; return { summary: 'done', cuts: [] }; }, cancel() {} },
    claude: async () => ({ state: 'ready' }),
    project: () => ({ parts, transcribing: false }),
    paint() {}, flash() {}, banner: (b) => assert.fail(b), onResult: () => 0,
    store: { getItem: () => '1', setItem() {} },
  });
  m.update();
  await m.press();
  await new Promise((ok) => setTimeout(ok));
  assert.deepEqual(sent.map((p) => p.heard), [heard, []], 'absent on an old transcript → []');
});
