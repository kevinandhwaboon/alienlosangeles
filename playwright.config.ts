import { defineConfig } from '@playwright/test';

const origin = 'http://localhost:4173';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  // The machines that run this before a deploy draw a few frames a second.
  expect: { timeout: 20_000 },
  reporter: 'list',
  workers: 1,
  use: {
    baseURL: `${origin}/alienlosangeles/`,
    viewport: { width: 960, height: 540 },
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: `${origin}/alienlosangeles/`,
    reuseExistingServer: !process.env.CI,
  },
});
