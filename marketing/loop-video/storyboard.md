# Magic Cut — the loop video

Storyboard **v2** · Steve · 2026-12-03 · Builds and renders: Shutter.
Plan and phase checks: `updates/2026-12-01 LOOP VIDEO - OPEN/update v2.md`. Decisions: `wiki.md` in the same folder.
v1 (live today, 29.5 s, 9 shots) is in git history.

## The idea
**Record messy. Post clean.** Headline on the site: *Stumble all you want. Only your best take stays.*

He talks to camera, stumbles — "So today I wanna, mm, sorry—" — and we **stop him**: the frame freezes, a big pause
button lands in the middle. The frozen frame drops into Magic Cut. One press of ✦ Magic Cut. The timeline cuts
itself. The mistakes vanish from the transcript. Then the clean video plays full screen, and the loop starts the
mess again.

**Who it's for:** a solo creator scrolling on a phone, sound off, thumb ready to swipe. They give us one second to
understand each thing they see, and they leave the moment something is a blur.

**The one thing they remember:** *I just talk. One press, the mistakes are gone.*

## Pacing: the rules every beat obeys
Short-form viewers want **punch, not speed.** Punch is one clear thing per beat, landing on time. Speed is too many
things too soon, and that's what made v1 feel like a blur.

1. **One thing to look at per beat.** The camera takes the eye there; nothing else moves.
2. **Text or an action on screen: at least 1.5 s.** A short super is read in ~0.6 s after the eye finds it (~0.3 s);
   the rest is the beat landing. **A camera move: at least 0.8 s,** never shorter than the eye can follow.
3. **Every beat ends on a hold** of at least 0.8 s after its action is done. The hold is where it sinks in.
4. **Glides inside the app, hard cuts only on footage.** All app beats are one continuous take with eased camera
   moves (600 ms, ease-in-out). A hard cut to a 2.5× close-up makes people hunt for where they are; a glide doesn't.
5. **Fast where it's a list, slow where it's a result.** The six cuts land quickly one after another (a rhythm you
   feel); the clean transcript and the clean video take their time.
6. **The hook is in the first 2 s:** a face, talking, and a visible stumble. No logo, no title, no app first.

## Rules for the whole film (unchanged from v1)
- **Made to work on mute.** Captions, the pause button, the strikes and the vanishing words carry it. Voice and two
  quiet UI ticks are a bonus for anyone who unmutes. No music.
- **Honest.** Every cut on the timeline and every word that vanishes is a real cut that makes the final footage
  (Phase 2 of the plan). The app is the real app (`src/`) fed the real data. Two film-only effects, both
  clearly "camera", not app features: the pause button over the footage, and the struck words folding away (the
  app strikes them; the fold shows the result the export really gives). No speed or time claim is printed.
- **Seamless loop.** It ends on the clean take and loops into the raw take, full screen, same framing and grade: one
  more jump cut. No end card, no fade, no caption in the last or first 0.3 s.

## Look
- **Canvas:** 16:9, 1920×1080 at 60 fps (master as v1). Backdrop `#000`.
- **Footage framing:** both files are 1708×1106. Scale to 1920 wide and crop to 1080 high, taking most of the crop
  from the bottom so the head keeps its headroom. **Identical crop for the raw beat and the clean beat.**
- **The app:** the real app as in v1, window 1440×900 pt, its tokens only (coral `#FF6A3D` cuts, `#9EA1A8` struck
  words).
- **Type:** SF Pro only.
  - Supers: SF Pro Display Semibold 56 px, `#F2F2F3`, centred, 7 % from the bottom, on a soft black gradient
    (transparent → 55 % over the bottom 22 % of the frame) so they read over the app or footage. In 200 ms (fade + 8
    px rise), out 160 ms. One at a time. **Every app framing keeps its action out of the bottom 22 %.**
  - Captions (footage only): SF Pro Text Semibold 44 px, white, centred, 8 % from the bottom, shadow
    `0 2 12 rgba(0,0,0,.45)`, max 2 lines, cut with the speech.
- **The pause button:** a circle 260 px across at 1080p (a quarter of the frame height), dead centre. Fill
  `rgba(0,0,0,.45)` with a 16 px backdrop blur, hairline ring `rgba(255,255,255,.25)`. Two white bars, 30×100 px,
  30 px apart, radius 8. In: fade + scale 0.9 → 1.0 in 180 ms, ease-out. Out: fade 200 ms. Nothing bounces.
- **Pointer:** macOS arrow at 1.5×, eased curves, press = 120 ms. **Only in beat 4.**
- **Motion:** camera glides 600 ms ease-in-out; UI presses 120 ms; things landing 200 ms.

