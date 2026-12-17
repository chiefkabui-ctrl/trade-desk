# Trade Desk — Phase 1 Trading Journal Checklist

Standalone app: `E:\OpenCode\trade-desk` (product name **Trade Desk**, appId `com.tradedesk.widget`, data folder `%APPDATA%\Trade Desk`, own installer). Forked from Habit Tracker; trade-only scope (no habits, insights, meditation, plan, journal, affirmations, Morgan, vault).

## Scope guardrails

- [x] No broker, exchange, account, or platform integrations — generic manual trade records only.
- [x] Trade-only shell: reusable window/tray/settings/capture patterns kept; habits, insights, meditation, plan, journal, affirmations and Morgan removed.
- [x] Trade data stays local in `data.json`; never written into ChiefGPT journals or any vault.
- [x] Habit Tracker and its `release\` folder are untouched; Trade Desk has its own installer/portable build in `trade-desk\release\`.
- [x] Standalone identity: `Trade Desk` app name, userData folder, `com.tradedesk.widget`, own README/assets.

## 1. Data model & persistence

- [x] Trade types: `Trade`, `TradeMedia`, `TradeRule`, `TradeRuleCheck`, rule status / override.
- [x] `trades` in `AppData`, default data, load normalization, backup import/export compatibility.
- [x] Trade fields: id, date, timestamps, symbol, setup, direction, optional entry/exit values, notes.
- [x] Media fields: id, kind (`chart` / `entry` / `exit` / `clip`), relative file reference, name, timestamps, dimensions/bytes.
- [x] Optional entry/exit pairing: entry/exit fields can stand alone or be paired on one trade without losing either side; Unpair clears one side, Repair focuses the missing side.
- [x] Rules library: user-defined rules, add/edit/archive/restore/reorder/delete; no hardcoded strategy or broker rules.
- [x] Each trade snapshots the rules (and wording) it was judged against, so later rule edits/archives/deletes do not rewrite history.
- [x] Per-trade rule checks (`followed` / `broken` / unchecked) derive a status.
- [x] Status override: manual status overrides derived status, and can be cleared back to Auto/derived.
- [x] Remembered symbols/setups from saved trades offered as suggestion chips/datalist.
- [x] Deleting a trade removes only the record/references; attached files stay on disk unless removed explicitly (media removal offers "Also delete the file from disk", default off).

## 2. Electron backend, media & hotkeys

- [x] Backend module (`electron/capture.cjs`) for trade media paths, folder creation, safe filenames, and file operations.
- [x] Screenshots (PNG) write to `<media root>/<year>/<date>/images/` and are stored on the trade as relative references.
- [x] Clips (WebM recording + attached videos) write to `<media root>/<year>/<date>/clips/`.
- [x] Media root defaults to `Documents/Trade Desk Media` (customizable in Setup) — no ChiefGPT vault path.
- [x] Validate dates/paths against traversal; clear error results when capture/write fails.
- [x] Region capture: full-display overlay across monitors, drag selection, multi-DPI correct crop, Esc/right-click to cancel.
- [x] Hide the widget during capture and restore visibility/focus afterwards; own windows excluded from window picker; clip recording uses content protection.
- [x] Window capture: picker excludes widget/overlay windows, then captures the chosen window.
- [x] Full-display capture: captures the display under the cursor.
- [x] Clips: record/stop and save as playable WebM under the media folder; cancel removes the temp/partial file.
- [x] Capture/media operations exposed through preload APIs with typed `src/api.d.ts` contracts; `trade-media://` protocol serves files.
- [x] Register global shortcuts: `Cmd/Ctrl+Shift+T` region, `Cmd/Ctrl+Shift+2` window, `Cmd/Ctrl+Shift+3` full display, `Cmd/Ctrl+Shift+4` clip.
- [x] Hotkeys rebindable in Setup (show/hide + region/window/full/clip), persisted in settings, re-registered on startup/change, unregistered on quit.
- [x] Registration conflicts/failures surfaced in Setup; default show/hide shortcut is `Cmd/Ctrl+Alt+H` and can be rebound if another app already owns it.
- [x] Triggering a capture hotkey while hidden/collapsed opens the widget in full mode on the Trade tab with a fresh draft.

