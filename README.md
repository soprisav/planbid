# PlanBid

**Free, open-source plan markup and takeoff for AV and electrical contractors.**

Open a PDF plan set in your browser, set the scale, and measure. Coming next: smart device
symbols, cable runs, and live device and cable counts that export to CSV, then a rough BOM.

- **Free forever.** No ads, no accounts, no tracking.
- **Private by design.** Everything runs in your browser. Your drawings never leave your device.
- **Vendor-neutral.** Bring your own product lists and pricing.

Use it at **[app.planbid.io](https://app.planbid.io)** (coming soon) · Learn more at
[planbid.io](https://planbid.io).

## Status

Early development. Working today (milestone 1):

- Open large multi-page PDF plan sets, with a sheet navigator
- Smooth zoom and pan on desktop and iPad (pinch, trackpad, mouse wheel)
- Scale calibration from two points, plus common architectural and engineering presets
- Linear measurement in feet and inches

Saving projects arrives in a later milestone. For now, reloading the page clears your work.

## Keyboard shortcuts

| Key                       | Action                                                    |
| ------------------------- | --------------------------------------------------------- |
| V                         | Pan tool                                                  |
| C                         | Calibrate scale                                           |
| L                         | Measure length                                            |
| Shift (while drawing)     | Snap to horizontal, vertical or 45°                       |
| Space + drag, middle-drag | Pan with any tool                                         |
| + / − / 0                 | Zoom in, zoom out, fit sheet                              |
| Page Up / Page Down       | Previous or next sheet                                    |
| Delete                    | Delete selected measurement                               |
| Esc                       | Cancel current drawing, clear selection, then back to Pan |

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

Contributions are welcome, especially symbol libraries once milestone 5 lands. See
[CLAUDE.md](CLAUDE.md) for architecture, conventions and the roadmap.

## License

[MIT](LICENSE)
