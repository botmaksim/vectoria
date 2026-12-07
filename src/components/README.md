# UI Components & Canvas Orchestration (`src/components/`)

Svelte 5 interface components, canvas animation loop orchestration, CAD pointer hit-testing/interaction handlers, native `<dialog>` modals, and collapsible math/CAS/table sidebar panels.

## Directory Structure

```text
src/components/
├── Canvas/
│   ├── canvasEvents.ts      # Multi-step CAD tool interaction FSM (`handleToolPointerDown`, `createInitialToolState`)
│   ├── GraphCanvas.svelte   # Dual-canvas WebGL/2D render loop, MediaRecorder WebM capture, zoom/pan/pinch/drag handlers
│   ├── hitTesting.ts        # Geometry & curve proximity queries (`hitTestPoint`, `hitTestCurve`, `hitTestPoi`, `snapMathPoint`)
│   └── sceneEvaluator.ts    # Multi-pass dependency resolution (`resolveSceneEquations`, `collectDefinitions`, `resolveScopePoint`)
├── Modals/
│   ├── dialogSupport.ts     # Shared native `<dialog>` open/close/light-dismiss helpers
│   ├── ExportModal.svelte   # Python/NumPy & LaTeX/TikZ code exporter modal
│   ├── GalleryModal.svelte  # Curated workspace presets launcher
│   └── TutorialModal.svelte # Interactive multi-slide guide & searchable Function Reference
├── Sidebar/
│   ├── CasPanel.svelte      # Nerdamer symbolic CAS panel (simplify, expand, diff, integrate, solve)
│   ├── DataTable.svelte     # Tabular numeric editor with curve-fitting, Fourier, Voronoi, and Delaunay triggers
│   ├── EquationInput.svelte # MathLive `<math-field>` + note row, inline evaluation readout, action executor, mobile portal
│   ├── ExpressionList.svelte# Workspace list, add-item buttons, folder grouping, unfoldered rows
│   ├── Folder.svelte        # Collapsible colored expression folder container
│   ├── Sidebar.svelte       # Resizable sidebar shell (250px–800px), CAS toggle, header controls
│   ├── Slider.svelte        # Playable parameter scrubber (`min`, `max`, `step`, `animSpeed`)
│   ├── StylePopover.svelte  # Color palette, line width, line style (`solid`/`dashed`/`dotted`), marker selector
│   ├── ToolsPanel.svelte    # Floating CAD construction toolbar bound to `$registeredTools`
│   └── VariableList.svelte  # Renders active `Slider` components from `$sliders`
├── Timeline.svelte          # Temporal parameter `t` transport controls, speed presets, and loop toggle
└── Toolbar.svelte           # Collapsible workspace toolbar (theme, grid, JSON save/load, PNG/SVG/PDF/Code export, WebM record)
```

## Key UI Flows & Contracts

- **Frame Render & Topological Resolution**: Each `requestAnimationFrame` tick in `GraphCanvas.svelte` steps `sliders.tickAnimations` and `$timeState`, compiles changed expressions (queueing unsupported GLSL expressions asynchronously onto `compilerPool`), runs `resolveSceneEquations`, renders implicit shaders via `WebGLRenderer`, steps `physicsEngine` when `$tickerActive`, and paints 2D layers plus polygon previews.
- **Native Modal Behavior**: `ExportModal`, `GalleryModal`, and `TutorialModal` render native `<dialog>` elements managed via `dialogSupport.ts` (`showModal()`, ESC cancellation, and backdrop light-dismiss).
- **Root Shell (`src/App.svelte`)**: Coordinates initial first-visit gallery launch (`localStorage.getItem('vectoria_visited')`), responsive CSS variables, window-level CSV drag-and-drop table import via `parseCSV`, `Sidebar`, `GraphCanvas`, `Toolbar`, `ToolsPanel`, `Timeline`, and `GalleryModal`.

## Environment & Styling

- Reads `--bg-canvas` CSS variables for opaque PNG exports (`Toolbar.svelte`), falling back to `#ffffff`.
- Uses `VITE_LOG_LEVEL` indirectly through `Logger`. No external API endpoints are called.

## Commands

```bash
npm run dev                           # Launch interactive Svelte + Vite dev server on port 3000
npm run check                         # Validate all Svelte templates and TypeScript imports
npm run lint                          # Check ESLint Svelte rules (require-each-key, no-at-html-tags)
npx vitest run tests/components/      # Run all component, modal, sidebar, and canvas tests
npm run docs:check                    # Verify Doxygen annotations extracted from Svelte <script> blocks
```

See also root [README.md](../../README.md) and [docs/PROJECT_REQUIREMENTS.md](../../docs/PROJECT_REQUIREMENTS.md).
