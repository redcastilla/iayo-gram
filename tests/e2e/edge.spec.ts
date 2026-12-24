import { expect, test as base, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { aJson, chatGrande } from '../sinteticos/generador.ts';
import { chatEnHtml } from '../sinteticos/html.ts';
import { APP, ATAQUE, CHAT, CHAT_HTML, CUENTA, CUENTA_GRANDE, CUENTA_HTML, crearCarpeta, crearZip } from './apoyo.ts';
import { dato, test, verFicha } from './base.ts';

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
  await verFicha(page);
  await expect(dato(page, 'mensajes')).toHaveText('5');
  await expect(dato(page, 'participantes')).toHaveText('4');
  await expect(dato(page, 'adjuntos')).toHaveText('4');
  await expect(dato(page, 'tabla-adjuntos').locator('tbody tr')).toHaveText(['Documentos21', 'Fotos11', 'Vídeos10']);
  await expect(dato(page, 'motivos')).toContainText('Superan el tamaño máximo');
  await expect(dato(page, 'avisos').last()).toContainText('apunta fuera de la carpeta');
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
  await dato(app, 'buscar-chat').focus();
  await app.keyboard.type('sintetic');
  await expect(dato(app, 'resultado')).toHaveText('1 chat encontrado');
  // Orden, cuatro filtros de tipo y el chat encontrado.
  for (let i = 0; i < 6; i++) await app.keyboard.press('Tab');
  await app.keyboard.press('Enter');
  await expect(dato(app, 'titulo')).toHaveText('Vecinos sintéticos');
  await expect(dato(app, 'titulo')).toBeFocused();
  await expect(dato(app, 'mensajes')).toHaveText('3');
  await app.getByRole('button', { name: 'Todos los chats' }).click();
  // La búsqueda se conserva al volver.
  await expect(dato(app, 'chats').locator('.chat-nombre')).toHaveText(['Vecinos sintéticos']);
});

test('explica los errores y permite seguir', async ({ app }, info) => {
  const malo = info.outputPath('result.json');
  writeFileSync(malo, 'esto no es JSON');
  await dato(app, 'archivo').setInputFiles(malo);
  await expect(dato(app, 'error')).toHaveText('El archivo JSON no es válido.');
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('html'), { 'messages.html': '<html></html>' }));
  await expect(dato(app, 'error')).toContainText('no es una exportación de Telegram Desktop');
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

async function comprobarFichaHtml(page: Page) {
  await comprobarFicha(page);
  await expect(dato(page, 'avisos').first()).toContainText('La exportación está en HTML');
}

test('HTML: abre una carpeta', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('Mi exportación'), CHAT_HTML));
  await comprobarFichaHtml(app);
});

test('HTML: abre un ZIP', async ({ app }, info) => {
  await dato(app, 'archivo').setInputFiles(await crearZip(info.outputPath('chat.zip'), CHAT_HTML));
  await comprobarFichaHtml(app);
});

test('HTML: abre una cuenta completa', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('cuenta'), CUENTA_HTML));
  await expect(dato(app, 'chats').locator('.chat-nombre')).toHaveText(['Mensajes guardados', 'Vecinos sintéticos', 'Canal antiguo']);
  await expect(dato(app, 'chats')).toContainText('Canal · Abandonado');
  await dato(app, 'chats').getByRole('button', { name: 'Vecinos' }).click();
  await expect(dato(app, 'mensajes')).toHaveText('3');
});

test('selector con 600 chats: busca, filtra y ordena', async ({ app }, info) => {
  await dato(app, 'archivo').setInputFiles(await crearZip(info.outputPath('cuenta.zip'), CUENTA_GRANDE));
  const nombres = dato(app, 'chats').locator('.chat-nombre');
  await expect(nombres).toHaveCount(600, { timeout: 15_000 });
  await dato(app, 'grupos').getByRole('button', { name: 'Personales' }).click();
  await expect(dato(app, 'resultado')).toHaveText('120 chats encontrados');
  await dato(app, 'buscar-chat').fill('REUNION 1');
  await dato(app, 'orden').selectOption('nombre');
  await expect(nombres.first()).toHaveText('Reunión 1');
  await dato(app, 'buscar-chat').fill('no existe');
  await app.getByRole('button', { name: 'Ver todos los chats' }).click();
  await expect(nombres).toHaveCount(600);
  await dato(app, 'orden').selectOption('mensajes');
  await expect(dato(app, 'chats').locator('.chat-cantidad').first()).toHaveText('7 mensajes');
});

test('HTML: abre 30.000 mensajes en 30 páginas sueltas', async ({ app }, info) => {
  const carpeta = crearCarpeta(info.outputPath('grande'), chatEnHtml(chatGrande(30_000)));
  await dato(app, 'archivo').setInputFiles(Array.from({ length: 30 }, (_, i) => `${carpeta}/messages${i ? i + 1 : ''}.html`));
  await expect(dato(app, 'mensajes')).toHaveText('30.000', { timeout: 30_000 });
  await expect(dato(app, 'participantes')).toHaveText('4');
});

test('la ficha no repite la fecha y separa la información de las advertencias', async ({ app }, info) => {
  // Los cinco mensajes son del mismo día, y la carpeta trae los dos formatos.
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('doble'), { ...CHAT_HTML, ...CHAT }));
  await expect(dato(app, 'hay-avisos')).toContainText('Hay 2 avisos');
  await app.getByRole('button', { name: 'Ver en la ficha' }).click();
  await expect(app.locator('.fechas')).toHaveText('1 sept 2026');
  const informacion = app.locator('.informacion');
  await expect(informacion).toHaveText(['La exportación trae JSON y HTML. Se usa el JSON, que es más completo.']);
  await expect(app.locator('.advertencia')).toHaveCount(1);
  const fondo = (l: typeof informacion) => l.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await fondo(informacion)).not.toBe(await fondo(app.locator('.advertencia')));
});

test('la pantalla de inicio explica que los chats no se recuerdan', async ({ app }, info) => {
  await expect(dato(app, 'no-recuerda')).toHaveText('La aplicación no recuerda tus chats: ábrelos cada vez desde su carpeta.');
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), CHAT));
  // Se entra directamente en los archivos.
  await expect(dato(app, 'tarjetas').locator('.tarjeta')).toHaveCount(2);
  await app.reload();
  await expect(dato(app, 'zona')).toBeVisible();
});
