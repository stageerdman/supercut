// Settings' Updates section (src/ui/updates-section.js, design/updates-in-settings.md): every state of the table,
// the one button doing each state's next step, and the pill and section painting one shared updater.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { updatesSectionView, mountUpdates, reasonText, shortNotes } from '../src/ui/updates-section.js';
import { createUpdater } from '../src/ui/updater.js';
import { updateView } from '../src/ui/update.js';

globalThis.document = makeDocument();
const U = { version: '0.2.0', notes: 'Faster audio swap', date: null };
const base = { phase: 'none', update: null, downloaded: 0, total: null, lastCheck: 'none', error: null };
const view = (s) => updatesSectionView({ ...base, ...s });
const tick = () => new Promise((r) => setTimeout(r, 0));

test('view: idle, checking, up to date, check failed (states 1, 2, 3, 8)', () => {
  assert.deepEqual(view({}), { hint: '', hintTitle: '', label: 'Check for updates', busy: false, pct: null, amount: '', spinner: false });
  const checking = view({ phase: 'checking' });
  assert.equal(checking.label, 'Checking…');
  assert.ok(checking.busy && checking.spinner);
  assert.equal(checking.hint, '');
  assert.equal(view({ lastCheck: 'up-to-date' }).hint, 'Magic Cut is up to date.');
  const failed = view({ lastCheck: 'failed' });
  assert.equal(failed.hint, "Couldn't check for updates. Check your connection and try again.");
  assert.equal(failed.label, 'Check for updates');
});

test('view: available with notes of 0, 1 and 5 lines (state 4)', () => {
  const none = view({ phase: 'available', update: { ...U, notes: '  ' } });
  assert.equal(none.hint, 'Magic Cut 0.2.0 is available.');
  assert.equal(none.label, 'Update to 0.2.0');
  assert.equal(view({ phase: 'available', update: U }).hint, 'Faster audio swap');
  const five = 'a\nb\nc\nd\ne';
  const long = view({ phase: 'available', update: { ...U, notes: five } });
  assert.equal(long.hint, 'a\nb\nc…');
  assert.equal(long.hintTitle, five);
  assert.equal(shortNotes('a\nb\nc'), 'a\nb\nc');
});

test('view: downloading with and without a known size, never a check button (states 5, 5b)', () => {
  const known = view({ phase: 'downloading', update: U, downloaded: 21e6, total: 50e6 });
  assert.equal(known.label, 'Updating…');
  assert.equal(known.hint, 'You can keep working while it downloads.');
  assert.equal(known.amount, '42 %');
  assert.equal(known.pct, 0.42);
  assert.ok(known.busy && !known.spinner);
  const unknown = view({ phase: 'downloading', update: U, downloaded: 12e6 });
  assert.equal(unknown.amount, '12 MB');
  assert.equal(unknown.pct, null);
});

test('view: ready and restarting (states 6, 7)', () => {
  const ready = view({ phase: 'ready', update: U });
  assert.equal(ready.label, 'Restart to update');
  assert.equal(ready.hint, 'Magic Cut 0.2.0 is ready. Restarting saves your work first.');
  const restarting = view({ phase: 'restarting', update: U });
  assert.equal(restarting.label, 'Restarting…');
  assert.ok(restarting.busy && restarting.spinner);
});

test('view: download and restart failures, said with the reason and the same button (states 9, 10)', () => {
  const dl = view({ phase: 'available', update: U, error: { step: 'download', message: 'the server said 404.' } });
  assert.equal(dl.hint, "Couldn't download Magic Cut 0.2.0. The server said 404. Try again.");
  assert.equal(dl.label, 'Update to 0.2.0');
  assert.equal(view({ phase: 'available', update: U, error: { step: 'download', message: '' } }).hint, "Couldn't download Magic Cut 0.2.0. Try again.");
  const rs = view({ phase: 'ready', update: U, error: { step: 'restart', message: 'not allowed' } });
  assert.equal(rs.hint, "Couldn't restart. Not allowed. Try again, or quit and reopen Magic Cut.");
  assert.equal(rs.label, 'Restart to update');
  assert.equal(reasonText(' x... '), 'X');
});

