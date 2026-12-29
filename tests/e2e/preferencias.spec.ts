import { TextWriter, Uint8ArrayReader, ZipReader, type FileEntry } from '@zip.js/zip.js/lib/zip-core.js';
import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { ADJUNTOS_CONVERSACION, CONVERSACION } from '../sinteticos/conversacion.ts';
import { aJson } from '../sinteticos/generador.ts';
import { APP, CHAT, crearCarpeta } from './apoyo.ts';
import { dato, test } from './base.ts';

const tema = (app: Page) => app.locator('html');
const ancla = (app: Page) => app.evaluate(() => location.hash);
const casilla = (app: Page) => dato(app, 'recordar');
/** Los ajustes guardados, o `null` si no hay nada guardado en el navegador. */
const guardados = (app: Page) =>
  app.evaluate(async () => {
    const otros = localStorage.length + sessionStorage.length + document.cookie.length;
    if (otros || !(await indexedDB.databases()).length) return otros || null;
    const base = await new Promise<IDBDatabase>((ok) => {
      const p = indexedDB.open('iayo-gram');
      p.onsuccess = () => ok(p.result);
    });
    const valor = await new Promise<unknown>((ok) => {
      const p = base.transaction('ajustes').objectStore('ajustes').getAll();
      p.onsuccess = () => ok(p.result);
    });
    base.close();
    return valor;
  });

test('el tema empieza claro y, sin la casilla, sobrevive a una recarga sin guardar nada', async ({ app }) => {
  await app.emulateMedia({ colorScheme: 'dark' });
  await app.reload();
  await expect(tema(app)).toHaveAttribute('data-tema', 'claro');
  expect(await ancla(app)).toBe('');
  await app.getByRole('button', { name: 'Usar el tema oscuro' }).click();
  await expect(tema(app)).toHaveAttribute('data-tema', 'oscuro');
  await expect.poll(() => ancla(app)).toBe('#oscuro');
  await app.reload();
  await expect(app.getByRole('button', { name: 'Usar el tema claro' })).toBeVisible();
  await expect(tema(app)).toHaveAttribute('data-tema', 'oscuro');
  expect(await guardados(app)).toBeNull();
});

test('con la casilla se guarda en el navegador, y al desactivarla no queda nada', async ({ app }) => {
  await app.getByRole('button', { name: 'Usar el tema oscuro' }).click();
  await expect.poll(() => ancla(app)).toBe('#oscuro');
  await casilla(app).click();
  await expect(casilla(app)).toBeChecked();
  await expect.poll(() => guardados(app)).toMatchObject([{ tema: 'oscuro' }]);
  await expect.poll(() => ancla(app)).toBe('');
  await app.goto(APP);
  await expect(tema(app)).toHaveAttribute('data-tema', 'oscuro');
  await app.getByRole('button', { name: 'Usar el tema claro' }).click();
  await expect.poll(() => guardados(app)).toMatchObject([{ tema: 'claro' }]);
  await app.getByRole('button', { name: 'Usar el tema oscuro' }).click();
  await expect(casilla(app)).toBeChecked();
  await casilla(app).click();
  await expect(casilla(app)).not.toBeChecked();
  await expect.poll(() => ancla(app)).toBe('#oscuro');
  expect(await guardados(app)).toBeNull();
});

test('una lista guardada por la versión anterior se conserva y admite los ajustes', async ({ app }) => {
  await app.evaluate(
    () =>
      new Promise<void>((ok) => {
        const p = indexedDB.open('iayo-gram', 1);
        p.onupgradeneeded = () => p.result.createObjectStore('importaciones', { keyPath: 'id' }).put({ id: 'x', nombre: 'De antes', orden: 0, fijada: false, fecha: 0, manejador: null });
        p.onsuccess = () => {
          p.result.close();
          ok();
        };
      }),
  );
  await app.reload();
  await expect(casilla(app)).toBeChecked();
  await expect(app.locator('.importacion-abrir', { hasText: 'De antes' })).toBeVisible();
  await app.getByRole('button', { name: 'Usar el tema oscuro' }).click();
  await expect.poll(() => guardados(app)).toMatchObject([{ tema: 'oscuro' }]);
});

