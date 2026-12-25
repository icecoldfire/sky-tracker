import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// A static site: everything is computed in the browser, so the build needs no server behind it.
// `base: './'` makes every asset URL relative, so dist/ works from any folder of any file server.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  worker: { format: 'es' },
  test: {
    // Fixed zone so "local time" assertions do not depend on the machine running the tests.
    env: { TZ: 'Europe/Brussels' },
    restoreMocks: true,
    unstubGlobals: true,
    // The tests are CPU-bound; one worker per physical core rather than per hardware thread
    // finishes just as soon and keeps the whole-page tests from being starved.
    maxWorkers: '50%',
    projects: [
      {
        extends: true,
        test: {
          name: 'astro',
          // Pure computation: no DOM, so no jsdom to start for each file.
          environment: 'node',
          include: ['src/astro/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'app',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: ['src/astro/**'],
          setupFiles: ['src/test/setup.ts'],
          // Process CSS so tokens.css?raw is readable by the contrast test.
          css: true,
        },
      },
    ],
  },
});
