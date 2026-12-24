import { expect, test as base, type Page } from '@playwright/test';
import { APP } from './apoyo.ts';

/** Todos los tests fallan si hay una petición de red, un error o un bloqueo de la CSP. */
export const test = base.extend<{ app: Page }>({
  app: async ({ page, context }, usar) => {
    const problemas: string[] = [];
    context.on('request', (r) => {
      // `edge:` y `chrome:` son el panel de descargas del propio navegador.
      if (!/^(file|blob|data|edge|chrome):/.test(r.url())) problemas.push(`red: ${r.url()}`);
    });
    page.on('pageerror', (e) => problemas.push(`error: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problemas.push(`consola: ${m.text()}`);
    });
    await page.goto(APP);
    await usar(page);
    expect(problemas).toEqual([]);
  },
});

export const dato = (page: Page, nombre: string) => page.locator(`[data-prueba="${nombre}"]`);

/** Los chats se abren en sus archivos; la ficha es la última categoría. */
export const verFicha = (page: Page) => dato(page, 'categorias').getByRole('button', { name: 'Ficha' }).click();

/** Arrastra una carpeta o un archivo del disco a la zona de carga. */
export async function soltar(page: Page, ruta: string) {
  const zona = (await dato(page, 'zona').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await cdp.send('Input.dispatchDragEvent', {
      type,
      x: zona.x + 50,
      y: zona.y + 50,
      data: { items: [], files: [ruta], dragOperationsMask: 1 },
    });
  }
}
