import type { KnipConfig } from 'knip';

/** What the `url(…)`s of a stylesheet refer to, as imports: that is how the fonts are bundled. */
const importsOfCss = (css: string): string =>
  [...css.matchAll(/url\(\s*['"]([^'"]+)['"]\s*\)/g)].map(([, path]) => `import '${path}';`).join('\n');

const config: KnipConfig = {
  // The page, the tests and the tools are found by way of index.html, vite.config.ts and package.json.
  entry: ['src/skyData/engine.worker.ts', 'scripts/*.mjs'],
  project: ['src/**/*.{ts,tsx,css}', 'scripts/**/*.mjs'],
  compilers: { css: importsOfCss },
};

export default config;
