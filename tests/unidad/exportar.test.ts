import { BlobReader, TextWriter, ZipReader } from '@zip.js/zip.js/lib/zip-core.js';
import { JSDOM } from 'jsdom';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOTOS_POR_PARTE, POR_PARTE, type Medios } from '../../src/exportar/chat.ts';
import { ordenVisual, partirEnLineas, type Dibujar } from '../../src/exportar/pdf.ts';
import { celda } from '../../src/exportar/texto.ts';
import type { Alcance, Formato, PedidoExportacion } from '../../src/exportar/tipos.ts';
import { VERSION } from '../../src/version.ts';
import { Servicio } from '../../src/worker/servicio.ts';
import { ADJUNTOS_CONVERSACION, CONVERSACION } from '../sinteticos/conversacion.ts';
import { INICIO, aJson, chat, cuenta, mensaje, type Crudo } from '../sinteticos/generador.ts';
import { interprete } from '../sinteticos/interprete.ts';

const HOY = Math.floor((INICIO + 7200) / 86_400);

/** Sin navegador no se puede dibujar: basta con saber qué se pide. */
const dibujar: Dibujar = (texto, { color }) => ({
  ancho: 8, alto: 1, izquierda: 0, base: 1, escala: 8, avance: [...texto].length > 3 ? 5 : 1,
  ...(color ? { color: { rgb: new Uint8Array(24), alfa: new Uint8Array(8) } } : { mascara: new Uint8Array(1) }),
});
/** JPEG de 1×1. */
const JPEG = new Uint8Array(Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64'));
const medios: Medios = { dibujar, foto: async () => ({ jpeg: JPEG, ancho: 1, alto: 1 }) };

async function abrir(datos: unknown, adjuntos: Record<string, Buffer | string> = {}) {
  const servicio = new Servicio(interprete);
  const archivos = Object.entries({ 'result.json': aJson(datos), ...adjuntos }).map(([ruta, contenido]) => ({
    ruta,
    archivo: new File([typeof contenido === 'string' ? contenido : new Uint8Array(contenido)], ruta.split('/').at(-1)!),
  }));
  return { servicio, chats: (await servicio.abrir({ tipo: 'archivos', archivos })).chats };
}

async function exportar(datos: unknown, formatos: Formato[], cambios: { alcance?: Alcance; fotos?: boolean; ocultas?: string[]; medios?: Partial<Medios>; adjuntos?: Record<string, Buffer | string> } = {}) {
  const { servicio, chats } = await abrir(datos, cambios.adjuntos);
  const varios = chats.length > 1;
  const pedido: PedidoExportacion = {
    chats: chats.map((c, i) => ({ chat: c, titulo: c.nombre ?? 'Sin nombre', carpeta: varios ? `Chat ${i + 1}` : null, alcance: cambios.alcance ?? { tipo: 'todo' }, ocultas: cambios.ocultas ?? [] })),
    formatos,
    fotos: cambios.fotos ?? true,
  };
  return servicio.exportar(pedido, undefined, {}, { ...medios, ...cambios.medios });
}

const texto = async (datos: unknown, formato: Formato, cambios?: Parameters<typeof exportar>[2]) => {
  const { archivo, extension } = await exportar(datos, [formato], cambios);
  expect(extension).toBe(`.${formato}`);
  // `text()` quitaría la marca del principio.
  return Buffer.from(await archivo!.arrayBuffer()).toString('utf8');
};
const documento = (html: string) => new JSDOM(html).window.document;

async function abrirZip(zip: Blob) {
  const salida = new Map<string, string>();
  for (const e of await new ZipReader(new BlobReader(zip)).getEntries()) if (!e.directory) salida.set(e.filename, await e.getData(new TextWriter()));
  return salida;
}

async function leerPdf(blob: Blob) {
  const pdf = await getDocument({ data: new Uint8Array(await blob.arrayBuffer()), verbosity: 0 }).promise;
  const paginas: string[] = [];
  const enlaces: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const pagina = await pdf.getPage(i);
    paginas.push((await pagina.getTextContent()).items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : '') : '')).join(''));
    for (const a of await pagina.getAnnotations()) enlaces.push(a.url as string);
  }
  const datos = (await pdf.getMetadata()).info as { Title: string };
  await pdf.loadingTask.destroy();
  return { paginas, enlaces, titulo: datos.Title };
}

