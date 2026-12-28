import { BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js/lib/zip-core.js';
import { expect, type Download, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { ADJUNTOS_CONVERSACION, CONVERSACION } from '../sinteticos/conversacion.ts';
import { INICIO, aJson, chat, cuenta, fechaLocal, mensaje, type Crudo } from '../sinteticos/generador.ts';
import { chatEnHtml } from '../sinteticos/html.ts';
import { png } from '../sinteticos/medios.ts';
import { ATAQUE, CHAT, crearCarpeta } from './apoyo.ts';
import { dato, test } from './base.ts';

const abrir = async (app: Page, base: string, archivos: Record<string, string | Buffer> = { 'result.json': aJson(CONVERSACION), ...ADJUNTOS_CONVERSACION }) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(base, archivos));
  await dato(app, 'categorias').getByRole('button', { name: 'Leer chat' }).click();
};
const dialogo = (app: Page) => dato(app, 'exportar-chat');
const formatos = async (app: Page, elegidos: string[]) => {
  for (const f of ['HTML', 'PDF', 'TXT', 'CSV']) await app.getByRole('checkbox', { name: f, exact: true }).setChecked(elegidos.includes(f));
};
const exportar = async (app: Page): Promise<Download> => {
  const [descarga] = await Promise.all([app.waitForEvent('download'), app.getByRole('button', { name: 'Exportar', exact: true }).click()]);
  return descarga;
};
const bytesDe = async (d: Download) => readFileSync(await d.path());

async function leerZip(d: Download) {
  const salida = new Map<string, Uint8Array>();
  for (const e of await new ZipReader(new BlobReader(new Blob([new Uint8Array(await bytesDe(d))]))).getEntries()) {
    if (!e.directory) salida.set(e.filename, await e.getData(new Uint8ArrayWriter(), { checkSignature: true }));
  }
  return salida;
}
async function textoDePdf(bytes: Uint8Array) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  let texto = '';
  let imagenes = 0;
  for (let i = 1; i <= pdf.numPages; i++) {
    const pagina = await pdf.getPage(i);
    texto += (await pagina.getTextContent()).items.map((x) => ('str' in x ? x.str + (x.hasEOL ? ' ' : '') : '')).join('');
  }
  imagenes = Buffer.from(bytes).toString('latin1').split('/DCTDecode').length - 1;
  await pdf.loadingTask.destroy();
  return { texto, imagenes };
}

test('el intervalo de fechas dice cuántos mensajes incluye y exporta solo esos', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  await dato(app, 'exportar').click();
  await expect(dato(app, 'cantidad-todo')).toHaveText('1.001 mensajes');
  await expect(app.getByRole('radio', { name: 'Resultados de la búsqueda' })).toBeDisabled();
  await expect(app.getByRole('radio', { name: 'Marcadores' })).toBeDisabled();
  await app.getByRole('radio', { name: 'Un intervalo de fechas' }).check();
  // De entrada, el chat entero.
  await expect(app.getByLabel('Desde')).toHaveValue('2026-09-01');
  await expect(app.getByLabel('Hasta')).toHaveValue('2026-10-02');
  await expect(dato(app, 'cantidad-fechas')).toHaveText('1.001 mensajes');
  await app.getByLabel('Hasta').fill('2026-09-01');
  await expect(dato(app, 'cantidad-fechas')).toHaveText('16 mensajes');
  await app.getByLabel('Desde').fill('2026-09-02');
  await expect(dato(app, 'cantidad-fechas')).toHaveText('La fecha «Desde» es posterior a «Hasta».');
  await expect(app.getByRole('button', { name: 'Exportar', exact: true })).toBeDisabled();
  await app.getByLabel('Hasta').fill('2026-09-02');
  await expect(dato(app, 'cantidad-fechas')).toHaveText('0 mensajes');
  await expect(app.getByRole('button', { name: 'Exportar', exact: true })).toBeDisabled();
  await app.getByLabel('Desde').fill('2026-09-01');
  await formatos(app, ['CSV']);
  const descarga = await exportar(app);
  expect(descarga.suggestedFilename()).toMatch(/^iayo-gram-vecinos-sintéticos-\d{8}-\d{6}\.csv$/);
  const bytes = await bytesDe(descarga);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(bytes.toString('utf8').match(/^\d+;2026-09-01;/gm)).toHaveLength(16);
  await expect(dato(app, 'nota')).toHaveText(/Exportación guardada/);
});