## 3. Trade tab & Trade view

- [x] Navigation is Trade / History / Rules; Setup is reached via the header gear (and tray). Tray/navigation events work.
- [x] Trade view quick capture actions (region first), window/display options, record clip, attach clip file.
- [x] Draft-first capture flow: capture/clip attaches media to a draft; save completes the trade; drafts persist and are clearly marked Unsaved draft / Editing saved trade.
- [x] Trade form: symbol, setup, direction, optional entry/exit, notes, rule checks, derived status + override.
- [x] Symbol/setup inputs show remembered suggestions (datalist + chips).
- [x] Rules management UI (add/edit/archive/reorder/delete) lives on the Rules tab, linked from the Trade rule-checks panel.
- [x] Media gallery on each trade draft: thumbnails, clip preview/open, show in folder, relabel kind, remove reference with confirmation (+ optional delete file).
- [x] Trade history list grouped by date, searchable, filterable by status and date, with edit/delete, rule status + override tag, and media indicators/thumbnails.
- [x] Empty states and validation (trade needs at least a symbol, note, or media) + saved-draft conflict guard.
- [x] Hybrid UI: large resizable dashboard and 320×140 mini widget with capture shortcuts and draft status; dark glass style preserved.
- [x] Always-on-top is a toggleable setting (default off) shared by the full dashboard and mini widget: header pin button, mini pin button, Setup "Pin on top" switch and tray checkbox all switch it on and off; state persists across mode switches/reloads.

## 4. Setup

- [x] "Trade capture" Setup section shows global hotkeys (show/hide + region/window/full/clip) with editable bindings, reset-to-defaults, and live registration status/conflict messages.
- [x] Media folder shown with open-folder, change-folder and use-default actions.
- [x] Setup reachable via header gear, tray, and navigation events.
- [x] Window options: pin on top (toggleable on/off for full and mini, default off), start at login, opacity, full/mini layout; local data export JSON/CSV, import, data folder, quit.

## 5. Verification & cleanup

- [x] `npm run build` passes and `node --check` passes for new/changed Electron modules.
- [x] Live `data.json` not present/untouched; all CDP tests run against a throwaway data folder (`TRADE_DESK_USER_DATA` in temp) and temporary media folder.
- [x] CDP-verify: Trade/History/Rules tabs; gear opens Setup; mini/full switching; always-on-top toggle for full and mini (+ persistence and Setup switch).
- [x] CDP-verify: create/edit/delete trade, persistence across reload, symbol/setup suggestions, optional entry/exit pairing + unpair/repair.
- [x] CDP-verify: rules library, snapshotted checks, derived status transitions, manual override + clear.
- [x] Verify capture outputs: region crop dimensions, window capture, full-display capture, cancel leaves no files, widget restored.
- [x] Verify screenshots/clips land under the temp media folder (never in any vault); clip record/stop WebM, clip cancel cleanup, media remove keep/delete file, delete trade keeps files.
- [x] Verify hotkey persistence/re-registration, conflict feedback and rebinding; OS-level hotkeys verified for hidden/collapsed capture, show/hide toggle and rebind.
- [x] Verify backup export JSON/CSV and import round-trip + invalid backup rejection through the UI/handlers (native file picker UI is unavailable in the automated test session, so the dialog result was substituted only for the test run and reverted).
- [x] Remove temp test data/media and stop the test Electron process; confirm no Trade Desk process or test data remains.
- [x] Built `release\Trade Desk Setup 0.1.0.exe` (NSIS) and `release\Trade Desk 0.1.0.exe` (portable) with electron-builder; no code signing configured.

## Defaults

- Rule status: **Followed** when every rule is checked followed; **Broken** when any rule is broken; **Unrated** when no rules are checked or no rules exist. Manual override wins until cleared.
- Screenshots are PNG; clips are WebM preferred.
- Hotkeys default to `CommandOrControl+Shift+T`, `CommandOrControl+Shift+2`, `CommandOrControl+Shift+3`, `CommandOrControl+Shift+4`.
- Trades are local-only widget data and are not written into ChiefGPT journals.
