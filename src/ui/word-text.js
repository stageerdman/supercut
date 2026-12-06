// A word's hover text and spoken name, shared by words and missed-speech marks (transcript.js, unheard.js).
import { clock } from './dom.js';

/** Pure: a word's hover text. Magic's cuts say why. Tested in test/ui.test.mjs. */
export function cutTitle(cut, s) {
  if (!cut) return clock(s);
  return `${cut.by === 'magic' ? `Magic Cut: ${cut.reason}` : `Cut · ${clock(s)}`} · Backspace brings it back`;
}

/** Pure: a word's spoken name, with its state. "gonna, cut by Magic". */
export const wordLabel = (w, cut) => (!cut ? w : cut.by === 'magic' ? `${w}, cut by Magic` : `${w}, cut`);