test('resultados de la búsqueda y marcadores', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  await app.locator('[data-posicion="1"] .estrella').click();
  await app.locator('[data-posicion="3"] .estrella').click();
  await dato(app, 'buscar-mensaje').fill('corriente 50');
  await expect(dato(app, 'hallados')).toHaveText('20 mensajes encontrados');
  await dato(app, 'exportar').click();
  await expect(dato(app, 'cantidad-resultados')).toHaveText('20 mensajes');
  await expect(dato(app, 'cantidad-marcadores')).toHaveText('2 mensajes');
  await formatos(app, ['TXT']);
  await app.getByRole('radio', { name: 'Resultados de la búsqueda' }).check();
  const resultados = (await bytesDe(await exportar(app))).toString('utf8');
  expect(resultados).toContain('Resultados de «corriente 50» · 20 mensajes');
  expect(resultados.match(/Mensaje corriente/g)).toHaveLength(20);
  await dato(app, 'exportar').click();
  await formatos(app, ['TXT']);
  await app.getByRole('radio', { name: 'Marcadores' }).check();
  const marcados = (await bytesDe(await exportar(app))).toString('utf8');
  expect(marcados).toContain('Marcadores · 2 mensajes');
  expect(marcados).toContain('Reunión el jueves');
});

test('los cuatro formatos en un ZIP, con fotos y sin las de la papelera', async ({ app }, info) => {
  const datos = chat(
    [
      mensaje(1, { text: 'Ñandú, 25 € 👩‍👩‍👧 Привет', photo: 'photos/roja.png' }),
      mensaje(2, { photo: 'photos/verde.png' }),
      mensaje(3, { photo: 'photos/rota.jpg' }),
    ],
    { name: 'Con fotos' },
  );
  await abrir(app, info.outputPath('chat'), { 'result.json': aJson(datos), 'photos/roja.png': png(165, 0, 68), 'photos/verde.png': png(0, 99, 0), 'photos/rota.jpg': 'no es una foto' });
  await dato(app, 'categorias').getByRole('button', { name: 'Fotos' }).click();
  await app.getByRole('button', { name: 'Enviar verde.png a la papelera' }).click();
  await dato(app, 'categorias').getByRole('button', { name: 'Leer chat' }).click();
  await dato(app, 'exportar').click();
  await formatos(app, ['HTML', 'PDF', 'TXT', 'CSV']);
  const descarga = await exportar(app);
  expect(descarga.suggestedFilename()).toMatch(/\.zip$/);
  await expect(dato(app, 'nota')).toContainText('no se ha podido incluir 1 foto');
  const zip = await leerZip(descarga);
  expect([...zip.keys()].sort()).toEqual(['Con fotos.csv', 'Con fotos.html', 'Con fotos.pdf', 'Con fotos.txt']);
  const html = Buffer.from(zip.get('Con fotos.html')!).toString('utf8');
  expect(html.match(/<img /g)).toHaveLength(1);
  expect(html).toContain('no se incluye: está en la papelera');
  expect(html).toContain('no se ha podido leer la foto');
  const { texto, imagenes } = await textoDePdf(zip.get('Con fotos.pdf')!);
  expect(texto).toContain('Ñandú, 25 € 👩‍👩‍👧 Привет');
  expect(imagenes).toBe(1);
});

test('el HTML exportado se abre solo: sin errores, sin red y sin ejecutar nada del chat', async ({ app, context }, info) => {
  await abrir(app, info.outputPath('chat'), { ...CHAT, 'photos/a.jpg': png(0, 77, 152) as unknown as string });
  await dato(app, 'exportar').click();
  const destino = info.outputPath('exportado.html');
  await (await exportar(app)).saveAs(destino);
  const pagina = await context.newPage();
  const problemas: string[] = [];
  pagina.on('console', (m) => problemas.push(m.text()));
  pagina.on('pageerror', (e) => problemas.push(e.message));
  await pagina.goto(pathToFileURL(destino).href);
  await expect(pagina.locator('article')).toHaveCount(5);
  await expect(pagina.locator('h1')).toHaveText(ATAQUE);
  await expect(pagina).toHaveTitle(ATAQUE);
  // La foto se ve y el estilo se aplica: la política los permite.
  await expect.poll(() => pagina.locator('img').evaluateAll((i) => (i as HTMLImageElement[]).map((x) => x.naturalWidth > 0))).toEqual([true]);
  expect(await pagina.locator('article').first().evaluate((a) => getComputedStyle(a).backgroundColor)).toBe('rgb(255, 255, 255)');
  await pagina.setViewportSize({ width: 360, height: 740 });
  expect(await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(problemas.filter((p) => !p.includes('Images loaded lazily'))).toEqual([]);
});

test('desde la lista de importaciones, todos los chats sin entrar', async ({ app }, info) => {
  const grupo = (name: string, n: number) => chat(Array.from({ length: n }, (_, i) => mensaje(i + 1)), { name });
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('cuenta'), { 'result.json': aJson(cuenta([grupo('Playa', 3), grupo('Playa', 2)], [grupo('Monte', 1)])) }));
  await expect(dato(app, 'titulo')).toHaveText('Chats');
  await dato(app, 'importaciones').getByRole('button', { name: /^Opciones de/ }).click();
  await dato(app, 'opciones').getByRole('button', { name: 'Exportar conversaciones' }).click();
  await formatos(app, ['TXT']);
  await expect(dato(app, 'con-fotos')).toBeDisabled();
  const zip = await leerZip(await exportar(app));
  expect([...zip.keys()]).toEqual(['Playa/Playa.txt', 'Playa (2)/Playa.txt', 'Monte/Monte.txt']);
  await expect(dato(app, 'nota-general')).toContainText('Exportación guardada.');
  await expect(dato(app, 'titulo')).toHaveText('Chats');
});