test('cambiar el tema conserva lo abierto, y la dirección solo admite lo que se conoce', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), CHAT));
  await app.locator('.tarjeta .a-papelera').first().click();
  await app.getByRole('button', { name: 'Usar el tema oscuro' }).click();
  await expect(tema(app)).toHaveAttribute('data-tema', 'oscuro');
  await expect(dato(app, 'categorias').getByRole('button', { name: 'Papelera 1' })).toBeVisible();
  // Un favorito abierto en la misma pestaña no recarga la página.
  await app.evaluate(() => (location.hash = '#claro'));
  await expect(tema(app)).toHaveAttribute('data-tema', 'claro');
  await app.evaluate(() => (location.hash = '#<img src=x onerror=alert(1)>-morado'));
  await expect(dato(app, 'categorias').getByRole('button', { name: 'Papelera 1' })).toBeVisible();
  await expect(tema(app)).toHaveAttribute('data-tema', 'claro');
});

test('con el alto contraste del sistema se distinguen lo elegido y los gráficos', async ({ app }, info) => {
  await app.emulateMedia({ forcedColors: 'active' });
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), CHAT));
  const [elegida, otra] = [dato(app, 'categorias').locator('[aria-pressed="true"]'), dato(app, 'categorias').locator('[aria-pressed="false"]').first()];
  const borde = (l: typeof elegida) => l.evaluate((e) => getComputedStyle(e).outlineStyle);
  expect(await borde(elegida)).toBe('solid');
  expect(await borde(otra)).toBe('none');
  await dato(app, 'categorias').getByRole('button', { name: 'Análisis' }).click();
  await expect(dato(app, 'barras')).toBeVisible();
  const fondo = (selector: string) => app.locator(selector).first().evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await fondo('.barras button > span')).not.toBe(await fondo('.panel.apartado'));
  expect(await fondo('.leyenda [data-nivel="5"]')).not.toBe(await fondo('.leyenda [data-nivel="0"]'));
});

const CODIGOS = ['es', 'en', 'ca', 'fr', 'de', 'it', 'pt'];
const elegir = (app: Page, idioma: string) => dato(app, 'idioma').selectOption(idioma);

for (const [locale, idioma] of [['de-AT', 'de'], ['pt-BR', 'pt'], ['ja-JP', 'en']] as const) {
  test.describe(`navegador en ${locale}`, () => {
    test.use({ locale });
    test(`empieza en ${idioma} y manda lo elegido a mano`, async ({ app }) => {
      await expect(dato(app, 'idioma')).toHaveValue(idioma);
      await expect(app.locator('html')).toHaveAttribute('lang', idioma);
      expect(await ancla(app)).toBe('');
      await elegir(app, 'ca');
      await expect(app.getByRole('heading', { level: 1 })).toHaveText('Les teves converses, a mà i en ordre');
      await expect.poll(() => ancla(app)).toBe('#ca');
      await app.reload();
      await expect(dato(app, 'idioma')).toHaveValue('ca');
      expect(await guardados(app)).toBeNull();
      await casilla(app).click();
      await expect(casilla(app)).toBeChecked();
      await expect.poll(() => guardados(app)).toMatchObject([{ idioma: 'ca', tema: null }]);
      await app.goto(APP);
      await expect(dato(app, 'idioma')).toHaveValue('ca');
    });
  });
}

