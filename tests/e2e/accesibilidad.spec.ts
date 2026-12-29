import axe from 'axe-core';
import { expect, type Page } from '@playwright/test';
import { ADJUNTOS_CONVERSACION, CONVERSACION } from '../sinteticos/conversacion.ts';
import { aJson } from '../sinteticos/generador.ts';
import { APP, CUENTA, crearCarpeta } from './apoyo.ts';
import { dato, test } from './base.ts';

const TEMAS = ['claro', 'oscuro'] as const;
const abrir = async (app: Page, base: string, tema: string) => {
  await app.goto(`${APP}#${tema}`);
  await app.reload();
  await expect(app.locator('html')).toHaveAttribute('data-tema', tema);
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(base, { 'result.json': aJson(CONVERSACION), ...ADJUNTOS_CONVERSACION }));
  await expect(dato(app, 'categorias')).toBeVisible();
};

/** Las reglas WCAG 2.2 A y AA que se pueden comprobar sin una persona, contraste incluido. */
async function revisar(app: Page, pantalla: string) {
  await app.evaluate(axe.source);
  const fallos = await app.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    });
    return violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`);
  });
  expect.soft(fallos, pantalla).toEqual([]);
}

for (const tema of TEMAS) {
  test(`tema ${tema}: las pantallas cumplen WCAG AA`, async ({ app }, info) => {
    test.setTimeout(90_000);
    await app.goto(`${APP}#${tema}`);
    await app.reload();
    await revisar(app, 'inicio');
    await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('cuenta'), CUENTA));
    await expect(dato(app, 'chats')).toBeVisible();
    await revisar(app, 'selector de chats');

    await abrir(app, info.outputPath('chat'), tema);
    const pestanas = dato(app, 'categorias').locator('.categorias-tira button');
    await app.locator('.tarjeta .a-papelera').first().click();
    await app.locator('.tarjeta > input').first().check();
    const cuantas = await pestanas.count();
    for (let i = 0; i < cuantas; i++) {
      await pestanas.nth(i).click();
      const nombre = (await pestanas.nth(i).textContent())!;
      if (nombre.startsWith('Análisis')) await expect(dato(app, 'cifras')).toBeVisible();
      if (nombre.startsWith('Leer')) {
        await dato(app, 'buscar-mensaje').fill('corriente 50');
        await expect(dato(app, 'hallados')).toBeVisible();
      }
      await revisar(app, nombre);
    }
    await pestanas.first().click();
    await app.locator('.tarjeta-vista').first().click();
    await revisar(app, 'visor');
    await app.keyboard.press('Escape');
    for (const dialogo of ['exportar', 'informe']) {
      await dato(app, dialogo).click();
      await revisar(app, `diálogo de ${dialogo}`);
      await app.keyboard.press('Escape');
    }
    await dato(app, 'licencias').click();
    await expect(dato(app, 'dialogo-licencias')).toContainText('Copyright (c) 2015 Bodymovin');
    await expect(dato(app, 'dialogo-licencias')).toContainText('Copyright (c) 2026 Eladio Llamas (IAyo)');
    await revisar(app, 'licencias');
    await app.keyboard.press('Escape');
    await app.locator('.importacion-fila .redondo').first().click();
    await revisar(app, 'opciones de una importación');
  });
}

test('ampliado al 200 % y al 400 %, nada se sale ni queda tapado', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'), 'claro');
  const pestanas = dato(app, 'categorias').locator('.categorias-tira button');
  const cuantas = await pestanas.count();
  // Una ventana de 1.280 × 1.024 ampliada.
  for (const [width, height] of [[640, 512], [320, 256]] as const) {
    await app.setViewportSize({ width, height });
    for (let i = 0; i < cuantas; i++) {
      await pestanas.nth(i).click();
      await expect(pestanas.nth(i)).toHaveAttribute('aria-pressed', 'true');
      expect.soft(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px, ${await pestanas.nth(i).textContent()}`).toBeLessThanOrEqual(0);
    }
    for (const dialogo of ['exportar', 'informe']) {
      await dato(app, dialogo).click();
      const enviar = app.locator('dialog [type="submit"]');
      await enviar.scrollIntoViewIfNeeded();
      await expect(enviar).toBeInViewport({ ratio: 1 });
      await app.keyboard.press('Escape');
    }
  }
});

test('con el teclado se salta al contenido y se llega a todo', async ({ app }, info) => {
  await expect(dato(app, 'zona')).toBeVisible();
  await app.keyboard.press('Tab');
  await expect(dato(app, 'saltar')).toBeFocused();
  await expect(dato(app, 'saltar')).toBeInViewport({ ratio: 1 });
  await app.keyboard.press('Enter');
  await expect(app.getByRole('heading', { level: 1 })).toBeFocused();

  await abrir(app, info.outputPath('chat'), 'claro');
  await expect(dato(app, 'titulo')).toBeFocused();
  const vistos: string[] = [];
  for (let i = 0; i < 60 && vistos.at(-1) !== 'Licencias'; i++) {
    await app.keyboard.press('Tab');
    vistos.push(
      await app.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        const { outlineStyle, outlineWidth } = getComputedStyle(e);
        const nombre = (e.getAttribute('aria-label') ?? e.textContent!.trim()) || e.tagName;
        // Los controles de audio y vídeo son del navegador.
        return outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2 ? nombre : e.matches('audio, video, input, select') ? e.tagName : `sin foco visible: ${nombre}`;
      }),
    );
  }
  expect(vistos.filter((v) => v.startsWith('sin foco'))).toEqual([]);
  for (const nombre of ['Abrir otra exportación', 'Exportar chat', 'Informe técnico', 'Descargar todo (.zip)']) expect(vistos).toContain(nombre);
  expect(vistos.at(-1)).toBe('Licencias');
});
