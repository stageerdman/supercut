# Loop video, review of render v1 (Steve)

Watched as stills from the v1 `magiccut-loop_1080p.mp4` (now replaced by v2 in `final/`) (29.47 s), pulled with `render/grab.mjs`.

## What works (keep it)
- The real app with the real recording. The coral strikes run down the transcript while the hatch lands on the timeline: the moment reads.
- Frame 0 and the last frame match: same framing, mouth closed, no caption. The seam is hidden.
- The end super (✦ Magic Cut / Record messy. Post clean.) sits bottom-left, clean and quiet.
- Captions are legible.

## Must fix (v1 → v2)
1. **Shot 5 (≈9.0–10.4 s), the best take.** The super "Your best take, kept." covers the transcript's last line
   ("And then I um I let it cut."). The pointer sits on top of the struck "wanna" and hides the strike, and the
   "Magic: earlier take" tooltip never shows. Fix: frame the shot so the super sits in clear space (move the camera,
   or put the super above the text). Park the pointer just under the struck line, not on it. Show the tooltip if the
   real app has it; if it doesn't, leave it out.
2. **Shot 7 (≈13.5–14.1 s), export popover.** A thin vertical line runs through the popover and the black area below it
   (x ≈ 1005 at 13.6 s), which looks like a compositing seam. "Save to" shows "…" and the format line shows a bare
   "…", which looks unfinished. Fix: remove the line. Give the stand-in bridge a real-looking folder (e.g. "Movies")
   so the popover shows real values, no ellipses.
3. **Supers in shot 4 sit on the speaker's forehead.** Move "Every stumble, cut." off the face, into the black band
   or onto a clear part of the frame.

Everything else stays as it is. Re-render, then re-commit the web files (MP4 ≤ 8 MB, WebM, poster).
