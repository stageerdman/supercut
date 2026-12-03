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
Status on 2026-12-03: **pending.** Jony took findings 1–3 as his own whiteboard task (branch
`studio/columbo-here-i-ran-a-first-visitor-test-6b55aea2`). At the time of writing that branch and `origin/main` have
no new commits on `marketing/page/index.html`, so nothing can be re-tested yet.

How to confirm once it lands (anyone can do it): merge main and run `node research/first-visitor/walk.mjs`, then check:
- [ ] Clicking the hero film pauses it and clicking again resumes. A pause/play button sits next to the sound button
      and works from the keyboard (Tab, then Space/Enter).
- [ ] The closing icon has rounded macOS corners (about 22%) and a soft shadow. It no longer reads as a hard square.
- [ ] The `820x1180` and `390x844` first-screen shots show row 1's headline peeking in, with no empty black band.
- [ ] No console errors and no horizontal scroll at any of the 5 sizes, and `node marketing/page/check.mjs` passes.

Findings 4 and 5 go to Steve and aren't part of this round.
