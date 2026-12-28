import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { setupFiles: ['tests/unidad/idioma.ts'], include: ['tests/unidad/**/*.test.ts'], testTimeout: 60_000 },
});
