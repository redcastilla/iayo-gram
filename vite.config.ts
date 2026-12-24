import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { csp } from './scripts/csp.ts';

export default defineConfig({
  plugins: [viteSingleFile(), csp()],
  build: { target: ['chrome116', 'edge116', 'firefox115'], modulePreload: { polyfill: false } },
  worker: { format: 'iife' },
});
