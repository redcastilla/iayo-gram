import { expect } from '@playwright/test';
import { APP, CHAT, crearCarpeta } from './apoyo.ts';
import { dato, soltar, test } from './base.ts';

for (const [width, height] of [[1366, 650], [1280, 720], [1000, 700], [390, 664], [360, 640]] as const) {
  test(`la zona de carga se ve entera a ${width}×${height}, con la guía debajo`, async ({ app }) => {
    await app.setViewportSize({ width, height });
    await app.goto(APP);
    const zona = (await dato(app, 'zona').boundingBox())!;
    expect(zona.y + zona.height).toBeLessThanOrEqual(height);
    const guia = dato(app, 'guia');
    expect((await guia.boundingBox())!.y).toBeGreaterThan(zona.y + zona.height);
    await expect(guia.locator('li')).toHaveCount(3);
    await expect(guia).toContainText('menú del chat (tres puntos) > Exportar historial del chat');
    await expect(guia).toContainText('Ajustes > Avanzado > Exportar datos de Telegram');
    await expect(guia).toContainText('que de serie es de 8 MB');
    expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('la guía se pliega si ya hay importaciones, y se maneja con el teclado', async ({ app }, info) => {
  const guia = dato(app, 'guia');
  await expect(guia).toHaveAttribute('open');
  await guia.locator('summary').focus();
  await app.keyboard.press('Enter');
  await expect(guia).not.toHaveAttribute('open');

  await dato(app, 'recordar').click();
  await expect(dato(app, 'recordar')).toBeChecked();
  await soltar(app, crearCarpeta(info.outputPath('chat'), CHAT));
  await app.getByRole('button', { name: 'Abrir otra exportación' }).click();
  await expect(guia).not.toHaveAttribute('open');
  // También al volver otro día, sin permiso para abrirla sola.
  await app.addInitScript(() => Object.assign(FileSystemHandle.prototype, { queryPermission: async () => 'prompt' }));
  await app.reload();
  await expect(dato(app, 'continuar')).toBeVisible();
  await expect(guia).not.toHaveAttribute('open');
  await guia.locator('summary').click();
  await expect(guia).toContainText('Abre Telegram Desktop');
});
