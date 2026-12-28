import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { ADJUNTOS_CONVERSACION, CONVERSACION } from '../sinteticos/conversacion.ts';
import { INICIO, aJson, chat, fechaLocal, mensaje, type Crudo } from '../sinteticos/generador.ts';
import { ATAQUE, crearCarpeta } from './apoyo.ts';
import { dato, test } from './base.ts';

const EXPORTACION = { 'result.json': aJson(CONVERSACION), ...ADJUNTOS_CONVERSACION };
const categoria = (app: Page, name: string) => dato(app, 'categorias').getByRole('button', { name }).click();
const apartado = (app: Page, cual: string) => dato(app, `analisis-${cual}`);
const lista = (app: Page) => dato(app, 'lista-mensajes');

async function abrir(app: Page, base: string, archivos: Record<string, string | Buffer> = EXPORTACION) {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(base, archivos));
  await categoria(app, 'Análisis');
}
const volver = (app: Page) => app.getByRole('button', { name: 'Volver al análisis' }).click();

test('enseña las cifras, los filtros por fechas y qué no se cuenta', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  const cifras = dato(app, 'cifras').locator('dd');
  await expect(cifras).toHaveText(['999', '4', '13', '6']);
  await expect(dato(app, 'notas')).toContainText('No se cuentan 2 avisos de servicio');
  await dato(app, 'rango').getByRole('button', { name: 'Entre fechas' }).click();
  await app.getByLabel('Hasta', { exact: true }).fill('2026-09-01');
  await expect(cifras.first()).toHaveText('14');
  await app.getByLabel('Desde', { exact: true }).fill('2026-09-05');
  await expect(dato(app, 'analisis')).toContainText(/posterior|después|antes/);
  // Al ir al chat y volver, los filtros siguen puestos.
  await app.getByLabel('Desde', { exact: true }).fill('2026-09-01');
  await categoria(app, 'Leer chat');
  await categoria(app, 'Análisis');
  await expect(app.getByLabel('Hasta', { exact: true })).toHaveValue('2026-09-01');
  await expect(cifras.first()).toHaveText('14');
  await dato(app, 'rango').getByRole('button', { name: 'Últimos 30 días' }).click();
  await expect(dato(app, 'analisis')).toContainText('Contados desde el último mensaje del chat');
  await expect(cifras.first()).toHaveText('985');
});

test('cada dato lleva a sus mensajes, y al volver todo sigue en su sitio', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  await apartado(app, 'participacion').getByRole('button', { name: /^Marc Prueba 251/ }).click();
  await expect(lista(app)).toContainText('Mensajes de Marc Prueba');
  await expect(lista(app)).toContainText('251 mensajes');
  await expect(lista(app).locator('.hallazgo')).toHaveCount(50);
  await lista(app).getByRole('button', { name: 'Ver más' }).click();
  await expect(lista(app).locator('.hallazgo')).toHaveCount(100);
  await lista(app).locator('.hallazgo').nth(70).getByRole('button', { name: 'Ver en el chat' }).click();
  await expect(app.locator('.destacado')).toBeInViewport();
  await categoria(app, 'Análisis');
  // La lista sigue abierta por donde iba.
  await expect(lista(app).locator('.hallazgo')).toHaveCount(100);
  await expect(lista(app).locator('.hallazgo.activo')).toBeInViewport();
  await volver(app);

  const respondidos = apartado(app, 'respondidos').getByRole('button', { name: '2 respuestas' });
  await respondidos.scrollIntoViewIfNeeded();
  const antes = await app.evaluate(() => scrollY);
  await respondidos.click();
  await expect(lista(app).locator('.hallazgo')).toHaveCount(2);
  await expect(lista(app)).toContainText('El último responde al segundo');
  await volver(app);
  await expect(respondidos).toBeFocused();
  await expect(respondidos).toBeInViewport();
  expect(Math.abs((await app.evaluate(() => scrollY)) - antes)).toBeLessThan(5);

  for (const [cual, nombre, cuantos] of [
    ['reacciones', /👍/, 1], ['reenvios', /Canal de avisos/, 1], ['dominios', /otro-sitio\.example/, 1], ['adjuntos', /^Fotos/, 2], ['picos', /3 de septiembre/, 50],
    ['comparacion', /^Total, Octubre de 2026/, 1],
  ] as const) {
    await apartado(app, cual).getByRole('button', { name: nombre }).first().click();
    await expect(lista(app).locator('.hallazgo'), cual).toHaveCount(cuantos);
    await volver(app);
  }
});

