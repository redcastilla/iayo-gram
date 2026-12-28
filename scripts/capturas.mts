/**
 * Crea las capturas del README en `docs/capturas/`, con un chat inventado y nada más. Abre `dist/index.html` en Edge.
 * Se ejecuta con `node scripts/capturas.mts`, después de `npm run build`.
 */
import { chromium, type Page } from '@playwright/test';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crearCarpeta } from '../tests/e2e/apoyo.ts';
import { FOTOS, OTROS_ADJUNTOS, excursion, rutaDeFoto } from '../tests/sinteticos/excursion.ts';
import { aJson } from '../tests/sinteticos/generador.ts';

const DESTINO = resolve('docs/capturas');
const TRABAJO = resolve('test-results/capturas');
const APP = pathToFileURL(resolve('dist/index.html')).href;
mkdirSync(DESTINO, { recursive: true });
rmSync(TRABAJO, { recursive: true, force: true });

/** Montañas dibujadas con degradados: cielo, sol y tres filas de cumbres. */
const PALETAS = [
  ['#f7b267', '#f4845f', '#7a5980', '#3b3355'],
  ['#cfe8d5', '#8fbf9f', '#4a7c59', '#26463a'],
  ['#dfe9f3', '#b8c9dc', '#7f98b5', '#48617f'],
  ['#bfe3ee', '#7cc0d8', '#3d8bab', '#1f4e66'],
  ['#fbe7b2', '#c6d38a', '#7da05a', '#44663c'],
  ['#fcb69f', '#d9767a', '#8a4a6b', '#3e2a4f'],
];
const dibujar = (pagina: Page, colores: string[]) =>
  pagina.evaluate((c) => {
    const [ancho, alto] = [960, 640];
    const lienzo = Object.assign(document.createElement('canvas'), { width: ancho, height: alto });
    const g = lienzo.getContext('2d')!;
    const cielo = g.createLinearGradient(0, 0, 0, alto);
    cielo.addColorStop(0, c[0]!);
    cielo.addColorStop(1, '#ffffff');
    g.fillStyle = cielo;
    g.fillRect(0, 0, ancho, alto);
    g.fillStyle = 'rgba(255, 255, 255, .85)';
    g.beginPath();
    g.arc(700, 170, 58, 0, 7);
    g.fill();
    c.slice(1).forEach((color, fila) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, alto);
      for (let x = 0; x <= ancho; x += 6) {
        const y = 300 + fila * 105 - Math.abs(Math.sin(x / (170 - fila * 28) + fila * 1.7)) * (150 - fila * 32) - Math.sin(x / 23 + fila) * 7;
        g.lineTo(x, y);
      }
      g.lineTo(ancho, alto);
      g.fill();
    });
    return lienzo.toDataURL('image/png').split(',')[1]!;
  }, colores);

const navegador = await chromium.launch({ channel: 'msedge' });
try {
  const lienzo = await navegador.newPage();
  const fotos: Record<string, Buffer> = {};
  for (let i = 0; i < FOTOS.length; i++) fotos[rutaDeFoto(i)] = Buffer.from(await dibujar(lienzo, PALETAS[i]!), 'base64');
  const carpeta = crearCarpeta(join(TRABAJO, 'Senderistas de ejemplo'), { 'result.json': aJson(excursion()), ...fotos, ...OTROS_ADJUNTOS });

  /** En WebP ocupan la mitad que en PNG. */
  const guardar = async (pagina: Page, nombre: string) => {
    const png = (await pagina.screenshot()).toString('base64');
    const webp = await lienzo.evaluate(async (datos) => {
      const imagen = await createImageBitmap(await (await fetch(`data:image/png;base64,${datos}`)).blob());
      const salida = Object.assign(document.createElement('canvas'), { width: imagen.width, height: imagen.height });
      salida.getContext('2d')!.drawImage(imagen, 0, 0);
      return salida.toDataURL('image/webp', 0.9).split(',')[1]!;
    }, png);
    writeFileSync(join(DESTINO, `${nombre}.webp`), Buffer.from(webp, 'base64'));
  };
  const abrir = async (ancla: string, tamano = { width: 1280, height: 860 }) => {
    const pagina = await navegador.newPage({ viewport: tamano, locale: 'es-ES', reducedMotion: 'reduce' });
    await pagina.goto(`${APP}${ancla}`);
    return pagina;
  };
  const conChat = async (ancla: string, tamano?: { width: number; height: number }) => {
    const pagina = await abrir(ancla, tamano);
    await pagina.locator('[data-prueba="carpeta"]').setInputFiles(carpeta);
    await pagina.locator('.tarjeta').first().waitFor();
    return pagina;
  };
  const pestana = (pagina: Page, n: number) => pagina.locator('.categorias-tira button').nth(n).click();
  const alFinal = async (pagina: Page) => {
    await pestana(pagina, 1);
    await pagina.locator('.lector-barra .redondo').nth(1).click();
    await pagina.locator('.conversacion').getByText('chocolate').count();
    await pagina.locator('.conversacion').evaluate((c) => (c.scrollTop = c.scrollHeight));
  };
  const reposar = (pagina: Page) => pagina.waitForTimeout(1200);

  const inicio = await abrir('');
  await reposar(inicio);
  await guardar(inicio, 'inicio');

  const galeria = await conChat('');
  await reposar(galeria);
  await guardar(galeria, 'galeria');

  const lector = await conChat('');
  await pestana(lector, 1);
  await lector.locator('[data-prueba="buscar-mensaje"]').fill('cima al llegar');
  await lector.locator('.hallazgo').last().click();
  await lector.evaluate(() => scrollTo(0, 0));
  await reposar(lector);
  await guardar(lector, 'lector');

  const analisis = await conChat('');
  await pestana(analisis, 2);
  await analisis.locator('[data-prueba="barras"]').waitFor();
  await analisis.locator('[data-prueba="calor"]').scrollIntoViewIfNeeded();
  await analisis.evaluate(() => scrollTo(0, 330));
  await reposar(analisis);
  await guardar(analisis, 'analisis');

  const oscuro = await conChat('#en-oscuro');
  await alFinal(oscuro);
  await reposar(oscuro);
  await guardar(oscuro, 'tema-oscuro');
} finally {
  await navegador.close();
}
