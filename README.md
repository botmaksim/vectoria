# Vectoria

Vectoria is a GPU-accelerated, client-side mathematical graphing calculator, CAD geometry workspace, Computer Algebra System (CAS), and discrete Verlet physics simulator built with Svelte 5, TypeScript, WebGL, Canvas 2D, and WebWorkers.

## Key Capabilities

- **Multi-Type Mathematical Plotting**: Explicit `y = f(x)`, implicit equations `F(x, y) = 0`, inequalities, polar curves (`r = f(theta)`), parametric tuples `(x(t), y(t))`, custom user functions `f(x) = ...`, symbolic derivatives (`d/dx`), and definite integrals (`int(expr, a, b)`).
- **Interactive CAD Constructions & Geometry**: Euclidean construction tools (points, `PointOn`, segments, rays, parallel/perpendicular lines, bisectors, circles, 3-point circles, ellipses, 5-point/mixed conics, intersections, tangents, polygons) with auto-subscripted naming (`P_{1}`, `L_{1}`, `c_{1}`, `s_{1}`).
- **Dual-Layer Rendering Pipeline**: Offloads GLSL fragment compilation to a bounded WebWorker pool (`WorkerPool`), renders implicit contours on a background WebGL canvas, and draws curves, grids, labels, POI tooltips, vector fields, Fourier epicycles, Voronoi/Delaunay partitions, and physics items on a foreground Canvas 2D layer.
- **Data Science & Verlet Physics**: CSV drag-and-drop import into live tables, linear/quadratic/exponential/polynom regression fitting via Adam optimization, particle advection (`VectorField`), and constrained Verlet kinematics (`PhysicsNode`, `PhysicsLink`, `PhysicsCloth`).
- **CAS Assistant & Export**: Integrated Nerdamer symbolic algebra side panel (`CasPanel`) with step-by-step solving plus standalone export to Python/NumPy, LaTeX/TikZ PGFPlots, PNG, SVG, PDF (print), and JSON workspace files.

## Architecture Overview

Vectoria executes completely in the browser without a backend API server or external database. All workspace entities persist locally in browser `localStorage` and compile/render client-side:

```mermaid
flowchart LR
  UI["UI Layer (src/components/*)\nApp, Toolbar, Timeline, Sidebar, Modals"]
  State["State Stores (src/state/*)\nexpressions, sliders, folders, camera, tools, i18n, theme"]
  Canvas["GraphCanvas & Scene Pipeline (src/components/Canvas/*)\ncollectDefinitions, resolveSceneEquations, hitTesting, canvasEvents"]
  Math["Math & Physics Compilers (src/core/math/*)\nevaluator, calculusCompiler, geometryCompiler, glslCompiler, physicsEngine"]
  Workers["WebWorker Pool (src/core/workers/*)\nWorkerPool -> compiler.worker.ts"]
  Render["Dual Renderer (src/core/renderer/*)\nWebGLRenderer + Canvas 2D plotters"]

  UI <--> State
  State --> Canvas
  Canvas --> Math
  Canvas --> Workers
  Workers --> Render
  Math --> Render
  Canvas --> Render
```

## Repository Structure

```text
Vectoria/
├── .githooks/                  # Git pre-push quality gate hook
├── .github/workflows/          # GitHub Actions CI pipeline
├── docs/                       # Engineering & deployment documentation (plus generated HTML in docs/html/)
├── public/                     # Static assets (favicon.svg, generated mathlive-fonts/)
├── scripts/
│   ├── check-docs.mjs          # Markdown link, .env.example, and npm script consistency verifier
│   └── doxygen-filter.mjs      # TypeScript & Svelte AST preprocessor for Doxygen
├── src/
│   ├── components/             # Svelte 5 UI components, Canvas orchestration, Modals, Sidebar
│   ├── core/                   # Pure math/geometry compilers, WebGL/2D renderers, WebWorkers, types
│   ├── state/                  # Svelte writable/derived stores, i18n, theme, presets, tool registry
│   ├── types/                  # Ambient third-party TypeScript declarations (nerdamer)
│   ├── utils/                  # Shared CSV parser and leveled environment logger
│   ├── App.svelte              # Root shell layout, drag-and-drop CSV handler, modal triggers
│   └── main.ts                 # Browser entrypoint mounting App into #app
├── tests/                      # Vitest + JSDOM unit & integration specs (>= 99% coverage)
├── .env.example                # Documented environment variables with safe defaults
├── CMakeLists.txt              # Convenience CMake targets for Docker, tests, and Doxygen
├── CONTRIBUTING.md             # Contributor workflow, commits, PR checks, and review checklist
├── Dockerfile                  # Multi-stage Node 22 build + Nginx Alpine static image
├── docker-compose.yml          # Containerized runtime service with /health check
├── Doxyfile                    # Strict Doxygen configuration (WARN_AS_ERROR = YES)
├── eslint.config.js            # ESLint 10 flat config for TS, Svelte, and Node scripts
├── nginx.conf                  # Production Nginx config (SPA fallback, gzip, /health endpoint)
├── package.json                # Dependencies, lockfile-backed scripts, MathLive font postinstall
├── tsconfig.*.json             # Strict TypeScript configs (app, node, test)
└── vite.config.ts              # Vite + Vitest >= 99% global coverage thresholds
```