function setup({ checkNow = null, install } = {}) {
  const calls = [];
  const errors = [];
  let progress;
  const updater = createUpdater({
    invoke: async (cmd) => {
      calls.push(cmd);
      if (cmd === 'update_check_now') return typeof checkNow === 'function' ? checkNow() : checkNow;
      if (cmd === 'update_install') return install?.();
      return null;
    },
    listen: (_, f) => { progress = f; },
    onError: (m) => errors.push(m),
    sleep: async () => {},
  });
  const ui = mountUpdates(updater, '0.1.16');
  const hint = ui.node.querySelector('#updates-hint');
  const bar = ui.node.querySelector('[role=progressbar]');
  return { updater, ui, hint, bar, calls, errors, emit: (p) => progress({ payload: p }) };
}

test('mount: version aside, labelled section, live hint, button never disabled', () => {
  const t = setup();
  assert.match(t.ui.node.textContent, /Version 0\.1\.16/);
  assert.equal(t.ui.node.getAttribute('aria-labelledby'), 'updates-title');
  assert.equal(t.hint.getAttribute('role'), 'status');
  assert.equal(t.hint.getAttribute('aria-live'), 'polite');
  assert.equal(t.ui.button.textContent, 'Check for updates');
  assert.equal(t.ui.button.getAttribute('aria-disabled'), null);
  assert.ok(t.hint.classes.has('hidden'));
});

test('mount: check finds an update, the button downloads it with a bar, then restarts', async () => {
  let done;
  const t = setup({ checkNow: U, install: () => new Promise((r) => { done = r; }) });
  t.ui.button.click();
  assert.equal(t.ui.button.textContent, 'Checking…');
  assert.equal(t.ui.button.getAttribute('aria-disabled'), 'true');
  await tick();
  assert.equal(t.ui.button.textContent, 'Update to 0.2.0');
  assert.equal(updateView(t.updater.state).label, 'Update to 0.2.0', 'the pill follows');
  assert.ok(!t.calls.includes('update_install'), 'a check only reports');
  t.ui.button.click();
  t.emit({ downloaded: 25, total: 100 });
  assert.equal(t.ui.button.textContent, 'Updating…');
  assert.equal(t.bar.getAttribute('aria-valuenow'), '25');
  assert.ok(!t.bar.classes.has('hidden'));
  t.ui.button.click(); // busy: does nothing
  assert.equal(t.calls.filter((c) => c === 'update_install').length, 1);
  done();
  await tick();
  assert.equal(t.ui.button.textContent, 'Restart to update');
  t.ui.button.click();
  await tick();
  assert.ok(t.calls.includes('update_restart'));
});

test('mount: offline check says so in place, no banner while Settings is open; closing forgets it', async () => {
  const t = setup({ checkNow: () => { throw new Error('offline'); } });
  t.updater.settings(true);
  t.ui.button.click();
  await tick();
  assert.match(t.hint.textContent, /Couldn't check for updates/);
  assert.deepEqual(t.errors, []);
  t.updater.settings(false);
  assert.ok(t.hint.classes.has('hidden'));
});

test('mount: a failed download with Settings open stays in the hint, not the banner', async () => {
  const t = setup({ checkNow: U, install: () => { throw 'disk full'; } });
  t.updater.settings(true);
  t.ui.button.click();
  await tick();
  t.ui.button.click();
  await tick();
  assert.equal(t.hint.textContent, "Couldn't download Magic Cut 0.2.0. Disk full. Try again.");
  assert.equal(t.ui.button.textContent, 'Update to 0.2.0');
  assert.deepEqual(t.errors, []);
});
