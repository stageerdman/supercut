# Cut snapping (attaching)

Roadmap: `updates/2026-12-01 ALLOW ATTACHING - OPEN/update v1.md`. Extends "Dragging an edge" in `design/timeline.md`.

## The user goal
"Put this cut exactly where the word starts, or right against that other cut, without fiddling." And, once in a
while: "No, *here* — between those two frames."

Checked against the user model: edge drags are the most common hand edit (A7) and the expected path is play → hear a
join → drag that edge → Space (Editing by hand). A drag that lands on the word boundary by itself saves a zoom and a
retry on almost every edit. Free placement is the rare case, so it's a held key, never a setting.

## What's there today (and what's missing)
Edges already snap within 8 pt to word starts/ends, the playhead and the part's ends; ⌥ already frees an edge drag
(`snap`, `snapTargets` in `src/ui/timeline-geometry.js`). Missing:
1. **Other cuts' edges** and **pause edges** aren't targets.
2. **You can't see a snap.** The edge just jumps; you can't tell "attached" from "landed near".
3. **Flicker** between two close targets (a word's end and the next word's start 1 pt apart): nearest-wins flips
   every pixel.
4. **A new cut drawn by dragging a selection ignores ⌥**: its ends always snap.
5. **No step finer than a bit from the keyboard.** At fit zoom a bit can be seconds.

## Deleted / not added
| Idea | Why not |
|---|---|
| A snapping on/off toggle (button, menu, setting) | Holding ⌥ is the off switch, exactly when you need it. A toggle would be left in the wrong state. |
| Different snap strength per target type | One rule (nearest within 8 pt) is predictable. Priority only breaks exact ties. |
| Labels on the guide ("word end", "cut") | The guide line sits on the thing it attaches to; you can see what it is. |
| Snapping the playhead itself when scrubbing | Not asked; scrubbing is for finding, not placing. |
| A snapping magnet icon (CapCut habit) | That's the toggle again. |
| Snapping to waveform silence / zero crossings | Pause edges already cover "the quiet part"; sub-frame zero crossings don't survive a frame-exact cut. |

## Targets
Within the part being edited (edges never leave their part):

