import { expect, type Page } from '@playwright/test';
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
