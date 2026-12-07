# Shared Utilities (`src/utils/`)

Standalone infrastructure utilities shared cleanly across core mathematical engines, application stores, and Svelte UI components without pulling in domain or framework dependencies.

## Module Inventory

```text
src/utils/
├── csvParser.ts  # Delimiter-tolerant CSV/TSV numeric coordinate parser (`parseCSV`)
└── logger.ts     # Environment-configured structured console logger (`Logger`, `LogLevel`)
```

## Exported Utilities

- **`parseCSV(text: string): { x: number | null; y: number | null }[]`** ([csvParser.ts](csvParser.ts)):
  Parses raw CSV, semicolon-delimited, or tab-delimited text dropped onto the application window, automatically skipping non-numeric header lines and converting missing cells to `null`.
- **`Logger` & `LogLevel`** ([logger.ts](logger.ts)):
  Centralized leveled console logger (`DEBUG`, `INFO`, `WARN`, `ERROR`) exposing `setLevel`, `debug`, `info`, `warn`, and `error`. Enforces consistent `[TIMESTAMP] [LEVEL] [Context]` formatting while keeping direct `console.log` calls banned by ESLint across `src/`.

## Environment Variables

| Variable         | Default | Accepted Values                  | Effect                                                                         |
| ---------------- | ------- | -------------------------------- | ------------------------------------------------------------------------------ |
| `VITE_LOG_LEVEL` | `INFO`  | `DEBUG`, `INFO`, `WARN`, `ERROR` | Controls initial `Logger` threshold read from `import.meta.env.VITE_LOG_LEVEL` |

## Commands

```bash
npm run check                    # Typecheck utility signatures cleanly
npm run lint                     # Verify zero ESLint errors/warnings
npx vitest run tests/utils/      # Run CSV parser and logger unit specs
npm run docs:check               # Validate strict Doxygen tags in src/utils/
```

See also root [README.md](../../README.md) and [docs/PROJECT_REQUIREMENTS.md](../../docs/PROJECT_REQUIREMENTS.md).
