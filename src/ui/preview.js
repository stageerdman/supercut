// Preview: keeps a rendered preview of the edit (the kept spans back to back in one file, made by Rust:
// src-tauri/src/preview) in step with the cuts. Playing that file crosses every cut without a seek, the one thing
// that freezes WebKit's picture. A click or key edit renders at once; a drag waits a moment (it edits many times).
// Right after an edit it asks for the window near the change only (a short join, ready in well under a second), then
// for the whole preview. Only answers for the edit you have now are ever used. No DOM. Tested in test/preview.test.mjs.
import { keptSpans } from './playback.js';
import { mediaOf } from './media.js';
import { laidOut, lengthOf } from './edit-map.js';

const DRAG_WAIT = 150; // ms after the last drag step before a render starts (a render per step would be wasted)

/**
 * @param {{ invoke: (cmd:string, args:object)=>Promise<{file:string, map:Array, whole:boolean}>,
 *           parts: ()=>Array<{id:number,duration:number}>, cuts: ()=>Array,
 *           size: ()=>({width:number,height:number}|null), log?: (msg:string)=>void, now?: ()=>number }} on
 */
export function createPreview(on) {
  let ready = null; // { key, file, map, whole }: whole false = only the window near the last change
  let asked = null; // key of the render under way
  let made = null; // the spans of the newest edit asked for: where the next edit differs is its window
  let timer = 0;
  let size = null; // the first video's size, kept: a new size would render every clip again
  let failing = createBackoff();
  const now = on.now ?? Date.now;

  /** What the preview of the edit as it is now would be: its spans and their key; null if it can't be made yet. */
  function wanted() {
    const parts = on.parts();
    if (!parts.length || parts.some((p) => !(p.duration > 0))) return null;
    size ??= on.size();
    if (!size?.width || !size?.height) return null;
    const spans = keptSpans(parts, on.cuts()).map(({ part, s, e }) => ({ part, s: round(s), e: round(e) }));
    if (!spans.length || wholePart(spans, parts)) return null;
    // A swapped sound is a new preview too, though no span moved.
    return { spans, key: JSON.stringify([spans, parts.map(mediaOf)]) };
  }

  /** A new edit: its window first. Its window ready: the whole. Only one render at a time (a newer one stops an
   * older one in Rust), so the whole is asked for only once the window is back. */
  function render() {
    timer = 0;
    const w = wanted();
    if (!w || w.key === asked || failing.holds(w.key, now())) return;
    const same = w.key === ready?.key;
    if (same && ready.whole) return;
    const around = same ? null : changedAt(made, w.spans);
    asked = w.key;
    made = w.spans;
    on.invoke('preview', { spans: w.spans, ...size, around }).then(
      (p) => {
        if (asked !== w.key) return;
        ready = { key: w.key, file: p.file, map: p.map, whole: p.whole !== false };
        asked = null;
        if (!ready.whole) render();
      },
      (e) => {
        if (asked === w.key) asked = null;
        failing.failed(w.key, now());
        on.log?.(`preview: ${e}`);
      },
    );
  }

  return {
    /** The edit (or a part's length or size) changed: a new preview now, or soon while `drag`ging an edge. */
    changed({ drag = false } = {}) {
      clearTimeout(timer);
      timer = 0;
      if (drag) timer = setTimeout(render, DRAG_WAIT);
      else render();
    },
    /** The preview of the edit as it is now ({ key, file, map, whole }), or null while it is being made. A window
     * preview (whole false) has only the stretch near the last change: its map says which. */
    current() {
      const w = wanted();
      const has = w && w.key === ready?.key;
      if (w && w.key !== asked && !timer && !(has && ready.whole)) render(); // nobody said it changed: ask now
      return has ? ready : null;
    },
    /** A new project: nothing old is of use. */
    reset() { ready = null; asked = null; made = null; size = null; failing = createBackoff(); },
  };
}

/**
 * The preview second where `next` first differs from `before` (both kept spans in play order): the fresh change, whose
 * window is joined first. null when there is nothing to compare with or nothing moved (a swapped sound): the whole.
 */
export function changedAt(before, next) {
  if (!before) return null;
  const map = laidOut(next);
  const same = (a, b) => a && b && a.part === b.part && a.s === b.s && a.e === b.e;
  const i = next.findIndex((k, n) => !same(k, before[n]));
  if (i < 0) return next.length === before.length ? null : round(lengthOf(map));
  const k = map[i], old = before[i];
  const into = old && old.part === k.part && old.s === k.s ? Math.min(old.e, k.e) - k.s : 0;
  return round(k.at + into);
}

/**
 * Failed renders of one edit are tried again after 2, 4, then 8 s, then no more: a render that always fails
 * (a broken file, a full disk) must not start an ffmpeg on every frame forever. A new edit starts afresh.
 */
export function createBackoff({ first = 2000, retries = 3 } = {}) {
  let last = null; // { key, fails, until }
  return {
    /** Whether a render of this key must wait (or give up) because it failed before. */
    holds(key, at) {
      return last?.key === key && (last.fails > retries || at < last.until);
    },
    failed(key, at) {
      const fails = last?.key === key ? last.fails + 1 : 1;
      last = { key, fails, until: at + first * 2 ** (fails - 1) };
    },
  };
}

const round = (x) => Math.round(x * 1000) / 1000;

/**
 * One video with no cuts (two videos still need a preview: the jump between them is a seek): nothing to cross, so the player plays its proxy or source as it is. Rendering a
 * copy of the whole video on load would only burn CPU (about 43 CPU-s for a 3 min video).
 */
const wholePart = (spans, parts) =>
  parts.length === 1 && spans.length === 1 && spans[0].s === 0 && spans[0].e === round(parts[0].duration);
