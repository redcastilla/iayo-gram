import { BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js/lib/zip-core.js';
import { expect, type Download, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { closeSync, ftruncateSync, openSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aJson, chat, cuenta, mensaje, type Crudo } from '../sinteticos/generador.ts';
import { archivosDeInforme } from '../sinteticos/informe.ts';
import { png, tgs, wav, zipSimple } from '../sinteticos/medios.ts';
import { ATAQUE, crearCarpeta, crearZip } from './apoyo.ts';
import { dato, test, verFicha } from './base.ts';

const ROJA = png(200, 30, 60);
const AZUL = png(0, 77, 152);

const MENSAJES: Crudo[] = [
  mensaje(1, { photo: 'photos/roja.png' }),
  mensaje(2, { photo: 'photos/azul.png' }),
  // Mismo contenido que la roja, en otro archivo.
  mensaje(3, { photo: 'photos/roja2.png' }),
  mensaje(4, { file: 'stickers/giro.tgs', media_type: 'sticker', sticker_emoji: '👋' }),
  mensaje(5, { file: 'voice_messages/nota.wav', media_type: 'voice_message', duration_seconds: 65 }),
  mensaje(6, { file: 'files/informe.html', file_name: ATAQUE }),
  mensaje(7, { file: 'files/a/datos.txt', file_name: 'datos.txt' }),
  mensaje(8, { file: 'files/b/datos.txt', file_name: 'datos.txt' }),
  mensaje(9, { file: '(File exceeds maximum size. Change data exporting settings to download.)', media_type: 'video_file', file_name: 'viaje.mp4' }),
  mensaje(10, {
    text_entities: [
      { type: 'link', text: 'https://ejemplo.test/pagina' },
      { type: 'text_link', text: 'x', href: 'javascript:alert(1)' },
    ],
  }),
];
const ARCHIVOS: Record<string, string | Buffer> = {
  'photos/roja.png': ROJA,
  'photos/azul.png': AZUL,
  'photos/roja2.png': ROJA,
  'stickers/giro.tgs': tgs(),
  'voice_messages/nota.wav': wav(),
  'files/informe.html': '<script>document.title="colado"</script>',
  'files/a/datos.txt': 'uno',
  'files/b/datos.txt': 'dos',
};
const EXPORTACION = { 'result.json': aJson(chat(MENSAJES)), ...ARCHIVOS };

const tarjetas = (app: Page) => dato(app, 'tarjetas').locator('.tarjeta');
const boton = (app: Page, name: string | RegExp) => app.getByRole('button', { name });
const resultados = (app: Page) => app.getByRole('checkbox', { name: 'Seleccionar resultados' });
const categoria = (app: Page, name: string) => dato(app, 'categorias').getByRole('button', { name });

async function abrirGaleria(app: Page, ruta: string) {
  await dato(app, statSync(ruta).isDirectory() ? 'carpeta' : 'archivo').setInputFiles(ruta);
  await expect(dato(app, 'resumen')).not.toContainText('Buscando', { timeout: 20_000 });
}

/** Huella de cada archivo de una carpeta, con su fecha de modificación. */
function huellas(carpeta: string): string[] {
  return readdirSync(carpeta, { recursive: true, encoding: 'utf8' })
    .filter((f) => statSync(join(carpeta, f)).isFile())
    .map((f) => `${f} ${statSync(join(carpeta, f)).mtimeMs} ${createHash('sha256').update(readFileSync(join(carpeta, f))).digest('hex')}`)
    .sort();
}

async function contenido(descarga: Download): Promise<Record<string, Buffer>> {
  const zip = new Blob([new Uint8Array(readFileSync(await descarga.path()))]);
  const salida: Record<string, Buffer> = {};
  for (const e of await new ZipReader(new BlobReader(zip)).getEntries()) {
    if (!e.directory) salida[e.filename] = Buffer.from(await e.getData(new Uint8ArrayWriter(), { checkSignature: true }));
  }
  return salida;
}

for (const tipo of ['carpeta', 'ZIP'] as const) {
  test(`${tipo}: categorías, copias, selección y descargas idénticas al original`, async ({ app }, info) => {
    const ruta =
      tipo === 'ZIP' ? await crearZip(info.outputPath('chat.zip'), EXPORTACION) : crearCarpeta(info.outputPath('chat'), EXPORTACION);
    await abrirGaleria(app, ruta);
    await expect(dato(app, 'categorias').getByRole('button')).toHaveText([
      'Todo 7', 'Leer chat 10', 'Análisis', 'Fotos 2', 'Notas de voz 1', 'Pegatinas 1', 'Documentos 3', 'Enlaces 1', 'No disponibles 1', 'Papelera 0', 'Ficha',
    ]);
    await expect(tarjetas(app)).toHaveCount(7);
    await expect(tarjetas(app).first()).toContainText('En 2 mensajes');
    // Las fotos se ven de verdad y la pegatina se dibuja.
    await expect.poll(() => tarjetas(app).locator('img').evaluateAll((l) => l.map((i) => (i as HTMLImageElement).naturalWidth))).toEqual([64, 64]);
    await expect(tarjetas(app).locator('svg path').last()).toBeAttached();
    await expect(app).toHaveTitle('IAyo Gram');
    // El audio se reproduce desde su tarjeta, y los documentos enseñan su extensión.
    await expect.poll(() => tarjetas(app).locator('audio').evaluate((a) => (a as HTMLAudioElement).duration)).toBe(1);
    await expect(tarjetas(app).locator('.extension').last()).toHaveText('.txt');

    // La selección se mantiene al cambiar de categoría, buscar y ordenar.
    await dato(app, 'buscar-archivo').fill('azul');
    await resultados(app).check();
    await categoria(app, 'Documentos').click();
    await dato(app, 'buscar-archivo').fill('.TXT');
    await dato(app, 'orden-archivos').selectOption('nombre');
    await expect(tarjetas(app)).toHaveCount(2);
    await resultados(app).check();
    await expect(dato(app, 'seleccion')).toContainText('3 seleccionados');
    await expect(resultados(app)).toBeChecked();
    await dato(app, 'buscar-archivo').fill('');
    expect(await resultados(app).evaluate((c) => (c as HTMLInputElement).indeterminate)).toBe(true);

    let espera = app.waitForEvent('download');
    await boton(app, 'Descargar selección').click();
    let descarga = await espera;
    expect(descarga.suggestedFilename()).toMatch(/^iayo-gram-seleccion-\d{8}-\d{6}\.zip$/);
    expect(await contenido(descarga)).toEqual({
      'Fotos/azul.png': AZUL,
      'Documentos/datos.txt': Buffer.from('uno'),
      'Documentos/datos (2).txt': Buffer.from('dos'),
    });
    await expect(dato(app, 'nota')).toContainText('ZIP guardado.');

    // Una categoría se descarga entera, sin subcarpetas y con nombres válidos.
    espera = app.waitForEvent('download');
    await dato(app, 'descargar-categoria').click();
    descarga = await espera;
    const documentos = await contenido(descarga);
    expect(Object.keys(documentos)).toHaveLength(3);
    expect(Object.keys(documentos).every((n) => !/[<>:"/\\|?*]/.test(n))).toBe(true);
  });
}

test('la papelera solo oculta: restaura todo igual y no toca la exportación', async ({ app }, info) => {
  const carpeta = crearCarpeta(info.outputPath('chat'), EXPORTACION);
  const antes = huellas(carpeta);
  await abrirGaleria(app, carpeta);
  await categoria(app, 'Fotos').click();
  await resultados(app).check();
  await boton(app, 'Enviar roja.png a la papelera').click();
  await expect(tarjetas(app)).toHaveCount(1);
  await expect(dato(app, 'seleccion')).toContainText('1 seleccionado');
  await boton(app, 'Deshacer').click();
  await expect(dato(app, 'seleccion')).toContainText('2 seleccionados');
  await boton(app, 'Enviar roja.png a la papelera').click();

  // Lo que está en la papelera no se descarga.
  const espera = app.waitForEvent('download');
  await dato(app, 'descargar-categoria').click();
  expect(Object.keys(await contenido(await espera))).toEqual(['azul.png']);

  // Se conserva al ir a la ficha, que no cambia, y volver.
  await verFicha(app);
  await expect(dato(app, 'adjuntos')).toHaveText('9');
  await categoria(app, 'Papelera').click();
  await expect(app.locator('.papelera')).toContainText('siguen en tu exportación');
  await expect(dato(app, 'papelera').locator('li')).toHaveCount(1);
  await boton(app, 'Restaurar todo').click();
  await expect(app.getByText('La papelera está vacía.')).toBeVisible();
  await categoria(app, 'Fotos').click();
  await expect(tarjetas(app).first()).toContainText('roja.png');
  await expect(dato(app, 'seleccion')).toContainText('2 seleccionados');
  await dato(app, 'seleccion').getByRole('button', { name: 'A la papelera' }).click();
  await expect(tarjetas(app)).toHaveCount(0);
  expect(huellas(carpeta)).toEqual(antes);
});

test('visor con el teclado, audio y pegatinas; los documentos no se abren', async ({ app }, info) => {
  await abrirGaleria(app, crearCarpeta(info.outputPath('chat'), EXPORTACION));
  const nombre = dato(app, 'visor-nombre');
  await boton(app, 'Ver roja.png').focus();
  await app.keyboard.press('Enter');
  await expect(nombre).toHaveText('roja.png');
  await expect(dato(app, 'visor').locator('.visor-contenido img')).toBeVisible();
  await expect(boton(app, 'Anterior')).toBeDisabled();
  await app.keyboard.press('ArrowRight');
  await expect(nombre).toHaveText('azul.png');
  await app.keyboard.press('ArrowRight');
  await expect(dato(app, 'visor').locator('.lottie svg')).toBeVisible();
  await app.keyboard.press('ArrowRight');
  await expect.poll(() => dato(app, 'visor').locator('audio').evaluate((a) => (a as HTMLAudioElement).duration)).toBe(1);
  await app.keyboard.press('ArrowRight');
  await expect(nombre).toHaveText(ATAQUE);
  await expect(dato(app, 'visor')).toContainText('no se puede ver aquí');
  await app.keyboard.press('End');
  await expect(nombre).toHaveText('datos.txt');
  await expect(boton(app, 'Siguiente')).toBeDisabled();
  // Enviar a la papelera desde el visor pasa al archivo contiguo.
  await dato(app, 'visor').getByRole('button', { name: 'Enviar a la papelera' }).click();
  await expect(dato(app, 'visor')).toContainText('6 de 6');
  const espera = app.waitForEvent('download');
  await dato(app, 'visor').getByRole('button', { name: 'Descargar' }).click();
  expect(readFileSync(await (await espera).path(), 'utf8')).toBe('uno');
  await app.keyboard.press('Escape');
  await expect(dato(app, 'visor')).toHaveCount(0);
  await expect(boton(app, 'Ver roja.png')).toBeFocused();
  await expect(app).toHaveTitle('IAyo Gram');
});

test('papelera con el teclado: el foco no se pierde', async ({ app }, info) => {
  await abrirGaleria(app, crearCarpeta(info.outputPath('chat'), EXPORTACION));
  await boton(app, 'Enviar azul.png a la papelera').focus();
  await app.keyboard.press('Enter');
  await expect(boton(app, 'Enviar giro.tgs a la papelera')).toBeFocused();
  await app.keyboard.press('Enter');
  await categoria(app, 'Papelera').click();
  await boton(app, 'Restaurar azul.png').focus();
  await app.keyboard.press('Enter');
  await expect(boton(app, 'Restaurar giro.tgs')).toBeFocused();
  await app.keyboard.press('Enter');
  await expect(categoria(app, 'Papelera')).toBeFocused();
});

test('enlaces seguros y archivos que faltan con su motivo', async ({ app }, info) => {
  await abrirGaleria(app, crearCarpeta(info.outputPath('chat'), EXPORTACION));
  await categoria(app, 'Enlaces').click();
  const enlaces = dato(app, 'enlaces').getByRole('link');
  await expect(enlaces).toHaveCount(1);
  await expect(enlaces).toHaveAttribute('href', 'https://ejemplo.test/pagina');
  await expect(enlaces).toHaveAttribute('rel', 'noopener noreferrer');
  await categoria(app, 'No disponibles').click();
  await expect(dato(app, 'faltan')).toContainText('viaje.mp4');
  await expect(dato(app, 'faltan')).toContainText('Supera el tamaño máximo elegido al exportar');
});

test('cada chat de una cuenta conserva su selección', async ({ app }, info) => {
  const carpeta = crearCarpeta(info.outputPath('cuenta'), {
    'result.json': aJson(cuenta([chat(MENSAJES, { name: 'Uno' }), chat(MENSAJES.slice(0, 2), { name: 'Dos' })])),
    ...ARCHIVOS,
  });
  await dato(app, 'carpeta').setInputFiles(carpeta);
  const entrar = async (nombre: string) => {
    await dato(app, 'chats').getByRole('button', { name: nombre }).click();
  };
  await entrar('Uno');
  await app.getByRole('checkbox', { name: 'Seleccionar azul.png' }).check();
  await boton(app, 'Todos los chats').click();
  await entrar('Dos');
  await expect(tarjetas(app)).toHaveCount(2);
  await expect(dato(app, 'seleccion')).toHaveCount(0);
  await boton(app, 'Todos los chats').click();
  await entrar('Uno');
  await expect(dato(app, 'seleccion')).toContainText('1 seleccionado');
});

test('galería con 100.000 adjuntos: solo dibuja lo visible', async ({ app }, info) => {
  const total = 100_000;
  const presentes = 60_000;
  const mensajes = Array.from({ length: total }, (_, i) => mensaje(i + 1, { text: '', photo: `photos/${i}.jpg` }));
  function* archivos(): Generator<[string, Buffer]> {
    yield ['result.json', Buffer.from(JSON.stringify(chat(mensajes)))];
    for (let i = 0; i < presentes; i++) yield [`photos/${i}.jpg`, Buffer.from(String(i).padStart(8))];
  }
  const zip = info.outputPath('grande.zip');
  writeFileSync(zip, zipSimple(archivos()));
  await abrirGaleria(app, zip);
  await expect(dato(app, 'resumen')).toContainText('60.000 archivos');
  expect(await tarjetas(app).count()).toBeLessThan(80);
  await app.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(tarjetas(app).last()).toContainText('59999.jpg');
  expect(await tarjetas(app).count()).toBeLessThan(80);
  await dato(app, 'buscar-archivo').fill('4321');
  await expect(tarjetas(app).first()).toContainText('4321.jpg');
  await dato(app, 'buscar-archivo').fill('');
  await resultados(app).check();
  await expect(dato(app, 'seleccion')).toContainText('60.000 seleccionados');
  await categoria(app, 'No disponibles').click();
  await expect(dato(app, 'faltan').locator('li').first()).toHaveAttribute('aria-setsize', '40000');
});

test('un ZIP grande avisa, se escribe en flujo y se puede cancelar', async ({ app }, info) => {
  const carpeta = crearCarpeta(info.outputPath('chat'), {
    'result.json': aJson(chat([mensaje(1, { file: 'files/grande.bin' }), mensaje(2, { photo: 'photos/roja.png' })])),
    'photos/roja.png': ROJA,
    'files/grande.bin': '',
  });
  const grande = openSync(join(carpeta, 'files/grande.bin'), 'r+');
  ftruncateSync(grande, 510_000_000);
  closeSync(grande);
  // El diálogo del sistema no se puede manejar aquí: se sustituye por un destino en memoria.
  await app.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w['showSaveFilePicker'] = async (opciones: { suggestedName: string }) => {
      const estado = { nombre: opciones.suggestedName, opciones, bytes: 0, fin: '' };
      w['guardado'] = estado;
      return {
        createWritable: async () =>
          new WritableStream<Uint8Array>({
            write: (trozo) => void (estado.bytes += trozo.byteLength),
            close: () => void (estado.fin = 'guardado'),
            abort: () => void (estado.fin = 'descartado'),
          }),
      };
    };
  });
  const guardado = () =>
    app.evaluate(() => (window as unknown as { guardado?: { nombre: string; bytes: number; fin: string; opciones: object } }).guardado);
  await abrirGaleria(app, carpeta);
  await dato(app, 'descargar-categoria').click();
  await expect(dato(app, 'zip-grande')).toContainText('510 MB');
  await expect(dato(app, 'zip-grande')).toContainText('no elijas un archivo que ya exista');
  expect(await guardado()).toBeUndefined();
  await boton(app, 'Elegir dónde guardar').click();
  await expect(dato(app, 'nota')).toContainText('ZIP guardado.', { timeout: 30_000 });
  const resultado = (await guardado())!;
  expect(resultado.fin).toBe('guardado');
  expect(resultado.bytes).toBeGreaterThan(510_000_000);
  expect(resultado.nombre).toMatch(/^iayo-gram-todo-\d{8}-\d{6}\.gram\.zip$/);
  expect(resultado.opciones).toMatchObject({ excludeAcceptAllOption: true, types: [{ accept: { 'application/zip': ['.gram.zip'] } }] });

  await dato(app, 'descargar-categoria').click();
  await boton(app, 'Elegir dónde guardar').click();
  await dato(app, 'descargando').getByRole('button', { name: 'Cancelar' }).click();
  await expect(dato(app, 'nota')).toContainText('Descarga cancelada');
  expect((await guardado())!.fin).toBe('descartado');
});

test('en móvil, la galería y el visor caben en la pantalla', async ({ app }, info) => {
  await app.setViewportSize({ width: 360, height: 740 });
  await abrirGaleria(app, crearCarpeta(info.outputPath('chat'), EXPORTACION));
  await resultados(app).check();
  const sobra = () => app.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await sobra()).toBeLessThanOrEqual(0);
  await boton(app, 'Ver roja.png').click();
  const visor = dato(app, 'visor');
  await expect(visor.locator('img')).toBeVisible();
  expect(await visor.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  for (const nombre of ['Anterior', 'Siguiente', 'Cerrar', 'Descargar']) await expect(visor.getByRole('button', { name: nombre, exact: true })).toBeInViewport();
});

test('exportar e informe están en todas las pestañas, sin duplicados y siempre en el mismo sitio', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), archivosDeInforme()));
  const pestanas = dato(app, 'categorias').locator('.categorias-tira button');
  await expect(pestanas.first()).toBeVisible();
  const cuantas = await pestanas.count();
  expect(cuantas).toBeGreaterThan(7);
  for (const [width, height] of [[1440, 900], [1000, 700], [768, 1024], [500, 740], [360, 740], [320, 568]] as const) {
    await app.setViewportSize({ width, height });
    const sitios = new Set<string>();
    for (let i = 0; i < cuantas; i++) {
      await pestanas.nth(i).click();
      await expect(pestanas.nth(i)).toHaveAttribute('aria-pressed', 'true');
      const donde = `${width} px, ${await pestanas.nth(i).textContent()}`;
      await expect(app.getByRole('button', { name: 'Exportar chat' }), donde).toHaveCount(1);
      await expect(app.getByRole('button', { name: 'Informe técnico' }), donde).toHaveCount(1);
      expect(await app.locator('.del-chat .principal').count(), donde).toBe(1);
      sitios.add(
        await app.evaluate(() =>
          ['exportar', 'informe']
            .map((p) => {
              const boton = document.querySelector<HTMLElement>(`[data-prueba="${p}"]`)!;
              const { x, y, width, height } = boton.getBoundingClientRect();
              const cabe = x >= 0 && x + width <= innerWidth && boton.scrollWidth <= boton.clientWidth && height < 50;
              return `${x},${y + scrollY},${width},${height}${cabe ? '' : ' se sale'}`;
            })
            .join(' | '),
        ),
      );
      expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth), donde).toBeLessThanOrEqual(0);
    }
    expect([...sitios], `${width} px`).toHaveLength(1);
    expect([...sitios][0]).not.toContain('se sale');
  }
  // Desde una pestaña cualquiera se abren los dos diálogos.
  await pestanas.last().click();
  await dato(app, 'exportar').click();
  await expect(dato(app, 'exportar-chat')).toBeVisible();
  await app.keyboard.press('Escape');
  await expect(dato(app, 'exportar')).toBeFocused();
  await dato(app, 'informe').click();
  await expect(dato(app, 'crear-informe')).toBeVisible();
});