test('cambiar de idioma conserva el chat, la selección y la papelera, y lo exportado sale en el nuevo', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), { 'result.json': aJson(CONVERSACION), ...ADJUNTOS_CONVERSACION }));
  await app.locator('.tarjeta .a-papelera').first().click();
  await app.locator('.tarjeta > input').first().check();
  await elegir(app, 'de');
  const pestana = (nombre: string) => dato(app, 'categorias').getByRole('button', { name: nombre });
  await expect(pestana('Papierkorb 1')).toBeVisible();
  await expect(app.locator('.tarjeta > input').first()).toBeChecked();
  await pestana('Chat lesen').click();
  await expect(dato(app, 'conversacion')).toContainText('Laia Ejemplo hat die Gruppe „Vecinos sintéticos“ erstellt');
  await expect(dato(app, 'conversacion').locator('.dia').first()).toHaveText('Dienstag, 1. September 2026');
  // Los mensajes ya pintados también cambian.
  await elegir(app, 'fr');
  await expect(dato(app, 'conversacion').locator('.dia').first()).toHaveText('mardi 1 septembre 2026');

  const bajar = async (abrir: string) => {
    await dato(app, abrir).click();
    const descarga = app.waitForEvent('download');
    await app.locator('dialog [type="submit"]').click();
    return readFileSync(await (await descarga).path());
  };
  const documento = (await bajar('exportar')).toString();
  expect(documento).toContain('<html lang="fr-FR">');
  expect(documento).toContain('mardi 1 septembre 2026');
  expect(documento).not.toContain('Exportado');

  const entradas = (await new ZipReader(new Uint8ArrayReader(await bajar('informe'))).getEntries()) as FileEntry[];
  const manifest = JSON.parse(await entradas.find((e) => e.filename.endsWith('manifest.json'))!.getData(new TextWriter()));
  expect(Object.keys(manifest)).toEqual(expect.arrayContaining(['chat', 'mensajes', 'archivos']));
});

/** Lo que se sale de la ventana y los botones con el texto cortado. */
const desbordes = (app: Page) =>
  app.evaluate(() => {
    const mal = document.documentElement.scrollWidth > innerWidth ? ['la página se desplaza a los lados'] : [];
    for (const e of document.querySelectorAll<HTMLElement>('main button, main .boton, dialog button, .cabecera *, .pie *')) {
      if (e.closest('.solo-lectores, .deslizable, .categorias-tira, select') || e.matches('.saltar, select') || !e.offsetParent) continue;
      const { left, right } = e.getBoundingClientRect();
      if (left < -1 || right > innerWidth + 1) mal.push(`fuera: ${e.textContent}`);
      if (e.scrollWidth > e.clientWidth + 1 && e.matches('.boton')) mal.push(`cortado: ${e.textContent}`);
    }
    return mal;
  });

for (const idioma of CODIGOS) {
  test(`en ${idioma} cabe todo en un móvil estrecho`, async ({ app }, info) => {
    await app.setViewportSize({ width: 320, height: 640 });
    await elegir(app, idioma);
    expect(await app.locator('.pie a').allTextContents()).toEqual(['IAyo', 'Eladio Llamas', 'Claude']);
    await expect(app.locator('.pie')).not.toContainText('{');
    // También en una ventana de escritorio estrecha.
    for (const width of [768, 480, 320]) {
      await app.setViewportSize({ width, height: 640 });
      expect.soft(await desbordes(app), `inicio a ${width}`).toEqual([]);
    }
    await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), { 'result.json': aJson(CONVERSACION), ...ADJUNTOS_CONVERSACION }));
    const pestanas = dato(app, 'categorias').locator('.categorias-tira button');
    await expect(pestanas.first()).toBeVisible();
    for (let i = 0; i < (await pestanas.count()); i++) {
      await pestanas.nth(i).click();
      await expect(pestanas.nth(i)).toHaveAttribute('aria-pressed', 'true');
      if (i === 2) await expect(dato(app, 'cifras')).toBeVisible();
      expect.soft(await desbordes(app), (await pestanas.nth(i).textContent())!).toEqual([]);
    }
    for (const dialogo of ['exportar', 'informe']) {
      await dato(app, dialogo).click();
      expect.soft(await desbordes(app), `diálogo de ${dialogo}`).toEqual([]);
      await app.keyboard.press('Escape');
    }
  });
}