/** Lector de CSV con las reglas de Excel. */
function leerCsv(csv: string): string[][] {
  const filas: string[][] = [[]];
  for (const [, conComillas, suelta, fin] of csv.matchAll(/(?:"((?:[^"]|"")*)"|([^;"\r\n]*))(;|\r\n|$)/g)) {
    filas.at(-1)!.push(conComillas?.replaceAll('""', '"') ?? suelta!);
    if (fin === '\r\n') filas.push([]);
    if (fin === '') break;
  }
  return filas.filter((f) => f.length > 1);
}

const ATAQUE = '</style></title><img src=x onerror="alert(1)"><script>alert(2)</script>\'"&';
const MALICIOSO = chat(
  [
    mensaje(1, { text: ATAQUE, from: ATAQUE, forwarded_from: ATAQUE, via_bot: ATAQUE, author: ATAQUE }),
    mensaje(2, { text: [{ type: 'text_link', text: 'pulsa', href: 'javascript:alert(3)' }], text_entities: [{ type: 'text_link', text: 'pulsa', href: 'javascript:alert(3)' }] }),
    mensaje(3, { text: [{ type: 'text_link', text: 'x', href: 'https://ejemplo.test/"onmouseover="alert(4)' }], text_entities: [{ type: 'text_link', text: 'x', href: 'https://ejemplo.test/"onmouseover="alert(4)' }] }),
    mensaje(4, { text: '', file: 'files/x', file_name: ATAQUE }),
    mensaje(5, { text: '', poll: { question: ATAQUE, closed: false, total_voters: 1, answers: [{ text: ATAQUE, voters: 1, chosen: true }] } }),
    mensaje(6, { reply_to_message_id: 1, reactions: [{ type: 'emoji', count: 1, emoji: ATAQUE }] }),
    ...['pre', 'code', 'spoiler', 'blockquote', 'email', 'link', 'mention'].map((type, i) => mensaje(i + 7, { text: [{ type, text: ATAQUE }], text_entities: [{ type, text: ATAQUE }] })),
  ],
  { name: ATAQUE },
);

describe('qué se exporta', () => {
  const contar = async (alcance: Alcance) => {
    const { servicio, chats } = await abrir(CONVERSACION, ADJUNTOS_CONVERSACION);
    return servicio.contar(chats[0]!.clave, alcance);
  };

  it('cuenta la conversación, los resultados, los marcadores y un intervalo de fechas', async () => {
    expect(await contar({ tipo: 'todo' })).toBe(1001);
    expect(await contar({ tipo: 'resultados', busqueda: 'reunion', persona: null })).toBe(1);
    expect(await contar({ tipo: 'resultados', busqueda: '', persona: 'user1001' })).toBeGreaterThan(200);
    expect(await contar({ tipo: 'marcadores', ids: [4, 2, 4, 99999] })).toBe(2);
    expect(await contar({ tipo: 'fechas', desde: HOY, hasta: HOY })).toBe(16);
    expect(await contar({ tipo: 'fechas', desde: HOY, hasta: HOY + 2 })).toBeGreaterThan(16);
    expect(await contar({ tipo: 'fechas', desde: HOY - 100, hasta: HOY + 100 })).toBe(1001);
    // Un día sin mensajes, y las fechas al revés.
    expect(await contar({ tipo: 'fechas', desde: HOY + 1, hasta: HOY + 1 })).toBe(0);
    expect(await contar({ tipo: 'fechas', desde: HOY + 2, hasta: HOY })).toBe(0);
  });

  it('el intervalo usa el día de la exportación, no el UTC, e incluye los dos extremos', async () => {
    // 23:30 del día 1 y 00:30 del día 2 en Madrid: en UTC son el mismo día.
    const en = (id: number, unix: number) => mensaje(id, { date: new Date((unix + 7200) * 1000).toISOString().slice(0, 19), date_unixtime: String(unix) });
    const noche = HOY * 86_400 + 21.5 * 3600;
    const datos = chat([en(1, noche), en(2, noche + 3600), { id: 3, type: 'unsupported' }, en(4, noche + 86_400 + 3600)]);
    const ids = async (desde: number, hasta: number) => leerCsv(await texto(datos, 'csv', { alcance: { tipo: 'fechas', desde, hasta } })).slice(1).map((f) => f[0]);
    expect(await ids(HOY, HOY)).toEqual(['1']);
    // El que no tiene fecha va con el día del anterior.
    expect(await ids(HOY + 1, HOY + 1)).toEqual(['2', '3']);
    expect(await ids(HOY + 1, HOY + 2)).toEqual(['2', '3', '4']);
  });

  it('los documentos dicen qué contienen', async () => {
    const txt = await texto(CONVERSACION, 'txt', { alcance: { tipo: 'fechas', desde: HOY, hasta: HOY } });
    expect(txt).toContain('Vecinos sintéticos\r\n==================\r\nGrupo privado · Mensajes del 1 sept 2026 · 16 mensajes\r\n');
    expect(txt).toContain(`con IAyo Gram ${VERSION} (https://iayo.es)`);
    expect(await texto(CONVERSACION, 'txt', { alcance: { tipo: 'fechas', desde: HOY, hasta: HOY + 4 } })).toContain('Del 1 sept 2026 al 5 sept 2026');
    expect(await texto(CONVERSACION, 'txt', { alcance: { tipo: 'resultados', busqueda: 'reunión', persona: 'user1001' } })).toContain('Resultados de «reunión» · mensajes de Marc Prueba · 1 mensaje\r\nFechas: 1 sept 2026');
  });
});

