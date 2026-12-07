# Contributing to Vectoria

Thank you for contributing to Vectoria. Every change pushed to `main` or opened as a Pull Request must satisfy automated formatting, static analysis, strict TypeScript checking, `>= 99%` test coverage, strict Doxygen documentation validation, Markdown link consistency, and clean production build checks.

## Prerequisites

- **Node.js `22.x`** (`v22.22.3` used in CI and Docker builder) and `npm`
- **Doxygen `>= 1.9.8`** and **Graphviz (`dot`)** for strict documentation builds
- **Docker `>= 26` + Docker Compose v2** (optional locally, required for container build verification)

## Workspace Setup

```bash
cp .env.example .env
npm ci
npm run hooks:install
```

`npm run hooks:install` configures Git (`git config core.hooksPath .githooks`) so `.githooks/pre-push` automatically executes `npm run ci` before every `git push`.

## Development Workflow

1. Review the architectural rules and code/Doxygen requirements in [docs/PROJECT_REQUIREMENTS.md](docs/PROJECT_REQUIREMENTS.md) before modifying code.
2. Keep module responsibilities isolated:
   - Pure math, parsing, physics, rendering, and worker code belongs under [src/core/README.md](src/core/README.md) with zero Svelte component imports.
   - Global reactive stores, presets, themes, and tool definitions belong under [src/state/README.md](src/state/README.md).
   - UI markup, DOM events, and canvas orchestration belong under [src/components/README.md](src/components/README.md).
   - Shared helpers (`csvParser.ts`, `logger.ts`) belong under [src/utils/README.md](src/utils/README.md).
3. Document every new or modified file, interface, class, function, method, parameter, return value, exception, and invariant using strict Doxygen (`/** ... */`) syntax.
4. Write meaningful unit/integration tests under [tests/README.md](tests/README.md) covering normal paths, boundary values, and error branches. Do not add assertionless tests or lower coverage thresholds.

## Commit Conventions

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <short imperative summary>
```

Common types: `feat`, `fix`, `refactor`, `test`, `docs`, `ci`, `chore`, `build`.

Examples:

- `feat(geometry): support mixed point-line conic fitting`
- `fix(canvas): normalize subscripted point lookups in polygon preview`
- `test(modals): cover keyboard escape and dialog close events`
- `docs(deploy): add reverse-proxy TLS configuration examples`

## Mandatory Local Checks Before Push

Run the full gate locally:

```bash
npm run format
npm run ci
```

This verifies:

1. `npm run format:check` — Prettier formatting matches `.prettierrc`.
2. `npm run lint` — ESLint reports `0` errors and `0` warnings (`--max-warnings=0`).
3. `npm run check` — `svelte-check` (`tsconfig.app.json`) plus `tsc` (`tsconfig.node.json` and `tsconfig.test.json`) pass with `0` errors.
4. `npm run test:coverage` — All Vitest specs pass and meet `>= 99%` across `lines`, `statements`, `functions`, and `branches`.
5. `npm run docs:check` — Doxygen builds HTML cleanly with `WARN_AS_ERROR = YES`.
6. `npm run docs:links` — `scripts/check-docs.mjs` confirms all internal Markdown links, `.env.example` variables, and `package.json` script references are valid.
7. `npm run build` — Vite builds `dist/` cleanly.

For container changes, also verify the production Docker build:

```bash
docker build --no-cache -t vectoria-app .
```

## Pull Request Checklist

- [ ] Architectural layer boundaries respected (`core` -> `state` -> `components` / `utils`).
- [ ] Zero hardcoded secrets, tokens, or local machine paths in code, tests, or configs.
- [ ] All environment variables synchronized with `.env.example`, [README.md](README.md), and [docs/DEPLOY.md](docs/DEPLOY.md).
- [ ] All Doxygen comments complete and passing `npm run docs:check`.
- [ ] Global coverage `>= 99%` across `lines`, `statements`, `functions`, and `branches` with meaningful assertions.
- [ ] Relevant READMEs and deployment docs updated to match code reality.
