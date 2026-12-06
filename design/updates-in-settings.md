# Updates — a section in Settings

Author: Jony · 2026-12-06 · Status: **spec**. Feature: Check for updates in Settings.
Part of `design/settings.md` (the gear panel's sections). Builds on `design/update-prompt.md` (the toolbar pill).
Checked against `design/user-model.md` ("Updating": *get the newest version without losing my place*; "Ignore: settings").

## User goal
**"Which version do I have, and is there a newer one? If so, get it now."** Rare. They come because someone said
"0.2 is out", because the pill didn't show yet, or because we asked "which version are you on?" One glance answers
the first question; one click answers the second; two more clicks finish the job, all without leaving the panel.

## What I removed, and why
| Removed | Why |
|---|---|
| A second update system | The pill and this section are **two views of one updater state**. A download started in either shows in both. No chance of two downloads or two truths. |
| An "Automatically check for updates" switch | The launch check is silent and costs nothing. A switch is a choice nobody needs to make. |
| "Last checked: …" | The app checks at every launch, so the answer is always "today". The version and a fresh check say more. |
| A "Skip this version" / "Later" button | Ignoring it is later. Same as the pill. |
| A release-notes window or link | The short notes fit in the section (3 lines). That's all a minor update needs. |
| A confirm before download or restart | The click is the confirm. Restart saves the project first, so nothing is lost. |
| An error banner while the panel is open | The section says it in place, where the click was. The banner is for when the panel is closed (the pill's case). |
| A "Check for Updates…" item in the app menu | Not asked for, and the gear is where they're told to look. Add it only if people look for it there (A48). |
| Changing the earlier "no check-for-updates menu" decision quietly | The user asked for this. `design/settings.md` and `design/update-prompt.md` get one line pointing here. |

## Where
The **last** section of the gear panel, under Help. Order = how often people come for it: Rules, Usage, Help,
Updates. Same `section({ title, aside, hint, body })` component; no new component.

```
┌──────────────────────────────┐
│ …Help section…               │
│ ──────────────────────────── │
│ Updates        Version 0.1.16│  title bodyStrong · aside body textSecondary, tabular numbers
│ Magic Cut is up to date.     │  hint: the status line (body textSecondary), hidden when empty
│ [ Check for updates ]        │  secondary button + status area to its right
└──────────────────────────────┘
```

- **Aside** always shows the installed version: `Version 0.1.16`. Selectable text (so they can copy it to us). It
  never changes while the app runs.
- **Hint** is the one status line. Empty (hidden) until something worth saying happens.
- **Body** is one row: the button, left-aligned, then the **status area** to its right (gap 12, fills the rest of the
  row). Same shape as Help's "Send debug report" row, so the panel reads as one family.
- Button: the standard secondary button (`raised`, `text`, 28 pt tall, radius 6, padding 0 × 12). **Never accent**:
  it's not the panel's main action, and accent stays for Magic, the playhead and cuts.
- **One button, its label changes with the state.** No second button ever appears. It has a minimum width of 136 pt,
  so short labels don't shrink it and the row doesn't jump (the row is fixed at 28 pt).

## Flow
Usual: open gear → read `Version 0.1.16` → done (no click).
Checking: **Check for updates** → `Checking…` → up to date (stop) **or** → **Update to 0.2.0** → bar fills →
**Restart to update** → saves, relaunches into 0.2.0.
If the launch check already found an update, the section opens straight in *available* (or *downloading* / *ready*):
nothing to check, the next step is already the button.

## States — every one, with its copy
`0.1.16` = installed version, `0.2.0` = the new one. "Notes" = the update's notes, trimmed.

| # | State | Hint (status line) | Button | Status area (right of button) |
|---|---|---|---|---|
| 1 | **Idle** (nothing known yet, or launch check found nothing) | — (hidden) | Check for updates | — |
| 2 | **Checking** | — | Checking… (disabled) | small spinner, 12 pt, `textSecondary` |
| 3 | **Up to date** | Magic Cut is up to date. | Check for updates | — |
| 4 | **Available** | Notes, max 3 lines, cut with … (full text in the hint's `title`). No notes: `Magic Cut 0.2.0 is available.` | Update to 0.2.0 | — |
| 5 | **Downloading**, size known | You can keep working while it downloads. | Updating… (disabled) | bar, max 160 pt, then `42 %` |
| 5b | **Downloading**, size unknown | You can keep working while it downloads. | Updating… (disabled) | `12 MB` (no bar) |
| 6 | **Ready** | Magic Cut 0.2.0 is ready. Restarting saves your work first. | Restart to update | — |
| 7 | **Restarting** | — | Restarting… (disabled) | spinner |
| 8 | **Check failed** | Couldn't check for updates. Check your connection and try again. | Check for updates | — |
| 9 | **Download failed** | Couldn't download Magic Cut 0.2.0. ‹reason›. Try again. | Update to 0.2.0 | — |
| 10 | **Restart failed** | Couldn't restart. ‹reason›. Try again, or quit and reopen Magic Cut. | Restart to update | — |

Copy rules:
- The retry is always **the same button with the same label** as the step that failed. The hint says "try again"; a
  separate "Try again" button would be a second button for the same action.
- ‹reason› is Rust's plain message, shown as-is, with its first letter capitalised and no trailing period doubled. If it
  is empty, drop it.
- No exclamation marks, no "Oops", no "Great news". Version numbers without a "v".
- State 3 and 8 last until the panel closes; reopening shows state 1 again. 4–7 and 9–10 are the updater's real state
  and survive closing and reopening the panel (and the reload on going Home, like the pill).

## Interaction details
- **Check is honest.** Clicking always asks the server again (a fresh look), even if the launch check ran. If an
  update is already downloading or ready, there is no "Check" button to press: the section already shows 5 or 6.
- **Minimum "Checking…" time 600 ms.** A 50 ms flash of "Checking…" then "up to date" looks like nothing happened.
  The wait is padded, never the result.
- **Up to date is quiet.** No checkmark, no colour. A plain sentence.
- **The pill follows.** A manual check that finds 0.2.0 also shows the pill (state *available*). A download started
  here fills the pill too, and the reverse.
- **Errors:** with the panel open, failures show only in the hint (states 8–10). With it closed, the pill's existing
  path stays (error banner + Try again). A failure that happened while closed shows in the hint too when the panel is
  next opened (state 9), so the reason isn't lost.
- **Focus** stays on the button through every state (it's never removed, only disabled while busy; disabled buttons
  keep focus via `aria-disabled`, not `disabled`, so the focus ring doesn't jump to the panel).
- **Motion:** the hint and the status area swap text with a 120 ms opacity fade. The bar's width animates linearly
  between progress events. Reduce Motion: no fade, the bar jumps.

## Accessibility
- The hint is `role="status"` (`aria-live="polite"`), so VoiceOver reads "Magic Cut is up to date." etc. without
  moving focus. Progress is **not** announced each percent: the bar is `role="progressbar"` with `aria-valuenow`, and
  only the start ("You can keep working…") and the end (state 6) are announced.
- The button's accessible name is its label. While busy: `aria-disabled="true"`, label still read ("Updating…").
- The section is labelled by its title (`aria-labelledby="updates-title"`); the hint is its description.
- Tab order: rules box → usage list (if it scrolls) → Send debug report → **Check for updates**.
- Contrast: all text is `text` / `textSecondary` on `surface`, already checked in `design/visual-system.md`. Tap
  target 28 pt tall. The button has `min-width: 136pt`, so every label fits and the button keeps its width as the
  label changes (Check for updates → Checking… → Updating…).

## Built in (proposal for Frontend and Rust)
**One updater, two views.** Pull the state machine out of `createUpdatePill` into `src/ui/updater.js`:
`createUpdater({ invoke, listen, storage, beforeRestart })` → `{ state, subscribe(fn), check(), checkNow(), install(), restart() }`.
- `update.js` (the pill) becomes a view: subscribes and paints, as today. Its existing tests keep passing.
- New `src/ui/updates-section.js`: `mountUpdates(updater, version)` → one `section(...)`, stacked last in the gear
  panel next to `rules.js`, `usage.js`, `debug-report.js`.
- A pure `updatesSectionView(state)` → `{ hint, hintTitle, label, busy, pct, amount, spinner }`, one row per table line
  above. Test it state by state (1–10), plus: progress with and without `total`; notes empty, one line, five lines;
  manual check finding an update moves the pill to *available*; error with the panel open doesn't call `onError`
  (no banner).
- `error` and `lastCheck` (`'none'|'up-to-date'|'failed'`) join the shared state; `lastCheck` is reset when the panel
  closes.
- Version: `window.__TAURI__.app.getVersion()` (reads `tauri.conf.json`, nothing new in Rust).

**Rust contract (one new command):**
- `update_check_now` → `null | { version, notes, date }`, or **rejects with a plain message** (unlike `update_check`,
  which stays silent for the launch check). It **only reports**: it never starts a download, so a found update
  waits for the person's click (state 4). Only `update_install` (the **Update to 0.2.0** button) starts the download.
  If a look is already running it waits for that answer instead of starting a second one. If an update is already
  downloading or ready, it returns that update, and the section shows state 5 or 6 from the shared updater state.
- `update_install`, `update_restart`, `update://progress`: unchanged.

## Assumptions
| # | Assumption | Quick check |
|---|---|---|
| A47 | People who open Updates mostly find "up to date", because the launch check and the pill already did the work | Log manual-check results: up to date vs. found |
| A48 | The gear is where people look for "check for updates" (not the Magic Cut menu) | When we say "check for updates", watch where the first 3 people go |
| A49 | 3 lines of notes are enough; nobody wants a full changelog in the app | Count requests for "what changed?" after a release |
