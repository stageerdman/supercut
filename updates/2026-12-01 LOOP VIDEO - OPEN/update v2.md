# Loop video, v2

Feature: f-presentation-loop-video-3. v1 (`update v1.md`) is live at https://magiccut-demo.erdman.xyz/.
Lead: Steve (story, bar, final review). Build and render: Shutter.
Storyboard: `marketing/loop-video/storyboard.md` (v2; v1 is in git history). Decisions: `wiki.md`.

## Goal
Same idea, told more clearly. The user loves it: a person talks, stumbles, and we stop it with Magic Cut. v2 makes
every step of that easy to follow for a viewer scrolling on a phone with the sound off:

1. **The stop is unmistakable:** the footage freezes and a big pause button lands in the middle of the frame.
2. **Magic Cut is one move, not a lesson:** one press of ✦ Magic Cut, the timeline cuts itself, then the cut words
   vanish from the transcript, with a zoom-in on each so you can see it happen.
3. **Straight to the result:** no review step, no export step. From the transcript straight to the clean video.
4. **Never a blur:** every shot is long enough to read (≥ 1.5 s for anything with text or an action, ≥ 0.8 s for a
   move). v1 had four shots of 1.0–1.6 s (wide, press, best take, export); they are gone or merged.
5. **New final footage:** the user's own cut, `marketing/loop-video/footage/raw – cut.mp4` (10.13 s, 1708×1106,
   30 fps, same framing as `raw.mov`), replaces the 15.3 s clean cut.

**25.2 s in total** (limit 30 s), loops with no seam.

Done = every phase's check passes, the live URL plays v2 muted on desktop Safari, Chrome and an iPhone, and Steve has
watched three loops and signs it.

