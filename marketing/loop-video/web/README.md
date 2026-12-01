# Loop video, web files

The finished loop, for the page (roadmap phase 5). Made by `../render/` (see its README); re-render to replace them.

| File | What |
|---|---|
| `magiccut-loop_1080p.mp4` | 29.47 s, 1920x1080, 60 fps, H.264 High, faststart, AAC; 7.3 MB |
| `magiccut-loop_1080p.webm` | Same, VP9 + Opus; 5.3 MB |
| `magiccut-loop_poster.jpg` | Frame 0 |

Use: `<video autoplay muted loop playsinline poster="magiccut-loop_poster.jpg">` with the WebM and MP4 as sources.
The lossless-ish master stays out of git (`../render/work/out/magiccut-loop_master.mkv`).
