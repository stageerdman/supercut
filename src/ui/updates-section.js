// Settings' Updates section (design/updates-in-settings.md): the installed version, one button whose label follows
// the shared updater (updater.js), one status line. The second view of the state the toolbar pill paints.
// Tested in test/updates-section.test.mjs.
import { section, el } from './settings-section.js';
import { downloadProgress } from './updater.js';

const MAX_NOTE_LINES = 3;
const CHECK = 'Check for updates';

/** Pure: Rust's plain message as a sentence part: first letter capitalised, no trailing period (the copy adds it). */
export const reasonText = (message) => {
  const r = String(message ?? '').trim().replace(/\.+$/, '');
  return r ? r[0].toUpperCase() + r.slice(1) : '';
};

const withReason = (lead, message, tail) => [lead, reasonText(message), tail].filter(Boolean).map((p) => `${p}.`).join(' ');

/** Pure: notes cut to 3 lines with …, so the hint never grows past them. */
export function shortNotes(notes) {
  const lines = String(notes ?? '').trim().split('\n');
  return lines.length > MAX_NOTE_LINES ? `${lines.slice(0, MAX_NOTE_LINES).join('\n')}…` : lines.join('\n');
}

const idle = { hint: '', hintTitle: '', label: CHECK, busy: false, pct: null, amount: '', spinner: false };

/** Pure: what the section shows for an updater state — one branch per row of the spec's state table (1–10).
 * @param {import('./updater.js').UpdaterState} s
 * @returns {{hint: string, hintTitle: string, label: string, busy: boolean, pct: number|null, amount: string, spinner: boolean}} */
export function updatesSectionView(s) {
  const v = s.update?.version;
  const err = s.error;
  switch (s.phase) {
    case 'checking':
      return { ...idle, label: 'Checking…', busy: true, spinner: true };
    case 'available': {
      const label = `Update to ${v}`;
      if (err?.step === 'download') return { ...idle, label, hint: withReason(`Couldn't download Magic Cut ${v}`, err.message, 'Try again') };
      const notes = String(s.update.notes ?? '').trim();
      if (!notes) return { ...idle, label, hint: `Magic Cut ${v} is available.` };
      return { ...idle, label, hint: shortNotes(notes), hintTitle: notes };
    }
    case 'downloading':
      return { ...idle, label: 'Updating…', busy: true, hint: 'You can keep working while it downloads.', ...downloadProgress(s) };
    case 'ready': {
      const label = 'Restart to update';
      if (err?.step === 'restart') return { ...idle, label, hint: withReason("Couldn't restart", err.message, 'Try again, or quit and reopen Magic Cut') };
      return { ...idle, label, hint: `Magic Cut ${v} is ready. Restarting saves your work first.` };
    }
    case 'restarting':
      return { ...idle, label: 'Restarting…', busy: true, spinner: true };
  }
  if (s.lastCheck === 'up-to-date') return { ...idle, hint: 'Magic Cut is up to date.' };
  if (s.lastCheck === 'failed') return { ...idle, hint: "Couldn't check for updates. Check your connection and try again." };
  return idle;
}

const BUTTON = 'h-7 min-w-[136pt] shrink-0 rounded-md bg-raised px-3 text-text hover:brightness-110 aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent';
const FADE = 'transition-opacity duration-[120ms] motion-reduce:transition-none';

/** The row right of the button: spinner, or bar + amount. */
function statusArea() {
  const spinner = el('span', 'size-3 shrink-0 animate-spin rounded-full border-2 border-text-secondary border-t-transparent motion-reduce:animate-none');
  spinner.setAttribute('aria-hidden', 'true');
  const track = el('div', 'h-1 w-full max-w-[160pt] overflow-hidden rounded-full bg-raised');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-label', 'Download');
  const bar = el('div', 'h-full bg-text-secondary transition-[width] ease-linear motion-reduce:transition-none');
  const amount = el('span', 'shrink-0 tabular-nums text-text-secondary');
  track.append(bar);
  const node = el('div', `flex min-w-0 flex-1 items-center gap-2 ${FADE}`);
  node.append(spinner, track, amount);

  const paint = (v) => {
    spinner.classList.toggle('hidden', !v.spinner);
    track.classList.toggle('hidden', v.pct == null);
    bar.style.width = `${(v.pct ?? 0) * 100}%`;
    track.setAttribute('aria-valuenow', String(Math.round((v.pct ?? 0) * 100)));
    amount.textContent = v.amount;
    amount.classList.toggle('hidden', !v.amount);
  };
  return { node, paint };
}

/** → { node, button, setVersion(v) }. Paints every updater change; the button does the state's next step. */
export function mountUpdates(updater, version = '') {
  const button = el('button', BUTTON, CHECK);
  button.type = 'button';
  const status = statusArea();
  const row = el('div', 'flex h-7 items-center gap-3');
  row.append(button, status.node);

  const s = section({ title: 'Updates', body: row, id: 'updates' });
  s.node.setAttribute('aria-labelledby', 'updates-title');
  s.node.setAttribute('aria-describedby', 'updates-hint');
  const hint = s.node.querySelector('#updates-hint');
  hint.setAttribute('role', 'status');
  hint.setAttribute('aria-live', 'polite');
  hint.className += ` line-clamp-3 whitespace-pre-line ${FADE}`;
  const setVersion = (v) => s.setAside(v ? `Version ${v}` : '');
  setVersion(version);

  updater.subscribe((state) => {
    const v = updatesSectionView(state);
    button.textContent = v.label;
    // aria-disabled, not disabled: focus stays on the button through every state (the spec)
    if (v.busy) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
    s.setHint(v.hint);
    if (v.hintTitle) hint.title = v.hintTitle;
    else hint.removeAttribute('title');
    status.paint(v);
  });

  button.onclick = () => {
    const { phase } = updater.state;
    if (phase === 'none') updater.checkNow();
    else if (phase === 'available') updater.install();
    else if (phase === 'ready') updater.restart();
  };

  return { node: s.node, button, setVersion };
}