test('también con una exportación en HTML', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'), chatEnHtml(chat([mensaje(1, { text: 'Uno' }), mensaje(2, { text: 'Dos' })], { name: 'En HTML' })));
  await dato(app, 'exportar').click();
  await formatos(app, ['TXT']);
  const txt = (await bytesDe(await exportar(app))).toString('utf8');
  expect(txt).toContain('Uno');
  expect(txt).toContain('Dos');
});

test('un chat de 100.000 mensajes, en todos los formatos y sin bloquear la página', async ({ app }, info) => {
  // Tarda un minuto; con el equipo cargado, hasta el doble.
  test.setTimeout(240_000);
  const relleno = 'Mensaje con acentos, eñes y algún emoji 👍 para que ocupe como uno de verdad. ';
  const mensajes = Array.from({ length: 100_000 }, (_, i): Crudo => {
    const unix = INICIO + i * 300;
    return mensaje(i + 1, { date: fechaLocal(unix), date_unixtime: String(unix), text: `${i + 1}. ${relleno.repeat((i % 3) + 1)}`, ...(i % 10 === 9 ? { reply_to_message_id: i - 300 > 0 ? i - 300 : 1 } : {}) });
  });
  await abrir(app, info.outputPath('chat'), { 'result.json': JSON.stringify(chat(mensajes, { name: 'Enorme' })) });
  await dato(app, 'exportar').click();
  await formatos(app, ['HTML', 'PDF', 'TXT', 'CSV']);
  await app.evaluate(() => {
    const w = window as unknown as { pausa: number };
    w.pausa = 0;
    let antes = performance.now();
    setInterval(() => {
      const ahora = performance.now();
      w.pausa = Math.max(w.pausa, ahora - antes);
      antes = ahora;
    }, 20);
  });
  const descarga = app.waitForEvent('download', { timeout: 200_000 });
  await app.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(dato(app, 'descargando')).toBeVisible();
  const zip = await leerZip(await descarga);
  expect(await app.evaluate(() => (window as unknown as { pausa: number }).pausa)).toBeLessThan(1000);
  expect(zip.size).toBe(20 + 20 + 2);
  const csv = new TextDecoder().decode(zip.get('Enorme.csv')!);
  expect(csv.match(/^\d+;\d{4}-/gm)).toHaveLength(100_000);
  expect(new TextDecoder().decode(zip.get('Enorme - parte 20.html')!)).toContain('id="m100000"');
  expect((await textoDePdf(zip.get('Enorme - parte 20.pdf')!)).texto).toContain('100000. Mensaje con acentos, eñes y algún emoji 👍');
});

test('se puede cancelar, y no se descarga nada', async ({ app }, info) => {
  const largo = chat(Array.from({ length: 60_000 }, (_, i) => mensaje(i + 1, { text: 'x '.repeat(150) })), { name: 'Largo' });
  await abrir(app, info.outputPath('chat'), { 'result.json': JSON.stringify(largo) });
  await dato(app, 'exportar').click();
  await formatos(app, ['PDF']);
  let descargas = 0;
  app.on('download', () => descargas++);
  await app.getByRole('button', { name: 'Exportar', exact: true }).click();
  await dato(app, 'descargando').getByRole('button', { name: 'Cancelar' }).click();
  await expect(dato(app, 'nota')).toContainText('Exportación cancelada');
  expect(descargas).toBe(0);
});

for (const [width, height] of [[320, 640], [360, 740], [740, 360]] as const) {
  test(`el diálogo se puede usar entero a ${width}×${height}`, async ({ app }, info) => {
    await app.setViewportSize({ width, height });
    await abrir(app, info.outputPath('chat'));
    await dato(app, 'exportar').click();
    await app.getByRole('radio', { name: 'Un intervalo de fechas' }).check();
    expect(await dialogo(app).evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
    const caja = (await dialogo(app).boundingBox())!;
    expect(caja.y).toBeGreaterThanOrEqual(0);
    expect(caja.y + caja.height).toBeLessThanOrEqual(height);
    for (const campo of [app.getByLabel('Desde'), app.getByLabel('Hasta'), app.getByRole('button', { name: 'Exportar', exact: true })]) {
      await campo.scrollIntoViewIfNeeded();
      await expect(campo).toBeInViewport({ ratio: 1 });
    }
  });
}
