# PlanBid: guide for contributors and AI sessions

PlanBid (planbid.io) is a free, open-source, browser-based plan markup and takeoff tool for AV
and electrical contractors: "Bluebeam, but trade-first". You mark up PDF plan sets with smart
device symbols, and PlanBid turns those markups into device counts, cable estimates and,
eventually, a rough BOM for pricing.

The first real user is an AV integration company (Crestron-heavy residential and commercial).
Optimize for an integrator doing a takeoff on a real plan set.

## Working with the project owner

- The owner is tech-comfortable but **not a software developer**. Use plain language, explain
  dev terms briefly when you need them, and give step-by-step instructions for anything they
  have to run themselves.
- Build in small, working milestones. After each one, say how to run it and what to test by hand.
- Propose before writing large amounts of code. Push back on the stack when there's a better
  option, and explain why.

## Principles (do not compromise these)

- **Free, no ads, no accounts.** No tracking or analytics.
- **Local-first.** Everything runs in the browser. Files never leave the user's machine. No
  backend in v1; the app must build to static files.
- **Vendor-neutral.** Users bring their own product lists and pricing (CSV). Never bundle any
  dealer's pricing or anyone's proprietary symbols.
- **Built to be adopted.** MIT license, readable code, minimal dependencies, data-driven symbol
  libraries that others can contribute to.
- **Accuracy over features.** A takeoff tool that measures wrong is worse than none.

## Stack

Vite + React + TypeScript · PDF.js (`pdfjs-dist`) for rendering · Konva (`react-konva`) for
the markup layer · Zustand for state · Vitest for tests · oxlint for linting · Prettier for
formatting.

`idb` (IndexedDB) for local projects, `fflate` for `.planbid` zip files, `pdf-lib` for marked-up PDF
export (loaded on demand, only when someone exports). Add a dependency only when its milestone starts.

## Commands

```
npm install          # once
npm run dev          # local app at http://localhost:5173
npm test             # unit tests (Vitest)
npm run lint         # oxlint
npm run typecheck    # TypeScript
npm run format       # Prettier (format:check in CI)
npm run build        # static site into dist/
```

`predev`/`prebuild` copy PDF.js font, character-map and decoder files into `public/pdfjs/`
(gitignored). Put test plan sets in `samples/` (gitignored, so client drawings never get committed).
The one plan in the repo is `public/sample/marigold-residence-sample.pdf`: a fictional house drawn
for PlanBid (no client data), opened by "Try a sample plan" and by `app.planbid.io/?sample`
(`openSample` in `app/projects.ts`; a repeat visit reopens the saved copy).

## Layout

```
src/
  core/        Pure TypeScript math, no React/DOM. Fully unit-tested.
               geometry, scale, units (ft-in parse/format), viewport (zoom/pan math)
  model/       Data model types, factories, derived values (measure.ts). Migrations go here.
  store/       Zustand: projectStore (saved data) and uiStore (temporary view state)
  pdf/         PDF.js setup, document registry, rendering, background render queue
  viewer/      Viewer (input/gestures), PdfLayer (sheet canvases), OverlayLayer (Konva)
  tools/       Tool logic (click handling) separate from UI
  symbols/     Library loader (import.meta.glob over /libraries), auto tag numbering
  panels/      Toolbar, sheet navigator, side panels, dialogs
  persistence/ IndexedDB (db.ts), autosave, .planbid file format (planbidFile.ts)
  export/      PDF export: drawList.ts (pure: what to draw, in sheet space), legendPage.ts (pure:
               legend/summary layout), pdfExport.ts (pdf-lib: copies pages, paints the draw list)
  catalog/     Symbol catalog page (symbols.html): every symbol, palette/plan/4× size
  app/         App shell; projects.ts = open/import/export/close orchestration; shortcuts.ts
libraries/     Symbol libraries: library.json + SVGs. Data, not code (see libraries/README.md).
scripts/       Build helpers
```

## Core conventions

- **Sheet space.** Every stored point is in PDF points (1/72 inch of paper), origin at the
  top-left of the sheet _as displayed_ (page /Rotate applied), y pointing down. This equals the
  PDF.js viewport at scale 1. Zoom, pan and screen DPI never touch stored data. Converting to raw
  PDF user space (y-up, unrotated) happens only at PDF export, via the page's viewport transform.
