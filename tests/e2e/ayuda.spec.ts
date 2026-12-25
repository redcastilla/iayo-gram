import { expect, type Page } from '@playwright/test';
import { ADJUNTOS_CONVERSACION, CONVERSACION } from '../sinteticos/conversacion.ts';
import { aJson } from '../sinteticos/generador.ts';
import { crearCarpeta } from './apoyo.ts';
import { dato, test } from './base.ts';

const abrir = (app: Page, base: string) =>
  dato(app, 'carpeta').setInputFiles(crearCarpeta(base, { 'result.json': aJson(CONVERSACION), ...ADJUNTOS_CONVERSACION }));

/** Botones visibles que son solo icono y no llevan ayuda, o cuya ayuda no coincide con su etiqueta. */
const sinAyuda = (app: Page) =>
  app.locator('button:visible').evaluateAll((botones) =>
    (botones as HTMLButtonElement[])
      .filter((b) => !b.textContent!.trim() && b.querySelector(':scope > svg.icono') && b.getAttribute('aria-hidden') !== 'true')
      .filter((b) => !b.title || b.title !== b.getAttribute('aria-label'))
      .map((b) => b.outerHTML.slice(0, 120)),
  );

test('los botones que son solo icono explican qué hacen', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  const tarjeta = dato(app, 'tarjetas').locator('.tarjeta').first();
  await expect(tarjeta.locator('.a-descargar')).toHaveAttribute('title', 'Descargar azul.png');
  await expect(tarjeta.locator('.a-papelera')).toHaveAttribute('title', 'Enviar azul.png a la papelera');
  expect(await sinAyuda(app)).toEqual([]);
  await tarjeta.locator('.a-papelera').click();
  await expect(dato(app, 'nota')).toBeVisible();
  expect(await sinAyuda(app)).toEqual([]);
  await app.getByRole('button', { name: 'Deshacer' }).click();
  await tarjeta.locator('.tarjeta-vista').click();
  await expect(dato(app, 'visor')).toBeVisible();
  expect(await sinAyuda(app)).toEqual([]);
  await app.keyboard.press('Escape');

  await dato(app, 'categorias').getByRole('button', { name: 'Leer chat' }).click();
  const estrella = app.locator('[data-posicion="1"] .estrella');
  await expect(estrella).toHaveAttribute('title', 'Marcar este mensaje');
  await estrella.click();
  await expect(estrella).toHaveAttribute('title', 'Quitar el marcador');
  await app.locator('.pestanas button').last().click();
  await expect(dato(app, 'marcadores').locator('.hallazgo')).toHaveCount(1);
  expect(await sinAyuda(app)).toEqual([]);
});

for (const [width, height] of [[320, 640], [360, 740], [390, 844], [768, 1024], [1280, 900], [740, 360]] as const) {
  test(`las tarjetas y el visor no se cortan a ${width}×${height}`, async ({ app }, info) => {
    await app.setViewportSize({ width, height });
    await abrir(app, info.outputPath('chat'));
    // La rejilla solo crea las tarjetas cercanas a lo que se ve.
    await dato(app, 'tarjetas').evaluate((e) => e.scrollIntoView());
    await expect(dato(app, 'tarjetas').locator('.tarjeta')).toHaveCount(4);
    /** Lo que se sale de su tarjeta, y los botones cuyo texto no cabe o no está encima de los otros dos. */
    const cortes = await dato(app, 'tarjetas').locator('.tarjeta').evaluateAll((tarjetas) =>
      tarjetas.flatMap((tarjeta) => {
        const caja = tarjeta.getBoundingClientRect();
        const fallos: string[] = [];
        for (const e of tarjeta.querySelectorAll('button, p, audio, input')) {
          const r = e.getBoundingClientRect();
          if (r.left < caja.left - 1 || r.right > caja.right + 1 || r.top < caja.top - 1 || r.bottom > caja.bottom + 1) fallos.push(`fuera: ${e.className}`);
        }
        const chat = tarjeta.querySelector<HTMLElement>('.a-chat')!;
        const r = chat.getBoundingClientRect();
        if (chat.textContent !== 'Ver en el chat' || chat.scrollWidth > chat.clientWidth || r.height > 48) fallos.push('texto cortado');
        if (r.width < caja.width - 30) fallos.push('no ocupa el ancho');
        for (const otro of tarjeta.querySelectorAll('.tarjeta-pie .redondo')) if (otro.getBoundingClientRect().top < r.bottom) fallos.push('no está encima');
        if (tarjeta.querySelector('.tarjeta-previa')!.getBoundingClientRect().height < 130) fallos.push('miniatura pequeña');
        return fallos;
      }),
    );
    expect(cortes).toEqual([]);
    expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    await app.locator('.tarjeta-vista').first().click();
    const visor = dato(app, 'visor');
    const [chat, descargar] = ['Ver en el chat', 'Descargar'].map((name) => visor.getByRole('button', { name, exact: true }));
    for (const b of [chat!, descargar!, visor.getByRole('button', { name: 'Enviar a la papelera' })]) await expect(b).toBeInViewport({ ratio: 1 });
    const [a, b] = [(await chat!.boundingBox())!, (await descargar!.boundingBox())!];
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    expect(b.x - (a.x + a.width)).toBeLessThan(20);
    expect((await visor.locator('.visor-contenido').boundingBox())!.height).toBeGreaterThan(150);
    await chat!.click();
    await expect(app.locator('[data-posicion="5"]')).toBeFocused();
  });
}
