import { expect, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { ADJUNTOS_CONVERSACION, CONVERSACION } from '../sinteticos/conversacion.ts';
import { aJson, chat, chatGrande, cuenta, mensaje } from '../sinteticos/generador.ts';
import { chatEnHtml, cuentaEnHtml } from '../sinteticos/html.ts';
import { ATAQUE, CHAT, CHAT_HTML, crearCarpeta } from './apoyo.ts';
import { dato, test } from './base.ts';

const categoria = (app: Page, name: string) => dato(app, 'categorias').getByRole('button', { name });
const enPosicion = (app: Page, n: number) => app.locator(`[data-posicion="${n}"]`);
const caja = (app: Page) => dato(app, 'conversacion');
const hallazgos = (app: Page) => dato(app, 'resultados').locator('.hallazgo');

async function abrir(app: Page, carpeta: string) {
  await dato(app, 'carpeta').setInputFiles(carpeta);
  await categoria(app, 'Leer chat').click();
  await expect(enPosicion(app, 0)).toBeVisible();
}
const conversacion = (app: Page, base: string) => abrir(app, crearCarpeta(base, { 'result.json': aJson(CONVERSACION), ...ADJUNTOS_CONVERSACION }));

/** Distancia del mensaje al borde superior de la conversación. */
const arriba = (app: Page, n: number) =>
  enPosicion(app, n).evaluate((e) => Math.round(e.getBoundingClientRect().top - e.closest('.conversacion')!.getBoundingClientRect().top));

test('enseña el formato, las respuestas y el contenido especial', async ({ app }, info) => {
  await conversacion(app, info.outputPath('chat'));
  await expect(caja(app).locator('.dia').first()).toHaveText('martes, 1 de septiembre de 2026');
  await expect(enPosicion(app, 0)).toContainText('Laia Ejemplo creó el grupo «Vecinos sintéticos»');

  const formato = enPosicion(app, 1);
  await expect(formato.locator('strong', { hasText: 'negrita' })).toBeVisible();
  // Un enlace que aparenta otro destino lo dice, y uno peligroso se queda en texto.
  await expect(formato.locator('a')).toHaveCount(1);
  await expect(formato.locator('a')).toHaveAttribute('href', 'https://otro-sitio.example/entrar');
  await expect(formato.locator('a')).toHaveAttribute('rel', /noopener noreferrer/);
  await expect(formato).toContainText('(lleva a otro-sitio.example)');
  await expect(caja(app)).not.toContainText('mayordomo');
  await app.getByRole('button', { name: 'Mostrar el texto oculto' }).click();
  await expect(formato).toContainText('el mayordomo');

  await expect(enPosicion(app, 2).locator('.cita')).toContainText('Inés Ficticia');
  await expect(enPosicion(app, 2)).toContainText('editado');
  await enPosicion(app, 2).locator('.cita').click();
  await expect(formato).toBeFocused();
  await expect(enPosicion(app, 3)).toContainText('Reenviado de Canal de avisos');
  await expect(enPosicion(app, 3).locator('.reacciones')).toHaveText('👍 3');

  await expect(enPosicion(app, 9)).toContainText('Vídeo: boda.mp4');
  await expect(enPosicion(app, 9)).toContainText('No disponible: supera el tamaño máximo');
  await expect(enPosicion(app, 11)).toContainText('¿Pintamos el portal?');
  await expect(enPosicion(app, 11)).toContainText('(tu voto)');
  await expect(enPosicion(app, 12)).toContainText('Latitud 41.5, longitud 2.25');
  await expect(enPosicion(app, 13)).toContainText('Fontanería Inventada');
  await expect(enPosicion(app, 14)).toContainText('Responde a un mensaje que no está en la exportación');
  await expect(enPosicion(app, 15)).toContainText('Marc Prueba fijó un mensaje');
  await enPosicion(app, 15).getByRole('button', { name: 'Ir al mensaje' }).click();
  await expect(enPosicion(app, 3)).toBeFocused();
});

test('los archivos se ven dentro del chat, en el visor y en la papelera', async ({ app }, info) => {
  await conversacion(app, info.outputPath('chat'));
  await enPosicion(app, 5).scrollIntoViewIfNeeded();
  await expect.poll(() => enPosicion(app, 5).locator('img').evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(64);
  await enPosicion(app, 7).scrollIntoViewIfNeeded();
  await expect.poll(() => enPosicion(app, 7).locator('audio').evaluate((a) => (a as HTMLAudioElement).duration)).toBe(1);
  await enPosicion(app, 10).scrollIntoViewIfNeeded();
  await expect(enPosicion(app, 10).locator('svg path').last()).toBeAttached();
  const descarga = app.waitForEvent('download');
  await enPosicion(app, 8).getByRole('button', { name: 'Descargar Presupuesto año.pdf' }).click();
  expect((await descarga).suggestedFilename()).toBe('Presupuesto año.pdf');

  // La segunda foto es una copia de la primera: el visor abre la que las representa.
  await enPosicion(app, 6).getByRole('button', { name: /^Ver/ }).click();
  await expect(dato(app, 'visor-nombre')).toHaveText('azul.png');
  await dato(app, 'visor').getByRole('button', { name: 'Enviar a la papelera' }).click();
  await app.keyboard.press('Escape');
  await expect(caja(app).locator('[data-prueba="en-papelera"]')).toHaveCount(2);
  await enPosicion(app, 6).getByRole('button', { name: 'Restaurar' }).click();
  await expect(caja(app).locator('[data-prueba="en-papelera"]')).toHaveCount(0);

  // Desde la galería y desde el visor se llega al mensaje.
  await categoria(app, 'Notas de voz').click();
  await app.getByRole('button', { name: 'Ver en el chat: audio_1.wav' }).click();
  await expect(enPosicion(app, 7)).toBeFocused();
  await expect(enPosicion(app, 7)).toHaveClass(/destacado/);
  await categoria(app, 'Documentos').click();
  await app.getByRole('button', { name: 'Ver Presupuesto año.pdf' }).click();
  await dato(app, 'visor').getByRole('button', { name: 'Ver en el chat' }).click();
  await expect(enPosicion(app, 8)).toBeFocused();
  await categoria(app, 'No disponibles').click();
  await dato(app, 'faltan').getByRole('button', { name: 'Ver en el chat' }).click();
  await expect(enPosicion(app, 9)).toBeFocused();
});

test('se desplaza sin saltos y solo mantiene los mensajes cercanos', async ({ app }, info) => {
  await conversacion(app, info.outputPath('chat'));
  const mensajes = caja(app).locator('[data-posicion]');
  const primera = () => mensajes.first().getAttribute('data-posicion').then(Number);
  // Hacia abajo, hasta que se sueltan los primeros.
  await caja(app).hover();
  await expect(async () => {
    await app.mouse.wheel(0, 3000);
    expect(await primera()).toBeGreaterThan(200);
  }).toPass({ timeout: 20_000 });
  expect(await mensajes.count()).toBeLessThanOrEqual(160);

  // Al cargar por arriba, lo que se está viendo no se mueve.
  const antes = await primera();
  await caja(app).evaluate((c) => (c.scrollTop = 500));
  const visible = await caja(app).evaluate((c) => {
    const borde = c.getBoundingClientRect().top;
    return Number([...c.querySelectorAll<HTMLElement>('[data-posicion]')].find((e) => e.getBoundingClientRect().top > borde + 60)!.dataset['posicion']);
  });
  const lugar = await arriba(app, visible);
  await expect.poll(primera).toBeLessThan(antes);
  await app.waitForTimeout(300);
  expect(Math.abs((await arriba(app, visible)) - lugar)).toBeLessThanOrEqual(2);

  await app.getByRole('button', { name: 'Ir al final' }).click();
  await expect(enPosicion(app, 1000)).toBeFocused();
  await expect(enPosicion(app, 1000).locator('.cita')).toContainText('Formato: negrita');
  await app.getByRole('button', { name: 'Ir al principio' }).click();
  await expect(enPosicion(app, 0)).toBeFocused();
  await expect(caja(app).locator('.dia').first()).toBeInViewport();

  // Un día sin mensajes lleva al siguiente que los tiene.
  await dato(app, 'fecha').fill('2026-09-06');
  await expect(enPosicion(app, 216)).toBeFocused();
  await expect(dato(app, 'posicion')).toContainText('7 sept 2026 · 217 de 1.001');

  // Al cambiar de categoría y volver, sigue en el mismo sitio.
  await app.waitForTimeout(400);
  await categoria(app, 'Fotos').click();
  await categoria(app, 'Leer chat').click();
  await expect(dato(app, 'posicion')).toContainText('217 de 1.001');
});

test('busca por texto, autor y archivo, y filtra por participante', async ({ app }, info) => {
  await conversacion(app, info.outputPath('chat'));
  const campo = dato(app, 'buscar-mensaje');
  await campo.fill('REUNION');
  await expect(dato(app, 'hallados')).toHaveText('1 mensaje encontrado');
  await expect(hallazgos(app).locator('mark')).toHaveText('Reunión');
  await hallazgos(app).getByRole('button').click();
  await expect(enPosicion(app, 3)).toBeFocused();
  await expect(enPosicion(app, 3).locator('.texto mark')).toHaveText('Reunión');
  await campo.fill('presupuesto');
  await expect(hallazgos(app)).toContainText(['Presupuesto año.pdf']);

  await campo.fill('corriente');
  await expect(dato(app, 'hallados')).toHaveText('984 mensajes encontrados');
  await expect(hallazgos(app)).toHaveCount(50);
  await app.getByRole('button', { name: 'Ver más resultados' }).click();
  await expect(hallazgos(app)).toHaveCount(100);
  await dato(app, 'persona').selectOption({ label: 'Marc Prueba (251)' });
  await expect(dato(app, 'hallados')).toHaveText('246 mensajes encontrados');
  await campo.fill('no-está-en-ningún-sitio');
  await expect(dato(app, 'hallados')).toHaveText('Nada coincide con la búsqueda.');
  await dato(app, 'persona').selectOption('');
  await campo.fill('');
  await expect(dato(app, 'hallados')).toContainText('Busca en los textos');
});

for (const [formato, archivos] of [['JSON', CHAT], ['HTML', CHAT_HTML]] as const) {
  test(`${formato}: el contenido malicioso se lee como texto`, async ({ app }, info) => {
    await abrir(app, crearCarpeta(info.outputPath('chat'), archivos));
    await expect(enPosicion(app, 1).locator('.texto')).toHaveText(ATAQUE);
    await expect(enPosicion(app, 1).locator('.autor')).toHaveText(ATAQUE);
    await dato(app, 'buscar-mensaje').fill('<script> onerror');
    await expect(hallazgos(app)).toHaveCount(1);
    await hallazgos(app).getByRole('button').click();
    await expect(enPosicion(app, 1).locator('mark').first()).toBeVisible();
    expect(await app.locator('.lector script, .lector img[src="x"]').count()).toBe(0);
    await expect(app).toHaveTitle('IAyo Gram');
  });
}

test('en un chat personal en JSON, los mensajes propios van a la derecha', async ({ app }, info) => {
  const personal = chat([mensaje(1, { from: 'Marc', from_id: 'user55' }), mensaje(2, { from: 'Yo', from_id: 'user1' })], { name: 'Marc', type: 'personal_chat', id: 55 });
  await abrir(app, crearCarpeta(info.outputPath('json'), { 'result.json': aJson(personal) }));
  await expect(enPosicion(app, 0)).not.toHaveClass(/propio/);
  await expect(enPosicion(app, 1)).toHaveClass(/propio/);
  await app.getByRole('button', { name: 'Abrir otra exportación' }).click();
  // El HTML no identifica a nadie: todos a la izquierda.
  await abrir(app, crearCarpeta(info.outputPath('html'), chatEnHtml(personal)));
  await expect(enPosicion(app, 1)).toBeVisible();
  await expect(app.locator('.propio')).toHaveCount(0);
});

const TOTAL = cuenta(
  [
    chat([mensaje(1, { text: 'Nada' })], { name: 'Sin nada', type: 'personal_chat' }),
    chat(Array.from({ length: 5 }, (_, i) => mensaje(i + 1, { text: `La avería número ${i + 1}` })), { name: 'Vecinos sintéticos' }),
  ],
  [chat([mensaje(1, { text: 'Otra averia' })], { name: 'Canal antiguo', type: 'public_channel' })],
);
for (const [formato, archivos] of [['JSON', { 'result.json': aJson(TOTAL) }], ['HTML', cuentaEnHtml(TOTAL)]] as const) {
  test(`${formato}: busca en todos los chats de una cuenta`, async ({ app }, info) => {
    await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('cuenta'), archivos));
    await dato(app, 'buscar-en-todo').fill('averia');
    await dato(app, 'buscar-en-todo').press('Enter');
    await expect(dato(app, 'encontrados')).toHaveText('6 mensajes encontrados en 2 chats');
    const global = dato(app, 'busqueda-global');
    await expect(global.getByRole('heading')).toHaveText(['Vecinos sintéticos', 'Canal antiguo']);
    await expect(global.locator('.hallazgo')).toHaveCount(4);
    await global.locator('.hallazgo button').nth(1).click();
    await expect(dato(app, 'titulo')).toHaveText('Vecinos sintéticos');
    await expect(enPosicion(app, 1).locator('mark')).toHaveText('avería');
    await expect(enPosicion(app, 1)).toHaveClass(/destacado/);
    // Al volver, los resultados siguen ahí.
    await app.getByRole('button', { name: 'Todos los chats' }).click();
    await global.getByRole('button', { name: 'Ver los 5 resultados en el chat' }).click();
    await expect(hallazgos(app)).toHaveCount(5);
    await app.getByRole('button', { name: 'Todos los chats' }).click();
    await dato(app, 'buscar-en-todo').fill('inexistente');
    await global.getByRole('button', { name: 'Buscar', exact: true }).click();
    await expect(dato(app, 'encontrados')).toHaveText('Ningún mensaje coincide con «inexistente».');
  });
}

