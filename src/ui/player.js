// PlayerView: plays the parts back to back (part 1 runs into part 2), skipping the cuts.
// No controls on the video itself; the transport row is the only one.
// Skipping is checked every frame (requestVideoFrameCallback; timeupdate's 4×/s would run into a cut).
// Seamless cuts: a hidden <video> (the twin) plays along silently, in step on the far side of the next cut; at the
// cut the two swap (shown and heard ↔ hidden and silent), so nothing seeks or starts at the cut; then the old one,
// hidden, seeks on for the cut after (a kept stretch of FIX_BEFORE is time enough). One twin, not two: measured, a
// second playing twin starves WebKit's decoders. Why it is done this way, and what stalls WebKit's picture:
// twin-sync.js. Even one twin can't hide a seek after a kept stretch under ~0.85 s, so when a rendered preview of the
// edit is ready (on.preview) playing plays that instead: one file, the kept spans back to back, no seek at any cut
// (preview-play.js). The twin stays for playing before the preview is ready. Every cut you see skips, the one the
// playhead rests in too (cutting leaves it there): playing starts past it.
// Spec: design/timeline.md § Playback.
import { clock } from './dom.js';
import { skipTarget, cutHere, editedTime, editedLength } from './playback.js';
import { createPlayClock } from './play-clock.js';
import { createPreviewPlay } from './preview-play.js';
import { createJumps } from './jumps.js';
import { playOf } from './media.js';
import { createFirstFrame } from './first-frame.js';
import { twinStep, drift, parked, seekLoss, QUIET, TOLERANCE, SEEK_LAG, SETTLE } from './twin-sync.js';

const EPS = 1e-6;
export const LEAD = 3; // s: how far ahead of a cut (or a part's end) the twin gets ready (room for two seeks)
const FRAME_AHEAD = 0.05; // s: the playhead may lead the frame on screen by this (a frame and a bit), no more
const FRESH = 0.15; // s: a playing video's last shown frame is this close to its clock, or its picture is stuck
const STANDBY =['absolute', 'opacity-0', 'pointer-events-none'];

/**
 * @param {HTMLVideoElement} first  the visible video; the hidden twin is made next to it
 * @param {{parts: () => Array<{id:number,path:string,name:string,duration:number}>, cuts: () => Array,
 *          onTime: (i:number, t:number)=>void, onFrame?: (i:number, t:number)=>void, onPart: (i:number)=>void, onError: (name:string)=>void,
 *          preview?: () => ({key:string, file:string, map:Array}|null)}} on  the preview of the edit as it is now (preview.js)
 */
