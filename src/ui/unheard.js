// Unheard speech: talking the transcript has no word for. The audio's speech runs minus the time words cover,
// derived (never stored), like pauses. Pure, no DOM. Spec: design/missed-words.md ("What unheard speech is") and
// design/unrecognised-words.md (two strengths, the guess). The same rule runs in Rust (src-tauri/src/heard.rs);
// test/fixtures/unheard-cases.json keeps the two equal. Tested in test/unheard.test.mjs and test/write.test.mjs.

import { cutTitle, wordLabel } from './word-text.js';

export const MIN_UNHEARD = 0.3; // seconds: shorter pieces are word edges running long, not missed speech
export const STRONG_UNHEARD = 0.8; // seconds: from here a spot is mostly real speech (wiki.md); only these get a mark

const EPS = 1e-9;
const NONE = Object.freeze([]); // one shared "no heard" so the memo hits when it is left out
const holes = new WeakMap();
const strengths = new WeakMap();

/**
 * [{ s, e }] in time order. No speech runs (an old transcript, or the detector failed) → [].
 * @param {Array<{s:number,e:number}>} [speech]  the part's speech runs (transcript.speech)
 * @param {Array<{s:number,e:number}>} words  the part's words, in order
 */
export function unheard(speech, words = []) {
  if (!speech?.length) return [];
  const hit = holes.get(words);
  if (hit?.speech === speech) return hit.list;
  const list = [];
  for (const run of speech) {
    let at = run.s;
    for (const w of words) {
      if (w.e <= at || w.s >= run.e) continue;
      if (w.s - at >= MIN_UNHEARD - EPS) list.push({ s: at, e: w.s });
      at = Math.max(at, w.e);
    }
    if (run.e - at >= MIN_UNHEARD - EPS) list.push({ s: at, e: run.e });
  }
  holes.set(words, { speech, list });
  return list;
}

/**
 * The unheard spots with their strength: [{ s, e, strong, guess? }]. `guess` = what the second listen heard inside
 * the spot (transcript.heard), joined. Strong = long enough to be real speech, or a guess came back.
 * Words written over a spot remove it, and its guess with it: the guess is only ever read through a spot.
 * @param {Array<{s:number,e:number}>} [speech]
 * @param {Array<{s:number,e:number}>} words
 * @param {Array<{s:number,e:number,text:string}>} [heard]  transcript.heard; absent on old transcripts
 */
export function spots(speech, words = [], heard = NONE) {
  const hit = strengths.get(words);
  if (hit && hit.speech === speech && hit.heard === heard) return hit.list;
  const list = unheard(speech, words).map((spot) => withStrength(spot, heard));
  strengths.set(words, { speech, heard, list });
  return list;
}

function withStrength({ s, e }, heard) {
  const guess = heard.filter((h) => h.text && h.s < e && h.e > s).map((h) => h.text).join(' ');
  const strong = e - s >= STRONG_UNHEARD - EPS || !!guess;
  return guess ? { s, e, strong, guess } : { s, e, strong };
}

// The missed-speech mark's text, the same in the transcript and the strip (design/unrecognised-words-cuts.md
// § APPROVED final spec): the word's hover and name, with "Missed speech" for the word.

/** Pure: a mark's hover text. "Missed speech · 04:12". */
export const markTitle = (spot, cut) => `Missed speech · ${cutTitle(cut, spot.s)}`;

/** Pure: a mark's spoken name. "Missed speech, cut". */
export const markLabel = (spot, cut) => wordLabel('Missed speech', cut);
