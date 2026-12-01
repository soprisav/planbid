# Symbol libraries

**Symbols follow ANSI/J-STD-710** (Audio, Video and Control Architectural Drawing Symbols, CTA /
CEDIA / AVIXA): its categories, symbol shapes and text attributes. Electrical follows its US
electrical section and NECA 100. The standard is copyrighted: draw your own SVGs that follow its
conventions, and never copy its figures or text into this repository.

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
   | `name`              | Full name (tooltips, panels, counts)               |
   | `short`             | Optional palette label if `name` is long (≤12 ch.) |
   | `category`          | Groups symbols in the palette                      |
   | `svg`               | File name in this folder                           |
   | `tagPrefix`         | Auto-numbered tags, e.g. `SPK` → SPK-01, SPK-02    |
   | `defaultLaborHours` | Optional, used for labor estimates later           |
   | `defaultSystem`     | Optional, pre-fills the device's system            |
   | `paperSize`         | Optional drawn size in points (default 18 = 1/4")  |
   | `attrs`             | Optional starting letters, e.g. `{ "mount": "C" }` |
   | `techOptions`       | Optional suggested codes, e.g. `["S – Subwoofer"]` |

## Quick picks and attributes

J-STD-710 shows variations with up to four short text **attributes** around one symbol, not with
different drawings: **M** mounting (top-left), **T** technology (top-right), **X** schedule
reference (bottom-left), **T2** secondary technology (bottom-right). A ceiling speaker is the
loudspeaker symbol with M = `C`; a subwoofer is the same symbol with T = `S`.

So several palette entries ("quick picks") can share one SVG and differ only in `attrs`. Users can
change the letters on each device. Use the standard's abbreviations (its Annex A and C) in
`techOptions`; anything else must be explained in the drawing's legend.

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