## The footage
- **Raw:** `marketing/loop-video/footage/raw.mov` (43.6 s, the user, recorded for v1). Beat 1 uses source
  **17.30–21.00 s**: "So today I wanna mm sorry," (Parakeet's words, `render/data/words.json`).
- **Clean (new):** `marketing/loop-video/footage/raw – cut.mp4`, the user's final cut, **10.13 s**, same camera.
  Expected words (Shutter confirms by transcribing): *"So today I wanna show you how I edit a whole video in one
  evening. The trick is I don't edit, I just talk. And then I let it cut."* Captions use whatever it really says.
- The last four words stay the film's quiet surprise: he tells you what just happened, and the loop shows it again.

## Beats
Times in film seconds. **Total 25.13 s** (raw beat 3.70 + 11.30 of stop and app + clean file 10.13). Under the 30 s
limit with 4.9 s spare. The spare is for fixing timing, not for adding a beat.

| # | Time | Length | Beat | What we see | Words on screen | Out |
|---|---|---|---|---|---|---|
| 1 | 0.00–3.70 | 3.70 | **The mess** | Raw take full screen. He starts, stumbles, "mm", winces, "sorry," | Caption 0.30–3.70: "So today I wanna mm sorry," | Freeze on the last frame |
| 2 | 3.70–5.20 | 1.50 | **Stop.** | The frame freezes on "sorry,"; it dims to 75 % in 150 ms. 3.75: the pause button lands dead centre (180 ms). Hold. 5.00–5.20: the button fades | The caption stays frozen with the frame until 5.00 | Continuous |
| 3 | 5.20–6.00 | 0.80 | **Into the app** | The frozen frame shrinks into the app's player (800 ms, ease-in-out) while the window fades up around it from black. Same frame, now paused in the player. The reverse of beat 7 | — | Continuous |
| 4 | 6.00–9.00 | 3.00 | **One press** | 6.00–6.90 wide: the whole window, transcript full of the mess ("mm", "sorry", the restart). The pointer drifts in from lower right at 6.20. 6.90–7.50: the camera glides to 1.8× on the toolbar's right end. 7.70 the pointer rests on ✦ Magic Cut; 8.00 press (120 ms) with a 250 ms soft coral glow; the status line shows the app's own "Choosing the best takes…". Hold to 9.00 | Super 6.30–8.80: **"One press."** | Glide |
| 5 | 9.00–12.00 | 3.00 | **It cuts the video** | 9.00–9.60: glide down to the timeline at ~2×, framing the spoken part (all cuts visible). 9.70–11.00: the cuts land left to right, one every 260 ms, each a coral hatched block (200 ms in). The length readout counts down in step, from the raw length to the cut length (the app's real numbers, ease-out). 11.00–12.00 hold | Super 9.40–11.90: **"Every stumble, cut."** | Glide |
| 6 | 12.00–15.00 | 3.00 | **The words vanish** | 12.00–12.60: glide to the transcript at ~2×, framing the lines that hold cuts. They're already struck (the cut happened in beat 5). 12.70–13.60: top to bottom, 150 ms apart, each struck run fades out (200 ms) and its line closes up (200 ms ease-out). 13.60–15.00: hold on the clean text, readable | Super 12.80–14.90: **"Only your best take stays."** | Glide |
| 7 | 15.00–15.80 | 0.80 | **Out of the app** | The clean video starts in the player at 15.00 (with its sound) and the player grows to fill the frame (800 ms, ease-in-out) as the window falls away into black | — | Continuous |
| 8 | 15.80–25.13 | 9.33 | **Clean** | The user's final cut plays on, full screen: real jump cuts, unbroken energy | Captions from its real words, cut with speech, the last ending ≥ 0.3 s before 25.13. End super bottom-left 20.80–24.30: **✦ Magic Cut** / *Record messy. Post clean.* | Jump cut to frame 0. Loop |

### Why each length
- **Beat 1, 3.7 s:** the stumble needs its whole arc (start, "mm", the wince, "sorry") or there's no joke. It is
  also the hook.
- **Beat 2, 1.5 s:** the pause button is the funniest frame in the film. Under a second it reads as a glitch; 1.5 s
  reads as "we stopped him."
- **Beats 4–6, 3.0 s each:** each has one action (press / cuts land / words vanish) plus a super. 0.6 s glide + ~1.3
  s action + ≥ 0.8 s hold. Three equal beats make a rhythm the viewer can feel.
- **The six cuts at 260 ms apart (1.3 s):** slow enough to count as separate cuts, fast enough to feel automatic.
- **Beat 8, 9.3 s:** the payoff. It's the user's own clean take, so it runs at its own length, uncut by us.

### Frame 0 and the last frame
- **Frame 0:** raw at 17.30 s, a breath before "So", mouth closed, no caption (it appears at 0.30).
- **Last frame (25.12 s):** the clean file's last frame, a beat after "…let it cut.", mouth closed, no caption, end
  super gone since 24.30. If the file ends mid-word or with a mouth open, Shutter trims the end (the film gets
  shorter, never longer) and tells Steve.

### Every word on screen
Supers: "One press." · "Every stumble, cut." · "Only your best take stays." · "✦ Magic Cut" · "Record messy. Post
clean."
Captions: his own words (beats 1–2 and 8).
App UI: the real app's labels and numbers only ("✦ Magic Cut", "Choosing the best takes…", the length readout).

### Cut from v1, on purpose
Best-take macro with the hover tooltip, Review cuts and its ✓ rhythm, Export popover and progress. All real; all
slowed the story. The site's feature section tells those.

## Sound (for whoever unmutes)
Beat 1: his voice, cut hard at the freeze (30 ms fade so it doesn't click). Beat 2: one soft tick as the pause button
lands. Beat 4: one quiet tick on the press. Silence in beats 3, 5, 6. Beats 7–8: the clean file's own audio from
15.00. About −16 LUFS. No music, no whooshes.

## Deliverables
As v1, same file names so the live page needs no change: `web/magiccut-loop_1080p.mp4` (H.264, 60 fps, faststart,
≤ 8 MB), `.webm`, `magiccut-loop_poster.jpg` (frame 0), plus `../magiccut-loop_1080p.mov`. Redeploy
`magiccut-demo` (https://magiccut-demo.erdman.xyz/).

## How we'll judge it
- Muted, on a phone, three loops, by someone who's never seen it: they say "he messed up, they paused it, one
  button cut the mistakes, and it played clean." Nobody says any part was too fast.
- At every beat's mid-point, a still shows its one thing clearly, with nothing (super, pointer, button) covering it.
- No word on screen that isn't listed above. No frame with a fallback font, a dropped frame, or a caption that
  disagrees with his lips.
- You can't find the loop seam without being told.
