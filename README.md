# PlanBid

**Free, open-source plan markup and takeoff for AV and electrical contractors.**

Open a PDF plan set in your browser, set the scale, place device symbols and draw cable runs.
PlanBid counts every device, foots every cable, and exports CSV tables and a marked-up PDF for
pricing.

- **Free forever.** No ads, no accounts, no tracking.
- **Private by design.** Everything runs in your browser. Your drawings never leave your device.
- **Vendor-neutral.** Bring your own product lists and pricing.
- **Built on the standard.** Device symbols follow ANSI/J-STD-710.

Use it at **[app.planbid.io](https://app.planbid.io)** · Learn more at
[planbid.io](https://planbid.io) · Browse the
[symbol catalog](https://app.planbid.io/symbols.html).

## What it does today

- **Plan sets:** open large multi-page PDFs. Sheets are named from their title blocks (A-101 ·
  Floor Plan, RCP, Power…) with one-click filters. Smooth zoom and pan on desktop and iPad, with a
  magnifier for precise placement by touch.
- **Scale:** calibrate from any known dimension, or pick an architectural or engineering preset.
- **Measure:** lengths, multi-point runs and areas in feet and inches.
- **Devices:** AV, control, security and electrical symbols that follow ANSI/J-STD-710, with the
  standard's mounting and technology letters, automatic tags (SPK-01, SPK-02…), rooms, systems,
  models, quantities and live counts per sheet and project.
- **Cable runs** that snap to devices, with slack, per-run allowances, labels (D-001, S-001…) and
  live footage per cable type.
- **Markup:** clouds, arrows, lines, boxes, text and highlights.
- **Publish window:** device counts with labor, cable footage and the J-STD-710 legend, filtered by sheet,
  room, system or trade. Every table downloads as CSV.
- **Marked-up PDF export:** your original sheets with everything drawn on as sharp vectors, plus a
  legend and/or takeoff summary page.
- **Projects** save automatically in your browser, with undo and redo, and export as portable
  `.planbid` files.
- Smooth with thousands of devices on a sheet.

Browsers can clear stored data (Safari after about a week without visiting), so **Export** a
`.planbid` file now and then to back up a project or move it to another computer.

**Tip:** plan PDFs are often not plotted exactly at their stated scale, and title blocks can be
wrong. Calibrate against the longest dimension you can find, then check it against a second one.

## Keyboard shortcuts

Press **?** in the app (or the **?** button in the toolbar) for the full list. The essentials:

| Key                   | Action                                          |
| --------------------- | ----------------------------------------------- |
| V / S / W / M         | Select, Symbols, Cable run, Markup              |
| L / P / A / C         | Length, Polyline, Area, Calibrate               |
| Enter / Esc           | Finish a run or shape / cancel, clear selection |
| ⌘Z / ⇧⌘Z (Ctrl+Z / Y) | Undo / redo                                     |
| ⌘D (Ctrl+D)           | Duplicate the selected device or markup         |
| Arrow keys            | Nudge the selection (Shift: 10×), or pan        |
| R                     | Rotate the selected device 90°                  |
| + / − / 0             | Zoom in, zoom out, fit                          |
| Space + drag          | Pan with any tool                               |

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

Contributions are welcome, from bug reports to new symbols to code. Start with
[CONTRIBUTING.md](CONTRIBUTING.md). To add symbols (no programming needed), see
[libraries/README.md](libraries/README.md). [CLAUDE.md](CLAUDE.md) has the architecture notes and
the roadmap.

## License

[MIT](LICENSE)
