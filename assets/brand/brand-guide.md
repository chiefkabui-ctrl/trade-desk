# Trade Desk — Brand Guide

**Concept:** Candlestick Check — a checkmark whose long arm rises into a candlestick. Trading plus discipline in one mark.

![Trade Desk brand preview](preview.png)

## Palette

| Role | Hex | Notes |
| --- | --- | --- |
| Ink (tile base) | `#0B1220` | App background |
| Tile top (gradient start) | `#121E30` | Top-left of the tile gradient |
| Check / ink text | `#EEF2EA` | Checkmark on dark; wordmark on dark |
| Accent — ice blue | `#7DD3FC` | Candle body + wicks |
| Muted text | `#8F9AA4` | Taglines, secondary copy |
| Light tile (marketing) | `#F5EFE6` | Light variant background |
| Light accent | `#0EA5E9` | Candle on light backgrounds |

## Construction

- **Master canvas:** 1024 × 1024.
- **Tile:** rounded square, inset 24 px each side, corner radius 215 px (22%).
- **Shared family skeleton:** the checkmark is identical in Trade Desk and Habit Tracker —
  points `(302, 538) → (456, 691) → (722, 364)` on the 1024 grid, stroke 97 px, round caps and joins.
- **Apex motif:** a candlestick replaces the top-right check tip — body 87 × 179 px at x 722, 17 px corner radius,
  wick 16 px wide extending above and below the body.
- **Small sizes (≤ 32 px):** wicks are dropped and the body is widened/shortened so the accent still reads as a block of color.

## Clear space & minimum size

- Keep at least half the tile corner radius (≈ 100 px at 1024) clear around the tile.
- App icon minimum: **16 px** (use `icon-16.png` / the 16 px entry in `icon.ico`).
- Tray icon minimum: **16 px**; designed for 16/24/32 px at 100–200% Windows scaling.
- Do not place the dark tile on a dark background without a subtle outline; use `icon-light.svg` on busy/dark imagery.

## Files

| File | Use |
| --- | --- |
| `icon.svg` | Vector master (dark tile) |
| `brand/icon-light.svg` | Vector, light/marketing variant |
| `icon.png` | 1024 px master raster |
| `icon-{512,256,128,64,48,32,24,16}.png` | Fixed-size exports |
| `icon.ico` | Windows exe, installer, shortcut (16–256 px) |
| `icon.icns` | macOS app icon (16–1024 px) |
| `tray.png`, `tray@2x.png` | Windows/Linux system tray (32/64 px, ice-blue disc) |
| `trayTemplate.png`, `trayTemplate@2x.png` | macOS menu-bar template (black + alpha) |
| `brand/trade-desk-lockup.svg` | Icon + wordmark + tagline |
| `brand/preview.png` | Size and tray proof sheet |

## Wordmark

- Typeface: **Inter** (Semibold for the name, Medium for the tagline) — falls back to Segoe UI/Arial.
- Tracking: slightly tight (`-2` at 92 px).
- Tagline: *Capture. Check. Review.*

## Do / Don't

- **Do** keep the check large and dominant; the candle is an accent, not the main shape.
- **Do** use the same check skeleton if new marks are added to the family.
- **Don't** outline, add drop shadows, rotate, or recolor the check away from off-white/ink.
- **Don't** add text or extra symbols inside the tile — the mark must survive 16 px.
- **Don't** stretch or re-proportion; regenerate with `npm run icons` (`scripts/make-icon.mjs`).

## Regenerating

```bash
npm run icons
```

`scripts/make-icon.mjs` is the single source of truth for all icon, ICO, ICNS and tray files. `brand/` SVGs and this guide are maintained alongside it.
