# Contributing to PlanBid

Thanks for helping. PlanBid is a free, open-source plan markup and takeoff tool for AV and
electrical contractors, and it gets better when the people who do takeoffs for a living shape it.

## Ways to help

- **Report a problem or an idea.** Open an issue on GitHub. Say what you did, what you expected
  and what happened, plus your browser and device (for example "Safari on iPad Pro, iPadOS 18").
  For measuring or scale problems, include the sheet's stated scale and a dimension you checked.
- **Add or improve symbols.** No programming needed: symbols are SVG files plus a little JSON.
  See [libraries/README.md](libraries/README.md).
- **Test on real plan sets and devices,** especially iPad with Apple Pencil, and very large sets.
- **Improve the code or the docs.**

**Never share client drawings publicly.** Plan sets usually belong to an architect or an owner.
Don't attach them to issues or commit them. If a bug only shows up on a particular PDF, describe
it (page size, rotation, scanned or not) or make a small test PDF that shows the problem.

## The ground rules

These are the reasons people can trust PlanBid. Changes that break them won't be merged.

- **Free, no ads, no accounts, no tracking.** No analytics, no telemetry, no third-party scripts,
  fonts or requests.
- **Local-first.** Everything runs in the browser. Files never leave the user's device. There's no
  backend, and the app builds to plain static files.
- **Vendor-neutral.** Users bring their own product lists and pricing. Never bundle a dealer's
  pricing or anyone's proprietary symbols.
- **Accuracy over features.** A takeoff tool that measures wrong is worse than none. Anything that
  touches scale, lengths, areas, counts or footage needs tests.
- **Standards are copyrighted.** Follow ANSI/J-STD-710, NECA 100 and the rest, but don't copy
  their figures or text into the repository.

## Get it running

You need [Node.js](https://nodejs.org) 22.13 or newer (the version is in `.nvmrc`).

```sh
git clone https://github.com/soprisav/planbid.git
cd planbid
npm install
npm run dev
```

Open http://localhost:5173 for the app and http://localhost:5173/symbols.html for the symbol
catalog. Put any plan sets you test with in `samples/`: that folder is ignored by git, so they
can't be committed by accident.

| Command                | What it does                            |
| ---------------------- | --------------------------------------- |
| `npm run dev`          | The app, reloading as you edit          |
| `npm test`             | Unit tests (Vitest)                     |
| `npm run typecheck`    | TypeScript checks                       |
| `npm run lint`         | Lint (oxlint)                           |
| `npm run format`       | Format everything with Prettier         |
| `npm run format:check` | Check formatting without changing files |
| `npm run build`        | Build the static site into `dist/`      |

## How the code is organized

PlanBid is Vite + React + TypeScript, with PDF.js for drawing plans, Konva for the markup layer,
Zustand for state and pdf-lib for PDF export.

```
src/
  core/        Pure math (geometry, scale, units, view transform, SVG paths). No React, no DOM.
  model/       Data model types, factories, derived values, reports, migrations
  store/       projectStore (saved project data, undo) and uiStore (temporary view state)
  pdf/         PDF.js setup and rendering
  viewer/      The drawing view: input and gestures, PDF canvases, the markup layer
  tools/       What each tool does on a click
  symbols/     Loading the symbol libraries
  panels/      Toolbar, side panels, dialogs
  persistence/ Saving in the browser, .planbid files
  export/      Marked-up PDF export
  catalog/     The symbol catalog page
  app/         App shell, shortcuts, opening and saving projects
libraries/     Symbol libraries (data)
```

[CLAUDE.md](CLAUDE.md) has the full architecture notes, the milestones and lessons learned from
real plan sets. It's written for both people and AI coding assistants.

## Conventions

- **Sheet space.** Every stored point is in PDF points (1/72 inch of paper), measured from the
  top-left of the sheet as displayed, y down. Zoom, pan and screen resolution never change stored
  data.
- **Derived values are never stored.** Lengths, areas and cable footage are calculated from the
  geometry and the sheet's scale, so re-calibrating can't leave stale numbers behind.
- **Every project change goes through a `projectStore` action.** That's what makes undo and
  autosave work. Temporary things (zoom, current tool, selection, half-drawn shapes) live in
  `uiStore`.
- **A saved shape changed?** Bump `SCHEMA_VERSION` in `src/model/types.ts` and add a migration in
  `src/model/migrations.ts`, so older projects and `.planbid` files still open.
- **Keep `core/` pure and tested.** Tests sit next to the code (`thing.ts` → `thing.test.ts`).
- **Things that must stay in step:**
  - The on-screen markup layer (`src/viewer/*Shapes.tsx`) and the PDF export's draw list
    (`src/export/drawList.ts`). Change how something looks in one, change the other.
  - The keyboard handler (`useKeyboardShortcuts` in `src/app/App.tsx`) and the cheat sheet list
    (`src/app/shortcuts.ts`).
- **Performance.** The markup layer is memoized so panning stays smooth with thousands of devices.
  Pass it stable props (no arrays or objects created fresh on every render). To measure, build with
  `VITE_PERF_HOOK=1`, which exposes the stores as `window.__planbid` for test scripts.
- **Input works the same everywhere.** A drag pans with any tool, and a click or tap that doesn't
  move places a point, on mouse, trackpad, touch and Apple Pencil alike.
- **Dependencies:** as few as possible. Explain in your pull request why a new one is worth it.
- **Writing in the app:** plain, short and friendly. Say what something does for a contractor, not
  how it works inside.

## Sending a change

1. Fork the repository and make a branch.
2. Keep the change focused: one fix or feature per pull request.
3. Before you push, run the same checks as CI:

   ```sh
   npm run format:check && npm run lint && npm run typecheck && npm test && npm run build
   ```

4. Try it by hand on a real plan set. If you touched gestures or drawing, try it on a touch
   device too if you can.
5. Open a pull request. Say what changed, why, and how to test it. Add a screenshot for anything
   visual.

CI runs the same checks on every pull request. Branches in the main repository also get a preview
link (Cloudflare Pages) that reviewers can open in a browser.

Using an AI coding assistant is fine. You're responsible for the change, so read and test it as if
you'd written it yourself.

## License

PlanBid is [MIT licensed](LICENSE). By contributing, you agree your contribution is released under
the same license. Symbol libraries in this repository are MIT licensed too.

Be kind and constructive. We're all here to make takeoffs less painful.