## Technology Stack

- **UI & Build**: Svelte `^5.55.5`, TypeScript `~6.0.2`, Vite `^8.0.12`, `@sveltejs/vite-plugin-svelte`
- **Mathematics & CAS**: MathJS `^15.2.0`, MathLive `^0.110.0`, Nerdamer `^1.1.13`, `d3-delaunay` `^6.0.4`
- **Graphics & Simulation**: Native WebGL (`WebGLRenderer`), HTML5 Canvas 2D, custom Verlet physics engine, dedicated WebWorkers
- **Quality & Testing**: Vitest `^4.1.9`, `@vitest/coverage-v8`, `@testing-library/svelte`, JSDOM, `svelte-check`, ESLint `^10.16.0`, Prettier `^3.10.2`
- **Documentation & Containers**: Doxygen `1.9.8` + Graphviz `dot`, Docker (`node:22-alpine`, `nginx:alpine`), Docker Compose, CMake

## Environment Configuration

Copy `.env.example` to `.env` before running locally or via Docker Compose (`VITE_*` variables are embedded at Vite build/dev time; no API keys or secrets are required):

| Variable         | Default   | Scope          | Description                                                           |
| ---------------- | --------- | -------------- | --------------------------------------------------------------------- |
| `VITE_APP_HOST`  | `0.0.0.0` | Dev server     | Network interface bound by `npm run dev`                              |
| `VITE_APP_PORT`  | `3000`    | Dev server     | Port bound by `npm run dev` (`strictPort: true`)                      |
| `VITE_BASE_URL`  | `/`       | Dev / Build    | Public base path configured in `vite.config.ts` and Docker build args |
| `VITE_LOG_LEVEL` | `INFO`    | Dev / Build    | Client logger threshold (`DEBUG`, `INFO`, `WARN`, `ERROR`)            |
| `APP_HOST_PORT`  | `8080`    | Docker Compose | Host port mapped to container port `80` in `docker-compose.yml`       |

## Quick Start

### Local Development

Prerequisites: Node.js `>= 22` (`v22.22.3` verified), `npm`, and (for documentation checks) `doxygen` + `graphviz`.

```bash
cp .env.example .env
npm ci
npm run hooks:install
npm run dev
```

Open `http://localhost:3000` in your browser. Notice `npm ci` runs the `postinstall` script automatically to populate `public/mathlive-fonts/`.

### Docker Deployment (Local Preview)

```bash
docker compose up -d --build
```

Vectoria is then served by Nginx on `http://localhost:8080` (override with `APP_HOST_PORT`), with container health monitored via `GET /health`.

## Common Verification Commands

```bash
npm run format:check   # Check Prettier formatting across code, config, tests, and Markdown
npm run lint           # Run ESLint with --max-warnings=0
npm run check          # Run svelte-check + tsc across app, node, and test configs
npm run test:coverage  # Execute Vitest suite enforcing >= 99% lines/statements/functions/branches
npm run docs:check     # Validate strict Doxygen comments across src/ (WARN_AS_ERROR = YES)
npm run docs:links     # Verify Markdown links, .env.example sync, and npm script references
npm run build          # Produce deterministic production bundle in dist/
npm run ci             # Run the complete verification suite sequentially
```

## Module & Project Documentation

- **Submodules**:
  - [src/core/README.md](src/core/README.md) — Math, calculus, geometry, GLSL, export compilers, Verlet physics, WebGL/2D renderers, WebWorkers
  - [src/state/README.md](src/state/README.md) — Workspace stores, persistence, themes, localization (`en`/`ru`), presets, tool registry
  - [src/components/README.md](src/components/README.md) — Svelte UI shell, GraphCanvas loop, hit-testing, CAD interactions, Modals, Sidebar panels
  - [src/utils/README.md](src/utils/README.md) — CSV parser and environment-configured structured logger
  - [tests/README.md](tests/README.md) — Unit/integration suite layout, JSDOM shims, and `>= 99%` coverage rules
- **Engineering & Operations**:
  - [CONTRIBUTING.md](CONTRIBUTING.md) — Contributor workflow, commit standards, hooks, and CI overview
  - [docs/PROJECT_REQUIREMENTS.md](docs/PROJECT_REQUIREMENTS.md) — Architecture boundaries, strict typing, coverage policy, and Doxygen specification
  - [docs/DEPLOY.md](docs/DEPLOY.md) — Clean VM deployment guide (Docker Compose, direct Nginx, TLS/HTTPS, upgrades, rollback)

## License

See [LICENSE](LICENSE).