- **View transform.** `screen = sheet × zoom + (x, y)`; `zoom` is CSS px per point. See
  `core/viewport.ts`.
- **Scale.** One number per sheet: `realInchesPerPoint`. Real length = points × that; real
  area = sq points × that². Internally all real lengths are **inches**.
- **Derived values are never stored.** Lengths, areas and cable totals are computed from
  geometry and scale, so re-calibrating can't leave stale numbers behind.
- **All project changes go through `projectStore` actions** (one place to add undo and autosave).
  Temporary state (zoom, tool, half-drawn shapes, selection) lives in `uiStore`.
- **PDF.js objects never go in stores.** They live in the registry in `pdf/pdfjs.ts`.
- Bump `SCHEMA_VERSION` in `model/types.ts` and add a migration whenever a saved shape changes.
- Keep `core/` free of React and the DOM, and test it. Tests sit next to the code (`*.test.ts`).

## Rendering (big sheets, iPad)

- **Base** image: the whole sheet, rendered once, capped at 4096 px on the long side and 12 MP.
  During pan and pinch it is only stretched with CSS, so gestures stay smooth.
- **Detail** image: once the view has been still for 150 ms, only the visible area is
  re-rendered at full screen sharpness. Any in-flight render is cancelled when the view changes.
- Canvases stay under iPad Safari's per-canvas limit and are released (`width = 0`) when replaced.
- Thumbnails render lazily, one at a time, and pause while the main sheet renders (`pdf/queue.ts`).

## Input model

Same on mouse, trackpad, touch and Apple Pencil: drag pans with any tool, and a click or tap that
doesn't move places a point. Two fingers pinch-zoom. Trackpad pinch (ctrl+wheel, or Safari
`gesture*` events) zooms. A classic mouse wheel zooms, and trackpad two-finger scroll pans.
Middle button or Space+drag always pans. Shift snaps lines to 0/45/90°. The one exception: with
the freehand pen, a one-finger or mouse drag draws (a second finger cancels the stroke and pinches).

## Hosting

- `planbid.io` (root): WordPress marketing site on GoDaddy Managed WordPress (Basic plan). **Not
  in this repo.** Its DNS records (`@`, `www`) are managed by GoDaddy; never touch them from here.
- `app.planbid.io`: this app on **Cloudflare Pages**, auto-deployed on every push to `main`.
  Branches and PRs get preview URLs. Build command `npm run build`, output directory `dist`,
  framework preset None. Node version comes from `.nvmrc`. Default URL: `<project>.pages.dev`.
- DNS: planbid.io's DNS stays at **GoDaddy**. `app.planbid.io` is a CNAME for `app` pointing at
  the `.pages.dev` address. Add the custom domain in Pages _first_, then the GoDaddy record.
- SPA routing: no router in v1. Pages serves `index.html` for unknown paths when there's no
  top-level `404.html`, so no `_redirects` file is needed. Don't add a `404.html`.
- We chose Pages over Workers because Workers custom domains require moving the whole zone's
  DNS to Cloudflare, which would put the WordPress site and any email records at risk.
- The GitHub repo is `soprisav/planbid` (public). The owner pushes with GitHub Desktop.

## Milestones

- [x] **M0** Scaffold, CI, docs
- [x] **M1** Open PDF, sheet navigator, smooth zoom/pan, calibration and presets, linear measure
- [x] **M1.5** Deployed: app.planbid.io live on Cloudflare Pages (DNS at GoDaddy)
- [x] **M2** Polyline and area, select/edit/drag endpoints, undo/redo, magnifier loupe for touch
      (verified in desktop Chrome; iPad touch still to be tried by the owner)
- [x] **M3** IndexedDB autosave, project list, `.planbid` save/open (zip: manifest.json +
      project.json + documents/<docId>.pdf). PDFs stored once per content hash.
- [x] **M3.5** Sheet recognition: title-block number + title, sheet-type tags, navigator filters
      (6 primary chips + "More…"), double-click to rename. Tuned on two real sets: 63/63 and
      30/30 text sheets correct; scanned sheets are tagged "Scanned" (OCR is future work).
      Check changes with `node scripts/eval-sheet-recognition.mjs samples/*.pdf`.
