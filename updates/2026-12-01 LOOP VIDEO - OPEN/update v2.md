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
- [ ] Phase 3: new beats.
- [ ] Phase 4: render and pacing check.
- [ ] Phase 5: ship.

## Next
Shutter starts Phase 2. `render/footprobe.mjs <file> [every s]` prints a file's streams and saves stills (dev aid).
