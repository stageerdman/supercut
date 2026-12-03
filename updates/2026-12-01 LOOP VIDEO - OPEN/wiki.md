# Loop video — wiki

Decisions and the reasons behind them. Durable, not status.

- **Design for mute.** Web loops autoplay muted. A feature that needs sound (audio swap) can't be the story; the
  struck transcript and captions have to carry it.
- **One moment.** The film is built around one moment: the strikes and the timeline blocks landing together and the
  length dropping. Every other shot leads to it or proves it.
- **The loop seam is a jump cut.** Ending on the clean take and looping into the raw take in the same framing reads
  as one more edit, the product's own language. A black frame or an end card at the seam would read as a restart.
- **Real run, staged screen.** The UI is a replica (so every frame renders the same way and nothing glitches), but
  every struck word, count and length comes from a real Magic Cut run on the footage shown. The replica stages the
  app; it doesn't invent results.
- **No speed claims.** Magic takes ~10 s to a few minutes on a real clip (`updates/2026-12-01 REAL VIDEO TEST`). We
  show the result and never print a time.
- **Private recordings are off-limits** as footage: the Meetings folder holds real calls.
- **Punch, not speed (v2).** v1's 1.0–1.6 s shots read as a blur. A beat with text or an action needs ≥ 1.5 s, a
  camera move ≥ 0.8 s, and every beat ends on a ≥ 0.8 s hold. Make lists fast (the cuts landing) and results slow
  (the clean transcript, the clean video).
- **Glide inside the app, cut on footage (v2).** A hard cut to a 2.5× close-up makes viewers hunt for where they
  are. One app take with eased camera glides keeps the eye in place.
- **One thing at a time (v2).** v1 showed strikes and timeline together; v2 shows the timeline cutting, then the
  words vanishing, each in its own zoom.
- **Film-only effects must look like camera, not app (v2).** The pause button over the footage and the struck words
  folding away are the film's, not app features. They show what really happens (we stopped the take; the export drops
  those words) and are named as such in the storyboard.
- **The film shows the cuts that make the clean footage.** v2 uses the user's own final cut. If it holds cuts the
  real Magic run didn't make, the timeline and transcript show the final footage's cuts and the difference is written
  here.
- **What the user's cut really is (v2, Shutter, 2026-12-03).** `raw – cut.mp4` was aligned to `raw.mov` by its
  audio (`render/align.mjs`, match 0.96–0.998 on every span; data in `render/data/clean-cut.json` and
  `clean-words.json`). It keeps 7 spans of raw.mov: 22.50–26.50, 27.10–27.90, 28.24–29.00, 31.84–32.54,
  35.80–37.87, 38.10–39.07, 40.77–41.64 (10.18 s audio; the joins sit on whole frames: clean 4.00, 4.80, 5.57,
  6.27, 8.33, 9.30 s). So the cuts are: the sound test and the false start (0–22.50), three short pauses
  (26.50–27.10, 27.90–28.24, 37.87–38.10), the long pause after "evening" (29.00–31.84), **"no, okay um the trick
  is" (32.54–35.80)**, "um" and its pause (39.07–40.77), and the 1.9 s tail. The app's model hears it as: *"So
  today I wanna show you how I edit a whole video in one evening. The trick is I don't edit, I just talk, and then
  I I let it cut."* (the doubled "I" is really said; the user kept it).
- **How that differs from Magic (v2).** Two fresh Magic runs on raw.mov (current engine, 2026-12-03) give the same 6
  cuts as v1: they cut the test line, the false start, the long pause, "um the", a pause, and "um". Magic **keeps
  "The trick is no, okay"** and the short pauses; the user cut the whole false start of that line and kept the first
  "The trick is". Notably Claude's own answer asked to cut words 1–6 of that line ("The trick is no, okay um"), but
  the run's cut only covers "um the": the engine appears to shrink that word cut (worth a look by the app's owners).
  **Decision:** the film's timeline and transcript show the cuts that make the user's file, not the Magic run's,
  as this wiki already says. The film never says the cut list came from one run.
- **Where the rendered v2 differs from the board (Shutter, 2026-12-03).** (1) The user's cut has 9 cuts; the first
  two touch, so the app draws 8 blocks, and they land one every 186 ms (board: six at 260 ms) in the same
  9.70–11.00 s window. (2) Given those cuts, the app strikes three words the user's file keeps ("evening.", "The",
  the second "I"): short pause cuts overlap Parakeet's stamps for them. The film shows those three plain and folds
  away only the words the file really drops, so the transcript left on screen is what he says in beat 8. (3) The
  timeline is framed at 1.45× (at ~2× the 8 blocks don't fit), the transcript at 2.6× (readable on a phone).
- **Headroom is not budget.** The board runs 28 s of a 30 s limit; the 2 s are there for timing fixes, not for a
  fourth point.
