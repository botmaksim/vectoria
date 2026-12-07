# Automated Test Suite (`tests/`)

Comprehensive Vitest + JSDOM unit and component integration test suite enforcing `>= 99%` global coverage across `lines`, `statements`, `functions`, and `branches`.

## Directory Structure

```text
tests/
├── setup.ts                         # JSDOM polyfills (WAAPI animate, matchMedia, ResizeObserver, HTMLDialogElement)
├── components/
│   ├── AppAndMain.spec.ts           # Root shell lifecycle, first-visit gallery, CSV drop import, mountApp()
│   ├── canvasEvents.spec.ts         # CAD tool state transitions across line/polygon/circle/conic/tangent/delete modes
│   ├── GraphCanvas.spec.ts          # Animation loop frames, zoom/pan/pinch, point dragging, polygon preview, MediaRecorder
│   ├── hitTesting.spec.ts           # Proximity math for points, tables, curves, implicit contours, and POI tooltips
│   ├── Modals.spec.ts               # ExportModal, GalleryModal, TutorialModal, and dialogSupport fallbacks
│   ├── sceneEvaluator.spec.ts       # Macro collection, array families, topological resolution, resolveScopePoint
│   ├── Sidebar.spec.ts              # All Sidebar panels: CAS, DataTable, EquationInput, Folder, Slider, StylePopover, ToolsPanel
│   ├── Timeline.spec.ts             # Transport play/pause/loop/reset, maxT clamping, and speed controls
│   └── Toolbar.spec.ts              # Theme toggle, grid cycle, JSON save/load, PNG/SVG/PDF/Code export, recording toggles
├── core/
│   ├── math/                        # Evaluator, calculus/regression, GLSL, geometry, export, physics, transformers, edge cases
│   ├── renderer/                    # Mock Canvas 2D context (`mockCanvas.ts`), camera, plotters, WebGLRenderer
│   └── workers/                     # Worker compilation (`compiler.worker.ts`) and concurrency scheduler (`WorkerPool`)
├── state/                           # Store persistence, i18n (`en`/`ru`), settings, theme, tools, toolRegistry, presets
└── utils/                           # CSV parser and Logger tests
```

## Coverage Policy & Exclusions

Coverage thresholds configured in [../vite.config.ts](../vite.config.ts):

| Metric       | Required Minimum | Scope                  |
| ------------ | ---------------- | ---------------------- |
| `lines`      | `>= 99%`         | `src/**/*.{ts,svelte}` |
| `statements` | `>= 99%`         | `src/**/*.{ts,svelte}` |
| `functions`  | `>= 99%`         | `src/**/*.{ts,svelte}` |
| `branches`   | `>= 99%`         | `src/**/*.{ts,svelte}` |

Only compile-time TypeScript declaration files containing zero runtime instructions are excluded (`src/**/*.d.ts`, `src/types/**`, `src/core/types.ts`). All test assertions validate observable outputs, state mutations, error paths, or DOM rendering.

## Commands

```bash
npm run test                                  # Fast run of all 35 spec files without coverage report
npm run test:coverage                         # Full run enforcing >= 99% on all 4 metrics
npx vitest run tests/core/math/               # Run math & compiler specs only
npx vitest run tests/components/Sidebar.spec.ts # Run a single component integration spec
```

See also [docs/PROJECT_REQUIREMENTS.md](../docs/PROJECT_REQUIREMENTS.md) and [CONTRIBUTING.md](../CONTRIBUTING.md).
