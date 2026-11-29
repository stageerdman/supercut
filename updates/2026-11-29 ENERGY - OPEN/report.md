# Why Magic Cut heats the Mac, and how to cut it dramatically

**Short answer:** almost all the heat comes from one job, the **preview render**. It re-encodes the kept parts of
the video into a smooth-playing copy, on the CPU only, on up to all 8 cores at once, again after edits and again
after every relaunch. Using the Mac's video hardware alone cuts that job's CPU by about **75 %**. Rendering only
the few seconds around each cut, instead of the whole hour, cuts it by **about 99 %**.

Measurements: Uncle Bob, `findings.md` (Apple M3, 8 cores, on battery, 1 h 4K HEVC iPhone-style video).

## 1. Where the energy goes

| What | CPU work for a 1 h video | Share |
|---|---|---|
| Preview render (every time it runs) | ~2,400–3,300 CPU-seconds, i.e. **all 8 cores pinned for 9–12 minutes** | **~85–90 %** |
| Transcription (once per import) | 375 CPU-seconds (2.6 cores for 2.4 min) | ~10 % |
| Playback, waveform, thumbnail, idle | a few CPU-seconds each | ~1 % |

Playback already uses the hardware decoder, idle is near zero (0.3 Energy Impact), and no stray ffmpeg jobs are left
running. **The problem is not lots of small leaks. It is one large job.**

## 2. Why the preview render costs so much, in plain words

The preview exists for one reason: so playback crosses each cut with no visible jump (a seek inside a long iPhone
video can freeze the picture for up to a second). To get that, the app currently:

1. **Re-encodes everything you keep, not just the cuts.** With no cuts, the "preview" is a full re-encode of the
   whole hour, which buys nothing because there is no cut to hide.
2. **Uses software only.** It decodes 4K HEVC on the CPU and encodes with libx264 on the CPU. The M-series media
   engine sits idle, even though it does the same work at a fraction of the power.
3. **Runs up to 8 ffmpegs at once** (one per core). Every core runs at full speed, which brings the heat, the fan
   and the battery drain. Nothing slows down on battery or when the Mac gets hot.
4. **Redoes work.** Trimming the end of a span re-renders the whole span. A newer edit throws away a render that
   was half done. The cache is wiped at every launch, so opening the same project tomorrow costs another 40–55
   CPU-minutes.
5. **Encodes at 720p from 4K.** Scaling down is the CPU work that is left even with hardware decode and encode.
   The bundled ffmpeg has no GPU scaler.

## 3. How other Mac editors keep energy low (and what applies here)

- **Final Cut Pro** renders only the parts it *can't play live*, waits until you are idle before it starts, and
  lets you turn background rendering off. It uses ProRes/HEVC proxies made on the media engine.
- **DaVinci Resolve / CapCut** make low-resolution proxies or "optimized media" **once**, keep them on disk, and
  reuse them across sessions. They decode and encode with VideoToolbox (the media engine) and do not re-encode
  for every edit.
- **Smart rendering** (Final Cut, LosslessCut, many editors) copies untouched video as it is and processes only
  the frames next to a cut.
- **Apple's energy guidance:** run background work at low QoS (efficiency cores, low clocks). Check
  `ProcessInfo.isLowPowerModeEnabled` and `thermalState`. At *fair* defer background video work, at *serious*
  cut it back, at *critical* stop it.
- **Neural Engine for ML:** speech models run through Core ML (directly, through ONNX Runtime's CoreML provider,
  or through MLX on the GPU) instead of on the CPU cores.

The common idea is to **do the heavy work once, only where it is needed, on the dedicated hardware, at low
priority**. Magic Cut currently does the opposite on all four counts.

## 4. Ideas, ranked by energy saved and effort

### Quick wins (hours to a day each, low risk)

