# Engineering & Quality Standards (`PROJECT_REQUIREMENTS`)

This document specifies the mandatory architectural, typing, testing, security, and Doxygen documentation standards enforced in Vectoria by local tooling and CI.

## 1. Architectural Layer Separation

Vectoria is organized as a strict client-side TypeScript + Svelte 5 SPA with unidirectional dependencies:

1. **`src/utils/` & `src/types/`**: Standalone utilities (`Logger`, `parseCSV`) and ambient third-party module declarations (`externals.d.ts`). Must not import `src/state/` or `src/components/`.
2. **`src/core/`**: Domain engines with zero UI framework (`svelte`) UI coupling:
   - `core/math/`: Pure mathematical parsers, AST transformers, numerical integration, regression fitting, GLSL transpiler, Python/TikZ exporters, Euclidean construction engine, and Verlet physics integration.
   - `core/renderer/`: Camera viewport math, WebGL fragment renderer, and Canvas 2D grid/curve/geometry/data plotters.
   - `core/workers/`: Dedicated off-thread GLSL compiler worker (`compiler.worker.ts`) and bounded concurrency `WorkerPool`.
   - `core/types.ts`: Canonical compile-time TypeScript data models shared across engines and UI.
3. **`src/state/`**: Application state stores (`store.ts`, `settings.ts`, `theme.ts`, `timeState.ts`, `tools.ts`, `toolRegistry.ts`, `gallery.ts`, `presets.ts`, `recorder.ts`, `i18n.ts`). May depend on `src/core/types.ts` and `src/utils/logger.ts`.
4. **`src/components/`**: Svelte 5 presentation components (`App.svelte`, `Toolbar.svelte`, `Timeline.svelte`, `Modals/*`, `Sidebar/*`) and canvas interaction orchestrators (`Canvas/sceneEvaluator.ts`, `Canvas/hitTesting.ts`, `Canvas/canvasEvents.ts`, `Canvas/GraphCanvas.svelte`). UI business coordination lives in pure TypeScript helpers (`sceneEvaluator.ts`, `hitTesting.ts`, `canvasEvents.ts`, `dialogSupport.ts`) rather than monolithic Svelte templates.

## 2. Code Style, Static Typing & Linting

- **Strict TypeScript** (`tsconfig.app.json`, `tsconfig.node.json`, `tsconfig.test.json`):
  - `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true`, `"noFallthroughCasesInSwitch": true`.
  - Svelte script checking enabled via `svelte-check --tsconfig ./tsconfig.app.json`.
  - Avoid `any`; model external AST/geometry shapes explicitly in `src/core/types.ts` or narrow `unknown` inputs cleanly.
- **Formatting (`.prettierrc`)**:
  - Spaces (`tabWidth: 2`), `singleQuote: true`, `trailingComma: "es5"`, `printWidth: 100`, `prettier-plugin-svelte` enabled.
- **Linting (`eslint.config.js`)**:
  - Runs across `.ts`, `.js`, and `.svelte` (`dist/`, `coverage/`, `docs/html/`, `node_modules/`, `public/`, `build/` ignored) with `--max-warnings=0`.
  - Enforces `@typescript-eslint/no-unused-vars` (`_` prefix for intentional ignores), `no-console` (`warn` and `error` only in `src/` — route operational logs through `Logger`), `svelte/require-each-key`, and `svelte/no-at-html-tags`.
- **Cleanliness**:
  - Eliminate dead code, redundant defensive fallbacks on already-narrowed types, circular imports, and duplicated traversal logic.
  - Handle runtime exceptions explicitly (compiler parse catches, storage errors, WebGL shader failures) cleanly via `Logger` or structured fallback return values.

## 3. Security & Reproducible Builds

- Never commit secrets, tokens, credentials, local developer paths, or `.env` files.
- All runtime/build environment variables must be documented with safe defaults in `.env.example`, [../README.md](../README.md), and [DEPLOY.md](DEPLOY.md).
- Dependencies are pinned via `package-lock.json`; CI and Docker builds install exclusively with `npm ci` (`node:22-alpine` in Docker, Node `22.x` in GitHub Actions).

