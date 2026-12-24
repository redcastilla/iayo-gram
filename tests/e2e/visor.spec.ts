import { devices, expect, type Page } from '@playwright/test';
import { aJson, chat, mensaje } from '../sinteticos/generador.ts';
import { png, videomensaje } from '../sinteticos/medios.ts';
import { crearCarpeta } from './apoyo.ts';
import { dato, test } from './base.ts';

/** Este archivo se prueba en Edge y en Chrome. Un archivo de cada tipo, para que salgan todas las categorías. */
const TODO = {
  'result.json': aJson(
    chat([
      mensaje(1, { file: 'round_video_messages/r.mp4', media_type: 'video_message', duration_seconds: 4 }),
      mensaje(2, { photo: 'photos/f.png' }),
      mensaje(3, { file: 'video_files/v.mp4', media_type: 'video_file' }),
      mensaje(4, { file: 'voice_messages/n.ogg', media_type: 'voice_message' }),
      mensaje(5, { file: 'files/c.mp3', media_type: 'audio_file' }),
      mensaje(6, { file: 'video_files/g.mp4', media_type: 'animation' }),
      mensaje(7, { file: 'stickers/p.png', media_type: 'sticker' }),
      mensaje(8, { file: 'files/d.pdf' }),
      mensaje(9, { file: '(File not included. Change data exporting settings to download.)', media_type: 'video_file' }),
      mensaje(10, { text_entities: [{ type: 'link', text: 'https://ejemplo.test/' }] }),
    ]),
  ),
  'round_video_messages/r.mp4': videomensaje(),
  'photos/f.png': png(1, 2, 3),
  'video_files/v.mp4': 'v',
  'voice_messages/n.ogg': 'n',
  'files/c.mp3': 'c',
  'video_files/g.mp4': 'g',
  'stickers/p.png': png(4, 5, 6),
  'files/d.pdf': 'd',
};
const abrir = async (app: Page, carpeta: string) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(carpeta, TODO));
  await expect(dato(app, 'tarjetas').locator('.tarjeta').first()).toBeVisible();
};

const barra = (app: Page) =>
  dato(app, 'categorias').evaluate((b) => {
    const tira = b.querySelector('.categorias-tira')!;
    const caja = tira.getBoundingClientRect();
    const botones = [...tira.children].map((x) => x.getBoundingClientRect());
    const activa = tira.querySelector('[aria-pressed="true"]')!.getBoundingClientRect();
    return {
      filas: new Set(botones.map((r) => Math.round(r.top))).size,
      alto: b.getBoundingClientRect().height,
      flechas: b.querySelectorAll('.flecha').length,
      activaVisible: activa.left >= caja.left - 1 && activa.right <= caja.right + 1,
      desborda: tira.scrollWidth > tira.clientWidth + 1,
    };
  });

/** Espera a que termine el desplazamiento suave: la misma posición durante 100 ms. */
const quieta = (app: Page) =>
  app.locator('.categorias-tira').evaluate(async (tira) => {
    for (let antes = -1, iguales = 0; iguales < 6; ) {
      await new Promise(requestAnimationFrame);
      iguales = tira.scrollLeft === antes ? iguales + 1 : 0;
      antes = tira.scrollLeft;
    }
  });

for (const ancho of [1440, 1000, 700, 360]) {
  test(`las categorías van en una sola fila con ${ancho} píxeles de ancho`, async ({ app }, info) => {
    await app.setViewportSize({ width: ancho, height: 800 });
    await abrir(app, info.outputPath('todo'));
    const botones = dato(app, 'categorias').locator('.categorias-tira button');
    await expect(botones).toHaveCount(13);
    for (let i = 0; i < 13; i++) {
      const boton = botones.nth(i);
      await boton.focus();
      await boton.press('Enter');
      await expect(boton).toHaveAttribute('aria-pressed', 'true');
      const b = await barra(app);
      expect(b).toMatchObject({ filas: 1, activaVisible: true, flechas: b.desborda ? 2 : 0 });
      expect(b.alto).toBeLessThan(70);
    }
    expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect((await barra(app)).desborda).toBe(true);

    // Con las flechas se llega a los dos extremos, y la activa no se pierde de vista.
    await botones.nth(5).focus();
    await botones.nth(5).press('Enter');
    const [antes, despues] = [app.locator('.flecha').first(), app.locator('.flecha').last()];
    for (const [flecha, extremo] of [[despues, botones.last()], [antes, botones.first()]] as const) {
      await quieta(app);
      for (let i = 0; i < 14 && (await flecha.isEnabled()); i++) {
        await flecha.click();
        await quieta(app);
        expect(await barra(app)).toMatchObject({ filas: 1, activaVisible: true });
      }
      await expect(flecha).toBeDisabled();
      // Al redondear la posición puede quedar fuera menos de un píxel.
      await expect(extremo).toBeInViewport({ ratio: 0.98 });
    }
    // Con el tabulador, la activa no tapa a la que tiene el foco.
    for (let i = 1; i < 13; i++) {
      await app.keyboard.press('Tab');
      if (i === 1) await botones.first().focus();
      await quieta(app);
      expect(
        await app.evaluate(() => {
          const r = document.activeElement!.getBoundingClientRect();
          return [r.left + 3, r.right - 3].every((x) => document.activeElement!.contains(document.elementFromPoint(x, r.top + r.height / 2)));
        }),
      ).toBe(true);
    }
  });
}

