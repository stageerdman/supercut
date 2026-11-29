# Energy findings: where Magic Cut's energy goes with a 1-hour video

**Test video:** 1 h, 4K (3840×2160) HEVC 30 fps 8 Mbps + AAC speech, like an iPhone .MOV (`measure/make-video.js`;
speech from `say -o`, never played aloud). **Machine:** Apple M3, 8 cores, 16 GB, on battery. All commands are the
app's own, run with the bundled ffmpeg or the installed app binary (scripts in `measure/`, raw output in
`results-ffmpeg.json` and below). "CPU-s" = CPU seconds (user + sys, from `/usr/bin/time -l`); CPU-s ÷ wall = how
many cores were busy on average. `top` POWER (the same number as Activity Monitor's Energy Impact) tracks CPU %
for these processes.

## Ranked: the top energy users

| # | What | Measured | For a 1 h video |
|---|------|----------|-----------------|
| 1 | **Preview render** (software HEVC decode + software libx264, `preview/plan.rs clip_args`) | 300 s span: **61.8 s wall, 202.8 CPU-s** (3.3 cores). 8 clips at once (the app's pattern): **43.7 s, 273.7 CPU-s = 6.3 of 8 cores busy** | **~2,400–3,300 CPU-s (40–55 CPU-minutes), ~9–12 min with every core pinned**, every time it runs |
| 2 | **Transcription** (Parakeet on ONNX Runtime, CPU only) | app `--transcribe`, whole hour: **142 s wall, 375 CPU-s** (2.6 cores) | once per import |
| 3 | Playback decode (4K HEVC, hardware) | 60 s at 1×: 2.5 CPU-s (1 stream), 4.4 CPU-s (shown + twin) | small on CPU; GPU cost not separable (see limits) |
| 4 | Audio decode for the waveform (`audio.rs`) | whole hour: 5.0 s, 3.4 CPU-s | negligible |
| 5 | Thumbnail (`store/thumb.rs`) | 0.33 s, 1.2 CPU-s | negligible |
| 6 | App idle on the home window | app + its 3 WebKit helpers: POWER **0.3 total** over 30 s, ~30 idle wake-ups | negligible |

**The preview render is the heater: ~7–9× the CPU of transcription and far above everything else.**

## Why the preview render runs so much
- **On project open with no cuts, the one span is the whole hour** → a full 1 h re-encode (~2,400 CPU-s).
- **400 ms after every edit** (`src/ui/preview.js`), every kept span not yet cached is re-encoded. A clip is cached by
  (start, frame count), so trimming a span's end re-renders the *whole* span. User's own log (198 s clip): the same
  single span rendered in 27.8 s, then again in 51.3 s after an edit.
- **Up to 8 ffmpegs at once** (`preview/mod.rs` workers = cores, max 8): all cores pinned — that is the heat and fan.
- **The cache is wiped at every launch** (`main.rs` → `preview::clear`), so reopening a project re-renders everything.
- A render is killed when a newer edit starts, so work done for intermediate edits is thrown away.

## How much the fixes save (measured, same 300 s of 4K)
| Variant | Wall | CPU-s | vs today |
|---|---|---|---|
| Today: sw decode + libx264 | 61.8 s | 202.8 | — |
| `-hwaccel videotoolbox` decode + libx264 | 43.6 s | 88.8 | **−56 %** |
| hw decode + `h264_videotoolbox` encode | 43.4 s | 56.9 | **−72 %** |
| 8 at once, hw decode + hw encode | 27.5 s (vs 43.7) | 61.8 (vs 273.7) | **−77 %**, 37 % faster |

The remaining CPU in the hardware variant is the software 4K→720p scale; the bundled ffmpeg has no `scale_vt`, so
that cannot move to the GPU without a different ffmpeg build. Beyond these flags, the biggest saving is not rendering
at all: with no cuts (or for long untouched spans) the player can play the source itself, and the cache can survive
a relaunch (key it by source + span, which it already is) instead of being cleared.

**Transcription** could move to the Neural Engine/GPU (ONNX Runtime CoreML execution provider; `parakeet.rs load`
uses the default CPU provider), but at 375 CPU-s per hour it is the second-order item.

## Q1 shipped: measured
The preview now renders on VideoToolbox (`preview/plan.rs` `Encoder::Hardware`, probed once per run, libx264 as the
fallback). Measured with `measure/q1.js` (the shipped args, argument for argument) on the same 1 h 4K HEVC video:

| Run | Software (before) | Hardware (after) | Saving |
|---|---|---|---|
| One 300 s clip | 79.1 s wall, 230.1 CPU-s | 44.3 s wall, 55.3 CPU-s | **−76 % CPU**, 44 % faster |
| 8 clips at once (the app's pattern after a Magic Cut) | 66.9 s wall, 318.3 CPU-s | 30.3 s wall, 106.5 CPU-s | **−67 % CPU**, 55 % faster |

Quality: both clips have exactly 9000 frames for 300 s; SSIM of the hardware clip against the libx264 clip is 0.995
(visually the same). The hardware clip is larger (3 Mb/s fixed: 111 MB vs 24 MB for 300 s of this simple test
picture); it is a cache file cleared with the preview, never exported.

The machine was busier than in v1 (other work running: software took 230 CPU-s here vs 203 then), so the absolute
numbers differ from the table above; the before/after pairs ran back to back under the same load.

## B2 shipped: measured
Each imported video now gets one 720p H.264 editing proxy (`proxy/plan.rs`, VideoToolbox, a keyframe every second,
source frame times, sound copied), made once after import and kept in `~/Library/Caches/xyz.supercut.editor/proxy`.
Playback, the twin and the preview render read it; export still reads the source. Measured with `measure/b2.js`
(the shipped args) on the same 1 h 4K HEVC video, on top of Q1:

| Run | From the 4K source (Q1) | From the proxy (B2) | Saving |
|---|---|---|---|
| One 300 s preview clip | 47.6 s wall, 83.5 CPU-s | 21.7 s wall, 7.8 CPU-s | **−91 % CPU**, 54 % faster |
| 8 clips at once (after a Magic Cut) | 31.7 s wall, 100.6 CPU-s | 21.9 s wall, 8.6 CPU-s | **−91 % CPU**, 31 % faster |
| Playback, 60 s at 1x | 2.9 CPU-s | 1.0 CPU-s | **−65 %** |
| Playback, shown + twin | 6.3 CPU-s | 1.8 CPU-s | **−71 %** |

The cost, once per import: 559 s wall, 887 CPU-s for the hour (about 2.5x the transcription), 1.4 GB on disk.
It pays for itself after about 11 preview clips of 300 s, i.e. one full preview of the hour; every edit after that
is close to free. The proxy has the source's exact clock: 3600.03 s vs 3600.02 s, 108000 frames each. A preview clip
from the proxy matches one from the source at SSIM 0.999.

## Session measured: load a video, 3 cuts, play a bit (vs the 300 CPU-s target)
The ~2,800 CPU-s baseline came from ~10 minutes of real use (launch, load, cut, watch the CPU), not a 1 h video. The
real app can't be clicked from here (macOS UI scripting is not allowed: `UI elements enabled` = false, and the app
opens projects only by a click or key on Home), so `measure/session.js` replays the user's own project (app data
"AI Studio": one 198.5 s video, 3 cuts) with the app's exact ffmpeg commands, in the app's order, on a 198.5 s 4K HEVC
slice of the test video, then 30 s of playback. Old and new run back to back on the same machine (~5 min in all).

| Step (CPU-s) | Before Q1 + B2 | Now (main) |
|---|---|---|
| Proxy (made at load) | — | 38.2 |
| First preview on load (whole video, from the 4K source: the proxy isn't ready yet) | 132.8 | 42.8 |
| 3 cuts, one at a time (re-render + join) | 355.0 (131.7, 134.8, 88.5) | 24.0 (8.9, 9.0, 6.1; join 12.2) |
| Playback 30 s | 1.3 | 0.4 |
| Waveform + thumbnail | 1.5 | 1.6 |
| **Session total** | **490.6** (190 s wall) | **107.0** (115 s wall), **−78 %** |
| Words (on demand now; Generate / Magic) | +20.7 | +20.7 |

The app's own process and WebKit helpers are not in the totals (0.3 POWER at idle, see above). Our "before" is 491,
not 2,800: the user's session was longer, re-rendered more (renders killed by newer edits, every reopen re-renders)
and their machine/video differ. Scaling the user's number by the measured −78 % gives ~600 for their session today.
**Fair target: compare like with like — ≤ 300 CPU-s for this scripted session (now 107, met), or a tighter ≤ 60.**
What's left: the first preview from the source (40 %) and the proxy (36 %) — both paid once per video on load. Not
rendering a preview while there are no cuts (play the source) saves ~43; the join re-encodes all the sound each cut
(half of the cuts' 24).

## v4 shipped: no preview without a cut, sound joined as PCM (estimate from measured parts)
- **No first preview on load:** one video with no cuts plays its proxy or source as it is: −42.8 CPU-s.
- **Join:** sound kept as PCM in a .mov instead of AAC: 1.30 → 0.22 CPU-s per join (−83 %, `measure/join-sound.js`),
  same lengths to the frame. The session's ~12 CPU-s of join sound → ~2.
- **Session: 107 → ~54 CPU-s** (estimate: measured steps summed, session not re-run). What's left is mostly the proxy
  (38, once per video) and the cut re-renders.

The 1 h run (`scenario.js`, stopped as too slow) got through import + open: 3,271 CPU-s for an hour of 4K with
everything at once (proxy 1,206, first preview from source 1,286, words 772, waveform 6, thumbnail 1).

## What was looked for and not found
- No leftover or repeated ffmpeg jobs at idle; the app reaps strays from a crashed run at start (`jobs::reap`).
- No polling at idle: home window 0.3 POWER. Playback loops (`requestVideoFrameCallback` + rAF) stop on pause (code).
- Waveform/thumbnail work is tiny (seconds per hour of video).
- No battery throttling exists in code: the same 8-way render runs on battery.

## Limits (not measured, and why)
- **Editor idle / playback inside the real webview** and **timeline redraws**: the editor needs clicks in the UI and
  there is no automation hook here; playback was measured as the equivalent hardware decode only. The three full-res
  `<video>` elements (shown, twin, preview) are a code finding; their GPU share could not be separated because
  `ioreg` GPU use is machine-wide and other apps kept it at 28–60 % throughout.
- **Magic Cut (Claude CLI)**: not run — it spends the user's Claude tokens; it is a network wait, not local compute.
- The user's ~6000 Energy Impact is not reproduced as a number: with all 8 cores pinned, ffmpeg's `top` POWER here
  sits in the hundreds. The ranking by CPU-seconds above holds either way.
