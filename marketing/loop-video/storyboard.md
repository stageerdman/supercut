# Magic Cut — the loop video

Storyboard v1 · Steve · 2026-12-01 · Builds and renders: Shutter.
Plan and phase checks: `updates/2026-12-01 LOOP VIDEO - OPEN/update v1.md`. Decisions: `wiki.md` in the same folder.

## The idea
**Record messy. Post clean.**

A creator talks to camera the way people really do: a false start, an "um", "sorry, let me start again". One press
of ✦ Magic Cut and the mess is struck out of the transcript and the timeline at once. The best take stays. You check
the cuts in a rhythm, export, and the clean video plays full screen. Then the loop starts again on the messy take,
and the whole thing is a joke that repeats well.

**Who it's for:** a solo creator on a MacBook who records in the evening and wants to post the same night. They know
CapCut and Descript. They're tired of scrubbing for their own mistakes.

**The one thing they remember:** *I can just talk. It keeps the best take.*

**The astonishing moment (shot 4):** coral strikes run down the transcript while coral blocks land on the timeline
in the same order, and the length counts down from the raw time to the clean time. Every other shot leads to it or
proves it.

## Three points, nothing else
1. **It cuts the mess.** (Magic Cut, `design/ai-slot.md`, `design/magic-trace.md`)
2. **It keeps your best take.** (Magic's "earlier take" cuts, `design/main-screen.md` §8)
3. **You check every cut, then post.** (Cut review v4, `design/cut-review.md`; Export, `design/export.md`)

Cut on purpose, for this film: audio swap (it needs sound, the loop is muted), notes, snapping, rules, fixing words,
opening and transcribing (waiting isn't a story), any printed speed claim (a real run takes ~10 s to a few minutes;
we show the result, never a time). They belong to the core-features goal.

## Rules for the whole film
- **Made to work on mute.** The web plays it muted. Captions and the struck transcript carry the story. Sound
  (the speaker, quiet UI ticks) is a bonus for anyone who unmutes. No music.
- **Hard cuts between shots, on the beat.** The only continuous move is shot 8, where the player grows to full
  screen. Each app shot gets a slow push-in of 2 % over its length (ease-in-out) so nothing is ever dead still.
- **Real cuts in the film itself.** The clean video at the end is the app's real cut of the raw recording, jump cuts
  and all. The review shot's verdicts land on real joins.
- **Honest.** Every struck word, cut count and length on screen comes from a real Magic Cut run on the footage we
  show (Phase 2). The replica only stages what the app really does.
- **Seamless loop.** The film ends on the clean take, full screen, and loops into the raw take, full screen, in the
  same framing, light and grade. That seam is a jump cut, the film's own language, so it doesn't read as a seam.
  No end card at the seam, no fade to black, no caption on the last or first 0.3 s.

## Look
- **Canvas:** 16:9. Backdrop `#000`. The app window floats centred at **78 % of the frame width**, top edge at 7 %
  of the height, macOS window shadow only, radius 10. The free band under the window is where supers sit.
- **The app:** a staged HTML replica of the real editor, dark, built only from `design/visual-system.md` tokens
  (`bg #0E0F11`, `surface #17181B`, `raised #212328`, text `#F2F2F3` / `#9EA1A8`, accent coral `#FF6A3D`, ok green
  `#34C759`). Magic's cuts are coral hatch at 45 % on the timeline and coral strike-through in the transcript.
  Window ≈ 1440 × 900 pt, transcript panel 320 pt, so the transcript is large enough to read in a 1080 p video.
- **Type:** one family, SF Pro (the app's own), rendered by the Mac's system font; no font file is shipped.
  - Supers: SF Pro Display Semibold, 52 px at 1080 p, `#F2F2F3`, centred in the band under the window, one line.
    In 200 ms (fade + 8 px rise), out 160 ms (fade). At most one on screen.
  - Captions on full-screen footage: SF Pro Text Semibold, 40 px at 1080 p, white, centred, 8 % from the bottom,
    soft shadow `0 2 12 rgba(0,0,0,.45)`, no box, at most 2 lines, cut with the speech (no fades).
- **Pointer:** the standard macOS arrow at 1.5× (it must read at 1080 p), moving on eased curves (no straight
  robotic lines, no overshoot), click = 120 ms press. It exists only in shots 3, 5, 6 and 7.
- **Motion:** the app's own: 120 ms for presses and hovers, 200 ms for things that move (timeline framing, the
  review bar). Nothing bounces.

## The footage
One person, chest-up, talking to camera, soft window light, plain warm background, eyes to lens. Locked-off camera
(same framing in every take; that's what makes the jump cuts and the loop seam clean). 4K if possible, at least
1080 p, 30 fps or more. English.

**The raw script** (record it in one go, mistakes included, as written; keep talking ~2–3 minutes after it so the
real run has a real recording to cut and a length worth showing):

> So today I want to— um— sorry. Let me start again.
> So today I want to show you how I edit a whole video… in one evening.
> *(3 s pause, looks down at notes)*
> The trick is— no. Okay. The trick is, I don't edit. I just talk.
> And then I— uh— I let it cut.
> *(…keeps talking naturally, with a few more ums and one more restarted sentence)*

**The clean line it must become** (Magic keeps the last take, cuts the fillers and the pause):

> So today I want to show you how I edit a whole video in one evening. The trick is, I don't edit. I just talk.
> And then I let it cut.

The last four words are the film's quiet surprise: the speaker tells you what just happened, and the loop shows
it happening again.

**Where it comes from** (Shutter decides in Phase 2, in this order):
1. A real person records the script (the user, or someone they choose). Best by far: real lips, real mistakes.
   This needs the user, so ask them once, with the script, before anything else.
2. A licensed stock talking-head clip (free commercial licence, e.g. Pexels / Mixkit) whose real speech has natural
   fillers and a restart. Then the captions and transcript are that clip's real words, not our script, and the clean
   line above is replaced by whatever its real best take is.
3. Never: the user's recordings in `~/Documents/Recordings/Meetings` (private calls), a generated face, or captions
   that don't match the lips.

If the real run doesn't cut exactly the clean line above, **we show what it really cut**, not the script.

## Shot by shot
Times in seconds; 60 fps master. Total **28.0 s** (2 s under the limit, kept as headroom, not to be spent).

| # | Time | Shot | What we see | On screen (words) | Cut out |
|---|---|---|---|---|---|
| 1 | 0.00–3.00 | **The mess.** Full-screen footage | The raw take 1. The speaker starts, stumbles, winces a little | Caption: "So today I want to— um— sorry." | Hard cut on "sorry" |
| 2 | 3.00–4.50 | **Where we are.** Wide: the whole app window on black | Same frame, now paused in the app's player. Transcript panel full of the raw words, the "um" and "sorry" plainly there. One long timeline, no cuts yet. Readout shows the raw length. Toolbar right: ✦ Magic Cut (filled coral) | App UI only | Hard cut |
| 3 | 4.50–6.00 | **The press.** Close-up (≈ 2.5×) on the toolbar's right end | The pointer glides in from lower left, rests 0.2 s, presses ✦ Magic Cut (120 ms). The button becomes the quiet "Magic ✕" pill; status line: "Choosing the best takes…" | App UI only | Hard cut on the release |
| 4 | 6.00–10.50 | **The moment.** Medium: transcript panel (right) and timeline (bottom), player's edge in frame | 6.3: coral strikes start down the transcript, one cut every ~60 ms, top to bottom. In step, coral hatched blocks land on the timeline left to right, each the same cut. The readout counts down from the raw length to the clean length (odometer, 1.8 s, ease-out). 8.6: the status line settles on the real result, e.g. "38 cuts · 3:12 → 1:58". Hold to 10.5 | Super 7.2–10.3: **"Every stumble, cut."** | Hard cut |
| 5 | 10.50–12.50 | **The best take.** Macro on two transcript lines | "So today I want to ~~— um — sorry. Let me start again. So today I want to~~ show you how I edit…". The pointer hovers the strike; the app's tooltip: "Magic: earlier take". The kept words are bright, the struck ones `#9EA1A8` with a coral line | Super 10.8–12.3: **"Your best take, kept."** | Hard cut |
| 6 | 12.50–16.50 | **You check it.** Medium-wide: player, the review bar under it, timeline | 12.6: pointer presses **Review cuts**. The review bar appears under the player (never over the video). The timeline zooms to frame cut 1 (200 ms); the player plays the join, a real jump cut. ✓ pressed at 13.5, 14.6, 15.7: each time a green check lands on that cut in the timeline, the counter steps "1 of 38" → "2 of 38" → "3 of 38", the timeline frames the next cut and the player shows the next real join | Super 13.0–16.3: **"Every cut, your call."** | Hard cut |
| 7 | 16.50–18.00 | **Export.** Close-up on the toolbar right | Pointer presses **Export**; the small popover (Best · Export) opens 120 ms; Export pressed; the button's progress fills (staged fast, 0.6 s) and reads done | App UI only | Hard cut |
| 8 | 18.00–18.70 | **Out of the app.** Wide; one continuous move | The player starts the clean video, and its rectangle grows to fill the frame (700 ms, ease-in-out) while the rest of the window falls away into the black. The film's only camera move | — | Continues |
| 9 | 18.70–28.00 | **Clean.** Full-screen footage | The clean cut plays: real jump cuts on the real joins, the speaker's energy now unbroken | Captions, cut with speech: "So today I want to show you how I edit a whole video in one evening." · "The trick is, I don't edit." · "I just talk." · "And then I let it cut." Super, bottom-left over the footage, 22.0–26.8: **✦ Magic Cut** (coral sparkle, wordmark in `#F2F2F3`) and under it, smaller, **"Record messy. Post clean."** | Last frame: jump cut into frame 0 (shot 1). Loop |

### Frame 0 and the last frame
- **Frame 0:** raw take 1, full screen, the speaker a breath before "So", mouth closed, no caption yet (the first
  caption appears at 0.3 s).
- **Last frame (27.98 s):** the clean take, full screen, a beat after "…let it cut.", mouth closed, no caption (the
  last caption ends at 27.7 s), the super gone since 26.8 s.
- Same framing, same exposure and grade. The loop seam is one more jump cut.

### Every word on screen
Supers: "Every stumble, cut." · "Your best take, kept." · "Every cut, your call." · "✦ Magic Cut" · "Record messy.
Post clean."
Captions: the speaker's own words (shot 1 and 9).
App UI: the real app's labels only, from the real run ("Choosing the best takes…", "Magic: earlier take",
"Review cuts", "N of 38", the result line, "Export"). Nothing invented.

## Sound (for whoever unmutes)
The speaker's voice in shots 1 and 9 (in shot 9, the real clean audio, joins as the app made them). In the app shots,
silence under three quiet UI ticks: the Magic press, each ✓, the Export press. No music, no whooshes.
Loudness about −16 LUFS; voice clean, no room boom.

## Deliverables
- **Master:** 3840 × 2160, 60 fps, ProRes 422 (or lossless PNG frames), kept out of git.
- **Web:** H.264 MP4, 1920 × 1080, 60 fps, `faststart`, **≤ 8 MB**; plus an HEVC or AV1 file if smaller at the same
  look. Poster: frame 0 as a JPEG.
- **Page:** only the video, centred on black, `autoplay muted loop playsinline`, poster set, sized to fit any screen
  without cropping. A small unmute control may sit bottom-right, nothing else on the page.
- **URL:** on the project's Cloudflare under erdman.xyz (e.g. `magiccut.erdman.xyz/demo`).

## How we'll judge it
- Watched muted, three loops, by someone who's never seen the app: they can say "it cut the mistakes and kept the
  good take". If they can't, the film fails, however pretty.
- No shot holds a word that isn't on the list above. No frame shows a fallback font, a dropped frame, a pointer
  jump, a caption that disagrees with the lips, or a number the real run didn't produce.
- You can't find the loop seam without being told where it is.
