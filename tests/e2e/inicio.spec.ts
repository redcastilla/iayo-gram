import { expect, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { aJson, chat, chatGrande, mensaje } from '../sinteticos/generador.ts';
import { CUENTA, crearCarpeta } from './apoyo.ts';
import { dato, soltar, test } from './base.ts';

const exportacion = (name: string, archivos: string[]) => ({
  'result.json': aJson(chat(archivos.map((photo, i) => mensaje(i + 1, { photo })), { name })),
  ...Object.fromEntries(archivos.map((a) => [a, a])),
});
const PLAYA = exportacion('Playa sintética', ['photos/a.jpg', 'photos/b.jpg', 'photos/c.jpg']);
const MONTE = exportacion('Monte sintético', ['photos/d.jpg']);

const logotipo = (app: Page) => app.getByRole('button', { name: 'IAyo Gram: ir a la página de inicio' });
const titular = (app: Page) => app.getByRole('heading', { level: 1, name: 'Tus conversaciones, a mano y en orden' });
const regresar = (app: Page) => dato(app, 'regresar');
const deLista = (app: Page, nombre: string) => app.locator('.importacion-abrir', { hasText: nombre }).click();

/** Cuenta cada petición de permiso y cada vez que se vuelve a leer una carpeta o un archivo del disco. */
const vigilar = (app: Page) =>
  app.evaluate(() => {
    const w = window as unknown as { accesos: string[] };
    w.accesos = [];
    const espiar = (tipo: { prototype: object }, metodo: string) => {
      const original = Reflect.get(tipo.prototype, metodo) as (...a: unknown[]) => unknown;
      Reflect.set(tipo.prototype, metodo, function (this: unknown, ...a: unknown[]) {
        w.accesos.push(metodo);
        return original.apply(this, a);
      });
    };
    espiar(FileSystemHandle, 'requestPermission');
    espiar(FileSystemFileHandle, 'getFile');
    espiar(FileSystemDirectoryHandle, 'values');
    espiar(FileSystemDirectoryHandle, 'entries');
  });
const accesos = (app: Page) => app.evaluate(() => (window as unknown as { accesos: string[] }).accesos);

test('el logotipo lleva al inicio sin recargar, y al volver todo sigue igual y sin pedir permiso', async ({ app }, info) => {
  await dato(app, 'recordar').click();
  await expect(dato(app, 'recordar')).toBeChecked();
  await soltar(app, crearCarpeta(info.outputPath('monte'), MONTE));
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  await logotipo(app).click();
  await soltar(app, crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await vigilar(app);

  await app.locator('.tarjeta .a-papelera').first().click();
  await app.locator('.tarjeta > input').first().check();
  const comprobar = async () => {
    await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
    await expect(app.locator('.tarjeta')).toHaveCount(2);
    await expect(app.locator('.tarjeta.marcada')).toHaveCount(1);
    await expect(dato(app, 'categorias').getByRole('button', { name: 'Papelera 1' })).toBeVisible();
  };

  // Con el teclado: es lo primero de la página.
  await app.evaluate(() => (document.activeElement as HTMLElement).blur());
  await logotipo(app).focus();
  await app.keyboard.press('Enter');
  await expect(titular(app)).toBeFocused();
  await expect(dato(app, 'zona')).toBeVisible();
  await expect(regresar(app)).toHaveText('Volver a «Playa sintética»');
  await regresar(app).click();
  await comprobar();
  await expect(dato(app, 'titulo')).toBeFocused();

  // Desde la lista, y también pasando por la otra importación.
  await logotipo(app).click();
  await deLista(app, 'Playa');
  await comprobar();
  await logotipo(app).click();
  await deLista(app, 'Monte');
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  await logotipo(app).click();
  await expect(regresar(app)).toHaveText('Volver a «Monte sintético»');
  await deLista(app, 'Playa');
  await comprobar();
  // `vigilar` se habría perdido al recargar.
  expect(await accesos(app)).toEqual([]);
});

test('en el inicio, el logotipo devuelve arriba; al quitar la importación, ya no hay a dónde volver', async ({ app }, info) => {
  await app.setViewportSize({ width: 390, height: 664 });
  await app.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await logotipo(app).evaluate((e) => (e as HTMLElement).click());
  await expect(titular(app)).toBeInViewport();
  await expect(regresar(app)).toHaveCount(0);

  await app.setViewportSize({ width: 1280, height: 900 });
  await soltar(app, crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(app.locator('.tarjeta')).toHaveCount(3);
  await logotipo(app).click();
  // Un archivo que no vale no cierra lo que estaba abierto.
  writeFileSync(info.outputPath('nada.json'), '{}');
  await dato(app, 'archivo').setInputFiles(info.outputPath('nada.json'));
  await expect(dato(app, 'error')).toBeVisible();
  await regresar(app).click();
  await expect(app.locator('.tarjeta')).toHaveCount(3);
  await expect(dato(app, 'error')).toHaveCount(0);

  await logotipo(app).click();
  await app.getByRole('button', { name: 'Opciones de Playa sintética' }).click();
  await dato(app, 'opciones').getByRole('button', { name: 'Quitar de la lista' }).click();
  await expect(regresar(app)).toHaveCount(0);
  await expect(dato(app, 'zona')).toBeVisible();
});

test('desde un chat de una cuenta completa, vuelve al mismo chat y a la misma lista', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('cuenta'), CUENTA));
  await dato(app, 'buscar-chat').fill('vecinos');
  await expect(dato(app, 'chats').locator('.chat-nombre')).toHaveCount(1);
  await dato(app, 'chats').getByRole('button', { name: /Vecinos/ }).click();
  await expect(dato(app, 'titulo')).toHaveText('Vecinos sintéticos');
  await logotipo(app).click();
  await regresar(app).click();
  await expect(dato(app, 'titulo')).toHaveText('Vecinos sintéticos');
  await app.getByRole('button', { name: 'Todos los chats' }).click();
  await expect(dato(app, 'buscar-chat')).toHaveValue('vecinos');
  await logotipo(app).click();
  await regresar(app).click();
  await expect(dato(app, 'buscar-chat')).toHaveValue('vecinos');
});

