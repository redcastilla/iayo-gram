import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

/** Chrome comparte motor con Edge: basta con repetir ahí los controles hechos a mano, las exportaciones y el análisis. */
const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/opt/google/chrome/chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].some(existsSync);

// Abre `dist/index.html` por `file://`, como lo hará quien lo descargue.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: true,
  workers: 3,
  forbidOnly: true,
  reporter: 'list',
  use: { locale: 'es-ES', viewport: { width: 1280, height: 900 } },
  projects: [
    { name: 'edge', use: { channel: 'msedge' } },
    ...(CHROME ? [{ name: 'chrome', testMatch: ['visor.spec.ts', 'exportar.spec.ts', 'informe.spec.ts', 'analisis.spec.ts'], grepInvert: /100\.000|el diálogo/, use: { channel: 'chrome' } }] : []),
  ],
});
