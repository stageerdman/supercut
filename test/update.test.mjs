// The update pill (src/ui/update.js, design/update-prompt.md): hidden unless there's news; one click downloads with
// progress; the next saves and restarts; failures go to the banner with Try again; a reload joins a running download.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { updateView, createUpdatePill } from '../src/ui/update.js';
import { createUpdater } from '../src/ui/updater.js';

const U = { version: '0.2.0', notes: 'Faster audio swap\nAnd more', date: null };
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup({ check = U, checkNow = null, install, storage } = {}) {
  const doc = makeDocument();
  const els = Object.fromEntries(['button', 'glyph', 'label', 'notes', 'track', 'bar'].map((k) => [k, doc.createElement(k === 'button' ? 'button' : 'span')]));
  els.button.classList.add('hidden');
  const calls = [];
  let progress = null;
  let finish;
  const errors = [];
  const saved = [];
  const pill = createUpdater({
    invoke: async (cmd) => {
      calls.push(cmd);
      if (cmd === 'update_check') return typeof check === 'function' ? check() : check;
      if (cmd === 'update_check_now') return typeof checkNow === 'function' ? checkNow() : checkNow;
      if (cmd === 'update_install') return install ? install() : new Promise((res, rej) => { finish = { res, rej }; });
      return null;
    },
    listen: (name, f) => { assert.equal(name, 'update://progress'); progress = f; },
    storage,
    beforeRestart: async () => { saved.push('saved'); },
    onError: (m, retry) => errors.push({ m, retry }),
    sleep: async () => {},
  });
  createUpdatePill(els, pill);
  return { els, pill, calls, errors, saved, emit: (p) => progress({ payload: p }), finish: () => finish };
}

const shown = (els) => !els.button.classes.has('hidden');

test('view: hidden with nothing new; version and the first line of the notes when there is', () => {
  assert.equal(updateView({ phase: 'none' }), null);
  const v = updateView({ phase: 'available', update: U });
  assert.equal(v.label, 'Update to 0.2.0');
  assert.equal(v.notes, 'Faster audio swap');
  assert.match(v.title, /And more/);
  assert.equal(updateView({ phase: 'available', update: { ...U, notes: '' } }).notes, '');
});

test('view: progress in percent, or megabytes when the size is unknown', () => {
  assert.equal(updateView({ phase: 'downloading', update: U, downloaded: 21e6, total: 50e6 }).label, 'Updating… 42 %');
  const unknown = updateView({ phase: 'downloading', update: U, downloaded: 12e6, total: null });
  assert.equal(unknown.label, 'Updating… 12 MB');
  assert.equal(unknown.pct, null);
  assert.equal(updateView({ phase: 'ready', update: U }).label, 'Restart to update');
});

test('no update, offline or a failed check: the pill never shows', async () => {
  for (const check of [null, () => { throw new Error('offline'); }]) {
    const t = setup({ check });
    await t.pill.check();
    assert.ok(!shown(t.els));
  }
});

test('available → click downloads with progress → ready → click saves, then restarts', async () => {
  const t = setup();
  await t.pill.check();
  assert.ok(shown(t.els));
  assert.equal(t.els.label.textContent, 'Update to 0.2.0');
  assert.equal(t.els.notes.textContent, 'Faster audio swap');

  t.els.button.click();
  assert.equal(t.pill.state.phase, 'downloading');
  t.emit({ downloaded: 25, total: 100 });
  assert.equal(t.els.label.textContent, 'Updating… 25 %');
  assert.equal(t.els.bar.style.width, '25%');
  assert.ok(!t.els.track.classes.has('hidden'));
  assert.equal(t.els.button.getAttribute('aria-disabled'), 'true');
  t.els.button.click(); // busy: a second click starts nothing
  assert.equal(t.calls.filter((c) => c === 'update_install').length, 1);

  t.finish().res(null);
  await tick();
  assert.equal(t.els.label.textContent, 'Restart to update');
  assert.ok(t.els.track.classes.has('hidden'));
  t.els.button.click();
  await tick();
  await tick();
  assert.deepEqual(t.saved, ['saved'], 'the project is saved first');
  assert.equal(t.calls.at(-1), 'update_restart');
});

test('a failed download: back to Update, and the banner gets the message with Try again', async () => {
  const t = setup();
  await t.pill.check();
  t.els.button.click();
  t.finish().rej("Couldn't download the update. Check your connection and try again.");
  await tick();
  assert.equal(t.pill.state.phase, 'available');
  assert.equal(t.errors.length, 1);
  assert.match(t.errors[0].m, /Couldn't download/);
  t.errors[0].retry();
  assert.equal(t.pill.state.phase, 'downloading');
});

test('a page reload during a download joins it instead of offering Update again', async () => {
  const mem = {};
  const storage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } };
  const first = setup({ storage });
  await first.pill.check();
  first.els.button.click();
  const again = setup({ storage, install: async () => null }); // Rust: finished already, resolves at once
  await again.pill.check();
  await tick();
  assert.equal(again.pill.state.phase, 'ready');
  assert.ok(again.calls.includes('update_install'));
});

// The shared updater (src/ui/updater.js): Settings' manual check and in-place errors.

test('a manual check that finds an update shows the pill too, and starts no download', async () => {
  const t = setup({ check: null, checkNow: U });
  await t.pill.check();
  await t.pill.checkNow();
  assert.equal(t.pill.state.phase, 'available');
  assert.ok(shown(t.els));
  assert.ok(!t.calls.includes('update_install'));
});

test('a manual check: up to date or failed is remembered until Settings closes', async () => {
  const up = setup({ check: null, checkNow: null });
  up.pill.settings(true);
  await up.pill.checkNow();
  assert.equal(up.pill.state.lastCheck, 'up-to-date');
  up.pill.settings(false);
  assert.equal(up.pill.state.lastCheck, 'none');

  const off = setup({ check: null, checkNow: () => { throw 'offline'; } });
  off.pill.settings(true);
  await off.pill.checkNow();
  assert.deepEqual([off.pill.state.phase, off.pill.state.lastCheck], ['none', 'failed']);
  assert.equal(off.errors.length, 0, 'a check never uses the banner');
});

test('Checking… lasts at least 600 ms: the wait is padded, never the result', async () => {
  const waits = [];
  const updater = createUpdater({ invoke: async () => null, listen: () => {}, sleep: async (ms) => { waits.push(ms); } });
  const run = updater.checkNow();
  assert.equal(updater.state.phase, 'checking');
  await run;
  assert.deepEqual(waits, [600]);
  assert.deepEqual([updater.state.phase, updater.state.lastCheck], ['none', 'up-to-date']);
});

test('a failed download with Settings open: said in place, no banner; closed: the banner, and the reason stays', async () => {
  const t = setup();
  await t.pill.check();
  t.pill.settings(true);
  t.els.button.click();
  t.finish().rej('Network down');
  await tick();
  assert.equal(t.errors.length, 0);
  assert.deepEqual(t.pill.state.error, { step: 'download', message: 'Network down' });

  t.pill.settings(false);
  assert.ok(t.pill.state.error, 'closing Settings keeps the reason of a failed download');
  t.els.button.click();
  assert.equal(t.pill.state.error, null, 'a new try clears it');
  t.finish().rej('Network down');
  await tick();
  assert.equal(t.errors.length, 1);
});