## What changes from v1
| v1 | v2 | Why |
|---|---|---|
| Hard cut from the raw take to the paused app | Freeze + big pause button, then the frozen frame shrinks into the app's player | The stop becomes the joke's beat, and the shrink tells you "this is that same video, inside the app" |
| 9 hard cuts, 4 of them ≈ 1 s | 6 beats joined by camera glides inside one app take | A glide keeps the eye on one place; a hard cut to a 2.5× close-up makes people hunt |
| Strikes + timeline at once, in one medium shot | Timeline first (zoomed), then transcript (zoomed) | One thing to watch at a time |
| Struck words stay struck | Struck, then they fade and the line closes up | What's left is what you'll post. Readable in a glance |
| Best-take macro, review, export | Cut | Each was real but slowed the story. Review stays a promise of the site, not of the film |
| Clean cut 15.3 s (the app's run) | The user's final cut, 10.13 s | Tighter, and the line the script always meant |
| 3 supers + end super | 2 supers + end super | Fewer words |

## Phases

1. **Story, storyboard, pacing** (Steve). This file and the v2 storyboard with a time for every beat.
   *Check:* beats add up to ≤ 30.0 s; no text or action beat under 1.5 s, no move under 0.8 s; every on-screen word is
   listed; frame 0 and the last frame are specified. **Done 2026-12-03.**

2. **The footage and the truth** (Shutter). (a) Transcribe `raw – cut.mp4` with the app's own model (the
   real-videos harness, as in v1) and align it to `raw.mov` to get the kept source spans and the exact cut list that
   makes the final footage. (b) Re-run the real Magic (current engine) on `raw.mov`. If Magic's cuts match the final
   footage, the film shows that run. If they differ (v1's run kept "The trick is no, okay"), the transcript and
   timeline show the cuts that really make the final footage, and the difference is written in `wiki.md` for Steve to
   sign. (c) Pick the 16:9 framing for both files (scale to 1920 wide, crop 163 px of height, mostly from the bottom,
   so the head keeps its headroom) — the same crop for raw and clean, or the seam shows.
   *Check:* the cut list and kept spans saved in `render/data/` (committed); captions written from the real words;
   the first frame of the raw beat and the last frame of the clean file side by side match in framing, light and
   grade, mouth closed on both.

3. **The new beats** (Shutter). In `render/film.mjs` and `director.html`: the freeze and pause button, the shrink
   into the player, the press, the timeline cut, the words vanishing, the grow out. Delete the review and export
   events. One clock `t` as before.
   *Check:* `node frames.mjs --at` stills at the mid-point of every beat (storyboard §Beats) on one contact sheet;
   each shows what the board says, with nothing covering the action (super, pointer, button).

4. **Render and pacing check** (Shutter). Encode as in v1 (`encode.mjs`, `check.mjs`).
   *Check:* duration ≤ 30.0 s read from the file; three loops with no hitch, flash or black frame at the seam; MP4
   ≤ 8 MB; a first-time viewer (an agent who hasn't read the board), muted, can say "he stumbled, they pressed one
   button, it cut the mistakes, and the clean video played" and names no shot as too fast.

5. **Ship** (Shutter, Steve reviews). Re-commit `web/` files with the same names, redeploy `magiccut-demo`, re-run
   `web-deploy/check.mjs`; also refresh `magiccut-loop_1080p.mov` (`mov.mjs`) and the hero mockup screenshots
   (`heroshot.mjs`), since both show this film.
   *Check:* the live URL plays v2 within 2 s, muted inline on iPhone; Steve watches three loops on a laptop and a
   phone and signs it.

## Status
- [x] Phase 1: roadmap (this file) and storyboard v2.
- [x] Phase 2: footage and the truth. Cut list `render/data/film-cuts.json` (9 cuts, aligned by `align.mjs`); crop
  `scale=1920:-2,crop=1920:1080:0:24` for both files; seam (`render/seam.mjs`): raw 17.30 s and the clean file's last
  frame match in framing and light, mouth closed on both, so no trim needed. Captions from the clean file's words.
- [x] Phase 3: new beats. `film.mjs`, `director.html`, `frames.mjs`, `encode.mjs` rewritten for v2; review and export
  events gone. Mid-beat stills on contact sheets (`render/work/check/`, not in git): each shows its one thing, nothing
  over the action. Fixes from the stills: the transcript framing dropped to keep the toolbar ("Review cuts") out of
  shot. Every departure from the board: `render/README.md` and `wiki.md`.
- [x] Phase 4: render and pacing check. 25.13 s, 1508 frames, 60 fps, MP4 6.93 MB, WebM 4.43 MB, −16.3 LUFS, true
  peak −1.4 dBFS. Frame 0 and the last frame match at the seam (no caption, mouth closed, same crop). Pacing table
  below. **Not done:** the outside first-time viewer. Columbo agreed to look without reading the board but can't open
  files outside the main checkout, so that check goes to Steve's three-loop review.
- [x] Phase 5: ship. `web/` files replaced (same names), `magiccut-demo` redeployed; `web-deploy/check.mjs`: all 200,
  MP4 6,933,834 bytes live on https://magiccut-demo.erdman.xyz/. `render/pageshot.mjs`: plays muted at once in
  Chromium and WebKit at desktop, phone and ultrawide sizes, sound toggle works, no errors. `../magiccut-loop_1080p.mov`
  refreshed (`mov.mjs`: decodes identical to the MP4); hero mockup shots refreshed (`heroshot.mjs`). Waiting on Steve's
  sign-off after three loops on a laptop and a phone.

## Pacing, measured (Phase 4)
Measured in the shipped MP4 by `render/measure.mjs`. It compares each frame with the one 67 ms earlier and takes the
largest change in any small tile, so a block landing counts as motion. It is strict: holds read ~0.05 s short.
"Hold" = from the beat's action being done to the beat's end. It includes the super's 160 ms exit, which closes
the beat. Footage beats 1 and 8 run at the file's own cuts (beat 8 is the user's cut, played as it is).

| # | Beat | Planned | Measured | Action / move (measured) | End hold (measured) | Rule |
|---|---|---|---|---|---|---|
| 1 | The mess | 0.00–3.70 (3.70) | 0.00–3.70 (3.70) | footage, caption 0.30–5.00 | — (freezes) | ≥ 1.5 ✓ |
| 2 | Stop. | 3.70–5.20 (1.50) | 3.70–5.20 (1.50) | dim + button in 3.70–4.00 | 4.00–5.02 = 1.02, then button out | ≥ 1.5, hold ≥ 0.8 ✓ |
| 3 | Into the app | 5.20–6.00 (0.80) | 5.20–6.00 (0.80) | shrink + fade up 0.80 | — (continuous) | move ≥ 0.8 ✓ |
| 4 | One press | 6.00–9.00 (3.00) | 6.00–9.00 (3.00) | wide hold to 6.9; pointer 6.20–7.65; glide 6.90–7.50; press + glow 7.90–8.17 | 8.17–9.00 = 0.83 | ≥ 1.5, move ≥ 0.8 (glide 0.6 inside a 3.0 beat, as boarded), hold ✓ |
| 5 | It cuts the video | 9.00–12.00 (3.00) | 9.00–12.00 (3.00) | glide 9.00–9.65; 8 blocks land 9.75–11.00 | 11.00–12.00 = 1.00 | ✓ |
| 6 | The words vanish | 12.00–15.00 (3.00) | 12.00–15.00 (3.00) | glide 12.03–12.65; words fold 12.73–13.47 | 13.47–15.00 = 1.53 | ✓ |
| 7 | Out of the app | 15.00–15.80 (0.80) | 15.00–15.80 (0.80) | grow out 0.80 | — (continuous) | move ≥ 0.8 ✓ |
| 8 | Clean | 15.80–25.13 (9.33) | 15.80–25.13 (9.33) | the user's cut; captions; end super 20.80–24.30 | last caption ends 24.83 (0.3 s before the loop) | ✓ |

Changed from the board for the holds: the press moved from 8.00 to 7.90 s and its glow from 250 to 200 ms (beat 4
hold 0.75 → 0.83 s); the last cut block lands at 10.95 s, not 11.00. The camera glides are 600 ms as boarded (rule 4).
They sit inside 3.0 s beats, so the 0.8 s move rule is read as applying to the beat-long moves (beats 3 and 7).

## Next
Steve: watch three loops on a laptop and a phone at https://magiccut-demo.erdman.xyz/ and sign it.
