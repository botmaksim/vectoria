# Application State & Localization (`src/state/`)

Svelte writable and derived stores managing workspace persistence, undo-safe equation records, timeline playback, UI themes, grid settings, tool selection, internationalized translations (`en`/`ru`), example presets, and custom tool definitions.

## Module Inventory

```text
src/state/
├── gallery.ts       # Boolean store controlling GalleryModal visibility (`showGallery`)
├── i18n.ts          # Localization dictionaries (`translations`), `locale` store, derived `t` translator
├── presets.ts       # Built-in curated mathematical & simulation workspace presets (`PRESETS`)
├── recorder.ts      # Canvas WebM capture flags (`isRecording`, triggers)
├── settings.ts      # Grid mode (`'cartesian' | 'polar' | 'none'`) and theme settings store (`settings`)
├── store.ts         # Core `expressions`, `sliders`, `folders`, `camera`, `selectedExpressionId`, `tickerActive`, `persistWorkspaceState`
├── theme.ts         # Light/dark theme store (`theme`) syncing `data-theme` attribute and settings
├── timeState.ts     # Animation timeline state (`t`, `isPlaying`, `speed`, `isLooping`, `maxT`)
├── toolRegistry.ts  # Dynamic `ToolRegistry` (`toolsRegistry`) storing CAS, geometry, expression, and table tools
└── tools.ts         # Active canvas interaction mode (`activeTool`: `'move'`, `'point'`, `'polygon'`, etc.)
```

## Contracts & Persistence

- **Local Workspace Storage (`store.ts`)**: Debounced (`500ms`) persistence writes `vectoria_expressions`, `vectoria_sliders`, `vectoria_camera`, and `vectoria_folders` to browser `localStorage`, and hydrates safely on startup without throwing during SSR (`typeof localStorage === 'undefined'`) or storage quota denial.
- **Expression Mutations (`expressions`)**: Supports math expressions (`addExpression`), Markdown notes (`addText`), empty/imported coordinate tables (`addTable`, `addImportedData`), incremental table row editing (`updateTablePoint` with auto-appending blank row), visibility/style updates, regression result storage, and loading curated `PRESETS` (`loadPreset`).
- **Extensible Tool Registry (`toolsRegistry`)**: Registers built-in CAS modes, geometry tools, expression templates, and data-table actions (`fitLine`, `fitQuad`, `fitExp`, `fourier`, `voronoi`, `delaunay`), plus runtime `createCustomToolFromExpression`.

## Environment Requirements

- Runs browser-first and guards `typeof window !== 'undefined'`, `typeof document !== 'undefined'`, and `typeof localStorage !== 'undefined'` cleanly during SSR and Node unit test execution.
- Shares global [Logger](../utils/logger.ts) logging level (`VITE_LOG_LEVEL`, default `INFO`).

## Commands

```bash
npm run check                    # Verify store and state TypeScript contracts
npm run lint                     # Lint state modules (--max-warnings=0)
npx vitest run tests/state/      # Run store, theme, settings, i18n, and toolRegistry tests
npm run test:coverage            # Enforce >= 99% coverage across all state modules
npm run docs:check               # Verify Doxygen annotations on all stores and helpers
```

See also root [README.md](../../README.md) and [docs/PROJECT_REQUIREMENTS.md](../../docs/PROJECT_REQUIREMENTS.md).
