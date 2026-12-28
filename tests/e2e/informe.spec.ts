import { BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js/lib/zip-core.js';
import { expect, type Download, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { INICIO, chat, fechaLocal, mensaje, type Crudo } from '../sinteticos/generador.ts';
import { CHAT_INFORME, ADJUNTOS_INFORME, archivosDeInforme } from '../sinteticos/informe.ts';
import { chatEnHtml } from '../sinteticos/html.ts';
import { crearCarpeta, crearZip } from './apoyo.ts';
import { dato, test, verFicha } from './base.ts';

const huellaDe = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const dialogo = (app: Page) => dato(app, 'crear-informe');
const crear = async (app: Page, timeout = 15_000): Promise<Download> => {
  const [descarga] = await Promise.all([app.waitForEvent('download', { timeout }), dialogo(app).getByRole('button', { name: 'Crear informe' }).click()]);
  return descarga;
};
async function leer(descarga: Download) {
  const zip = new Map<string, Uint8Array>();
  for (const e of await new ZipReader(new BlobReader(new Blob([new Uint8Array(readFileSync(await descarga.path()))]))).getEntries()) {
    if (!e.directory) zip.set(e.filename, await e.getData(new Uint8ArrayWriter(), { checkSignature: true }));
  }
  const crudo = Buffer.from(zip.get('manifest.json')!).toString('utf8');
  return { zip, crudo, manifest: JSON.parse(crudo) };
}
async function textoDePdf(bytes: Uint8Array) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  let texto = '';
  for (let i = 1; i <= pdf.numPages; i++) texto += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str + (x.hasEOL ? ' ' : '') : '')).join('');
  await pdf.loadingTask.destroy();
  return texto;
}

test('desde la ficha, un ZIP con el PDF y el manifest, y la huella para anotar', async ({ app }, info) => {
  const archivos = archivosDeInforme();
  const origen = await crearZip(info.outputPath('exportación.zip'), archivos);
  await dato(app, 'archivo').setInputFiles(origen);
  await verFicha(app);
  await dato(app, 'informe').click();
  await expect(dialogo(app)).toContainText('Informe técnico de «Piso de ejemplo»');
  await expect(dialogo(app)).toContainText('puede hacer falta un peritaje informático');
  await expect(app.getByRole('checkbox', { name: 'Incluir el texto de los mensajes' })).toBeChecked();
  // Se cierra con el teclado y el foco vuelve al botón.
  await app.keyboard.press('Escape');
  await expect(dialogo(app)).toHaveCount(0);
  await expect(dato(app, 'informe')).toBeFocused();
  await app.keyboard.press('Enter');

  const descarga = await crear(app);
  expect(descarga.suggestedFilename()).toMatch(/^iayo-gram-informe-técnico-piso-de-ejemplo-\d{8}-\d{6}\.zip$/);
  const { zip, manifest } = await leer(descarga);
  expect([...zip.keys()]).toEqual(['Piso de ejemplo - informe técnico.pdf', 'manifest.json']);
  await expect(dato(app, 'huella')).toHaveText(huellaDe(zip.get('manifest.json')!));
  expect(manifest.pdf[0].sha256).toBe(huellaDe(zip.get(manifest.pdf[0].nombre)!));
  expect(manifest.origen).toMatchObject({ tipo: 'zip', nombre: 'exportación.zip', sha256: huellaDe(readFileSync(origen)) });
  expect(manifest.archivos).toHaveLength(Object.keys(archivos).length);
  for (const a of manifest.archivos) expect(a.sha256, a.ruta).toBe(huellaDe(archivos[a.ruta.replace('ChatExport/', '')]!));
  const texto = await textoDePdf(zip.get(manifest.pdf[0].nombre)!);
  for (const escrito of ['Zona horaria de los mensajes', 'Tamaño (bytes)', 'girasol', 'Инна Выдуманная', 'peritaje informático']) expect(texto).toContain(escrito);

  // Sin tocar el portapapeles de verdad de quien pasa los tests.
  await app.evaluate(() => (navigator.clipboard.writeText = async (x) => void Object.assign(window, { copiado: x })));
  await app.getByRole('button', { name: 'Copiar huella' }).click();
  await expect(dato(app, 'copia')).toHaveText('Huella copiada.');
  expect(await app.evaluate(() => (window as unknown as { copiado: string }).copiado)).toBe(huellaDe(zip.get('manifest.json')!));
  await dato(app, 'informe-listo').getByRole('button', { name: 'Cerrar' }).click();
  await expect(dato(app, 'informe-listo')).toHaveCount(0);
});

test('si no se puede copiar la huella, queda seleccionada', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), archivosDeInforme()));
  await verFicha(app);
  await dato(app, 'informe').click();
  await crear(app);
  await app.evaluate(() => (navigator.clipboard.writeText = () => Promise.reject(new Error())));
  await app.getByRole('button', { name: 'Copiar huella' }).click();
  await expect(dato(app, 'copia')).toContainText('cópiala con el teclado');
  expect(await app.evaluate(() => getSelection()!.toString().trim())).toBe(await dato(app, 'huella').textContent());
});

