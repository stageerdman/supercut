# Energy v3: build B2, a light editing proxy once per import

**Goal (report B2):** each imported video gets one small editing copy (the proxy): at most 720p, H.264 on the media
engine (`h264_videotoolbox`), a keyframe every second, the source's own sound, the source's own clock (time t in the
proxy is time t in the source). It is made once and kept on disk across launches. Playing, the twin, seeking and the
preview render read the proxy instead of the 4K source; export keeps the full source. Built on Q1 (v2).

Why: playback no longer decodes 4K, a seek lands within a second (keyframes 1 s apart, not up to 20 s), and every
preview render decodes 720p and does no 4K→720p scale (the CPU left after Q1).

## Phases
1. **Plan (this file).**
2. **Proxy plan, pure** (`src-tauri/src/proxy/plan.rs`): the proxy's name (source path + size + modified time + a
   version, so an edited or moved file gets a new one), its frame (reuse `preview::plan::frame`), its ffmpeg args
   (hardware decode and encode, same frame times, sound copied, keyframe every second, `+faststart`).
   *Tests:* args; the name changes with the file and the version only.
3. **Make it, once** (`src-tauri/src/proxy/mod.rs`): `make(ffmpeg, source)` → the proxy file, through a temp (a
   reader never sees half), one at a time, cached in `~/Library/Caches/xyz.supercut.editor/proxy` (never cleared at
   start). Software encode only if VideoToolbox is missing (`preview::encoder`). A Tauri command `proxy`.
   *Tests:* a real ffmpeg run on a test clip: same length and frame times as the source, keyframes ≤ 1 s apart;
   made once (second call reuses it).
4. **Play from it** (JS): the part gets `proxy` when ready; `mediaOf` → the file to *play* prefers the proxy (swapped
   sound still wins: its file has the new sound). Rust `kept_spans` for the preview uses the proxy when it exists.
   Export keeps the source.
   *Tests:* mediaOf picks; preview spans read the proxy; export spans the source.
5. **Measure** with the same 1 h 4K harness (`measure/b2.js`, the app's real args): proxy cost once; preview render
   from the proxy vs from the source (Q1); playback decode of proxy vs source.
6. **Ship:** `npm test`, `npm run install-app`, note the saving in `findings.md`.

## Decisions
- The twin and the preview stay: they still hide the short seek; removing them is a later step if the proxy
  makes them unneeded (report: "the cut problem mostly goes away").
- Until the proxy is ready, everything plays from the source as today.

## Status
- Phase 1 done.
- Phases 2–4 done: proxy plan, make + `proxy` command, player and preview read it (export reads the source).
- Phase 5 done (`measure/b2.js`, `results-b2.json`): preview render from the proxy −91 % CPU, playback −65 %
  (−71 % with the twin); one-time cost 887 CPU-s and 1.4 GB per hour of 4K; same clock and frame count as the source.
- Phase 6 done: tests pass (496 UI, 240 Rust), app installed. Not yet done: the proxy cache is never pruned.
