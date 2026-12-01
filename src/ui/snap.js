// Snapping (attaching): where a dragged cut end lands. Pure, no DOM. Spec: design/cut-snapping.md.
// snapTargets builds a part's sorted, merged target list once per drag; snap answers each pointer move by binary
// search, so a 20-minute video (thousands of word edges, hundreds of cuts) costs a few comparisons per move.
import { FRAME } from './bit.js';
import { cutsOf } from './cuts.js';

export const SNAP_PT = 8; // reach on screen, so it feels the same at every zoom
export const HOLD_PT = 3; // a new target must be this much closer than the held one to take over (no flicker)
const EPS = 1e-9;

/** Kinds, highest rank first: it decides exact ties and which target a merged one "is". */
export const RANK = ['cut', 'end', 'word', 'pause', 'playhead'];
const rank = (k) => RANK.indexOf(k);

/**
 * A part's targets, sorted by time, any closer than a frame merged into the highest-ranked one (its time kept).
 * Each is { t, kind, side, of }: `side` 's' | 'e' (null for the playhead), `of` the word, pause or cut it belongs to.
 * `except` is the moving cut (by identity): its own edges never attract.
 */
export function snapTargets(part, { words = [], pauses = [], cuts = [], len, playhead = null, except } = {}) {
  const edges = (kind, list) => list.flatMap((x) => [{ t: x.s, kind, side: 's', of: x }, { t: x.e, kind, side: 'e', of: x }]);
  const all = [
    ...edges('cut', cutsOf(cuts, part).filter((c) => c !== except)),
    { t: 0, kind: 'end', side: 's', of: null },
    ...(len == null ? [] : [{ t: len, kind: 'end', side: 'e', of: null }]),
    ...edges('word', words),
    ...edges('pause', pauses),
    ...(playhead == null ? [] : [{ t: playhead, kind: 'playhead', side: null, of: null }]),
  ];
  return merge(all.sort((a, b) => a.t - b.t || rank(a.kind) - rank(b.kind)));
}

/** One target per run that starts less than a frame before its last member; the run's best rank wins. */
function merge(sorted) {
  const out = [];
  let first = null;
  for (const x of sorted) {
    if (first && x.t - first.t < FRAME - EPS) {
      if (rank(x.kind) < rank(out.at(-1).kind)) out[out.length - 1] = x;
    } else {
      first = x;
      out.push(x);
    }
  }
  return out;
}

/**
 * Where an end dragged to time `t` lands: { t, target }, target null when unattached. `targets` from snapTargets,
 * `pps` the zoom. `free` (⌥ held) follows the pointer exactly. `held` is the last call's target (the caller keeps it):
 * it stays attached while within reach unless another target is HOLD_PT closer. Clamp `t` to the part first.
 */
export function snap(t, targets, pps, { free = false, held = null } = {}) {
  if (free) return { t, target: null };
  const reach = SNAP_PT / pps;
  const best = nearest(t, targets, reach);
  const keep = held && Math.abs(held.t - t) <= reach + EPS &&
    (!best || Math.abs(best.t - t) > Math.abs(held.t - t) - HOLD_PT / pps + EPS);
  const target = keep ? held : best;
  return target ? { t: target.t, target } : { t, target: null };
}

/** The target nearest t within reach (equally near: the higher rank), or null. Targets sorted by t. */
function nearest(t, targets, reach) {
  const i = firstAtOrAfter(t, targets);
  const candidates = [targets[i - 1], targets[i]].filter((x) => x && Math.abs(x.t - t) <= reach + EPS);
  return candidates.reduce((a, b) => (closer(b, a, t) ? b : a), null);
}

const closer = (b, a, t) => {
  if (!a) return true;
  const d = Math.abs(b.t - t) - Math.abs(a.t - t);
  return d < -EPS || (Math.abs(d) <= EPS && rank(b.kind) < rank(a.kind));
};

function firstAtOrAfter(t, targets) {
  let lo = 0, hi = targets.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (targets[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
