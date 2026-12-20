# Trade Desk — Brand Guide

**Concept:** Desktop Monitor + Candlesticks — a cream computer monitor and stand with a small rising chart on screen: four alternating **up** and **down** candlesticks. Trading at your desk, in one mark.

![Trade Desk brand preview](preview.png)

## Palette

| Role | Hex | Notes |
| --- | --- | --- |
| Ink (tile base) | `#0B1220` | App background |
| Tile top (gradient start) | `#121E30` | Top-left of the tile gradient |
| Monitor / cream | `#EEF2EA` | Monitor outline, stand, wordmark |
| Accent — ice blue | `#7DD3FC` | **Up** candles |
| Rose | `#FDA4AF` | **Down** candles |
| Muted text | `#8F9AA4` | Taglines, secondary copy |
| Light tile (marketing) | `#F5EFE6` | Light variant background |
| Light up candle | `#0EA5E9` | Up candles on light backgrounds |
| Light down candle | `#E11D48` | Down candles on light backgrounds |

## Construction

- **Master canvas:** 1024 × 1024.
- **Tile:** rounded square, inset 24 px each side, corner radius 215 px (22%).
- **Monitor:** rounded screen outline 717 × 512 px (x 154, y 184, radius 80, stroke 59 px cream),
  a 108 × 123 px neck and a 317 × 63 px rounded base. The screen interior stays the dark tile so the candles pop.
- **Candles:** four inside the screen at x = 0.310, 0.437, 0.563, 0.690 of the canvas, bodies 72 px wide with 19 px corner radius,
  wicks 17 px wide. They alternate **up (ice blue) / down (rose) / up / down** and step upward from left to right.
- **Small sizes (≤ 32 px):** simplified to three chunkier candles (up, down, up) to stay legible at 16 px.
- **Tray icons:** circular ice-blue disc with the monitor + candles cut out in ink, so the shape reads at 16 px.
- **macOS template:** pure black + alpha silhouette of the monitor and candles.

## Clear space & minimum size

- Keep at least half the tile corner radius (≈ 100 px at 1024) clear around the tile.
- App icon minimum: **16 px** (use `icon-16.png` / the 16 px entry in `icon.ico`).
- Tray icon minimum: **16 px**; designed for 16/24/32 px at 100–200% Windows scaling.
- Use `brand/icon-light.svg` on busy or dark imagery where the dark tile would disappear.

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

- **Do** keep the monitor outline cream and the candles inside the screen; up = ice blue, down = rose.
- **Do** keep the candles alternating and stepping upward so the icon reads as a market chart.
- **Don't** outline, add drop shadows, rotate, or recolor the monitor away from cream/ink.
- **Don't** add text, axis labels, or extra symbols inside the tile — the mark must survive 16 px.
- **Don't** stretch or re-proportion; regenerate with `npm run icons` (`scripts/make-icon.mjs`).

## Regenerating

```bash
npm run icons
```

`scripts/make-icon.mjs` is the single source of truth for all icon, ICO, ICNS and tray files. `brand/` SVGs and this guide are maintained alongside it.
