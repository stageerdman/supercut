# First-visitor test: marketing/page/index.html

Columbo · 2026-12-03 · Method: `node research/first-visitor/walk.mjs` opens the page from file:// in headless Chromium at
1440×900, 1280×800, 820×1180, 390×844 and 360×740. It shoots the page at 5 s, each row early and at rest, the privacy
line, the closing and the state after "Watch it with sound". Shots are in `shots/`. I then went through the page as a
creator who has never heard of Magic Cut.

## Verdict before fixes
- **The 5-second test passes on laptop sizes.** The headline, the sub-line and a face stumbling in the film tell you
  what it is. Row 1 (the struck false start plus the "False start, redone in next line" note) lands at once. So does
  row 2: the word lights coral, then it's struck and the waveform is hatched.
- No console errors, no horizontal scroll at any width, and all three row clips play once and rest. The closing
  button scrolls back to the film and plays it from 0 with sound.

## Findings (must fix → nice to have)
1. **MUST · The hero film can't be paused, and its built-in pause button looks clickable.** The film loops forever with
   no control except sound. From 3.7 to 5.2 s the film shows a big ⏸ glyph in the centre, and a first visitor reads it
   as a player control. They click it and nothing happens ("is it broken?"). Endless motion with no way to stop it
   also fails WCAG 2.2.2. Fix: a click or tap on the film toggles play/pause, plus a small keyboard-reachable
   pause/play control next to the sound button (same style).
2. **MUST · The closing app icon looks like a placeholder.** It's a hard-edged dark square with a coral dot. On a black
   page it reads as a "record" button stuck in a box, not as a Mac app. It's the first unpolished thing on the page.
   Fix: give it the macOS icon shape (rounded corners, about 22% radius) or use a proper rounded icon asset if the
   project has one.
3. **SHOULD · Tall screens show a dead black band under the hero.** At 820×1180 about 35% of the first screen is empty
   black under the film, and on a 390×844 phone it's about 20%. It feels like the page ends there. Fix: at ≤ 860 px
   don't force the hero to a full screen height, so row 1's headline peeks in.
4. **NOTE · Row 3: the picture and the words disagree.** The body says "Press ✓ to accept", but the picture shows a ⌫
   key under "And then I um I let it cut." and no ✓ anywhere. It's minor, and the plan says asset fixes go through
   the render pipeline, so it isn't for this round. Flag it to Steve.
5. **NOTE · "For Mac" only appears at the very bottom.** A phone visitor learns the platform last. This is a copy
   question for Steve's plan, not a bug.

## After fixes
Status on 2026-12-03: **confirmed. The final file is good.** I merged Jony's commit 9bac3ec into this branch, then re-ran
`node research/first-visitor/walk.mjs` (fresh shots in `shots/`) and `node marketing/page/check.mjs` (all 48 checks
pass, including the 5 new ones for these fixes).

- [x] **Film pause (finding 1).** A click on the film pauses it and a second click plays it again. A Pause/Play button
      now sits next to the sound button in the same style, and it works from the keyboard (check.mjs: "a click on the
      film pauses it…" and "the pause button is reachable by keyboard…"). The ⏸ glyph that's part of the film itself
      is still there, but clicking it now really pauses, so the visitor's guess is right. The "is it broken?" moment
      is gone. Shot: `ipad-820x1180-0-first5s.png`.
- [x] **Closing icon (finding 2).** The icon has macOS rounded-square corners and reads as an app icon, not a
      placeholder. Shot: `ipad-820x1180-5-closing.png`.
- [x] **Tall-screen gap (finding 3).** At 820×1180, row 1's headline "Say it twice. Post it once." and its first
      lines of body text show on the first screen. At 390×844 the headline and two lines of body show. The page no
      longer looks like it ends after the film. Shots: `ipad-820x1180-0-first5s.png`, `iphone-390x844-0-first5s.png`.
- [x] No console errors and no horizontal scroll at any of the 5 sizes (scroll width = screen width in every walk). The
      closing "Watch it with sound" still rewinds the film and unmutes it.

Leftovers for Jony: none.
Findings 4 (row 3 picture shows ⌫ but the text says "Press ✓") and 5 ("for Mac" only appears at the bottom) are still
open. They're copy/asset questions for Steve and weren't part of this round.
