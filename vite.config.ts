import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number(env.VITE_APP_PORT) || 3000;

  return {
    base: env.VITE_BASE_URL || '/',
    plugins: [svelte()],
    resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
    server: {
      host: env.VITE_APP_HOST || '0.0.0.0',
      port,
      strictPort: true,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./tests/setup.ts'],
      include: ['tests/**/*.spec.ts'],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'html', 'lcov', 'json-summary'],
        reportsDirectory: './coverage',
        include: ['src/**/*.{ts,svelte}'],
        // Excludes ONLY non-runtime TypeScript ambient declaration files (.d.ts contains zero executable code).
        exclude: [
          // Ambient type declaration files and pure compile-time TS interfaces emit no runtime code
          'src/**/*.d.ts',
          'src/types/**',
          'src/core/types.ts',
        ],
        thresholds: {
          lines: 99,
          statements: 99,
          functions: 99,
          branches: 99,
        },
      },
    },
  };
});
