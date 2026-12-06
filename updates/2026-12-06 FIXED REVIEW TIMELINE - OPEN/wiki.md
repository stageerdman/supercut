# Fixed review timeline: wiki

- **A view that follows playback and a view that frames a question fight.** Paging at 90 % is right for watching the
  whole video and wrong for review, where the view belongs to the block. Pick one owner per mode.
- **Patches like "+1 so it doesn't page at 90 %" are a smell**: the rule beneath was wrong for that mode.
- **A mode shouldn't make selections of its own** if a key acts on the selection: review's auto-ring made ⌫ mean
  "put back" when the user meant "cut what I selected".
- **Group by the user's model, not a cap**: the user sees cuts whose windows touch as one thing, however many.

## Found while building (2026-12-06)
- **Hold the current block by a key, not an index.** An edit can regroup the blocks before it; `at` alone then points
  at a different block. The session keeps the block's first cut key and re-finds it after every outside edit.
- **Cuts made during review belong to every set.** Magic's cuts and the Unapproved snapshot filter what existed at
  start; a cut you just made has to show up wherever you are, or ⌫ seems to do nothing.
- **Paging needs one flag, not geometry.** `timeline.reviewing` (set by the control on start / leave) is the whole fix
  for the jump; framing happens only on a new block, or when the block left the view.
- **600 pt/s** (a frame is 20 pt) needed no new tick step: `tickStep` already lands ≥ 64 pt.

## Released (2026-12-06)
- Shipped in **0.1.18** (`npm run release -- 0.1.18`), live at https://magiccut.erdman.xyz; DMG in
  `dist/MagicCut_0.1.18.dmg`. `check-shared-dmg.js 0.1.18 --older dist/older/MagicCut_0.1.17.dmg` (in the CHECK FOR
  UPDATES update) proves the live 0.1.17 build finds 0.1.18 through Settings' check and installs it.