| # | Change | Saves | Effort |
|---|---|---|---|
| Q1 | **Use hardware decode and encode in the preview render**: `-hwaccel videotoolbox` and `h264_videotoolbox` in `preview/plan.rs clip_args`. *Measured.* | **−72 to −77 %** of the biggest job, and 37 % faster | ~1 h + test the picture quality |
| Q2 | **Skip the render when there is nothing to hide**: no cuts means play the source itself. | the full ~2,400 CPU-s on every fresh project open | small (`preview.js` returns "no preview needed") |
| Q3 | **Keep the preview cache across launches** (stop calling `preview::clear` at start and evict by age or size instead). The key is already source + span. | every re-render on reopen | small |
| Q4 | **Cap parallel renders at 2 and run them at background priority** (`nice`/`taskpolicy -b`, or QoS background). | Same total work, but no 8-core spike: much less heat and fan, and better energy per job on efficiency cores | small |
| Q5 | **Wait longer before rendering after an edit** (400 ms → ~2–3 s of no edits, as Final Cut does), so a burst of trims renders once. | the work thrown away during drags and edit bursts | tiny |
| Q6 | **On battery, Low Power Mode or a hot Mac** (`thermalState` ≥ fair): only 1 render at a time. At serious or critical, pause rendering and play from the source with the twin. | protects the battery exactly when it matters | small |

Q1 + Q2 + Q3 together turn "40–55 CPU-minutes every time you open a 1 h video" into "~10 CPU-minutes, once, and
only after you cut".

### Bigger changes (days, the large step)

| # | Change | Saves | Effort |
|---|---|---|---|
| B1 | **Render only short bridges around each cut, not the whole kept video.** The player plays the source and switches to a ~2 s bridge clip (end of one span plus start of the next) at each cut. The jump is hidden inside the bridge. The cost depends on the number of cuts, not the length of the video: 50 cuts ≈ 100 s of video ≈ **1–2 % of today's work**. Each edit re-renders only the one or two bridges it touches. | **~98–99 %** of the preview render | medium–large: the player already has the twin and preview switching. It needs a "bridge" mode plus tests in real WebKit for the hand-off. |
| B2 | **Make a light editing proxy once per import** (720p or 540p HEVC with a keyframe every ~1 s, made on the media engine, kept on disk). Play and seek on the proxy. Seeks become instant, so the cut problem mostly goes away, the twin and 4K decode of the source go away, and later bridges or previews come from the small file (cheap scaling). Use the full source only for export. | removes the 4K decode from playback and most render work. Costs one hardware pass per import (~1–2 CPU-min per hour of video) | medium. This is the standard approach in CapCut, Resolve and Final Cut. |
| B3 | **Transcription on the Neural Engine or GPU**: ONNX Runtime CoreML provider in `parakeet.rs`, or a Core ML / MLX build of Parakeet. Caution: the current model is **int8**, and int8 ops mostly fall back to the CPU under Core ML, so this needs an fp16 model and a measurement. | most of the 375 CPU-s per hour (~10 % of the total today; it becomes the biggest item once the preview is fixed) | medium + a model swap |
| B4 | **A GPU scaler** (an ffmpeg build with `scale_vt`, or decoding straight to 720p with VideoToolbox) for the CPU scaling left in Q1. | most of the remaining ~57 CPU-s per 5 min | medium (build change). It is not needed if B1 or B2 lands. |

### What I would *not* do

- Pause animation loops or polling. They already stop when idle (measured 0.3 Energy Impact idle), so there is
  nothing to win.
- Tune libx264 presets. That optimises a part that should be deleted (B1) or moved to hardware (Q1).

## 5. Recommended order

1. **Q1 + Q2 + Q3 + Q4** in one small release: about **−80 to −90 % energy in normal use**, and no more 8-core
   spikes.
2. **Q5 + Q6:** battery and thermal manners.
3. **B1 (bridges only):** brings the preview render close to zero. Do this instead of tuning the full render
   further.
4. **B3:** transcription on the Neural Engine, once it is the largest item left.
5. **B2:** if seeks in long 4K files still cause playback problems after B1.

**How to check each step:** rerun Uncle Bob's scripts (`updates/2026-11-29 ENERGY - OPEN/measure/`) and compare the
CPU-seconds per hour of video. The target is under 300 CPU-s (from ~2,800) for import + open + 20 edits.

## Limits

GPU and media-engine energy can't be read separately on this Mac (the GPU meter is machine-wide), so savings are
given in CPU-seconds. The media engine is a dedicated low-power block, so the real gain from Q1 should be close to
the CPU number. B1, B2 and B3 savings are estimates from the measured cost per second of video, not measurements.
