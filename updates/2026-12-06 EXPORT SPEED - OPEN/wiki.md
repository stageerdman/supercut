# Export speed — wiki

Durable lessons from the export speed benchmark and spike (2026-12-06/07).

## How to measure

- `npm run bench:export` — the real engine, 3 runs per format, on a fake recording calibrated to a real call
  recording (smptehdbars 1708×1106 + moving 800×450 testsrc2 tile + noise alls=4 → 93 fps through the engine, the
  same as the real "2026-12-05 14-25-34.mov"). Use it for before/after numbers of any engine change.
- `node "updates/2026-12-06 EXPORT SPEED - OPEN/spike.mjs" <minutes> [variant,...] [--sanity]` — the same
  segment → join pipeline in node with swappable settings; checks picture (PSNR + VMAF vs a lossless render), frame
  count and decode errors. Results append to `.bench/spike.jsonl`.
- Other studio sessions share the Mac: the same MP4 run took 144–234 s. Compare means of several runs, never one.
- Quality check gotcha: pair frames by number (`setpts=N/(FPS*TB)`), not time stamps, and look for the best frame
  offset — the mkv reference and the mp4/mov outputs start one frame apart. Without that, every variant scored VMAF ~84
  / PSNR ~31 (looks like "bad quality", is really "wrong frame"). Lossless vs itself scores VMAF ~98, so ~97.5+ means
  "can't tell".

## Measured (2-minute edit, 25 spans, 3 677 frames, M3 8 cores)

"Per hour" = minutes to export one hour of kept video at that speed.

| Variant | Per hour | Mb/s | VMAF | PSNR | Note |
|---|---|---|---|---|---|
| x264 slow CRF14, 4 workers (**today MP4**) | 14.1 min | 2.42 | 97.6 | 48.8 | |
| x264 slow, 2 / 8 workers | 16.0 / 14.9 | 2.42 | 97.6 | 48.8 | 4 workers is the sweet spot |
| x264 slow + hardware decode | 21.2 | 2.42 | 97.6 | 48.8 | slower: frames copied back from GPU |
| x264 medium / fast | 11.7 / 11.0 | 2.42 / 2.48 | 97.6 | 48.8 | |
| **x264 veryfast CRF14** | **6.5** | 2.33 | 97.4 | 48.4 | same quality, same size, 2.2× faster |
| x264 veryfast CRF18 | 6.6 | 1.67 | 97.0 | 47.5 | smaller files, not faster |
| VideoToolbox H.264 q65 / q75 | 8.0 / 8.0 | 1.82 / 2.81 | 97.0 / 97.6 | 47.2 / 48.4 | |
| VideoToolbox H.264 12 Mb/s | 8.3 | 5.09 | 97.6 | 48.8 | |
| VideoToolbox H.264 q65, 2 workers | 11.2 | 1.82 | 97.0 | 47.2 | the encoder engine likes 4 streams |
| VideoToolbox HEVC q65 | 8.8 | 1.84 | 96.6 | 47.1 | no gain over H.264 |
| prores_ks HQ (**today ProRes**) | 42.2 | 74.6 | 97.8 | 47.7 | |
| **prores_videotoolbox HQ** | **12.9** | 82.5 | 97.9 | 47.8 | 3.3× faster, same quality |
| prores_videotoolbox + hardware decode | 12.1 | 82.5 | 97.9 | 47.8 | small extra gain |
| smart cut + x264 slow / veryfast | 7.2 / 3.7 | 1.69 | 93.0 | 35.6 | 59% of frames copied; **frames misplaced** |

Repeat (3 runs each, per hour): x264 slow 14.1 / 14.7 / 14.6 → **14.5**; x264 veryfast 6.5 / 5.7 / 7.3 → **6.5**;
VideoToolbox H.264 q65 8.0 / 10.1 / 8.1 → **8.7**; prores_videotoolbox 12.9 / 13.6 / 10.0 → **12.2**. The ranking holds.
The spike is picture only, so its absolute times are below the engine's (19.5 / 37.8 min); use the ratios
(MP4 ×2.2, ProRes ×3.5) to predict the engine: ~9 min and ~11 min per hour.

## Measured after the build (v2, engine)

`npm run bench:export`, same 10-min edit as the baseline, 3 runs: MP4 **6.9 min/h** (was 19.5), ProRes **9.9 min/h**
(was 37.8). On a real meeting recording (2-min edit): VMAF x264 slow 97.1 → veryfast 96.7; prores_ks 97.5 →
prores_videotoolbox 97.7; 3598/3598 frames, 0 decode errors in all. The engine gains beat the spike's ratios.

## Lessons

- **Encoder preset is the biggest cheap lever.** For screen recordings x264 `slow` buys nothing over `veryfast` at
  CRF 14 (same VMAF, same size here) and costs 2.2× the time. The preset trades size, not quality, at a fixed CRF.
- **Hardware H.264 (VideoToolbox) is not the winner on an M3 with 8 cores.** The media engine tops out ~220 fps
  with 4 streams; x264 veryfast on 4 workers reaches ~275 fps. VideoToolbox frees the CPU, which matters on a busy
  Mac or a weaker CPU, but on its own it is slower than x264 veryfast. `-q:v` (constant quality) needs Apple Silicon
  and ffmpeg ≥ 4.4.
- **Hardware ProRes is a clear win**: 42 → 13 min per hour at the same quality. M1 Pro/Max/Ultra and every M2/M3/M4
  chip have ProRes engines; a base M1 does not — keep `prores_ks` as the fallback when `prores_videotoolbox` fails.
- **Hardware decode does not help**: it slows x264 (frames go GPU → CPU) and barely helps VideoToolbox encoders.
  Decoding is cheap; the engine does not decode twice (each span is decoded once, plus ≤ one keyframe interval of
  pre-roll from input seeking).
- **More workers past 4 does not help** on 8 cores (x264 already threads inside each process).
- **Smart cut (copy whole GOPs, re-encode only the edges) is the fastest on paper, and the most fragile.** The
  prototype got frame count right but put frames in the wrong place (PSNR 35.6): copy-mode `-ss` snaps to keyframes and
  container timestamps don't line up across pieces. Known further risks: SPS/PPS mismatch between copied and
  re-encoded pieces (garbage at joins in some players), source must be H.264 at the output size/rate (no ProRes, no
  scaling, no rotation), and output bitrate/quality follows the source (OBS ~1.2 Mb/s), not our CRF 14. LosslessCut
  still calls its smart cut experimental. Not worth it while a one-line preset change gives 2×.
