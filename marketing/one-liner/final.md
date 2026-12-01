# Magic Cut — the final one-liner

Steve · 2026-12-01 · Built on `shortlist.md` and Columbo's `aha-test.md`.

## The line

> **Stumble all you want. Only your best take stays.**

**Sub-line:** Talk to camera and start over as often as you like. Magic Cut cuts the ums, pauses and false starts, and
keeps the take you got right. You check every cut before you post.

**Film sign-off (unchanged):** *Record messy. Post clean.* The headline sets it up and the film's last frame pays it off.

## Why it wins

- It's the only line that answers **what, who and why** on its own, before the video plays. Most visitors will see the
  poster frame on a phone before the video moves.
- *Stumble* names the mess in plain words, and *all you want* gives permission, which is the real aha. *Only your best
  take stays* says what survives.
- It's true today: retakes, false starts, fillers and pauses are cut (eval 0.998, 0 wrong cuts), and no time or
  "one click" promise is made.
- Design: the first sentence is set in grey and the second in white, so the mess fades and the best take stays.
- The sub-line adds the mechanism (ums, pauses, false starts), the product name, and the honest limit (you check
  every cut). That limit is also our reason to believe against Gling and Descript.

## Runner-ups

1. **Just talk. It cuts the stumbles and keeps your best take.** The warmest. It's longer, "It" needs the name nearby,
   and it may pull in two-person podcasts.
2. **Record messy. Post clean.** The most memorable, but read alone it's vague (messy room? noise?). It stays as the
   film's closing line.

## Hero mockup

`hero/index.html` puts the headline, the sub-line and the loop video (poster first) on one black screen.
Screens: `hero/hero-desktop.png` (1440×900) and `hero/hero-phone.png` (390×844).
Re-shoot: `node marketing/loop-video/render/heroshot.mjs marketing/one-liner/hero/index.html marketing/one-liner/hero`.

## Still to confirm

Before launch, run a 5-second text-only test with 5 strangers ("What does it do? Who is it for?"). The line passes if
4 of 5 say "it cuts the mistakes out of a talking video".
