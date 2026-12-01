# Symbol libraries

Each folder is one library: a `library.json` plus one SVG per symbol. PlanBid loads every
library in this folder at build time; no code changes are needed to add one.

## Adding a symbol

1. Draw it on a **24 × 24** grid (`viewBox="0 0 24 24"`), centered, using
   `stroke="currentColor"` and `fill="none"` (or `fill="currentColor"` for solid parts) so
   PlanBid can color it.
2. Use only these elements: `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`,
   and single-line `text`. No gradients, images, masks, transforms or styles. This keeps
   symbols crisp at any zoom and exportable to PDF.
3. Add an entry to `library.json`:

   | Field               | Meaning                                            |
   | ------------------- | -------------------------------------------------- |
   | `id`                | Unique, `<library>.<name>`                         |
   | `name`              | Shown in the palette                               |
   | `category`          | Groups symbols in the palette                      |
   | `svg`               | File name in this folder                           |
   | `tagPrefix`         | Auto-numbered tags, e.g. `SPK` → SPK-01, SPK-02    |
   | `defaultLaborHours` | Optional, used for labor estimates later           |
   | `defaultSystem`     | Optional, pre-fills the device's system            |
   | `paperSize`         | Optional drawn size in points (default 16 ≈ 0.22") |

4. Run `npm test`. A test checks every library for missing files, duplicate ids and
   unsupported SVG features.

## How a library looks

Set at the top of `library.json`:

| Field            | Meaning                                                                     |
| ---------------- | --------------------------------------------------------------------------- |
| `style`          | `"tile"`: each symbol sits on a colored rounded square, icon drawn dark.    |
|                  | `"line"` (default): plain line symbols, like standard electrical symbols.   |
| `categoryColors` | Tile fill per category, e.g. `{ "Audio": "#ffc04d" }`. Missing → light gray |
| `color`          | Line color for `"line"` libraries                                           |

Tile icons are drawn at about three quarters of the tile, so keep them simple and bold:
one recognizable object, no fine detail. Check them at plan size (about 18 px on screen).

Please draw original symbols. Don't copy icons from other software or manufacturers.
