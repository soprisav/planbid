# PlanBid

**Free, open-source plan markup and takeoff for AV and electrical contractors.**

Open a PDF plan set in your browser, set the scale, and measure. Coming next: smart device
symbols, cable runs, and live device and cable counts that export to CSV, then a rough BOM.

- **Free forever.** No ads, no accounts, no tracking.
- **Private by design.** Everything runs in your browser. Your drawings never leave your device.
- **Vendor-neutral.** Bring your own product lists and pricing.

Use it at **[app.planbid.io](https://app.planbid.io)** · Learn more at
[planbid.io](https://planbid.io).

## Status

Early development. Working today (milestone 1):

- Open large multi-page PDF plan sets, with a sheet navigator
- Automatic sheet names and types from title blocks (A-101 · Floor Plan, RCP, Power…), with
  one-click filters
- Smooth zoom and pan on desktop and iPad (pinch, trackpad, mouse wheel)
- Scale calibration from two points, plus common architectural and engineering presets
- Length, polyline and area measurement, with per-sheet totals
- Select and drag points to adjust, with a magnifier for precise placement
- Undo and redo
- AV and electrical device symbols with tags, rooms, systems, models and quantities, plus
  live device counts
- Projects save automatically in your browser, with a recent-projects list
- Export and open portable `.planbid` project files (zip of JSON + the original PDFs)

Projects are saved in your browser automatically. Browsers can clear stored data (Safari after
a week without visiting), so **Export** a `.planbid` file to back up a project or move it to another
computer.

## Keyboard shortcuts

| Key                               | Action                                                                   |
| --------------------------------- | ------------------------------------------------------------------------ |
| V                                 | Select: click a measurement to select it, drag its dots to adjust        |
| C                                 | Calibrate scale                                                          |
| L                                 | Length (two points)                                                      |
| P                                 | Polyline: click each turn; double-click or Enter to finish               |
| A                                 | Area: click each corner; click the first corner or press Enter to finish |
| Shift (while drawing or dragging) | Snap to horizontal, vertical or 45°                                      |
| Space + drag, middle-drag         | Pan with any tool                                                        |
| ⌘Z / Ctrl+Z                       | Undo (removes the last point while drawing)                              |
| ⇧⌘Z / Ctrl+Y                      | Redo                                                                     |
| + / − / 0                         | Zoom in, zoom out, fit sheet                                             |
| Page Up / Page Down               | Previous or next sheet                                                   |
| Delete / Backspace                | Delete the selected measurement (or the last point while drawing)        |
| Esc                               | Cancel current drawing, clear selection, then back to Select             |

**Tip:** Plan PDFs are often not plotted exactly at their stated scale. Calibrate against the
longest dimension you can find, then check it against a second one.

## Run it locally

You need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
npm install
npm run dev
```

Then open http://localhost:5173.

Other commands: `npm test` (unit tests), `npm run lint`, `npm run typecheck`, `npm run build`
(static site in `dist/`).

## Contributing

Contributions are welcome, especially symbol libraries: see
[libraries/README.md](libraries/README.md). See
[CLAUDE.md](CLAUDE.md) for architecture, conventions and the roadmap.

## License

[MIT](LICENSE)