test('sin el texto y con archivos en la papelera: el chat entero, pero nada de lo escrito', async ({ app }, info) => {
  await app.setViewportSize({ width: 360, height: 640 });
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), archivosDeInforme()));
  await app.locator('.tarjeta .a-papelera').first().click();
  await dato(app, 'categorias').getByRole('button', { name: 'Leer chat' }).click();
  await expect(dato(app, 'exportar')).toBeVisible();
  expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await dato(app, 'informe').click();
  await app.getByRole('checkbox', { name: 'Incluir el texto de los mensajes' }).uncheck();
  expect(await dialogo(app).evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  const { zip, crudo, manifest } = await leer(await crear(app));
  expect(await dato(app, 'informe-listo').evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  expect(manifest).toMatchObject({ incluyeTexto: false, origen: { tipo: 'archivos', sha256: null } });
  expect(manifest.adjuntos.filter((a: { archivo: string | null }) => a.archivo)).toHaveLength(3);
  const texto = await textoDePdf(zip.get(manifest.pdf[0].nombre)!);
  for (const escrito of ['girasol', 'La fianza', 'Última oportunidad']) expect(texto + crudo).not.toContain(escrito);
  expect(texto).toContain('203.0.113.45');
});

test('una exportación en HTML', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), { ...chatEnHtml(CHAT_INFORME), ...ADJUNTOS_INFORME }));
  await verFicha(app);
  await dato(app, 'informe').click();
  const { manifest } = await leer(await crear(app));
  expect(manifest.origen.formato).toBe('html');
  expect(manifest.mensajes).toHaveLength(18);
  expect(manifest.participantes.every((p: { id: unknown }) => p.id === null)).toBe(true);
});

test('un informe de 100.000 mensajes no bloquea la página, y se puede cancelar', async ({ app }, info) => {
  test.setTimeout(240_000);
  const relleno = 'Mensaje con acentos, eñes y algún emoji 👍 para que ocupe como uno de verdad. ';
  const mensajes = Array.from({ length: 100_000 }, (_, i): Crudo => {
    const unix = INICIO + i * 300;
    const enlace = i % 50 === 0 ? ` https://sitio${i % 700}.example/p/${i}` : '';
    return mensaje(i + 1, {
      date: fechaLocal(unix), date_unixtime: String(unix), text: `${i + 1}. ${relleno.repeat((i % 3) + 1)}${enlace}`,
      ...(i % 10 === 9 ? { reply_to_message_id: Math.max(1, i - 300) } : {}),
      ...(i % 100 === 1 ? { file: `files/${i}.txt`, file_name: `${i}.txt` } : {}),
    });
  });
  const adjuntos = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`files/${i * 100 + 1}.txt`, `adjunto ${i}`]));
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), { 'result.json': JSON.stringify(chat(mensajes, { name: 'Enorme' })), ...adjuntos }));
  await dato(app, 'categorias').waitFor({ timeout: 25_000 });
  await verFicha(app);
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
  let descargas = 0;
  app.on('download', () => descargas++);
  await dato(app, 'informe').click();
  await dialogo(app).getByRole('button', { name: 'Crear informe' }).click();
  await expect(dato(app, 'progreso')).toContainText('Escribiendo los mensajes', { timeout: 20_000 });
  await dato(app, 'progreso').getByRole('button', { name: 'Cancelar' }).click();
  await expect(dato(app, 'nota')).toContainText('Informe cancelado. No se ha guardado nada.');
  expect(descargas).toBe(0);

  await dato(app, 'informe').click();
  const inicio = Date.now();
  const descarga = await crear(app, 180_000);
  const segundos = (Date.now() - inicio) / 1000;
  const bytes = readFileSync(await descarga.path()).length;
  const { zip, manifest } = await leer(descarga);
  const pausa = await app.evaluate(() => (window as unknown as { pausa: number }).pausa);
  info.annotations.push({ type: 'medida', description: `${segundos} s, ${bytes} bytes, pausa ${Math.round(pausa)} ms` });
  console.log(`informe de 100.000: ${segundos} s, ZIP de ${(bytes / 1e6).toFixed(1)} MB, manifest de ${(zip.get('manifest.json')!.length / 1e6).toFixed(1)} MB, pausa máxima ${Math.round(pausa)} ms`);
  expect(pausa).toBeLessThan(700);
  expect(manifest.mensajes).toHaveLength(100_000);
  expect(manifest.archivos).toHaveLength(1001);
  expect(manifest.archivos.every((a: { sha256: string | null }) => a.sha256)).toBe(true);
  expect(manifest.pdf).toHaveLength(20);
  for (const p of manifest.pdf) expect(p.sha256, p.nombre).toBe(huellaDe(zip.get(p.nombre)!));
  await expect(dato(app, 'huella')).toHaveText(huellaDe(zip.get('manifest.json')!));
  expect(await textoDePdf(zip.get(manifest.pdf.at(-1).nombre)!)).toContain('7. Límites');
});