test('sin desbordar, la barra no enseña flechas', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('uno'), { 'result.json': aJson(chat([mensaje(1, { photo: 'a.png' })])), 'a.png': png(1, 2, 3) }));
  await expect.poll(async () => (await barra(app)).flechas).toBe(0);
  await app.setViewportSize({ width: 360, height: 700 });
  await expect.poll(async () => (await barra(app)).flechas).toBe(2);
  await app.setViewportSize({ width: 1280, height: 700 });
  await expect.poll(async () => (await barra(app)).flechas).toBe(0);
});

const video = (app: Page) => dato(app, 'videomensaje').locator('video');
const estado = (app: Page) =>
  video(app).evaluate((v) => {
    const { paused, currentTime, duration, volume, muted, controls } = v as HTMLVideoElement;
    return { paused, currentTime, duration, volume, muted, controls };
  });
const enPausa = (app: Page, si: boolean) => expect.poll(async () => (await estado(app)).paused).toBe(si);

async function comprobarColocacion(app: Page) {
  const circulo = (await app.locator('.circulo').boundingBox())!;
  const mandos = (await app.locator('.mandos').boundingBox())!;
  expect(Math.abs(circulo.width - circulo.height)).toBeLessThan(1);
  expect(circulo.width).toBeGreaterThan(90);
  expect(mandos.y).toBeGreaterThanOrEqual(circulo.y + circulo.height);
  for (const nombre of ['Progreso', 'Volumen']) {
    await expect(dato(app, 'videomensaje').getByRole('slider', { name: nombre })).toBeInViewport({ ratio: 1 });
  }
  await expect(app.locator('.mando-principal')).toBeInViewport({ ratio: 1 });
  expect(await dato(app, 'visor').evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
}

test('videomensaje: controles bajo el círculo, ratón y teclado', async ({ app }, info) => {
  await abrir(app, info.outputPath('todo'));
  await app.locator('.tarjeta-vista').first().click();
  await expect.poll(async () => Math.round((await estado(app)).duration)).toBe(4);
  expect((await estado(app)).controls).toBe(false);
  await comprobarColocacion(app);

  // Recién abierto, la barra espaciadora reproduce; no pulsa ningún botón.
  await app.keyboard.press('Space');
  await enPausa(app, false);
  await expect.poll(async () => (await estado(app)).currentTime).toBeGreaterThan(0.3);
  await app.keyboard.press('Space');
  await enPausa(app, true);
  await app.locator('.circulo').click();
  await enPausa(app, false);
  await app.locator('.circulo').click();
  await enPausa(app, true);
  await app.locator('.mando-principal').click();
  await enPausa(app, false);
  await app.locator('.mando-principal').click();
  await enPausa(app, true);

  const progreso = app.getByRole('slider', { name: 'Progreso' });
  const caja = (await progreso.boundingBox())!;
  await progreso.click({ position: { x: caja.width / 2, y: caja.height / 2 } });
  await expect.poll(async () => Math.abs((await estado(app)).currentTime - 2)).toBeLessThan(0.3);
  await expect(dato(app, 'tiempo')).toHaveText(/0:0[12]/);
  // En la barra de progreso, las flechas avanzan el vídeo y no cambian de archivo.
  await progreso.press('ArrowRight');
  await expect.poll(async () => Math.abs((await estado(app)).currentTime - 3)).toBeLessThan(0.3);
  await expect(dato(app, 'visor-nombre')).toHaveText('r.mp4');
  await progreso.press('Space');
  await enPausa(app, false);
  // Al terminar vuelve a quedar listo para reproducir.
  await enPausa(app, true);
  await expect(app.locator('.circulo')).toHaveAccessibleName('Reproducir');

  await app.getByRole('slider', { name: 'Volumen' }).press('ArrowLeft');
  expect((await estado(app)).volume).toBeCloseTo(0.95);
  await app.getByRole('button', { name: 'Silenciar' }).click();
  expect((await estado(app)).muted).toBe(true);
  // Tras usar el ratón, la barra espaciadora sigue siendo reproducir.
  await app.keyboard.press('Space');
  await enPausa(app, false);
  await app.getByRole('button', { name: 'Siguiente' }).click();
  await expect(dato(app, 'videomensaje')).toHaveCount(0);
  await app.getByRole('button', { name: 'Anterior' }).click();
  await expect(video(app)).toHaveCount(1);
  await app.keyboard.press('Space');
  await enPausa(app, false);
  // El sonido elegido se conserva al volver.
  expect(await estado(app)).toMatchObject({ muted: true, volume: 0.95 });
});

const { defaultBrowserType: _navegador, ...movil } = devices['Pixel 7']!;
test.describe('en móvil', () => {
  test.use(movil);

  test('la barra se desliza y el videomensaje se maneja con el dedo', async ({ app }, info) => {
    await abrir(app, info.outputPath('todo'));
    expect(await barra(app)).toMatchObject({ filas: 1, flechas: 2, activaVisible: true });
    await app.locator('.flecha').last().tap();
    await expect(app.locator('.flecha').first()).toBeEnabled();
    expect(await barra(app)).toMatchObject({ filas: 1, activaVisible: true });

    await app.locator('.tarjeta-vista').first().tap();
    await expect(video(app)).toHaveCount(1);
    await comprobarColocacion(app);
    await app.locator('.circulo').tap();
    await enPausa(app, false);
    await app.locator('.mando-principal').tap();
    await enPausa(app, true);
    for (const [width, height] of [[360, 640], [740, 360]] as const) {
      await app.setViewportSize({ width, height });
      await comprobarColocacion(app);
    }
  });
});