test('los gráficos se manejan con el teclado', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  const barras = dato(app, 'barras').getByRole('button');
  await expect(barras).toHaveCount(32);
  await barras.first().focus();
  await app.keyboard.press('ArrowRight');
  await app.keyboard.press('ArrowRight');
  await expect(barras.nth(2)).toBeFocused();
  await expect(barras.nth(2)).toHaveAccessibleName('Jueves, 3 de septiembre de 2026: 100 mensajes');
  await expect(apartado(app, 'evolucion').locator('.lectura')).toHaveText('Jueves, 3 de septiembre de 2026: 100 mensajes');
  await app.keyboard.press('Tab');
  await expect(barras.nth(2)).not.toBeFocused();
  await barras.nth(2).focus();
  await app.keyboard.press('Enter');
  await expect(lista(app)).toContainText('100 mensajes');
  await expect(lista(app).getByRole('heading')).toBeFocused();
  await volver(app);
  await expect(barras.nth(2)).toBeFocused();

  const calor = dato(app, 'calor').getByRole('button');
  await expect(calor).toHaveCount(168);
  await calor.nth(24 + 10).focus();
  await expect(calor.nth(24 + 10)).toHaveAccessibleName(/^Martes, de 10:00 a 10:59: 1\d mensajes$/);
  await app.keyboard.press('ArrowDown');
  await expect(calor.nth(48 + 10)).toBeFocused();
  await expect(calor.nth(48 + 10)).toHaveAccessibleName('Miércoles, de 10:00 a 10:59: 0 mensajes');
  await app.keyboard.press('Enter');
  await expect(lista(app)).toHaveCount(0);
});

test('evolución por persona y comparación de periodos', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  await apartado(app, 'participacion').getByRole('button', { name: 'Ver la evolución de Laia Ejemplo' }).click();
  await expect(apartado(app, 'evolucion').getByLabel('Persona')).toHaveValue('user1000');
  await expect(dato(app, 'barras').getByRole('button').nth(2)).toHaveAccessibleName(/: 25 mensajes$/);
  await apartado(app, 'evolucion').getByLabel('Agrupar por').selectOption('Semanas');
  await expect(dato(app, 'barras').getByRole('button')).toHaveCount(5);

  await expect(dato(app, 'incompleto')).toContainText('Octubre de 2026');
  await apartado(app, 'comparacion').getByLabel('Agrupar por').selectOption('Semanas');
  await apartado(app, 'comparacion').getByLabel('Segundo periodo').selectOption({ index: 2 });
  await apartado(app, 'comparacion').getByLabel('Primer periodo').selectOption({ index: 0 });
  await expect(dato(app, 'comparacion').locator('.total')).toContainText('%');
  // Dos cambios seguidos, sin esperar al primero.
  await apartado(app, 'comparacion').getByLabel('Segundo periodo').selectOption({ index: 1 });
  await expect(dato(app, 'comparacion').locator('.total')).toHaveText('Total184+83 (+8.300 %)');
  // Laia no escribió en el primero: no hay porcentaje.
  await expect(dato(app, 'comparacion').getByRole('row', { name: 'Laia Ejemplo' })).toContainText('+21 (sin mensajes antes)');
  await apartado(app, 'comparacion').getByLabel('Agrupar por').selectOption('Años');
  await expect(apartado(app, 'comparacion')).toContainText('solo abarca uno');
});

test('las palabras se ocultan y se recuperan sin guardar nada en el navegador', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  const palabras = dato(app, 'lista-palabras');
  await expect(palabras.locator('.dato')).toHaveCount(5);
  await apartado(app, 'palabras').getByRole('button', { name: 'Ver más' }).click();
  await expect(palabras).not.toContainText('para');
  await app.getByRole('checkbox', { name: 'Incluir palabras comunes', exact: true }).check();
  await expect(palabras).toContainText('para');
  await app.getByRole('checkbox', { name: 'Incluir palabras comunes', exact: true }).uncheck();
  for (const p of ['relleno', 'alturas']) {
    await app.getByRole('button', { name: `Ocultar «${p}»` }).click();
    await expect(palabras).not.toContainText(p);
  }
  await expect(dato(app, 'ocultas')).toContainText('2 palabras ocultas');
  await app.getByRole('button', { name: 'Mostrar «relleno»' }).click();
  await expect(palabras).toContainText('relleno');
  await expect(palabras).not.toContainText('alturas');
  // Dura mientras la página esté abierta, y no se guarda.
  await categoria(app, 'Leer chat');
  await categoria(app, 'Análisis');
  await expect(dato(app, 'ocultas')).toContainText('1 palabra oculta');
  expect(await app.evaluate(async () => [(await indexedDB.databases()).length, localStorage.length, sessionStorage.length])).toEqual([0, 0, 0]);
  await app.reload();
  await abrir(app, info.outputPath('otra-vez'));
  await expect(palabras).toContainText('alturas');
  await expect(dato(app, 'ocultas')).toHaveCount(0);
});