## 4. Test Coverage Standard (`>= 99%`)

Configured in [../vite.config.ts](../vite.config.ts) under `test.coverage`:

- **Framework & Provider**: Vitest + JSDOM + `@testing-library/svelte` with `@vitest/coverage-v8`.
- **Enforced Minimum Thresholds**:
  - `lines`: **99%**
  - `statements`: **99%**
  - `functions`: **99%**
  - `branches`: **99%**
- **Integrity Rules**:
  - Every test must assert concrete behavioral outcomes, edge cases, boundary inputs, or error handling. Dummy tests without meaningful assertions are prohibited.
  - Exclusions in `vite.config.ts` are strictly restricted to non-executable compile-time TypeScript declaration files (`src/**/*.d.ts`, `src/types/**`, `src/core/types.ts`), each explicitly documented in code comments. Business logic, renderers, state stores, and UI components must never be excluded.

## 5. Mandatory Doxygen Standard

Documentation checks are enforced strictly in [../Doxyfile](../Doxyfile):

```ini
INPUT                  = src
FILE_PATTERNS          = *.ts *.svelte
FILTER_PATTERNS        = *.ts="node scripts/doxygen-filter.mjs" *.svelte="node scripts/doxygen-filter.mjs"
EXTRACT_PRIVATE        = YES
EXTRACT_STATIC         = YES
EXTRACT_LOCAL_CLASSES  = YES
EXTRACT_LOCAL_METHODS  = YES
WARNINGS               = YES
WARN_IF_UNDOCUMENTED   = YES
WARN_IF_DOC_ERROR      = YES
WARN_NO_PARAMDOC       = YES
WARN_AS_ERROR          = YES
```

Any undocumented symbol, mismatched parameter name, or malformed tag causes `npm run docs:check` to exit non-zero.

### Required Comment Format

Because `scripts/doxygen-filter.mjs` parses the TypeScript AST (and extracts `<script>` blocks from `.svelte` files), every file and symbol in `src/` must use `/** ... */` Doxygen blocks:

1. **File header** (required once at the top of every `.ts` module and top of `<script>` in every `.svelte` component):

   ```ts
   /**
    * @file exampleModule.ts
    * @brief Concise one-line summary of the module's responsibility.
    * @details Optional deeper explanation of invariants and integration boundaries.
    */
   ```

2. **Interfaces, types, enums, classes, exported constants, and properties**:

   ```ts
   /**
    * @brief Geometric descriptor for a 2D line segment.
    */
   export interface SegmentGeometry {
     /** @brief Start point X coordinate in world math space. */
     x1: number;
   }
   ```

3. **Functions, class methods, and internal helpers**:
   - Include `@brief` on every function/method (including local helpers, constructors, and private methods, because `EXTRACT_PRIVATE = YES` and `EXTRACT_LOCAL_METHODS = YES`).
   - Document **every parameter** cleanly with `@param <exactName> <description>`. Parameter names must match the TypeScript signature verbatim (`WARN_NO_PARAMDOC = YES`).
   - Document non-void returns with `@return <description>` (or `@returns <description>` — `scripts/doxygen-filter.mjs` handles standard Doxygen tags cleanly).
   - Document thrown exceptions with `@throws <type/condition>` wherever a function explicitly throws.
   - Document non-obvious invariants, side effects, or browser caveats with `@note` or `@warning`.

   ```ts
   /**
    * @brief Compiles a MathJS AST into a WebGL GLSL fragment expression.
    * @param node Parsed MathJS AST root node.
    * @return Compiled GLSL expression string and uniform name list.
    * @throws Error When the AST references a function unsupported in GLSL.
    * @note Trigonometric inputs expect Euclidean coordinates converted upstream.
    */
   export function compileGLSL(node: MathAstNode): GLSLCompilationResult {
     // ...
   }
   ```

4. **Verifying Doxygen Locally**:

   ```bash
   npm run docs:check
   ```

   Inspect generated HTML locally at `docs/html/index.html` (gitignored via `.gitignore`).