export function createPlayer(first, on) {
  const { convertFileSrc } = window.__TAURI__.core;
  let video = first; // the one you see and hear
  let twin = first.cloneNode ? first.cloneNode(false) : null; // hidden, waits on the far side of the next cut
  const elements = twin ? [first, twin] : [first];
  let cue = null; // what the twin is for: { path, t } the far side of the cut, `at` where the seen one leaves it
  let sought = null; // { aimed, since }: the twin's last seek, to learn seekLag from once it runs steady
  let seekLag = SEEK_LAG; // s the twin falls behind where a seek while playing sends it (learned at each seek)
  let swapTimer = 0; // a swap due within this frame
  let current = 0;
  let hair = null; // the cut a swap landed a hair short of the end of (≤ TOLERANCE): that hair plays, a seek would hitch
  let selfSeek = false; // our own jump over a cut, not the user's seek

  if (twin) {
    twin.removeAttribute('id');
    standby(twin);
    first.after(twin);
  }
  const preview = on.preview && first.cloneNode ? previewOver(twin ?? first) : null;
  const firstFrame = createFirstFrame({ log: (m) => globalThis.uiLog?.(m) });

  function previewOver(prev) {
    const pv = first.cloneNode(false);
    pv.removeAttribute('id');
    standby(pv);
    prev.after(pv);
    pv.addEventListener('play', () => { paintPlay(true); startGlide(); });
    pv.addEventListener('timeupdate', previewTimeUpdate);
    // At its end 'pause' comes first, then 'ended'. The end of a window preview is not the end of the edit.
    const stopped = () => {
      if (preview.shown) pv.ended && preview.shown.whole === false ? pastWindow() : leave(false);
      else if (video.paused) paintPlay(false);
    };
    pv.addEventListener('pause', stopped);
    pv.addEventListener('ended', () => { if (pv.ended) stopped(); }); // not once it plays on (pastWindow)
    return createPreviewPlay(pv, { convertFileSrc, onFail: () => leave(true) });
  }

  /** Dress `n` as a hidden twin (inaudible, out of the tab order and the accessibility tree). */
  function standby(n) {
    n.classList.add(...STANDBY);
    n.volume = QUIET;
    n.tabIndex = -1;
    n.setAttribute('aria-hidden', 'true');
  }

  /** The twin's cue is void (you seeked or edited): no swap is due, it gets in step again for the next cut. */
  function idle() {
    clearTimeout(swapTimer);
    swapTimer = 0;
    cue = null;
    sought = null;
  }

  const part = () => on.parts()[current];
  const len = () => video.duration || part()?.duration || 0;

  /** Point `n` at part `p`'s file; true if that is a new load. */
  function load(n, p) {
    const file = playOf(p);
    if (n.dataset.path === file) return false;
    n.src = convertFileSrc(file);
    n.dataset.path = file;
    return true;
  }

  function show(i, at = 0, play = false) {
    const p = on.parts()[i];
    if (!p) return;
    firstFrame.cancel();
    current = i;
    shownAt = { i, t: at }; // playing, the line goes there now, not a frame later
    const fresh = load(video, p);
    const go = () => {
      video.currentTime = at;
      if (play) video.play();
      else if (fresh) firstFrame.arm(video, at); // a fresh paused load may stay black (first-frame.js)
    };
    video.readyState >= 1 ? go() : video.addEventListener('loadedmetadata', go, { once: true });
    on.onPart(i);
  }

  /** The timeline as playing walks it from here (built per call: parts and cuts change). */
  const jumps = () => createJumps({
    parts: on.parts(),
    cuts: on.cuts(),
    lenOf: (i) => (i === current ? len() : on.parts()[i]?.duration || 0),
  });
  const nextKept = () => jumps().nextKept(current);
  /** Where playing lands after the cut at time `from` in part `i` (and any cut touching it): { i, t }, or null (stop). */
  const landing = (from, i = current) => jumps().landing(i, from);

  /** Where playing from part `i` at `t` really starts: there, or past the cut it is in (every cut skips). null: all cut. */
  function startAt(i, t) {
    const p = on.parts()[i];
    if (!p || !cutHere(on.cuts(), p.id, t)) return { i, t };
    return landing(t, i);
  }

  const pathAt = (dest) => playOf(on.parts()[dest.i]);
  const holds = (dest) => !!cue && cue.path === pathAt(dest) && Math.abs(cue.t - dest.t) < EPS;

  /** Every frame before a cut: get the twin in step on the far side of the next jump (twinStep says how). */
  function prepare(t) {
    if (!twin) return;
    const { at, dest } = jumps().next(current, t);
    if (!dest || !pathAt(dest) || at - t > LEAD) return primeTwin();
    if (!holds(dest)) {
      cue = { path: pathAt(dest), t: dest.t };
      sought = null;
      load(twin, on.parts()[dest.i]);
    }
    cue.at = at;
    const settling = sought && performance.now() - sought.since < SETTLE * 1000;
    const busy = twin.seeking || twin.readyState < 2 || settling;
    if (sought && !busy && !twin.paused) { // settled: aim better next time (a start teaches nothing)
      if (sought.aimed !== null) seekLag = seekLoss(sought.aimed, (performance.now() - sought.since) / 1000, twin.playbackRate, twin.currentTime);
      sought = null;
    }
    const step = twinStep({ at, to: cue.t, t }, { paused: twin.paused, busy, time: twin.currentTime }, seekLag);
    if (step.do === 'park') { twin.pause(); twin.currentTime = step.time; }
    else if (step.do === 'seek') { twin.currentTime = step.time; sought = { aimed: step.time, since: performance.now() }; }
    else if (step.do === 'play') { startTwin(); sought = { aimed: null, since: performance.now() }; }
  }

  // Where you will most likely play from next (the next review stop's start): with no cut near, the twin waits there,
  // paused, its frame decoded. Going there is then a swap, not a far seek on the source (keyframes may be 20 s apart:
  // measured 0.4-1.25 s of still picture under a preview render).
  let ahead = null; // { i, t }
  function primeTwin() {
    if (!twin || !ahead || (cue && !cue.primed)) return;
    const p = on.parts()[ahead.i];
    if (!p) return;
    if (!cue) {
      if (!twin.paused) twin.pause();
      cue = { path: playOf(p), t: ahead.t, at: Infinity, primed: true };
      load(twin, p);
    }
    if (twin.readyState >= 1 && !twin.seeking && Math.abs(twin.currentTime - cue.t) > EPS) twin.currentTime = cue.t;
  }
  /** The twin waits, paused and decoded, right at `dest` (primed there). */
  const primedAt = (dest) => !!cue?.primed && holds(dest) && twin.paused && !twin.seeking && twin.readyState >= 2
    && Math.abs(twin.currentTime - dest.t) < 0.01;

  /** Can the twin take over at `dest` now: in step on the far side, or parked there (then this starts it)? */
  function twinTakes(dest) {
    if (!twin || twin.seeking || !holds(dest)) return false;
    // Started now, its clock moves about when the cut comes (its start lag ≈ the under-a-frame wait).
    if (parked(cue.t, { paused: twin.paused, time: twin.currentTime })) {
      startTwin();
      return true;
    }
    // In step by its clock, and its picture with it: a twin whose decoder froze runs its clock on over a still frame
    // (seen in WebKit: clock 126.9, frame 126.47, inside the cut, for 3 s); swapped in, that frame is what you'd see.
    return !twin.paused && moving(twin) && Math.abs(drift(cue.at, cue.t, video.currentTime, twin.currentTime)) <= TOLERANCE;
  }
  const moving = (n) => { const f = frameOf.get(n); return f === undefined || Math.abs(n.currentTime - f) <= FRESH; };

  function startTwin() {
    twin.playbackRate = video.playbackRate; // set now: changing it while playing stalls the picture
    twin.play()?.catch?.(idle); // it won't play: the next cut seeks instead
  }

  /** Go to `dest` while playing: swap to the twin if it can take over, else seek. */
  function jump(dest) {
    if (swapTimer) return;
    if (twinTakes(dest)) return swapOnTime(dest);
    idle();
    if (dest.i === current) { selfSeek = true; video.currentTime = dest.t; }
    else show(dest.i, dest.t, true);
  }

  /** The cut is under a frame away: swap right when it comes, not a frame early. */
  function swapOnTime(dest) {
    const ms = ((cue.at - video.currentTime) / (video.playbackRate || 1)) * 1000;
    if (ms < 4) return swap(dest);
    swapTimer = setTimeout(() => {
      swapTimer = 0;
      // Still playing up to that cut? (A seek of yours meanwhile voids the cue; a pause, the swap.)
      if (!video.paused && holds(dest) && Math.abs(cue.at - video.currentTime) <= TOLERANCE) swap(dest);
    }, ms);
  }

  function swap(dest) {
    const old = video;
    const muted = old.muted, volume = old.volume, focused = document.activeElement === old;
    video = twin;
    twin = old;
    cue = null;
    sought = null;
    const moved = dest.i !== current;
    current = dest.i;
    video.classList.remove(...STANDBY);
    Object.assign(video, { muted, volume });
    video.tabIndex = old.tabIndex;
    video.removeAttribute('aria-hidden');
    video.setAttribute('aria-label', old.getAttribute('aria-label') ?? 'Video player');
    video.id = old.id;
    old.removeAttribute('id');
    standby(old); // it plays on, hidden and inaudible, as the twin for the next cut
    if (focused) video.focus?.();
    // A twin a hair short of the far side plays that hair, not seeks over it (the seek is the hitch).
    const c = cutHere(on.cuts(), part().id, video.currentTime);
    hair = c && c.e - video.currentTime <= TOLERANCE ? c : null;
    // The glide clock runs on: the twin's clock reads a little behind and settles, and the line must not follow it back.
    shownAt = { i: current, t: video.currentTime }; // the twin's frame is on screen now: the line is there at once
    if (moved) on.onPart(current);
    on.onTime(current, video.currentTime);
  }

  /** Every frame while playing: jump over the cut ahead (and any cut touching it); get the twin ready. */
  function tick() {
    if (video.paused || firstFrame.active(video) || !part()) return;
    const id = part().id, cuts = on.cuts(), t = video.currentTime;
    if (hair && !(hair.s <= t && t < hair.e)) hair = null;
    if (hair || !skipTarget(id, t, cuts, len())) return prepare(t);
    const dest = landing(t);
    dest ? jump(dest) : video.pause();
  }

  // Each video's last shown frame (its mediaTime), kept for both, always: the one you see is the one the playhead
  // follows, and after a swap that is the twin, whose frame must be known too (it may have frozen while hidden).
  // One frame-callback chain per video, for good; the shown one's also runs tick (a paused video presents no frames,
  // so this costs nothing while still).
  const frameOf = new Map();
  const frames = (n) => typeof n.requestVideoFrameCallback === 'function';
  for (const n of preview ? [...elements, preview.element] : elements) {
    if (!frames(n)) continue;
    const cb = (_, m) => {
      if (m && typeof m.mediaTime === 'number') frameOf.set(n, m.mediaTime);
      n.requestVideoFrameCallback(cb);
      firstFrame.framed(n);
      if (n === video && !video.paused) tick();
    };
    n.requestVideoFrameCallback(cb);
  }
  // Without frame callbacks: one rAF loop at a time (each play starts a new one, the old one lapses).
  let run = 0;
  const loop = (r = ++run) => {
    if (r !== run || video.paused) return;
    tick();
    if (!frames(video)) requestAnimationFrame(() => loop(r));
  };

  // The playhead follows the frame on screen. After a seek lands WebKit's clock runs on while the decoder still
  // catches up from a far keyframe (long in screen recordings): the picture holds, currentTime doesn't, so the
  // playhead holds too. While your seek is under way it shows where it goes (you clicked there); while our jump over a
  // cut is, the frame before the cut (the line goes over the cut when the picture does).
  const pictureTime = () => {
    const t = video.currentTime, f = frameOf.get(video);
    if (f === undefined || (video.seeking && !selfSeek)) return t;
    return Math.min(t, f + FRAME_AHEAD);
  };
  // The preview's too: under load its picture can stand still for seconds while its clock runs on. Until its first
  // frame at the start spot (it is hidden till then) the line stays at that spot (the clock, not an older frame).
  const previewPicture = () => {
    const pv = preview.element, t = pv.currentTime, f = frameOf.get(pv);
    if (f === undefined || pv.seeking || pv.classList?.contains('opacity-0')) return t;
    const a = Math.min(t, f + FRAME_AHEAD);
    if (a <= f) return a;
    // Its lead must not cross a join: a frame's lead there is the whole cut on the line, ahead of the picture.
    const p = preview.where(f), q = preview.where(a);
    return p.part === q.part && Math.abs(q.t - p.t - (a - f)) < 1e-3 ? a : f;
  };

  // The playhead moves every display frame while playing, on a smooth clock (not on timeupdate's 4×/s steps).
  const glideClock = createPlayClock();
  let frameReq = 0;
  function glide() {
    frameReq = 0;
    if (!playing()) return;
    if (preview?.shown) previewAt(glideClock.read(previewPicture(), performance.now(), { rate: preview.element.playbackRate, key: 'preview' }));
    else shownAt = { i: current, t: glideClock.read(pictureTime(), performance.now(), { rate: video.playbackRate, key: current }) };
    on.onFrame?.(shownAt.i, shownAt.t);
    frameReq = requestAnimationFrame(glide);
  }
  let shownAt = { i: 0, t: 0 }; // where the playhead is shown while playing

  /** The preview is at edit time T: the part and time it plays (the part changes as it crosses into the next). */
  function previewAt(T) {
    const at = preview.where(T);
    const i = on.parts().findIndex((p) => p.id === at.part);
    if (i >= 0 && i !== current) {
      current = i;
      on.onPart(i);
    }
    shownAt = { i: current, t: at.t };
  }

  function previewTimeUpdate() {
    if (!preview.shown) return;
    // You edited: the source plays on until the new one is made. The same edit made whole plays on in this one.
    if (on.preview()?.key !== preview.shown.key) return leave(true);
    on.onTime(shownAt.i, shownAt.t); // the glide's (forward-only) spot, not the coarser raw one
  }

  // A video woken for its first frame plays, but you didn't play it.
  const playing = () => (preview?.shown ? !preview.element.paused : !video.paused && !firstFrame.active(video));

  /** Play from here, or from past the cut the playhead rests in (cutting leaves it there): the preview when it has
   * that spot, else the source with its twin. All cut from here on: nothing plays. */
  function play() {
    if (playing()) return;
    firstFrame.cancel();
    if (!part()) return video.play();
    const t = video.currentTime, dest = startAt(current, t);
    if (!dest) return;
    if (viaPreview(dest)) return;
    return dest.i === current && dest.t === t ? video.play() : show(dest.i, dest.t, true);
  }

  /** Play `dest` in the preview if it is ready and has that spot (true), from the source not playing on. */
  function viaPreview(dest) {
    const p = on.preview?.(), id = on.parts()[dest.i]?.id;
    const T = preview && p && id !== undefined ? preview.editTime(p, id, dest.t) : null;
    if (T === null) return false;
    idle();
    if (twin && !twin.paused) twin.pause();
    if (!video.paused) video.pause();
    // Until the preview's first frame the source's is seen: from inside a cut, show the far side, not the cut.
    if (dest.i !== current || Math.abs(dest.t - video.currentTime) > EPS) show(dest.i, dest.t);
    shownAt = { i: dest.i, t: dest.t };
    preview.start(p, T, video);
    return true;
  }

  /** A window preview (only the stretch near the last cut) played to its end: on in the whole preview if it is ready
   * now, else in the source. */
  function pastWindow() {
    const p = on.preview?.(), at = preview.where();
    const i = on.parts().findIndex((q) => q.id === at.part);
    const dest = p?.whole && i >= 0 ? startAt(i, at.t) : null;
    if (dest && viaPreview(dest)) return;
    leave(true);
  }

  /** Back from the preview to the source at the same spot; `play` keeps playing there. */
  function leave(play) {
    const at = preview.where();
    preview.stop(video);
    show(Math.max(0, on.parts().findIndex((p) => p.id === at.part)), at.t, play);
  }

  function pause() {
    firstFrame.cancel();
    if (preview?.shown) leave(false);
    else video.pause();
  }
  const startGlide = () => { glideClock.reset(); if (!frameReq && globalThis.requestAnimationFrame) frameReq = requestAnimationFrame(glide); };

  // All videos get the listeners; only the visible one's events count (twinF: what a hidden one's mean).
  const listen = (k, f, twinF) => {
    for (const n of elements) n.addEventListener(k, () => (n === video ? f() : twinF?.(n)));
  };
  const durationOf = (n) => {
    const p = on.parts().find((q) => playOf(q) === n.dataset.path);
    if (p && n.duration) p.duration = n.duration;
  };
  listen('loadedmetadata', () => {
    durationOf(video);
    on.onTime(current, video.currentTime);
    on.onPart(current);
  }, durationOf);
  listen('timeupdate', () => on.onTime(current, time()));
  listen('seeked', () => {
    // The frame on screen is now the one it landed on, until the next is shown: WebKit's clock runs on from here
    // before the decoder has another frame, and that first one may be a second away on a far-keyframe file.
    frameOf.set(video, video.currentTime);
    if (!selfSeek) {
      hair = null;
      glideClock.reset(); // your seek: the line goes straight there (a skipped cut is a jump forward it takes anyway)
    }
    selfSeek = false;
    idle(); // the twin's cue was timed to where you were
    on.onTime(current, video.currentTime);
  }, (n) => frameOf.set(n, n.currentTime)); // a hidden one's too: a twin swapped in shows the frame it landed on
  listen('play', () => { if (!firstFrame.active(video)) { paintPlay(true); loop(++run); startGlide(); } });
  listen('pause', () => {
    if (firstFrame.active(video)) return;
    if (twin && !twin.paused) twin.pause(); // it only plays along while you do
    paintPlay(false);
  });
  listen('ended', () => { const d = nextKept(); d ? jump(d) : video.pause(); });
  listen('error', () => {
    const p = part();
    if (p && video.getAttribute('src')) on.onError(p.name);
  });

  function paintPlay(playing) {
    const btn = document.getElementById('play');
    if (!btn) return;
    btn.textContent = playing ? '❚❚' : '▶';
    btn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  /** Go to part `i` at `at`; `play` plays from there (in the preview if it is playing and has that spot). */
  function seek(i, at = 0, play = false) {
    yours();
    const dest = play ? startAt(i, at) : { i, t: at }; // playing from inside a cut starts past it
    if (preview?.shown && dest) {
      const p = on.parts()[dest.i];
      const T = play && p ? preview.editTime(preview.shown, p.id, dest.t) : null;
      if (T !== null) return previewSeek(T);
    }
    if (preview?.shown) leave(false);
    if (!dest) return show(i, at); // all cut from there: go there, paused
    // Played from there (a review window starts so): in the preview when it has the spot. Its keyframes are a second
    // apart; the source's may be 20 s, and a far seek on it while playing stalls the picture under load (0.4-2 s).
    if (play && viaPreview(dest)) return;
    if (play && primedAt(dest)) { // the twin waits there: swap to it, no seek
      video.pause();
      startTwin();
      return swap(dest);
    }
    show(dest.i, dest.t, play);
  }

  function previewSeek(T) {
    preview.seek(T);
    glideClock.reset(); // your seek: the line goes straight there, back too
  }

  /** A seek of yours, made now: the line goes straight there, back too. Taken here, not at 'seeked': a seek of
   * ours still landing (a jump over a cut) would claim that one 'seeked' and hold the line ahead of the picture. */
  function yours() {
    firstFrame.cancel();
    selfSeek = false;
    hair = null;
    glideClock.reset();
  }

  /** Move by `d` seconds, crossing into the neighbouring part when needed. */
  function step(d) {
    yours();
    const parts = on.parts();
    const t = video.currentTime + d;
    if (t < 0 && current > 0) return show(current - 1, Math.max(0, (parts[current - 1].duration || 0) + t));
    if (t > (video.duration || 0) && current + 1 < parts.length) return show(current + 1, t - video.duration);
    video.currentTime = Math.max(0, Math.min(t, video.duration || 0));
    shownAt = { i: current, t: video.currentTime };
  }

  const empty = (n) => {
    firstFrame.cancel();
    n.pause();
    n.removeAttribute('src');
    delete n.dataset.path;
    n.load();
  };

  /** The part list changed under the preview: back to the source, found by part (indexes moved). */
  const leftPreview = () => {
    if (!preview?.shown || !on.parts().length) return false;
    leave(false);
    return true;
  };
  // While playing, everything that shows the playhead (line, rail, clock, transcript) reads the frame on screen.
  const time = () => (preview?.shown || (playing() && shownAt.i === current) ? shownAt.t : video.currentTime || 0);

  return {
    show: seek,
    /** Likely played from next (part i at t; null: nowhere): the twin waits there while no cut needs it. */
    prime: (i, t) => {
      ahead = i === null || i === undefined ? null : { i, t };
      if (cue?.primed) idle(); // aimed elsewhere now
    },
    step: (d) => (preview?.shown ? previewSeek(preview.element.currentTime + d) : step(d)),
    tick, // for tests
    get current() { return current; },
    get time() { return time(); },
    get playing() { return playing(); },
    get element() { return video; }, // for tests
    get lag() { return seekLag; }, // the learned seek lag, for measuring
    toggle: () => (playing() ? pause() : play()),
    play,
    pause,
    /** A part was put back at index `i` (undo of a removal). */
    added(i) {
      idle();
      if (leftPreview()) return;
      if (on.parts().length === 1) show(0);
      else if (i <= current) current++;
    },
    /** The part at index `i` plays from another file now (its sound was swapped): same place, play/pause kept. */
    reload(i) {
      idle();
      if (leftPreview()) return;
      if (i === current) show(i, video.currentTime, playing());
    },
    /** The part at index `i` has its light editing copy now (`proxy`): shown at once if paused there, else at its
     * next load (never mid-play: a source change there is a seek). */
    upgraded(i) {
      if (preview?.shown || playing() || i !== current) return;
      idle();
      show(i, video.currentTime);
    },
    /** The part at index `i` was removed from the list. */
    removed(i) {
      idle();
      if (leftPreview()) return;
      const parts = on.parts();
      if (!parts.length) {
        if (preview?.shown) preview.stop(video);
        if (preview) empty(preview.element);
        empty(video);
        if (twin) empty(twin);
        current = 0;
      } else if (i === current) show(0);
      else if (i < current) current--;
    },
    /** Readout in edited time (cuts out, parts back to back): "01:12" / "23:40"; `original` is the uncut length. */
    times() {
      const parts = on.parts(), cuts = on.cuts();
      return {
        at: clock(editedTime(parts, cuts, current, time())),
        total: clock(editedLength(parts, cuts)),
        original: clock(parts.reduce((s, p) => s + (p.duration || 0), 0)),
      };
    },
  };
}
