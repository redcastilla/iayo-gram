import { expect, test as base, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { aJson, chatGrande } from '../sinteticos/generador.ts';
import { APP, ATAQUE, CHAT, CUENTA, crearCarpeta, crearZip } from './apoyo.ts';

/** Todos los tests fallan si hay una petición de red, un error o un bloqueo de la CSP. */
const test = base.extend<{ app: Page }>({
  app: async ({ page, context }, usar) => {
    const problemas: string[] = [];
    context.on('request', (r) => {
      if (!/^(file|blob|data):/.test(r.url())) problemas.push(`red: ${r.url()}`);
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

const dato = (page: Page, nombre: string) => page.locator(`[data-prueba="${nombre}"]`);

async function soltar(page: Page, ruta: string) {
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

async function comprobarFicha(page: Page) {
  await expect(dato(page, 'titulo')).toHaveText(ATAQUE);
  await expect(dato(page, 'mensajes')).toHaveText('5');
  await expect(dato(page, 'participantes')).toHaveText('4');
  await expect(dato(page, 'adjuntos')).toHaveText('4');
  await expect(dato(page, 'tabla-adjuntos').locator('tbody tr')).toHaveText(['Documentos21', 'Fotos11', 'Vídeos10']);
  await expect(dato(page, 'motivos')).toContainText('Superan el tamaño máximo');
  await expect(dato(page, 'avisos')).toContainText('apunta fuera de la carpeta');
  // El contenido del chat se pinta como texto, nunca como HTML.
  await expect(page).toHaveTitle('IAyo Gram');
  expect(await page.locator('main img, main script').count()).toBe(0);
}

test('abre una carpeta', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('Mi exportación'), CHAT));
  await comprobarFicha(app);
});

test('abre un ZIP', async ({ app }, info) => {
  await dato(app, 'archivo').setInputFiles(await crearZip(info.outputPath('chat.zip'), CHAT));
  await comprobarFicha(app);
});

test('abre un ZIP arrastrado', async ({ app }, info) => {
  await soltar(app, await crearZip(info.outputPath('chat.zip'), CHAT));
  await comprobarFicha(app);
});

test('abre una carpeta arrastrada', async ({ app }, info) => {
  await soltar(app, crearCarpeta(info.outputPath('Mi exportación'), CHAT));
  await comprobarFicha(app);
});

test('si el navegador no lee la carpeta arrastrada, propone el botón', async ({ app }, info) => {
  // Navegador sin la API moderna: con file:// la clásica falla.
  await app.evaluate(() => Reflect.deleteProperty(DataTransferItem.prototype, 'getAsFileSystemHandle'));
  await soltar(app, crearCarpeta(info.outputPath('carpeta'), CHAT));
  await expect(dato(app, 'error')).toContainText('Seleccionar carpeta');
  await expect(dato(app, 'zona')).toBeVisible();
});

test('abre una cuenta completa y se maneja con el teclado', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('cuenta'), CUENTA));
  await expect(dato(app, 'chats').locator('.chat-nombre')).toHaveText([
    'Mensajes guardados',
    'Vecinos sintéticos',
    'Canal antiguo',
  ]);
  await expect(dato(app, 'chats')).toContainText('Canal público · Abandonado');
  await expect(dato(app, 'titulo')).toBeFocused();
  for (let i = 0; i < 3; i++) await app.keyboard.press('Tab');
  await app.keyboard.press('Enter');
  await expect(dato(app, 'titulo')).toHaveText('Vecinos sintéticos');
  await expect(dato(app, 'titulo')).toBeFocused();
  await expect(dato(app, 'mensajes')).toHaveText('3');
  await app.getByRole('button', { name: 'Todos los chats' }).click();
  await expect(dato(app, 'chats')).toBeVisible();
});

test('explica los errores y permite seguir', async ({ app }, info) => {
  const malo = info.outputPath('result.json');
  writeFileSync(malo, 'esto no es JSON');
  await dato(app, 'archivo').setInputFiles(malo);
  await expect(dato(app, 'error')).toHaveText('El archivo JSON no es válido.');
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('html'), { 'messages.html': '<html></html>' }));
  await expect(dato(app, 'error')).toContainText('formato HTML');
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('bien'), CHAT));
  await comprobarFicha(app);
  await expect(dato(app, 'error')).toHaveCount(0);
});

test('abre 100.000 mensajes y se puede cancelar', async ({ app }, info) => {
  const grande = info.outputPath('result.json');
  writeFileSync(grande, aJson(chatGrande(100_000)));
  await dato(app, 'archivo').setInputFiles(grande);
  await app.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dato(app, 'error')).toHaveText('Carga cancelada.');
  await dato(app, 'archivo').setInputFiles(grande);
  await expect(dato(app, 'mensajes')).toHaveText('100.000', { timeout: 20_000 });
  await expect(dato(app, 'adjuntos')).toHaveText('5.000');
});

test('en móvil no hay desplazamiento horizontal', async ({ app }, info) => {
  await app.setViewportSize({ width: 360, height: 740 });
  const sobra = () => app.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await sobra()).toBeLessThanOrEqual(0);
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), CHAT));
  await comprobarFicha(app);
  expect(await sobra()).toBeLessThanOrEqual(0);
});

base('la CSP bloquea la red y los scripts ajenos', async ({ page }) => {
  await page.goto(APP);
  const resultado = await page.evaluate(async () => {
    const script = document.createElement('script');
    script.textContent = 'window.colado = true';
    document.head.append(script);
    const red = await fetch('https://ejemplo.invalid/').then(() => 'pasa', () => 'bloqueada');
    return { colado: 'colado' in window, red };
  });
  expect(resultado).toEqual({ colado: false, red: 'bloqueada' });
});