| Target | Why |
|---|---|
| Word starts and ends | Cut on the word boundary — the main case |
| Pause starts and ends (the strip's pauses, from audio) | Cut a silence exactly; audio pauses can differ from word gaps |
| Other cuts' starts and ends | Butt a cut against a neighbour (it joins, per "Into the next cut") or line up with one |
| The part's start and end (the video's ends) | Trim to the very start / end |
| The playhead (when it's in this part) | "Cut from here": park the playhead by listening, then drag to it |

Not targets: **the moving cut's own two edges** (snapping onto the other edge would make it vanish; onto its start
position would make a dead zone where small moves don't move).

**Ties**: targets less than 1 frame apart are one target (the guide stays put). Which one it "is" for the record:
cut edge > part end > word > pause > playhead. The time used is the higher-ranked one's.

## The rule (one function, pure)
- **Reach: 8 pt on screen**, not seconds, so it feels the same at every zoom. Zoomed out, words are dense and an
  edge always lands on some boundary (that's the point); zoomed in, it only pulls when you're close.
- **Engage**: the nearest target within 8 pt of the pointer's time wins; the edge sits exactly on it.
- **Hold (no flicker)**: while attached to target A, a different target B takes over only when it's at least 3 pt
  closer to the pointer than A is. A lets go when the pointer is more than 8 pt from it — the same distance it
  engaged at, so it never feels sticky or fights you; there's no wider "release" zone.
- **⌥ held: free.** The edge follows the pointer exactly — sub-point, at whatever precision the pointer gives (Retina:
  half points). Press or release ⌥ mid-drag and it switches on the next move, no need to wiggle (listen to
  `keydown`/`keyup` for Alt during a drag and re-run the move at the last pointer position).
- Pointer time is always clamped to the part (0 … length) first, then snapped.

`snap(t, targets, pps, { free, held })` → `{ t, target }` where `target` is `null` when unattached. The caller keeps
`held` (the last target) between moves; nothing else is stateful.

## How a snap looks
- **Guide line**: 1 pt `accent` at 70 % through the ruler, strip and track (not the notes lane), at the target's time,
  only while attached. It appears and disappears instantly (no fade: a fading line lies about where it is).
- *(Cut in the build, phase 3: the guide alone carries it; see the roadmap's status.)* ~~**The target, lit**~~: if the target is a word, that word's text on the strip goes `textPrimary` for the snap's
  duration (it's already there, so no new shape). A cut edge target: that cut's edge line goes 2 pt. Part end,
  pause, playhead: the guide alone (they're already lines or blocks).
- **Haptic** (trackpad): one `alignment` tap (`NSHapticFeedbackManager`) each time the edge *attaches to a new
  target*. Not on release, not when ⌥ frees it. This is how Keynote and Final Cut say "attached" without the eyes.
- The length chip still follows the edge; nothing else changes.
- Free (⌥): no guide, no lit target, no tap. That absence is the signal.

## Dragging an edge (changes to `design/timeline.md`)
- Targets: as above. A trim from a part's outer edge uses the same targets.
- Snapping to a neighbour cut's edge joins the two on release (existing "Into the next cut" rule; no new behaviour).
- Release while attached: the edge lands exactly on the target's time (no 1-pixel float).

## Drawing a new cut (time selection)
- The **moving end** snaps by the same rule (all the targets above; there's no moving cut to leave out), with the guide.
- The **anchor end** (where you pressed) snaps once, at press, with the same 8 pt reach — unless ⌥ is held at the
  press. It doesn't move after that.
- ⌥ frees the moving end live, like an edge. Holding ⌥ at the press also frees the anchor.
- The chip (**Cut ⌫**) and the rest are unchanged.

## Keyboard (finest grain)
- Focused edge: ← → one bit (unchanged). **⌥← / ⌥→ one frame** (1/30 s, `FRAME`), the finest step that changes a
  cut. Today ⌥←→ on a focused edge nudges a bit; the focused edge keeps the key (it already stops propagation), so the
  global ⌥←→ "next note" is unaffected elsewhere.
- Keyboard nudges never snap (they're already precise) and show no guide.
- Screen reader: on attach, the edge's `aria-valuetext` gains the target: "Start of cut, 0:42.3, at the start of
  'hello'" / "…, at the end of the cut before" / "…, at the start of the video".

## States
| State | Behaviour |
|---|---|
| Transcribing / no transcript | Targets: other cuts, part ends, playhead (pauses appear once audio is read) |
| No other cuts | Words, pauses, ends, playhead |
| Zoomed far out (many targets per pt) | Nearest wins; ties merged by the 1-frame rule; hold rule stops flicker |
| Two targets equally near | Higher rank wins (cut edge > part end > word > pause > playhead) |
| Edge dragged off the part | Clamped to the end; the part end is attached (guide shows) |
| Reduce Motion | No change (nothing animates) |
| Increase Contrast | Guide 2 pt, 100 % |
| No trackpad / haptics off | Visual only |

## Accessibility
Guide colour is `accent` over every background the timeline uses (≥ 3:1 for a non-text line). The lit word and the
thicker cut edge mean colour isn't the only signal; the haptic and `aria-valuetext` add non-visual ones. ⌥ is the
standard Mac modifier for "precise / no snapping" (Keynote, Figma, Final Cut use it or ⌘), so nobody must learn it to
get started: the default does the right thing.

## Components
- `snap.js` (pure, built): `snapTargets(part, {words, pauses, cuts, len, playhead, except})` → targets
  `{t, kind, side, of}` sorted and merged (once per drag); `snap(t, targets, pps, {free, held})` → `{t, target}` by
  binary search (cheap per pointer move on a 20-minute part).
- `edge-drag.js`: keeps `held`, exposes `target` for the view; `nudge(d)` unchanged, frame step comes from the caller.
- `snap-guide.js` (new, tiny): one guide element, `show(x)` / `hide()`; lit target via a class on the word / edge.
- `haptic` Tauri command (Rust, macOS only, no-op elsewhere): `alignment` feedback.
- `timeline.js`: wires ⌥ keydown/keyup mid-drag, passes cuts and pauses as targets, the selection's anchor/moving
  ends, the guide and the haptic on target change.
