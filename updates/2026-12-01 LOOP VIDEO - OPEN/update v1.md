# Loop video, v1

Feature: f-presentation-loop-video-3 ("Presentation: Loop video"). Part 1 of 4 of the product presentation content
(one-liner, HTML prototype and core features come later as their own goals).
Lead: Steve (story, bar, final review). Build and render: Shutter.
Storyboard: `marketing/loop-video/storyboard.md`. Decisions and lessons: `wiki.md` (this folder).

## Goal
A looping product demo of Magic Cut, **30 s at most**, that a creator watches once on mute and gets:
**"I talk, mistakes and all. Magic Cut keeps the best take. I post it tonight."**
It looks like an Apple keynote demo: one idea per shot, a staged replica of the real app, real editorial cuts in the
video itself, and a loop with no seam. It is delivered as one URL that plays it at once.

Done = every phase's check passes, the URL plays the loop muted on desktop Safari, Chrome and an iPhone, and Steve has
watched it through three loops and signs it.

## The story in one line
**Record messy. Post clean.** (Working headline. The one-liner goal comes later; if it lands on different words, the
end super changes to match it, nothing else does.)

The astonishing moment: a transcript full of "um", "sorry" and a second attempt at the same sentence; one press of
✦ Magic Cut; coral strikes run down the text and the timeline at once and the length drops from the raw time to the
clean time. Everything else in the film leads to that moment or proves it.

## What we left out, and why
| Left out | Why |
|---|---|
| Audio swap | It is about sound. The loop plays muted on the web; a sound feature we can't hear is a feature we can't show |
| Notes, snapping, rules, transcript fixing | Real and good, but they are tools for the second evening. One message per 30 s |
| Local transcription as its own shot | It is a trust detail, not a moment. It belongs to the core-features goal |
| Drop / open / transcribing | Waiting is not a story. We start with the recording already open |
| Any claim of speed ("in seconds") | A real Magic run takes from about 10 s to a few minutes. We show the result, we never print a time |
| Music | Licensing, and it fights the speaker. Voice and quiet UI sounds only, for anyone who unmutes |

## Phases

1. **Story and storyboard** (Steve). The vision, the cut list, the shot-by-shot board with timings, the script the
   speaker records, the look, the loop rule, the deliverables. `marketing/loop-video/storyboard.md`.
   *Ends with a check:* the shot times add up to ≤ 30.0 s; every shot shows a feature that ships today
   (`design/` spec named per shot); every on-screen word is listed; the first and last frames are specified so the
   loop can be judged before anything is rendered. **Done 2026-12-01.**

2. **The footage** (Shutter; a research spike first). Get the raw talking-head recording from the storyboard's script
   (§ Footage: who, how, ranked options), then run it through the **real** Magic Cut. The clean version in the film is
   the app's real cut, and every number and struck word the replica shows comes from that run.
   *Ends with a check:* the raw file and the real run's cut list are saved under `marketing/loop-video/footage/`
   (large media git-ignored, the cut list committed); the clean edit plays end to end with no click or bad join; the
   raw → clean lengths are written in `wiki.md`; the speaker's last clean frame and first raw frame match in framing,
   light and grade (open both side by side).

3. **The staged app** (Shutter). An HTML replica of the editor, built only from `design/visual-system.md` tokens and
   the real app's markup and CSS where it can be reused, fed by the real transcript and cut list. Every animation is
   driven by one clock `t`, so any frame can be rendered on demand and is the same every time.
   *Ends with tests:* rendering the same `t` twice gives the same pixels (hash), for one `t` in every shot; the fonts
   are loaded before the first frame is captured (no fallback font in any frame); a side-by-side of the replica and a
   screenshot of the installed app at the same state shows no difference a user would spot (colours, sizes,
   strikes, coral hatch, review bar).

4. **The render** (Shutter). Capture the replica frame by frame (no screen recording: no dropped frames), composite
   it with the footage, master at 3840 × 2160, 60 fps, then encode the web files (§ Deliverables).
   *Ends with a check:* duration ≤ 30.0 s (read from the file, not the timeline); played as a loop three times there
   is no hitch, flash, black frame or caption jump at the seam; muted, a first-time viewer can say what the app did
   (ask one agent who hasn't read the storyboard); the web file meets its size budget.

5. **The URL** (Shutter, Steve reviews). One page that is only the video: autoplay, muted, loop, inline, poster =
   frame 0, on the project's Cloudflare under erdman.xyz (the goal asks for a URL, so publishing it is in scope).
   *Ends with a check:* the URL opens and plays within 2 s on a normal connection; plays muted inline on iPhone
   Safari; no console errors; Steve watches three loops on a laptop and a phone and signs it, or sends it back with
   notes.

## Status
- [x] Phase 1: storyboard written (`marketing/loop-video/storyboard.md`), roadmap and wiki in this folder.
- [x] Phase 2: footage. The user recorded `marketing/loop-video/footage/raw.mov` (43.6 s, git-ignored). The app's own
  Parakeet model and the real Magic (`npm run real-videos`, 3 runs, same 6 cuts each) gave
  `marketing/loop-video/render/data/` (words, cut list, report). Raw 00:43 → clean 00:25 in the app (15.3 s from the
  first kept word).
- [x] Phase 3: staged app. Not a replica: the real app (`src/`) runs in Chromium with a stand-in Tauri bridge fed the
  real data (`render/seed.mjs`), so colours, strikes, hatch and review bar are the real ones. Driven per frame by
  `render/frames.mjs` on one clock (`render/film.mjs`).
- [x] Phase 4: render. `render/encode.mjs` → `render/work/out/` (1080p60 MP4 + WebM, poster, lossless-ish master).
  Run steps and every departure from the storyboard: `render/README.md`.
- [x] Phase 5: URL. **https://magiccut-demo.erdman.xyz/** (also https://magiccut-demo.pages.dev/), Cloudflare Pages
  project `magiccut-demo`, serving `marketing/loop-video/web` (`index.html`: video only, autoplay muted loop
  playsinline, poster, sound toggle bottom-right). Checked in Chromium and WebKit at desktop, phone and ultrawide
  sizes: plays muted at once, no page errors, the sound toggle works (`render/pageshot.mjs`). Domain and live-check
  scripts: `marketing/loop-video/web-deploy/`. (`magiccut.erdman.xyz` was already taken by another route, so we left it alone.)
- [ ] v2 polish: Steve's review of v1 (`marketing/loop-video/review-v1.md`) has 3 fixes (shot 5 super and pointer,
  shot 7 popover seam and "…" placeholders, shot 4 super on the face). Shutter re-renders, commits the web files and
  redeploys `magiccut-demo` with the same file names.

## Next
Superseded by `update v2.md` (2026-12-03): new story beats, pacing and final footage. The v1 polish fixes for shots
5 and 7 no longer apply (those shots are cut).
