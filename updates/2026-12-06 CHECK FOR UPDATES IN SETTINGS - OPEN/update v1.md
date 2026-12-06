# Check for updates in Settings — v1

Goal: a last **Updates** section in the gear panel (design/updates-in-settings.md, Jony): the installed version, a
manual **Check for updates**, **Update to X** (download with progress), **Restart to update**, and plain errors when
offline. It is a second view of the one updater the DMG feature shipped (updates/2026-11-25 DMG AND AUTO-UPDATES):
the toolbar pill and the section share one state, so a download started in either shows in both.

## Roadmap

### Phase 1 — Rust: `update_check_now`
- `updates::check_now`: a fresh look at the manifest that only reports (`null | {version, notes, date}`) or rejects
  with a plain message. Never downloads. Waits for a look already running instead of starting a second one. An
  update already downloading or ready is returned as is.
- New `Phase::Available`: found by a manual check, not downloading. `update_install` starts its download (same path
  as a failed download's retry).
- `--check-for-updates` CLI mode: runs check_now then install in the app with no window, so a release (and the e2e)
  can prove the manual path without clicking.
- Tests: `state.rs` unit tests for the new transitions (found → Available → install starts it; check error keeps
  the state; up to date clears a stale Available).

### Phase 2 — JS: one updater, two views
- `src/ui/updater.js`: the state machine pulled out of `createUpdatePill` (check, checkNow, install, restart,
  progress, error, lastCheck). `update.js` becomes a view that subscribes.
- Tests: the existing pill tests keep passing unchanged in behaviour; new updater tests (manual check shows the
  pill, errors with the panel open skip the banner).

### Phase 3 — JS: the Updates section
- `src/ui/updates-section.js`: pure `updatesSectionView(state)` (states 1–10 of the spec) and `mountUpdates`.
  Mounted last in the gear panel; `lastCheck` reset when the panel closes; version from `getVersion()`.
- Tests: the view state by state, progress with/without total, notes 0/1/5 lines, the 600 ms minimum Checking time,
  focus kept via aria-disabled, the command registered in Rust.

### Phase 4 — End to end
- Local: an older build (0.1.16 + this work) served a newer one (0.1.17) from a local manifest, run with
  `--check-for-updates`: it must find, download, verify and install it (Info.plist reads the new version). Offline
  (server down) it must fail with a plain message and exit 1.
- `npm run app`: Start opens the newest build.

## Status
- [x] Phase 1 — `check_now` + `Phase::Available` + `update_check_now` + `--check-for-updates`; 3 new state tests.
- [x] Phase 2 — `src/ui/updater.js` (shared state, `checkNow`, `settings(open)`, `error`, `lastCheck`); pill is a view; 4 new tests.
- [x] Phase 3 — `src/ui/updates-section.js` (pure `updatesSectionView`, states 1–10; `mountUpdates`), last in the gear
  panel; `downloadProgress` shared with the pill; 9 new tests (test/updates-section.test.mjs).
- [x] Phase 4 — `e2e-check-now.js` (this folder) PASS on 2026-12-06: release 0.1.16 run with `--check-for-updates`
  and nothing listening exited 1 with "Couldn't update Magic Cut. Check your internet connection and try again. (…)",
  app unchanged; then served 0.1.17 locally, it printed `{"version":"0.1.17",…}`, exited 0, Info.plist reads 0.1.17.

## Decisions
- The background download at launch stays (Pixel's call in the DMG update). The manual check only reports; if the
  next scheduled look (6 h) finds an Available update, it downloads it in the background, as before.
