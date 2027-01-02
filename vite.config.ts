import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  // GitHub Pages serves this repo from /alienlosangeles/. Asset paths break without it.
  base: '/alienlosangeles/',
  build: {
    rollupOptions: { input: { game: page('index.html'), training: page('camp-pendleton/index.html'), tide: page('high-tide/index.html'), innings: page('extra-innings/index.html'), mission: page('last-stop/index.html'), survival: page('survival/index.html'), sandbox: page('sandbox/index.html') } },
    chunkSizeWarningLimit: 900,
  },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
