# Symbol libraries

PlanBid's device symbols are **data, not code**. Each folder here is one library: a
`library.json` plus one SVG file per drawing. PlanBid loads every library in this folder when
it's built, so adding or changing a symbol never needs a code change.

**See them all:** the symbol catalog at [app.planbid.io/symbols.html](https://app.planbid.io/symbols.html)
shows every symbol as it looks in the palette, at its real size on a plan, and enlarged, with its
id, tag and letters. Running locally, it's at http://localhost:5173/symbols.html.

## The standard, and copying

**Symbols follow ANSI/J-STD-710** (Audio, Video and Control Architectural Drawing Symbols, published
by CTA, CEDIA and AVIXA): its categories, its symbol shapes, a 1/4" (18 pt) square symbol size, and
its four text attributes. The electrical library follows the standard's US electrical section and
NECA 100. Security symbols can draw on SIA AG-01.

The standards are copyrighted. **Follow their conventions, but draw your own SVGs**, and never copy
their figures or text into this repository. Don't copy icons from other software or manufacturers
either. Original drawings only.

## Add a symbol, step by step

### 1. Decide: new drawing, or a "quick pick"?

J-STD-710 shows most variations with **letters around one shared shape**, not new drawings. A
ceiling speaker and an in-wall speaker are the same loudspeaker drawing with a different mounting
letter (C or W); a subwoofer is the loudspeaker with technology letter S.

- If your device is a variation of an existing shape, **add a quick pick**: a new entry in
  `library.json` that reuses an existing SVG and sets different `attrs`. Skip to step 3.
- If it's a genuinely different kind of device, draw a new SVG (step 2).

### 2. Draw the SVG

Here is the loudspeaker, as a model:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"
     stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
  <rect x="5" y="9" width="4" height="6"/>
  <path d="M9 9 L16 4 V20 L9 15"/>
</svg>
```

Rules:

- **A 24 × 24 grid** (`viewBox="0 0 24 24"`), drawing centered, with 3–4 units of margin.
- **Color with `currentColor`**: `stroke="currentColor"` and `fill="none"`, or
  `fill="currentColor"` for solid parts. PlanBid picks the actual color (dark on AV tiles, red for
  electrical).
- **Lines 1.5 to 1.6 units wide**, round caps and joins, like the existing symbols.
- **Simple and bold.** The symbol is drawn about 18 pt (1/4") on paper and as small as 18 px on
  screen. One recognizable object, no fine detail. If a feature is under about 2 units, it won't
  read.
- **Only these elements:** `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`, and
  single-line `text`. **Not allowed:** groups (`g`), `transform`, `style`, `class`, gradients,
  images, masks, clip paths and filters. This keeps every symbol crisp at any zoom and lets the PDF
  export draw it exactly as the screen does. PlanBid refuses a symbol that breaks these rules and
  says which file and why.
- **Text** is for letters that are part of the symbol itself (like "J" in a junction box), not
  for attributes: those come from `attrs` (step 3). Use `x`, `y` (the baseline), `font-size` and
  optionally `font-weight="bold"`. Text is centered on `x`.

Save it in the library's folder with a short, lowercase, hyphenated name (`volume-control.svg`).

### 3. Add the entry to `library.json`

Add an object to the `symbols` list. Symbols appear in the palette in this order, grouped by
`category`.

| Field               | Meaning                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| `id`                | Unique, `<library>.<name>`, e.g. `av.volume-control`. Never change it later: saved projects refer to it. |
| `name`              | Full name (tooltips, panels, counts, the legend)                                                         |
| `short`             | Optional palette label if `name` is long: plain words that fit two short lines (about 20 characters)     |
| `category`          | Groups symbols in the palette; on tile libraries it also sets the color                                  |
| `svg`               | File name in this folder                                                                                 |
| `tagPrefix`         | Auto-numbered tags: `SPK` → SPK-01, SPK-02. 1–6 capital letters or digits                                |
| `defaultLaborHours` | Optional install hours per device, used in the takeoff                                                   |
| `defaultSystem`     | Optional, pre-fills the device's system (Audio, Video, Control…)                                         |
| `paperSize`         | Optional drawn size in points. Default 18 = 1/4", the J-STD-710 size                                     |
| `attrs`             | Optional starting letters, e.g. `{ "mount": "C" }` or `{ "tech": "S" }`                                  |
| `techOptions`       | Optional suggested technology codes, e.g. `["S – Subwoofer", "P – Powered"]`                             |
| `sizeLabel`         | Optional. Devices get a size in inches under this name (e.g. `"Screen size"`), shown after the tag       |
| `ports`             | Optional. Usual ports, offered when connecting on schematics: `["LAN", "IR {1-8}"]` (`{1-8}` = 1 to 8)   |

A quick pick for a wall-mounted volume control might look like:

```json
{
  "id": "av.volume-control",
  "name": "Volume control",
  "short": "Volume",
  "category": "Audio / Video",
  "svg": "volume-control.svg",
  "tagPrefix": "VC",
  "defaultLaborHours": 0.5,
  "defaultSystem": "Audio",
  "attrs": { "mount": "W" }
}
```

### 4. Check it

1. Run `npm run dev` and open http://localhost:5173/symbols.html. Find your symbol. Check the
   "on plan" preview especially: that's its real size on a drawing at 100% zoom. If it's mush at
   that size, simplify it. If a library has a problem, the catalog shows the exact file and the
   reason instead of the symbols.
2. Open the app (http://localhost:5173), place the symbol on a plan, rotate it with R, and give it
   letters in the side panel. Then try **Takeoff → PDF → Download PDF**: the symbol in the PDF
   should look exactly like the one on screen.
3. Run `npm test`. It checks every library for missing files, duplicate ids, bad tags, bad
   letters and unsupported SVG features.

### 5. Send it in

Open a pull request with the SVG and the `library.json` change. Include a screenshot of the
symbol's card from the catalog page. See [CONTRIBUTING.md](../CONTRIBUTING.md).

## Attributes: the four letters

J-STD-710 places up to four short text **attributes** around a symbol:

| Position     | Letter | Meaning                                  | Example                     |
| ------------ | ------ | ---------------------------------------- | --------------------------- |
| Top left     | **M**  | Mounting                                 | C ceiling, W wall, FL floor |
| Top right    | **T**  | Technology                               | S subwoofer, IP camera      |
| Bottom left  | **X**  | Schedule reference (a row in a schedule) | 3                           |
| Bottom right | **T2** | Secondary technology                     | P powered                   |

Users can change the letters on every device. The takeoff's legend explains every letter used,
so use the standard's abbreviations (its Annex A and C) in `attrs` and `techOptions`. The legend
looks up a technology letter in that symbol's `techOptions` (and mounting letters in the
standard's list); a code it can't find is flagged so the user explains it on their drawings.

Letters in `attrs` must be short capitals: up to 8 characters, using letters, digits and
`/ ' " . -`. Each `techOptions` entry is `"CODE – Meaning"`.

## How a library looks

Set these at the top of `library.json`:

| Field            | Meaning                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `style`          | `"tile"`: each symbol sits on a colored rounded square, with the icon drawn dark. `"line"` (default): plain line symbols, like standard electrical symbols. |
| `categoryColors` | Tile fill per category, e.g. `{ "Audio / Video": "#ffb84d" }`. A category with no color gets light gray.                                                    |
| `color`          | Line color for `"line"` libraries, e.g. `"#a51d2d"`                                                                                                         |
| `use`            | `"plan"` (default): placed on plan sheets. `"schematic"`: head-end gear, offered only on schematic pages (see `libraries/headend`).                         |

Tile icons are drawn at about three quarters of the tile, so they need to be even simpler than
line symbols.

## Making a new library

Make a new folder (for example `libraries/fire-alarm/`) with a `library.json`:

```json
{
  "id": "fire-alarm",
  "name": "Fire alarm",
  "version": "1.0.0",
  "author": "Your name or organization",
  "license": "MIT",
  "trade": "custom",
  "style": "line",
  "color": "#c92a2a",
  "symbols": []
}
```

Symbol ids start with the library id (`fire-alarm.pull-station`). `trade` is `av`, `electrical`
or `custom`, and drives the trade filter in the takeoff. Libraries in this repository are MIT
licensed, like the rest of PlanBid.

## Checklist

- [ ] Original drawing on a 24 × 24 grid, `currentColor`, 1.5–1.6 lines, allowed elements only
- [ ] Reads clearly in the catalog's "on plan" preview
- [ ] Variations are quick picks with letters, not new drawings
- [ ] Unique `id`, sensible `tagPrefix`, `category`, and the standard's codes in `techOptions`
- [ ] Looks the same in an exported PDF as on screen
- [ ] `npm test` passes