test('cada apartado descarga sus cifras en CSV', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'));
  const botones = app.getByRole('button', { name: /^Descargar CSV: / });
  await expect(botones).toHaveCount(12);
  for (const boton of await botones.all()) {
    const [descarga] = await Promise.all([app.waitForEvent('download'), boton.click()]);
    expect(descarga.suggestedFilename()).toMatch(/^iayo-gram-vecinos-sintéticos-.+-\d{8}-\d{6}\.csv$/);
    const bytes = readFileSync(await descarga.path());
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.toString('utf8')).toMatch(/^\ufeff[^\r\n]+;[^\r\n]+\r\n.+/);
  }
  await expect(dato(app, 'nota')).toContainText('«Reenvíos»: cifras guardadas');
});

test('en móvil no desborda, y lo que trae el chat se escribe como texto', async ({ app }, info) => {
  await app.setViewportSize({ width: 360, height: 740 });
  const datos = chat([mensaje(1, { from: ATAQUE, from_id: 'user9', text: `<b>${'larguísima'.repeat(3)}</b> ${ATAQUE}`, reactions: [{ type: 'emoji', count: 1, emoji: '<img src=x>' }] }), mensaje(2, { reply_to_message_id: 1 })]);
  await abrir(app, info.outputPath('chat'), { 'result.json': aJson(datos) });
  await expect(apartado(app, 'participacion')).toContainText('<img src=x');
  expect(await dato(app, 'analisis').locator('img, script, b').count()).toBe(0);
  const sobra = () => app.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await sobra()).toBeLessThanOrEqual(0);
  await dato(app, 'lista-participacion').locator('.dato-abrir').first().click();
  await expect(lista(app).locator('.hallazgo')).toHaveCount(1);
  expect(await sobra()).toBeLessThanOrEqual(0);
});

test('un chat vacío lo dice', async ({ app }, info) => {
  await abrir(app, info.outputPath('chat'), { 'result.json': aJson(chat([mensaje(1, { type: 'service', action: 'x', actor: 'A', actor_id: 'user1' })])) });
  await expect(dato(app, 'analisis')).toContainText('Este chat no tiene mensajes que analizar.');
});

test('analiza 100.000 mensajes sin bloquear la página, y se puede cancelar', async ({ app }, info) => {
  const mensajes = Array.from({ length: 100_000 }, (_, i): Crudo => {
    const unix = INICIO + i * 1200;
    return mensaje(i + 1, { date: fechaLocal(unix), date_unixtime: String(unix), text: `Aviso número ${i % 7000}: revisión pendiente del ascensor 👍 y algo${String.fromCharCode(97 + (i % 26))}`, ...(i % 10 === 9 ? { reply_to_message_id: i } : {}) });
  });
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('chat'), { 'result.json': JSON.stringify(chat(mensajes, { name: 'Enorme' })) }));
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
  await categoria(app, 'Análisis');
  await app.getByRole('button', { name: 'Cancelar' }).click();
  await expect(app.getByText('El análisis se ha detenido.')).toBeVisible();
  await app.getByRole('button', { name: 'Analizar', exact: true }).click();
  await expect(dato(app, 'cifras').locator('dd').first()).toHaveText('100.000', { timeout: 25_000 });
  const inicio = Date.now();
  await dato(app, 'rango').getByRole('button', { name: 'Último año' }).click();
  await expect(dato(app, 'cifras').locator('dd').first()).not.toHaveText('100.000');
  expect(Date.now() - inicio).toBeLessThan(3000);
  expect(await app.evaluate(() => (window as unknown as { pausa: number }).pausa)).toBeLessThan(700);
});