test('la búsqueda en todos los chats se puede cancelar', async ({ app }, info) => {
  const chats = ['Uno', 'Dos'].map((name) => ({ ...chatGrande(60_000), name }));
  const ruta = info.outputPath('result.json');
  writeFileSync(ruta, aJson(cuenta(chats)));
  await dato(app, 'archivo').setInputFiles(ruta);
  await dato(app, 'buscar-en-todo').fill('texto');
  await dato(app, 'buscar-en-todo').press('Enter');
  await dato(app, 'busqueda-global').getByRole('button', { name: 'Cancelar' }).click();
  await expect(dato(app, 'busqueda-global').locator('progress')).toHaveCount(0);
  await expect(dato(app, 'encontrados')).toHaveCount(0);
  await dato(app, 'buscar-en-todo').press('Enter');
  await expect(dato(app, 'encontrados')).toHaveText('114.000 mensajes encontrados en 2 chats', { timeout: 20_000 });
});

test('con 100.000 mensajes, salta, busca y se desplaza con soltura', async ({ app }, info) => {
  const ruta = info.outputPath('result.json');
  writeFileSync(ruta, aJson(chatGrande(100_000)));
  await dato(app, 'archivo').setInputFiles(ruta);
  await expect(enPosicion(app, 0)).toBeVisible({ timeout: 20_000 });
  await app.getByRole('button', { name: 'Ir al final' }).click();
  await expect(enPosicion(app, 99_999)).toBeFocused({ timeout: 3000 });
  await dato(app, 'buscar-mensaje').fill('texto 54322:');
  await expect(dato(app, 'hallados')).toHaveText('1 mensaje encontrado', { timeout: 15_000 });
  await hallazgos(app).getByRole('button').click();
  await expect(enPosicion(app, 54_321)).toBeFocused({ timeout: 3000 });
  // La segunda búsqueda ya no lee el archivo.
  await dato(app, 'buscar-mensaje').fill('texto 99998:');
  await expect(hallazgos(app)).toContainText(['Texto 99998:'], { timeout: 3000 });
  expect(await caja(app).locator('[data-posicion]').count()).toBeLessThanOrEqual(160);
});

test('en móvil, el lector cabe y la búsqueda se despliega', async ({ app }, info) => {
  await app.setViewportSize({ width: 360, height: 740 });
  await conversacion(app, info.outputPath('chat'));
  const sobra = () => app.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await sobra()).toBeLessThanOrEqual(0);
  expect(await caja(app).evaluate((c) => c.scrollWidth - c.clientWidth)).toBeLessThanOrEqual(0);
  await expect(dato(app, 'buscador')).toBeHidden();
  await app.getByRole('button', { name: 'Buscar y marcadores' }).click();
  await dato(app, 'buscar-mensaje').fill('jueves');
  await hallazgos(app).getByRole('button').click();
  await expect(dato(app, 'buscador')).toBeHidden();
  await expect(enPosicion(app, 3)).toBeInViewport();
  expect(await sobra()).toBeLessThanOrEqual(0);
});
