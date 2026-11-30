// First frame: a freshly loaded, paused <video> must show its picture. The app's WebKit leaves a big source that was
// never played black while paused (seen on 1.35 GB OBS .movs, index at the end; the light copy and a played source
// show fine), though Playwright's WebKit paints it. Measured there: a paused fresh video presents its frame ~0.45 s
// after load. So, armed at a load: if no frame is presented within WAIT, the video plays muted until one frame is
// presented, then pauses back at the spot. The player tells it of each presented frame (`framed`, from its own
// frame callbacks), ignores this play (`active`) and cancels it when you act. Tested in test/first-frame.test.mjs.

export const WAIT = 1000; // ms after a load with no frame before it is woken

/**
 * @param {{ log?: (msg:string)=>void, setTimeout?: typeof setTimeout, clearTimeout?: typeof clearTimeout }} [on]
 */
export function createFirstFrame(on = {}) {
  const later = on.setTimeout ?? setTimeout, unlater = on.clearTimeout ?? clearTimeout;
  let armed = null; // { n, at, timer }
  let waking = null; // { n, at, muted }

  /** `n` was loaded and sought to `at`, paused: watch for its first frame. */
  function arm(n, at) {
    cancel();
    if (typeof n.requestVideoFrameCallback !== 'function') return; // no frame news: can't tell, leave it be
    const a = { n, at };
    a.timer = later(() => check(a), WAIT);
    armed = a;
  }

  /** `n` presented a frame. */
  function framed(n) {
    if (armed?.n === n) {
      unlater(armed.timer);
      armed = null;
    }
    if (waking?.n === n) settle(waking);
  }

  function check(a) {
    if (armed !== a) return;
    armed = null;
    const { n, at } = a;
    if (!n.paused || n.seeking || !n.getAttribute?.('src')) return;
    on.log?.(`player: no frame ${WAIT} ms after loading ${n.dataset?.path ?? '?'} (ready ${n.readyState}), waking it`);
    wake(n, at);
  }

  function wake(n, at) {
    const w = { n, at, muted: n.muted };
    waking = w;
    n.muted = true;
    n.play()?.catch?.(() => { if (waking === w) settle(w); });
  }

  /** Back to paused at the spot, sound as it was. */
  function settle(w) {
    waking = null;
    w.n.pause();
    w.n.muted = w.muted;
    w.n.currentTime = w.at;
  }

  /** You act (play, seek, another load): no waking now; one under way stops where it is. */
  function cancel() {
    if (armed) unlater(armed.timer);
    armed = null;
    if (!waking) return;
    const w = waking;
    waking = null;
    w.n.pause();
    w.n.muted = w.muted;
  }

  return {
    arm,
    framed,
    cancel,
    /** Whether `n` is playing only to show its first frame (its play/pause events aren't yours). */
    active: (n) => waking?.n === n,
  };
}
