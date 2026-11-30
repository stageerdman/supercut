// Tighten pauses: how far Magic Cut shortens silences. The app does it, not Claude (AI Tools v2, phase 3).
// Rust's get_tighten → 'off' | 'natural' | 'tight'; save_tighten({ tighten }) stores it.
import { section, el } from './settings-section.js';

export const CHOICES = [
  ['off', 'Off: keep every pause'],
  ['natural', 'Natural: pauses over 1 s keep 0.4 s'],
  ['tight', 'Tight: pauses over 0.6 s keep 0.25 s'],
];
export const HINT = 'Magic Cut shortens long silences by this. Applies to the next Magic Cut.';
export const FAILED = "Couldn't save. Try again.";

const SELECT = 'h-7 rounded-md bg-raised px-2 text-text focus-visible:outline-2 focus-visible:outline-accent';

/** → { node, select, refresh() }. refresh() reads the saved choice (the panel opened). */
export function mountTighten(invoke) {
  const select = el('select', SELECT);
  for (const [value, label] of CHOICES) {
    const option = el('option', '', label);
    option.value = value;
    select.append(option);
  }
  select.setAttribute('aria-labelledby', 'tighten-title');
  select.setAttribute('aria-describedby', 'tighten-hint');
  const s = section({ title: 'Tighten pauses', hint: HINT, body: select, id: 'tighten' });

  async function refresh() {
    try {
      select.value = await invoke('get_tighten');
      s.setHint(HINT);
    } catch (e) {
      console.error('tighten load', e);
      s.setHint(String(e));
    }
  }
  select.onchange = async () => {
    try {
      select.value = await invoke('save_tighten', { tighten: select.value });
      s.setHint(HINT);
    } catch (e) {
      console.error('tighten save', select.value, e);
      s.setHint(FAILED);
    }
  };

  return { node: s.node, select, refresh };
}