describe('TXT', () => {
  it('escribe los mensajes con todo lo que llevan', async () => {
    const txt = await texto(CONVERSACION, 'txt', { adjuntos: ADJUNTOS_CONVERSACION });
    expect(txt).toContain('--- martes, 1 de septiembre de 2026 ---');
    expect(txt).toContain('* Laia Ejemplo creó el grupo «Vecinos sintéticos»');
    expect(txt).toContain('Formato: negrita y cursiva, banco-seguro.example (https://otro-sitio.example/entrar), trampa y el final es [Oculto: el mayordomo]');
    expect(txt).toMatch(/\[En respuesta a .+: Formato: negrita .*▒/);
    expect(txt).not.toMatch(/En respuesta a .*mayordomo/);
    expect(txt).toContain('[Reenviado de Canal de avisos]');
    expect(txt).toContain('[Reacciones: 👍 3]');
    expect(txt).toContain('[Vídeo: boda.mp4 (no disponible: supera el tamaño máximo elegido al exportar)]');
    expect(txt).toContain('– Sí: 3 votos (tu voto)');
    expect(txt).toContain('[Responde a un mensaje que no está en la exportación]');
    expect(txt).not.toContain('javascript:');
    expect(txt.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  });
});

describe('CSV', () => {
  it('va en UTF-8 con BOM y separado por punto y coma', async () => {
    const { archivo } = await exportar(chat([mensaje(1, { text: 'Mañana, 25 €; ¿vale?' })]), ['csv']);
    const bytes = new Uint8Array(await archivo!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    // Una sola marca, y todo lo demás UTF-8 válido.
    const csv = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    expect(csv.lastIndexOf('\ufeff')).toBe(0);
    expect(csv.split('\r\n')[0]).toBe('\ufeffIdentificador;Fecha;Hora;Zona horaria;Tipo;Autor;Identificador del autor;Texto;Responde a;Reenviado de;Editado;Adjuntos;Otro contenido;Reacciones');
    expect(csv.split('\r\n')[1]).toBe('1;2026-09-01;10:01:00;UTC+02:00;Mensaje;Marc Prueba;user1001;"Mañana, 25 €; ¿vale?";;;;;;');
  });

  it('una fila por mensaje, aunque el texto tenga comillas y saltos de línea', async () => {
    const dificil = 'Dijo "hola";\nadiós\r\n;"';
    const filas = leerCsv(await texto(chat([mensaje(1, { text: dificil }), mensaje(2)]), 'csv'));
    expect(filas).toHaveLength(3);
    expect(filas.every((f) => f.length === 14)).toBe(true);
    expect(filas[1]![7]).toBe(dificil);
    const todas = leerCsv(await texto(CONVERSACION, 'csv', { adjuntos: ADJUNTOS_CONVERSACION }));
    expect(todas).toHaveLength(1002);
    expect(todas.every((f) => f.length === 14)).toBe(true);
    expect(todas[3]!.slice(8, 11)).toEqual(['2', '', '2026-09-01 10:15:00']);
  });

  it('ningún texto del chat puede actuar como fórmula', () => {
    for (const peligro of ['=1+1', '+34', '-2', '@SUMA(A1)', '\t=1', '\r=1', '\n=1', '  =1', '\u0000=1', '＝1']) {
      expect(celda(peligro).replace(/^"/, ''), JSON.stringify(peligro)).toMatch(/^'/);
    }
    expect(celda('a=1')).toBe('a=1');
    expect(celda(-5)).toBe('-5');
  });

  it('también protege autores, archivos y encuestas', async () => {
    const f = '=HYPERLINK("https://malo.test")';
    const filas = leerCsv(await texto(chat([mensaje(1, { from: f, from_id: f, text: f, forwarded_from: f, file: '(File not included. Change data exporting settings to download.)', file_name: f, poll: { question: f, closed: false, total_voters: 0, answers: [] }, reactions: [{ type: 'emoji', count: 1, emoji: f }] })]), 'csv'));
    for (const valor of filas[1]!) expect(valor).not.toMatch(/^[=+\-@]/);
  });
});

describe('HTML', () => {
  it('nada del chat se convierte en código', async () => {
    const html = await texto(MALICIOSO, 'html');
    const doc = documento(html);
    expect(doc.querySelectorAll('script, img, iframe, object, form')).toHaveLength(0);
    for (const e of doc.querySelectorAll('*')) for (const { name } of e.attributes) expect(name).not.toMatch(/^on/);
    for (const a of doc.querySelectorAll('a')) expect(a.getAttribute('href')).toMatch(/^(https?:\/\/|mailto:|#m\d+$)/);
    expect(doc.title).toBe(ATAQUE);
    expect(doc.querySelector('#m1 .texto')!.textContent).toBe(ATAQUE);
    expect(doc.querySelectorAll('style')).toHaveLength(1);
  });

  it('funciona solo: sin conexiones, y el estilo autorizado por su hash', async () => {
    const html = await texto(CONVERSACION, 'html', { adjuntos: ADJUNTOS_CONVERSACION });
    const doc = documento(html);
    const politica = doc.querySelector('meta[http-equiv]')!.getAttribute('content')!;
    expect(politica).toMatch(/^default-src 'none'; img-src data:; style-src 'sha256-/);
    expect(politica).not.toContain('unsafe');
    const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(doc.querySelector('style')!.textContent!))).toString('base64');
    expect(politica).toContain(hash);
    for (const e of doc.querySelectorAll('[src]')) expect(e.getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/);
    expect(doc.querySelectorAll('[style]')).toHaveLength(0);
    expect(doc.querySelectorAll('article')).toHaveLength(1001);
    expect(doc.querySelector('.ia')!.textContent! + doc.querySelector('.yo')!.textContent!).toBe('IAyo');
  });

  it('pliega lo oculto y enlaza las respuestas', async () => {
    const doc = documento(await texto(CONVERSACION, 'html'));
    const oculto = doc.querySelector('#m2 details')!;
    expect(oculto.hasAttribute('open')).toBe(false);
    expect(oculto.textContent).toBe('Texto ocultoel mayordomo');
    expect(doc.querySelector('#m3 a.cita')!.getAttribute('href')).toBe('#m2');
    expect(doc.querySelector('#m3 .cita')!.textContent).not.toContain('mayordomo');
    // Si el original no está en el documento, no hay a dónde ir.
    const suelto = documento(await texto(CONVERSACION, 'html', { alcance: { tipo: 'marcadores', ids: [3] } }));
    expect(suelto.querySelector('#m3 a.cita')).toBeNull();
    expect(suelto.querySelector('#m3 .cita')!.textContent).toContain('Formato: negrita');
  });
});

describe('fotos', () => {
  const imagenes = async (cambios: Parameters<typeof exportar>[2]) => documento(await texto(CONVERSACION, 'html', { adjuntos: ADJUNTOS_CONVERSACION, ...cambios })).querySelectorAll('img').length;

  it('se incluyen o no, y nunca las de la papelera', async () => {
    expect(await imagenes({})).toBe(2);
    expect(await imagenes({ fotos: false })).toBe(0);
    const doc = documento(await texto(CONVERSACION, 'html', { adjuntos: ADJUNTOS_CONVERSACION, ocultas: ['photos/azul.png'] }));
    expect(doc.querySelectorAll('img')).toHaveLength(1);
    expect(doc.querySelector('#m6')!.textContent).toContain('no se incluye: está en la papelera');
  });

  it('una que no se puede leer se indica, y el resto sigue', async () => {
    const r = await exportar(CONVERSACION, ['html'], { adjuntos: ADJUNTOS_CONVERSACION, medios: { foto: async (ruta) => (ruta.includes('azul') ? Promise.reject(new Error('dañada')) : medios.foto(ruta)) } });
    expect(r.fallidas).toBe(1);
    const doc = documento(await r.archivo!.text());
    expect(doc.querySelectorAll('img')).toHaveLength(1);
    expect(doc.querySelector('#m6')!.textContent).toContain('no se ha podido leer la foto');
  });
});

describe('PDF', () => {
  it('el texto se puede leer, con acentos, euros, emojis y otros alfabetos', async () => {
    const dificil = 'Mañana, 25 € «sí» — ¿Qué? ÀÈÌ çñü 👩‍👩‍👧👍🏽 Привет 你好 ok';
    const { archivo } = await exportar(chat([mensaje(1, { text: dificil }), mensaje(2, { text: 'שלום עולם 2026' })], { name: 'Año «ñ» 🏡' }), ['pdf']);
    const { paginas, titulo } = await leerPdf(archivo!);
    expect(titulo).toBe('Año «ñ» 🏡');
    expect(paginas).toHaveLength(1);
    expect(paginas[0]).toContain(dificil);
    expect(paginas[0]).toContain('שלום עולם');
    expect(paginas[0]).toContain('IAyo Gram');
    expect(paginas[0]).toContain('Página 1 de 1');
  });

  it('pagina, enlaza solo a direcciones seguras y marca lo oculto', async () => {
    const { archivo } = await exportar(CONVERSACION, ['pdf'], { adjuntos: ADJUNTOS_CONVERSACION });
    const { paginas, enlaces } = await leerPdf(archivo!);
    expect(paginas.length).toBeGreaterThan(20);
    paginas.forEach((p, i) => expect(p).toContain(`Página ${i + 1} de ${paginas.length}`));
    const todo = paginas.join('\n').replace(/\s+/g, ' ');
    for (const id of [17, 500, 1000]) expect(todo).toContain(`Mensaje corriente ${id}.`);
    expect(todo).toContain('[Oculto: el mayordomo]');
    expect(todo).toContain('(lleva a otro-sitio.example)');
    expect(new Set(enlaces)).toEqual(new Set(['https://iayo.es/', 'https://otro-sitio.example/entrar']));
  });

  it('un contenido malicioso no rompe la estructura', async () => {
    const raro = 'a) >> endobj (\\ \u0000\u0007 \ud800 x';
    const { archivo } = await exportar(chat([mensaje(1, { text: raro, from: raro }), mensaje(2, { text: [{ type: 'link', text: 'https://ejemplo.test/a)(b\\' }], text_entities: [{ type: 'link', text: 'https://ejemplo.test/a)(b\\' }] })], { name: raro }), ['pdf']);
    const { paginas, enlaces } = await leerPdf(archivo!);
    expect(paginas[0]).toContain('a) >> endobj (\\');
    expect(enlaces).toContain('https://ejemplo.test/a)(b/');
    await leerPdf((await exportar(MALICIOSO, ['pdf'])).archivo!);
  });

  it('ordena las letras de derecha a izquierda como se ven', () => {
    expect(ordenVisual('אבג 12 דה').join('')).toBe('הד 12 גבא');
    expect(ordenVisual('dice אב y ya').join('')).toBe('dice בא y ya');
    expect(partirEnLineas([], 10)).toEqual([[]]);
  });
});

describe('partes y ZIP', () => {
  const largo = (cantidad: number, campos: Crudo = {}) => chat(Array.from({ length: cantidad }, (_, i) => mensaje(i + 1, campos)), { name: 'Largo' });

  it('divide HTML y PDF en partes enlazadas; TXT y CSV van enteros', async () => {
    const { archivo, extension } = await exportar(largo(POR_PARTE + 3), ['html', 'pdf', 'txt', 'csv']);
    expect(extension).toBe('.zip');
    const zip = await abrirZip(archivo!);
    expect([...zip.keys()]).toEqual(['Largo - parte 1.html', 'Largo - parte 1.pdf', 'Largo - parte 2.html', 'Largo - parte 2.pdf', 'Largo.txt', 'Largo.csv']);
    const [una, dos] = [1, 2].map((n) => documento(zip.get(`Largo - parte ${n}.html`)!)) as [Document, Document];
    expect([una, dos].map((d) => d.querySelectorAll('article').length)).toEqual([POR_PARTE, 3]);
    expect(una.querySelector('nav')!.textContent).toBe('Parte 1: mensajes 1 a 5.000Parte siguiente');
    expect(decodeURIComponent(una.querySelector('nav a')!.getAttribute('href')!)).toBe('Largo - parte 2.html');
    expect(dos.querySelector('nav')!.textContent).toBe('Parte 2: mensajes 5.001 a 5.003Parte anterior');
    expect(leerCsv(zip.get('Largo.csv')!)).toHaveLength(POR_PARTE + 4);
  });

  it('justo en el límite no crea una parte vacía', async () => {
    expect((await exportar(largo(POR_PARTE), ['html'])).extension).toBe('.html');
  });

  it('con muchas fotos, las partes son más cortas', async () => {
    const pesada = { jpeg: new Uint8Array(FOTOS_POR_PARTE / 3 + 1), ancho: 1, alto: 1 };
    const { archivo } = await exportar(largo(5, { photo: 'photos/a.jpg' }), ['html'], { adjuntos: { 'photos/a.jpg': 'x' }, medios: { foto: async () => pesada } });
    const nombres = [...(await abrirZip(archivo!)).keys()];
    expect(nombres).toEqual(['Largo - parte 1.html', 'Largo - parte 2.html', 'Largo - parte 3.html']);
  });

  it('una cuenta completa: cada chat en su carpeta', async () => {
    const { archivo } = await exportar(cuenta([chat([mensaje(1)], { name: 'Uno/..' }), chat([], { name: 'Vacío' })]), ['txt', 'html']);
    expect([...(await abrirZip(archivo!)).keys()]).toEqual(['Chat 1/Uno_.html', 'Chat 1/Uno_.txt', 'Chat 2/Vacío.html', 'Chat 2/Vacío.txt']);
  });

  it('escribe en la salida indicada, y se puede cancelar', async () => {
    const { servicio, chats } = await abrir(largo(600));
    const pedido: PedidoExportacion = { chats: [{ chat: chats[0]!, titulo: 'Largo', carpeta: null, alcance: { tipo: 'todo' }, ocultas: [] }], formatos: ['txt'], fotos: false };
    const { readable, writable } = new TransformStream<Uint8Array>();
    const [r, zip] = await Promise.all([servicio.exportar(pedido, writable, {}, medios), new Response(readable as ReadableStream<Uint8Array<ArrayBuffer>>).blob()]);
    expect(r).toEqual({ archivo: null, extension: '.zip', fallidas: 0 });
    expect([...(await abrirZip(zip)).keys()]).toEqual(['Largo.txt']);

    const control = new AbortController();
    const tarea = servicio.exportar(pedido, undefined, { senal: control.signal, alProgresar: ({ fase }) => fase === 'exportando' && control.abort() }, medios);
    await expect(tarea).rejects.toMatchObject({ codigo: 'cancelado' });
  });
});

it('la versión de los documentos es la del proyecto', () => {
  expect(VERSION).toBe((JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version);
});