test('mientras se abre algo, el logotipo lo cancela y lleva al inicio', async ({ app }, info) => {
  await soltar(app, crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(app.locator('.tarjeta')).toHaveCount(3);
  await logotipo(app).click();
  const grande = info.outputPath('result.json');
  writeFileSync(grande, aJson(chatGrande(100_000)));
  await dato(app, 'archivo').setInputFiles(grande);
  await expect(dato(app, 'progreso')).toBeVisible();
  await logotipo(app).click();
  await expect(dato(app, 'error')).toHaveText('Carga cancelada.');
  await expect(titular(app)).toBeFocused();
  await expect(dato(app, 'zona')).toBeVisible();
});

test('explica qué se puede hacer, cumple el contraste AA y no carga nada de fuera', async ({ app }) => {
  await expect(dato(app, 'funciones').getByRole('heading')).toHaveText(['Leer y buscar', 'Galería', 'Exportar', 'Analizar']);
  await expect(app.locator('.local')).toContainText('Todo se queda en tu equipo');
  // El enlace sigue ahí, pero ni la dirección ni el subrayado se ven.
  await expect(app.locator('.pie p').first()).toHaveText('Un proyecto del hub IAyo desarrollado por Eladio Llamas en colaboración con Claude');
  await expect(app.locator('.pie')).toContainText('No está afiliado a Telegram.');
  const enlaces = await app.locator('.pie a').evaluateAll((as) => as.map((a) => [a.textContent, ...['href', 'target', 'rel'].map((x) => a.getAttribute(x)), getComputedStyle(a).textDecorationLine]));
  expect(enlaces).toEqual(
    [['IAyo', 'https://iayo.es'], ['Eladio Llamas', 'https://eladiollamas.com'], ['Claude', 'https://claude.com']].map((e) => [...e, '_blank', 'noopener noreferrer', 'none']),
  );
  const flojos = await app.evaluate(() => {
    const canales = (c: string) => c.match(/[\d.]+/g)!.map(Number);
    const luz = (c: string) => {
      const [r, g, b] = canales(c).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const fondo = (e: Element | null): string => {
      if (!e) return 'rgb(255, 255, 255)';
      const c = getComputedStyle(e).backgroundColor;
      return (canales(c)[3] ?? 1) === 0 ? fondo(e.parentElement) : c;
    };
    const salida: string[] = [];
    let mirados = 0;
    const comparar = (e: Element, texto: string, minimo: number) => {
      const [a, b] = [luz(getComputedStyle(e).color), luz(fondo(e))];
      const contraste = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      mirados++;
      if (contraste < minimo) salida.push(`${texto}: ${contraste.toFixed(2)}`);
    };
    for (const e of document.querySelectorAll('body *')) {
      if (!e.checkVisibility()) continue;
      if (e.matches('svg')) comparar(e, `icono de ${e.parentElement!.textContent}`, 3);
      else if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) comparar(e, e.textContent!, 4.5);
    }
    return { salida, suficientes: mirados > 30 };
  });
  expect(flojos).toEqual({ salida: [], suficientes: true });
});

test('con algo abierto, la zona de carga sigue cabiendo en un móvil bajo', async ({ app }, info) => {
  await app.setViewportSize({ width: 360, height: 640 });
  await soltar(app, crearCarpeta(info.outputPath('playa'), exportacion('Un nombre de chat larguísimo que no cabe en una línea', ['photos/a.jpg'])));
  await expect(app.locator('.tarjeta')).toHaveCount(1);
  await logotipo(app).click();
  await expect(regresar(app)).toBeVisible();
  const zona = (await dato(app, 'zona').boundingBox())!;
  expect(zona.y + zona.height).toBeLessThanOrEqual(640);
  expect(await app.evaluate(() => scrollY)).toBe(0);
  expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
