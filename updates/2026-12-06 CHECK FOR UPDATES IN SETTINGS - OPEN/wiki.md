# Check for updates in Settings: what we learned

Builds on `updates/2026-11-25 DMG AND AUTO-UPDATES - OPEN/wiki.md` (release, keys, Cloudflare).

## Where things are
- Rust: `updates::check_now` (only reports, never downloads; `Phase::Available`), command `update_check_now`;
  `update_install` starts an Available download. CLI `supercut --check-for-updates` = check_now + install, no window:
  prints the found update as JSON (`null` if up to date) and exits 0, or prints the plain message and exits 1.
- JS: `src/ui/updater.js` is the one state; the toolbar pill (`update.js`) and the Settings section
  (`updates-section.js`, pure `updatesSectionView`) are views of it.

## End to end (local)
1. `npm run release -- --local http://localhost:3277`
2. `node "updates/2026-12-06 CHECK FOR UPDATES IN SETTINGS - OPEN/e2e-check-now.js" --keep-old` (→ `dist/e2e/old.tar.gz`;
   the next release wipes `dist/bucket`, so keep it first)
3. `npm run release -- <newer> --local http://localhost:3277`, then `git checkout package.json src-tauri/Cargo.lock
   src-tauri/Cargo.toml src-tauri/tauri.conf.json`
4. `PORT=3277 node "updates/2026-12-06 CHECK FOR UPDATES IN SETTINGS - OPEN/e2e-check-now.js" <newer>`: offline run
   first (exit 1, plain message, app unchanged), then online (exit 0, Info.plist reads `<newer>`).

## Gotchas
- Debug builds reject `update_check_now` with "updates only work in the installed app": no bundle to replace.
- The install looks at `latest.json` a second time (the plugin needs its own `Update` handle), so the e2e logs two GETs.
