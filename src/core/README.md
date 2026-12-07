# Core Domain Engines (`src/core/`)

Framework-agnostic mathematical compilers, Euclidean construction solvers, Verlet physics integration, WebGL and Canvas 2D rendering pipelines, background WebWorkers, and canonical TypeScript data models. Modules in `src/core/` must not import Svelte UI components.

## Directory Structure

```text
src/core/
├── math/
│   ├── calculusCompiler.ts   # Definite integrals (`int(...)`) and Adam regression fitting (`~`)
│   ├── evaluator.ts          # Top-level expression compiler dispatching math, geometry, actions, transforms
│   ├── exportCompiler.ts     # Code export generators (`generateCode`) for Python/NumPy and LaTeX/TikZ
│   ├── geometryCompiler.ts   # Euclidean constructions, intersections, tangents, conics, Physics* items
│   ├── glslCompiler.ts       # MathJS AST -> WebGL fragment shader compiler (`compileGLSL`)
│   ├── physicsEngine.ts      # Discrete Verlet kinematics solver & collider constraints (`physicsEngine`)
│   └── transformers.ts       # AST parser helpers, MathLive normalizer, implicit multiplication, derivatives
├── renderer/
│   ├── camera.ts             # World <-> screen coordinate projections and 2x2 linear matrix transforms (`Camera`)
│   ├── plotter.ts            # Main Canvas 2D dispatcher orchestrating grids, curves, trace tails, physics links
│   ├── plotterData.ts        # Fourier DFT epicycles (`plotFourier`) and d3-delaunay Voronoi/Delaunay partitioning
│   ├── plotterFunctions.ts   # Adaptive explicit curves, parametric curves, and Simpson integration shading
│   ├── plotterGrid.ts        # Cartesian and Polar adaptive coordinate grids (`drawGrid`, `getNiceStep`)
│   ├── plotterImplicit.ts    # Canvas 2D Marching Squares fallback contours and numerical root/intersection POIs
│   ├── plotterPrimitives.ts  # Markers, segments, lines, circles, rotated/axis ellipses, polygons, labels
│   ├── plotterVectorField.ts # Particle advection flow lines (`plotVectorField`)
│   └── webglRenderer.ts      # WebGL shader compiler/program cache and full-screen quad fragment plotter
├── workers/
│   ├── compiler.worker.ts    # Dedicated Worker compiling off-thread GLSL expressions (`compileWorkerRequest`)
│   └── workerPool.ts         # Bounded-concurrency worker scheduler (`WorkerPool`, `compilerPool`)
└── types.ts                  # Pure compile-time TypeScript interfaces (`CompiledEquation`, `MathAstNode`, etc.)
```

## Key Contracts & Data Flow

- **Compilation Pipeline (`compileExpression`)**: Normalizes MathLive LaTeX via `preprocessMathLive`, substitutes custom functions (`CustomFunctionMap`) and macros, expands derivatives (`_d`), then delegates to `compileGeometry`, `compileCalculusAndRegression`, explicit `y = f(x)`, polar `r = f(theta)`, or implicit `F(x, y) = 0` (`compileGLSL`) compilation.
- **Off-Thread GLSL (`WorkerPool.compileGLSLAsync`)**: Queues implicit/inequality AST expressions up to `navigator.hardwareConcurrency || 4` workers via `compiler.worker.ts`, caching shaders in `WebGLRenderer` keyed by `${id}_${glslExpr}_${op}`.
- **Rendering (`plotExpressions` & `WebGLRenderer`)**: `WebGLRenderer.drawEquation` renders GPU-evaluated implicit contours and inequalities on the background layer; `plotExpressions` renders explicit curves, parametric traces, Voronoi/Delaunay meshes, vector fields, POIs, and `physicsEngine` bodies/links on Canvas 2D.

## Environment Requirements

- Consumes no external network endpoints or secrets. `WebGLRenderer.drawEquation` respects `window.devicePixelRatio || 1`; `WorkerPool` falls back gracefully cleanly to `4` threads when `navigator.hardwareConcurrency` is missing or zero.
- Log messages flow through [Logger](../utils/logger.ts), configured via `VITE_LOG_LEVEL` (default `INFO`).

## Commands

```bash
npm run check                                       # Typecheck all core TypeScript modules
npm run lint                                        # Lint core modules (--max-warnings=0)
npx vitest run tests/core/                          # Run core math, renderer, and worker unit tests
npm run test:coverage                               # Run full suite with >= 99% coverage enforcement
npm run docs:check                                  # Verify Doxygen docs for every exported and internal symbol
```

See also root [README.md](../../README.md) and [docs/PROJECT_REQUIREMENTS.md](../../docs/PROJECT_REQUIREMENTS.md).
