# Trade Desk

<img src="assets/icon.png" width="84" align="right" alt="Trade Desk logo" />

[![Download for Windows](https://img.shields.io/badge/Download%20for%20Windows-v0.1.0-2ea44f?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/chiefkabui-ctrl/trade-desk/releases/download/v0.1.0/Trade.Desk.Setup.0.1.0.exe)
[![Download Portable](https://img.shields.io/badge/Download%20Portable-v0.1.0-0284c7?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/chiefkabui-ctrl/trade-desk/releases/download/v0.1.0/Trade.Desk.0.1.0.exe)

A standalone, local-first desktop trading journal with fast chart capture, screen clips, a per-trade rules checklist, and a hybrid window (large resizable dashboard or floating mini widget). Runs on **Windows**, **macOS**, and **Linux**.

Trade Desk is intentionally trade-only and generic: there are no broker, exchange, account, or platform integrations, and nothing is written into ChiefGPT journals or vaults.

## Download

Prebuilt Windows builds (v0.1.0):

| Build | Download |
| --- | --- |
| Installer (NSIS) | [Trade Desk Setup 0.1.0.exe](https://github.com/chiefkabui-ctrl/trade-desk/releases/download/v0.1.0/Trade.Desk.Setup.0.1.0.exe) |
| Portable (no install) | [Trade Desk 0.1.0.exe](https://github.com/chiefkabui-ctrl/trade-desk/releases/download/v0.1.0/Trade.Desk.0.1.0.exe) |
| Checksums | [SHA256SUMS.txt](https://github.com/chiefkabui-ctrl/trade-desk/releases/download/v0.1.0/SHA256SUMS.txt) |

All builds: [GitHub Releases](https://github.com/chiefkabui-ctrl/trade-desk/releases).

### Google Drive mirror

The same three files are also mirrored in a public Google Drive folder: [`Trade Desk` on Google Drive](https://drive.google.com/drive/folders/1ICK7KTcZPZSWLthKe26hDjTh1P3O4PgJ).

| Build | Drive link |
| --- | --- |
| Installer (NSIS) | [Trade Desk Setup 0.1.0.exe](https://drive.google.com/file/d/1TypZPgNm9_s23srgvtQrJJITgpuqTndU/view?usp=sharing) |
| Portable (no install) | [Trade Desk 0.1.0.exe](https://drive.google.com/file/d/1swMWdN6HJNnUBFSJPgIcKBE_ecD8sQCm/view?usp=sharing) |
| Checksums | [SHA256SUMS.txt](https://drive.google.com/file/d/1aqtM0JBSZxpvq8AYBSf__m4Dak2J35nm/view?usp=sharing) |

Google Drive shows a virus-scan warning ("Download anyway") for files over 100 MB, so both executables trigger it. GitHub Releases is the primary download; use Drive as a mirror.

These builds are unsigned, so Windows SmartScreen may show "Unknown publisher" — choose **More info → Run anyway**, then verify the download against `SHA256SUMS.txt`:

```powershell
Get-FileHash ".\Trade Desk Setup 0.1.0.exe" -Algorithm SHA256
```

## What it does

- **Hybrid window**: frameless, translucent card. Opens as a large resizable dashboard and collapses to a compact floating mini widget with one-click capture shortcuts. Both modes share an always-on-top **Pin on top** toggle (header pin button, mini pin button, Setup switch, or tray menu); it is off by default and can be switched on and off at any time.
- **Draft-first capture**:
  - **Region** (`Ctrl/Cmd+Shift+T`, default): full-display overlay on every monitor; drag a rectangle; `Esc` or right-click cancels. Multi-DPI correct crop.
  - **Window** (`Ctrl/Cmd+Shift+2`): picker excludes Trade Desk's own windows, then captures the chosen window.
  - **Full display** (`Ctrl/Cmd+Shift+3`): captures the display under the cursor.
  - **Record clip** (`Ctrl/Cmd+Shift+4`): pick a screen or window and record a WebM clip; stop to attach to the draft or cancel to discard.
  - **Attach clip file**: copies an existing video file into the media folder.
  - Captures attach to a saved draft immediately; the widget hides/restores itself around captures so it never ends up in a screenshot.
- **Trades**:
  - fields: date, symbol, setup, direction, optional entry/exit price & time, notes.
  - **Entry & exit pairing is optional**: fill either side alone or both; "Unpair entry/exit" clears one side while keeping the other, and "Repair" focuses the missing side.
  - **Remembered symbols and setups** are offered as recent chips and input suggestions from prior saved trades.
  - **Media gallery** per trade: thumbnails, clip play/open, relabel chart/entry/exit, show in folder, and remove reference. Removing a reference keeps the file on disk unless "Also delete the file from disk" is checked.
- **Rules library**:
  - add, edit, reorder, archive/restore, delete rules; no hardcoded strategy or broker rules.
  - Each trade **snapshots** the rule text it was judged against, so later rule edits, archives, or deletions never rewrite saved history.
  - Per-trade checks: **Followed** / **Broken** / unchecked.
  - **Derived status**: *Broken* if any rule is broken; *Followed* if every rule is checked followed; otherwise *Unrated*.
  - **Manual override** (Followed / Broken / Unrated) wins until cleared back to **Auto** (derived).
- **History**: grouped by date, searchable, filterable by status and exact date; edit/delete trades. Deleting a trade removes only the record/references; media files stay on disk.
- **Setup**: pin on top, start at login, opacity, full/mini layout, rebindable global hotkeys (show/hide + captures) with live registration status + reset-to-defaults, media folder picker, local data export (JSON/CSV), backup import, data folder shortcut, and quit.
- **Local data**: stored in `data.json` with daily backups in the Trade Desk app data folder. Trade data is never written into ChiefGPT journals.

## Install / run

Requires Node.js 20+ for development.

```bash
npm install
npm run dev      # Vite + Electron dev with --dev
npm run build    # type-check + production renderer bundle
npm start        # run Electron against dist/
```

Packaging scripts:

```bash
npm run dist:win     # NSIS installer + portable exe
npm run dist:mac     # dmg + zip
npm run dist:linux   # AppImage + deb
```

Windows artifacts are in `release\` (`Trade Desk Setup 0.1.0.exe` and `Trade Desk 0.1.0.exe` portable). They are unsigned unless a signing certificate is configured.

## Global shortcuts

| Action | Default | Notes |
| --- | --- | --- |
| Show / hide widget | `Ctrl/Cmd + Alt + H` | Rebindable in Setup |
| Capture region | `Ctrl/Cmd + Shift + T` | Rebindable in Setup |
| Capture window | `Ctrl/Cmd + Shift + 2` | Rebindable in Setup |
| Capture full display | `Ctrl/Cmd + Shift + 3` | Rebindable in Setup |
| Record clip | `Ctrl/Cmd + Shift + 4` | Rebindable in Setup |

Hotkeys use Electron accelerator syntax. Triggering a capture hotkey while Trade Desk is hidden or collapsed opens the full dashboard on the Trade tab and attaches the result to a fresh draft (or the current draft). Setup shows live registration status and surfaces conflicts, and any hotkey — including show/hide — can be rebound or reset to defaults.

## Media locations

- Screenshots (PNG): `<media root>/<year>/<YYYY-MM-DD>/images/trade-<stamp>-<region|window|display>.png`
- Clips (WebM recorded, or copied attached video): `<media root>/<year>/<YYYY-MM-DD>/clips/`
- Default media root: `Documents/Trade Desk Media` (customizable in Setup -> Media storage).
- Media is referenced by relative path from the media root and served to the renderer through a `trade-media://` protocol.

## Data locations

- Windows: `%APPDATA%\Trade Desk\data.json` (+ `backups\data-<date>.json`, last 14 daily backups)
- macOS: `~/Library/Application Support/Trade Desk/`
- Linux: `~/.config/Trade Desk/`

Trade Desk uses its own app identity (`Trade Desk` / `com.tradedesk.widget`), data folder and installer, separate from Habit Tracker. Package metadata lives in `package.json`; icons are generated with `npm run icons`.
