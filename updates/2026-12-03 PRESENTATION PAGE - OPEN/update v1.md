# Presentation page: update v1

Part 4 of 4 of the product presentation (1: loop video `marketing/loop-video/final/`, 2: one-liner
`marketing/one-liner/final.md`, 3: core features `marketing/core-features/`). Owner: Steve (plan), Jony (build).

## Goal
One Apple-grade, branded `.html` page that shows Magic Cut. It opens with the one-liner and the film, proves the line
with the three core features, and ends with one clear closing call. It's a **local file only**: nothing goes online,
it makes no network requests and uses no personal URL. Double-click it and it works.

The page plan (story, copy, assets, layout) is `marketing/page/plan.md`. That's the build brief.

## Roadmap

### Phase 1: Plan (Steve) ✅
Story order, final copy, asset list, layout and motion rules, all in `marketing/page/plan.md`.
**Check:** every word on the page is in the plan. Every asset it names exists in the repo. Every claim is true today
(it comes from `features.md` and `final.md` with their honest limits). No URL, no download link, no web font.
→ Done 2026-12-03.

### Phase 2: Skeleton and hero (Jony)
`marketing/page/index.html`: one file, inline CSS and JS, system font. Build the hero from
`marketing/one-liner/hero/index.html`, the approved mockup, and reuse its code.
**Tests:** `marketing/page/check.mjs` (Node + the Chromium already used by `marketing/loop-video/render/heroshot.mjs`)
opens the page from `file://` and fails if:
- there's a console error, or a request to anything other than `file://`;
- an `src`/`poster`/`href` points at a missing file;
- the hero video can't reach `readyState ≥ 2`.
It also saves `shots/desktop-1440.png` and `shots/phone-390.png`.

### Phase 3: The three feature rows and the privacy line (Jony)
The rows, the pictures that play once on scroll-in, and Reduce Motion handling.
**Tests (added to check.mjs):**
- three rows, in plan order, with the exact headlines;
- each row has its still (`<picture>` WebP + PNG) and its video (WebM + MP4), and the alt text from the plan;
- with `prefers-reduced-motion: reduce` emulated, no `<video>` plays;
- with it off, scrolling a row into view plays its video once, and it ends on its last frame;
- no horizontal scroll at 390, 768, 1440 or 1920 px wide.

### Phase 4: Closing call and polish (Jony)
The closing section, the "Watch it with sound" action, scroll fades, focus states, `<title>` and meta.
**Tests (added to check.mjs):**
- clicking the closing button scrolls to the hero, rewinds the film to 0 and unmutes it;
- the button is keyboard-reachable with a visible focus ring;
- every text/background pair is ≥ 4.5 : 1;
- the page text matches the plan's copy block word for word (the check reads it from `plan.md`);
- full-page shots at 390, 1440 and 1920.

### Phase 5: Steve's review and handoff
Steve opens the file from Finder in Safari and Chrome, on a laptop-size window and a phone-size one, and goes
through every section. Typos, jumps, soft images and stutters go back with notes.
**Check:** check.mjs is green, the shots are reviewed, and Steve signs it off. The file is never published.

## Status
- 2026-12-03: Phase 1 done. Next: Phase 2 (Jony).
- 2026-12-03: Phases 2–4 built (Jony): `marketing/page/index.html` and `marketing/page/check.mjs`, all 44 checks
  green; shots in `marketing/page/shots/`. One change from the plan: a row that has left the viewport rests on its
  finished frame and rewinds only when it replays, so scrolling back up never shows a near-empty first frame. Next:
  Phase 5 (Steve's review in Safari and Chrome).

## Decisions
- **Local file, relative paths, no copies.** The page links the existing assets with `../` paths, so there's no
  second 7 MB film in git. The page lives in `marketing/page/` so those paths stay short and stable.
- **The closing call is something real you can do now.** No download link exists to point at, and we may not use a
  URL, so the call is "Watch it with sound": it replays the film from the start with sound on. It's honest and it
  works offline, and it gives the page its ending surprise: the film's sign-off line *Record messy. Post clean.*
  pays off the headline.
- **Three rows, no fourth.** The mic row stays out until a real mic recording exists (`features.md`).
- **Coral stays in the pictures.** On the page, coral means "cut" only, so the page's own chrome is black, white
  and grey.