- [x] **M5** (done before M4 by the owner's choice) Symbol libraries in `libraries/` (AV 15,
      electrical 23, original SVGs, strict subset parsed by `core/svgShapes.ts`), palette, place /
      select / drag / rotate (R) / delete, properties panel, auto tags (SPK-01…), sticky room and
      system for new devices, per-sheet and project counts. AV symbols are drawn as colored
      tiles (fill per category, set in library.json); electrical keeps standard line symbols.
      Reworked to ANSI/J-STD-710 (schema v3): standard shapes and categories, device attributes
      (M/T/X/T2), quick picks that share a symbol (AV 43, electrical 23).
      Sizes (schema v11): symbols with `sizeLabel` (TV, projection screen) give devices a
      size in inches, shown after the tag (`deviceTagText` in `model/deviceLabel.ts`: TV-01 · 85").
- [x] **M4** Markup: cloud, arrow, line, box, text, highlight; color, line weight, text size.
      One Markup tool (M; K/T/H jump to cloud/text/highlight) with its own panel. Two clicks
      per shape, one click + type for text. Select, drag to move, drag dots to reshape,
      double-click text to edit. Weights and text sizes are points on paper.
      Full styles (schema v5): any color, exact weight, solid/dashed/dotted, arrowheads
      end/both/none, box/cloud fill with its own opacity (filled shapes select from inside),
      overall opacity, bold and boxed text. `applyStylePatch`, `dashPattern`, `markupFill`,
      `textBoxRect` in `model/markup.ts` are shared by screen and PDF export.
      Callout (schema v6): click the tip, click where the note goes, type. White box, leader
      from the side facing the tip (`calloutLeaderStart`); dots move the tip or just the box.
      Ellipse (schema v7): stored like a box (`rect`), Shift for a circle, fillable; picked by
      its curved edge (`ellipseEdgeDistance`), PDF via `ellipseSegs`.
      Pen (F, schema v8): drag to draw; every reported position is kept while drawing
      (coalesced events), then thinned to within ¼ screen px (`simplifyPath`) on release.
      No dots; select to move or restyle. Not selected after drawing, so strokes flow.
      Polygon cloud (schema v9): click corners, close on the first corner or Enter; a dot per
      corner. `cloudPolygonPath` bulges outward either way round; the box cloud is its
      four-corner case.
- [x] **M6** Cable runs: Cable tool (W) draws a run click by click; clicks on a device snap to
      it and a device click ends the run; attached ends follow their device. Project cable
      types (name, label prefix, color, dash; 10 generic defaults, incl. HDMI, IR emitter and Power; HDBaseT counts as Cat6), labels D-001/S-001 per
      prefix, quantity, slack %, per-run allowance (defaults 10% + 10 ft). Footage is derived
      (`core/cable.ts`): (path × (1 + slack) + allowance) × qty. Cable totals panel. Schema v4.
      Toolbar: Length/Polyline/Area grouped under Measure.
- [x] **M7** Takeoff window (toolbar "Publish"): filters (sheet, room, system, trade) over device counts
      with labor, a per-device list, cable footage per type, a per-run list, and the
      J-STD-710 legend (symbols used, every letter explained, non-standard codes flagged).
      Every table downloads as CSV (`core/csv.ts`, Excel-safe). Report logic in
      `model/report.ts`, shared by screen and CSV.
- [x] **M8** Marked-up PDF export (Publish → PDF tab; legend and takeoff summary are separate checkboxes, legend only = client copy): the original sheets with devices, cables,
      measurements and markups drawn on as vectors, plus legend + device/cable summary page(s) at
      the end (11×17 landscape) and a "see last page" note bottom-left on sheets with devices/cables.
      Sheets: with markups (default), this sheet, the sheet-list filter, or all. Drawing is in sheet
      space under cm = inverse of the PDF.js viewport transform, so /Rotate is handled; the screen
      overlay and `export/drawList.ts` must stay in step. SVG paths/arcs → cubics in
      `core/svgPath.ts`. Verified on the 85-page pricing set incl. /Rotate 270 sheets.
      Also: the right side panel folds to a rail, like the sheet list.
- [ ] **M9** Polish: shortcuts, Pencil, 1000+ device performance, CONTRIBUTING, symbol guide
  - [x] Performance: shape layers are memoized on stable per-sheet lists, so panning doesn't
        re-render shapes. Production, whole sheet in view: 1,500 devices + 300 runs pan/zoom at
        60 fps (was 14/12); 3,000 devices pan 60, zoom ~42. Keep new overlay props stable
        (no per-render arrays/objects) or the memo breaks. Re-measure with a build made with
        `VITE_PERF_HOOK=1` (exposes `window.__planbid` stores for scripts).
  - [x] Shortcuts: `?` (or the toolbar ? button) opens a cheat sheet built from
        `app/shortcuts.ts` (keep it in step with `useKeyboardShortcuts` in App.tsx). Arrow keys
        nudge the selected device/markup 1 px (Shift 10 px) as one undo step per burst, or pan
        with nothing selected. Cmd/Ctrl+D duplicates a device (next tag, two widths right) or
        markup (`model/duplicate.ts`, `tools/editSelection.ts`).
  - [x] Multi-select and copy/paste: Shift+click adds/removes (Select tool); drag any selected
        item to move the group; Cmd/Ctrl+A selects the sheet. uiStore keeps `selectedIds` (all)
        and `selectedId` (only when exactly one, for panels and dots). Cmd/Ctrl+C/X/V: an
        in-page clipboard, pasted centered on the mouse (or view middle) on the active sheet,
        any sheet; new tags/cable labels, runs reattach to copied devices (`model/selection.ts`).
        Group delete/move/paste are one undo step (`addItems`/`removeItems`/`moveItems`).
  - [x] Snap to grid (symbols only): Symbols panel (snap, size 3"–4', default 1 ft, show grid)
        and G. A browser preference in localStorage, not project data. Needs the sheet's scale;
        origin is the sheet's top-left. Alt places/drags off the grid; on the grid, arrows step
        one square and Cmd/Ctrl+D lands on a crossing. Lines are an SVG path at exact positions (a CSS background drifted on Safari)
        (`viewer/GridLayer.tsx`), math in `core/grid.ts`, snapping in `tools/grid.ts`.
  - [x] Docs: README refreshed, CONTRIBUTING.md (ground rules, setup, conventions, PRs),
        libraries/README.md is a step-by-step symbol guide. Symbol catalog page at
        `/symbols.html` (second Vite entry); a broken library shows its file and reason there.
        Tile colors live in `symbols/tile.ts` so drawing code never loads the libraries.
  - [x] Label check (side panel): lists devices whose letters or tag cover plan text, click to
        jump. Label boxes = the white backing (`backingRect` in `export/drawList.ts`, shared by
        screen, PDF export and the check); plan text from PDF.js as turned boxes; overlap math in
        `core/clearSpace.ts`. Scanned sheets are skipped and named.
  - [x] Layout: slim top bar (project, save status, Open/Export/Publish, help), left tool rail
        (`panels/ToolRail.tsx`: Sheets button that opens/closes the sheet list, the tools, undo/redo),
        zoom floats bottom-right of the drawing. Right panel (`panels/SidePanel.tsx`): on top
        the selection or the tool's options (Scale when nothing applies), below it summary tabs
        Counts / Cables / Measure / Checks; picking a tool brings its tab forward.
  - [x] Dark mode: top-bar button cycles Auto (system) → Light → Dark; a browser preference
        (`app/theme.ts`, plus an inline script in index.html so there's no white flash). Sets
        `<html data-theme>`; styles.css has one dark block of the same color variables. Use
        variables, never raw colors, in new CSS. The plan sheet, thumbnails and symbol icons
        stay on white paper (`.symbol-icon` gets a white chip in dark).

- [ ] **Schematics** (signal-flow pages built from the plan markup; owner chose simple boxes + lines)
  - [x] **S1** Schematic pages (schema v12): sheets with `kind: 'schematic'` (blank 11×17, no PDF,
        `documentId ''`), listed under "Schematics" in the sheet list (+ New, rename, delete). Devices
        show as boxes (`schematicBlocks`: id, sheetId, deviceId, center) with tile, tag, product or
        symbol name, room. A box _points at_ its device, so edits show on plan and schematic. Head-end
        gear comes from `libraries/headend` (`"use": "schematic"`, never on plans) and is a device whose
        `sheetId` is a schematic page; it is deleted with its last box (`reconcileSchematic` in
        `model/schematic.ts`, run on every removal). A device shown twice gets an orange "Also on …"
        note. Side panel (Devices tool): head-end toolbox + every device grouped by room/system; click
        then click the page, or drag in. Measure/Scale/Cable are hidden there. Screen and PDF draw
        from the same `blockOps`/`schematicFrameOps` (`viewer/SchematicShapes.tsx` renders DrawOps).
  - [x] **S2** Connections (schema v13): `project.connections` (fromBlockId → toBlockId, cableTypeId,
        label, optional `offset`, notes). On schematic pages the Cable tool is "Connect" (W): click the
        box the signal comes from, then where it goes (`handleConnectClick`; `connectFromId` in uiStore,
        Esc cancels). Project cable types are the signal types; labels share the series with plan runs.
        Routes are derived, never stored (`routeConnections` in `model/connection.ts`): right angles,
        facing sides, spread per side; dragging the selected line's middle leg sets `offset`. Arrowhead
        at the "to" end. Lines go with their boxes (`reconcileSchematic`); copy keeps a line only when
        both boxes are copied. Side panel Cables tab lists the page's connections; Publish has a
        Connections table + CSV (`connectionList` in `model/report.ts`). Screen and PDF use `connectionsOps`.
  - [x] **S3** Ports, IR, box size, grid (schema v14). Symbols may list `ports` (`"IR {1-8}"` expands,
        `expandPorts` in `model/ports.ts`); a connection has optional `fromPort`/`toPort`, auto-filled on
        connect with the first free port that suits the cable (`suggestPort`: type-name words + synonyms,
        Out where it leaves, In where it arrives, blank rather than wrong) and edited with a pick list.
        Port names print beside each line end. IR emitter cable type (prefix IR, added to old projects by
        the v13→14 migration) and an IR emitter head-end device. `sheet.schematicScale` (50–200%) sizes
        boxes, lines and text per page: `blockRect`/`pickBlock`/`routeConnections` take the scale,
        `blockOps` draws at 100% then `scaleOps`. Snap to grid works on schematic pages with a paper
        grid (`grid.paperInches`, 1/16"–1/2", `sheetGridStep`); boxes snap by their middle. Zoomed out,
        the grid draws every 2nd/4th/8th line.
        Routing around boxes: a line keeps its plain elbow unless another box is in the way; then
        `ChannelGrid` (one per redraw: crossings of the channels just outside every box) finds the
        shortest path with a penalty per turn (A*). Only a plain elbow's middle leg can be dragged.
        ~5 ms to route 80 lines among 48 boxes, so dragging stays smooth.
        Lines sharing a gap get lanes (`spreadSharedLegs`: legs between two turns, overlapping on the
        same line, spread ≤ lead/3 apart in nesting order so they don't cross); labels that would
        cover each other slide along their leg (`connectionsOps`).
  - [x] Rooms and racks (schema v16): devices have an optional `rack` (Rack field, takeoff filter +
        column). `schematicFrames` {sheetId, kind room|rack, name, position}: a frame's boxes aren't
        stored, they're the boxes on its page whose device has that room/rack (`frameMembers`), and it
        wraps them (`frameRect`; `position` only while empty). Putting a box in = setting the device's
        room/rack (`putInFrame`, one undo step); dropping a box against a frame does it
        (`settleIntoFrames`, innermost frame per kind); renaming a frame renames that room/rack on all
        devices (`renameFrame`). Drag a frame by its title or border to move it with its boxes
        (`withFrameBoxes`). Tick devices in the schematic device list (or a whole group) and place them
        together in columns, in no frame / an existing one / a new one (`placeBatch`, `FrameChooser`);
        Shift-selected boxes get "Put in frame". Frames draw under lines and boxes (`frameOps`).
  - [x] Cable key and cable schedule: a schematic page with lines gets a "CABLES" key above its title
        box (each cable type used: line sample, name, label series; `cableKeyOps`, screen and PDF).
        Publish → PDF has an optional "Cable schedule" (`export/schedulePage.ts`): full-width tables
        of the exported pages' connections (from/to device and port) and plan runs (from/to, room,
        length), reusing `connectionList`/`cableList`; heads repeat on each page. The corner note
        names all end pages (`endPagesNote`).
  - [x] Lines across pages and Tidy up (schema v17 adds a Power cable type, prefix P, dash-dot).
        A connection's boxes may sit on different pages (`sheetId` = the "from" page); Connect keeps
        `connectFromId` across a page switch. Each page draws its half to a derived off-page flag
        ("To TV-01" / "From CP-01" + page name; `pageConnections`, `offPageOps`): beside its box on
        the side the signal goes, stacked, flipped when a box is in the way. Double-click a flag to
        jump there with the line selected. Use `connectionsOnPage`, never `c.sheetId`, for "lines on
        this page". Tidy up (`model/tidy.ts`): layered signal-flow layout (sources left, barycenter
        ordering, loops broken); on a page each frame moves as one piece with its boxes tidied inside;
        also per frame and for selected boxes; one undo step (`placeBlocks`). If undo removes the page
        on screen, App falls back to the first sheet.
  - [x] Polish pass: one Esc ends placing; paste onto the original (mouse still) steps a grid square
        (or 12 pt) down-right per paste; Tidy up wraps into bands / splits tall columns to stay inside
        the page; off-page flags stay on the paper; a room and a rack round the same boxes step apart
        (`framesOnPage`), one frame per name (rename merges); deleting a page shows "Deleted … · Undo"
        (`Notice`, `ui.showNotice`); new pages ask for a name, start at 150% and show a getting-started
        card (`EmptyPageHint`); Counts on a schematic page lists only that page.
  - [ ] Later: suggest connections from plan cable runs (owner: wait on this)

v2+: catalog/price list import, symbol→product mapping, labor rules → BOM, D-Tools-friendly
export, I/O diagrams and system schematics (signal flow), custom symbol uploads, shareable library packs, optional privacy-respecting sync.

## Brand

- Accent is burnt orange **#BF5700** (UT Austin homage) with charcoal **#22272E** for dark
  surfaces (website hero, banners). Selection highlight is blue (#1C7ED6) so it never blends
  with the brand or the amber AV tiles; electrical symbols are deep red (#A51D2D).
- Logo: white "P." on an orange rounded square (`public/favicon.svg`). Brand images are
  generated by `scripts/brand/` (see the comment in `brand-assets.html`).

## Symbol standards

- **ANSI/J-STD-710** (AV and control drawing symbols) is the reference for every symbol: its 8
  categories, shapes, 1/4" square size, 1 pt lines, and the four text attributes (M mount
  top-left, T tech top-right, X schedule ref bottom-left, T2 bottom-right). Variations are
  letters on a shared symbol, not new drawings. Electrical follows its US section and NECA 100;
  security can draw on SIA AG-01; cable labels (M6) should follow ANSI/TIA-606.
- The standard is copyrighted. A copy may sit in `samples/` (gitignored). Follow it, draw our own
  SVGs, never commit its figures or text.
- A drawing that uses attributes needs a legend defining them (M7).

## Lessons from real plan sets

- A real 2025 pricing set was plotted about 2% smaller than its stated 1/4" scale. **Presets
  can be wrong; calibrate against a long dimension and verify against a second one.** The UI
  should keep nudging users to do this.
- Older iPads are stuck on iPadOS 16 (Safari 16.6) for good. Import PDF.js only from
  `pdfjs-dist/legacy/build/pdf.mjs` (the regular build left a blank page there), and the worker
  only via `pdf/pdf.worker.ts`. `src/polyfills.ts` fills the gaps the legacy build leaves
  (`Promise.withResolvers`, `ArrayBuffer.transferToFixedLength`, ...). After a PDF.js upgrade,
  re-test in WebKit with Safari 17+ features deleted: missing ones fail silently (sheets draw
  images but no lines or text).
- Many sheets carry `/Rotate 270`. Always use the PDF.js viewport, never raw page boxes.
- Some sheets are image-only scans with no text (relevant to sheet recognition).
- Title blocks: the sheet number is the largest sheet-number-shaped text in the far bottom-right;
  the title is the next size down beside it. Detail bubbles (e.g. "C6") can be larger but sit
  outside the far corner. "T-" can mean Title as well as Technology; tag low voltage from the
  title, not the prefix.
