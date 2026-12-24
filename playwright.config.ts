import { defineConfig } from '@playwright/test';

// Abre `dist/index.html` por `file://`, como lo hará quien lo descargue.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: true,
  workers: 3,
  forbidOnly: true,
  reporter: 'list',
  use: { channel: 'msedge', viewport: { width: 1280, height: 900 } },
});
