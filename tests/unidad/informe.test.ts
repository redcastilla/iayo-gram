import { createHash, randomBytes } from 'node:crypto';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import type { Dibujar } from '../../src/exportar/pdf.ts';
import { Sha256, huellaDe } from '../../src/informe/huella.ts';
import { referenciasDe } from '../../src/informe/referencias.ts';
import type { Informe } from '../../src/informe/tipos.ts';
import { normalizarMensaje } from '../../src/formatos/json/mensajes.ts';
import { ErrorApp } from '../../src/modelo/errores.ts';
import { Servicio, type Opciones } from '../../src/worker/servicio.ts';
import { ADJUNTOS_INFORME, CHAT_INFORME, archivosDeInforme } from '../sinteticos/informe.ts';
import { aJson, chat, chatGrande, cuenta, mensaje, type Crudo } from '../sinteticos/generador.ts';
import { chatEnHtml } from '../sinteticos/html.ts';
import { interprete } from '../sinteticos/interprete.ts';

const dibujar: Dibujar = (_, { color }) => ({
  ancho: 8, alto: 1, izquierda: 0, base: 1, escala: 8, avance: 1,
  ...(color ? { color: { rgb: new Uint8Array(24), alfa: new Uint8Array(8) } } : { mascara: new Uint8Array(1) }),
});
const huellaExterna = (datos: Uint8Array | string) => createHash('sha256').update(datos).digest('hex');
const bytesDe = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

async function informar(archivos: Record<string, Buffer | string>, { conTexto = true, cual = 0, opciones = {} }: { conTexto?: boolean; cual?: number; opciones?: Opciones } = {}, tocar?: (f: File, ruta: string) => void) {
  const servicio = new Servicio(interprete);
  const sueltos = Object.entries(archivos).map(([ruta, datos]) => {
    const archivo = new File([typeof datos === 'string' ? datos : new Uint8Array(datos)], ruta.split('/').at(-1)!);
    tocar?.(archivo, ruta);
    return { ruta, archivo };
  });
  const { chats } = await servicio.abrir({ tipo: 'archivos', archivos: sueltos });
  const informe = await servicio.informe(chats[cual]!.clave, chats[cual]!.nombre ?? 'Sin nombre', { conTexto }, opciones, dibujar);
  return { informe, manifest: JSON.parse(await informe.manifest.blob.text()), crudo: await informe.manifest.blob.text() };
}

async function textoPdf(informe: Informe, cual = 0) {
  const pdf = await getDocument({ data: await bytesDe(informe.pdf[cual]!.blob), verbosity: 0 }).promise;
  let texto = '';
  let enlaces = 0;
  let ancho = 0;
  for (let i = 1; i <= pdf.numPages; i++) {
    const pagina = await pdf.getPage(i);
    ancho = pagina.getViewport({ scale: 1 }).width;
    texto += (await pagina.getTextContent()).items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : '') : '')).join('');
    enlaces += (await pagina.getAnnotations()).length;
  }
  const paginas = pdf.numPages;
  await pdf.loadingTask.destroy();
  return { texto, enlaces, ancho, paginas };
}

const deTexto = (texto: string, campos: Crudo = {}) =>
  referenciasDe(normalizarMensaje(mensaje(1, { text: texto, text_entities: [{ type: 'plain', text: texto }], ...campos }) as never, { buscar: () => null, campoDesconocido: () => undefined }));
const valores = (texto: string, campos?: Crudo) => deTexto(texto, campos).map((r) => `${r.tipo} ${r.valor}`);

describe('huella SHA-256', () => {
  it('coincide con la de Node en todos los tamaños de relleno y por trozos irregulares', () => {
    for (let n = 0; n <= 200; n++) {
      const datos = randomBytes(n);
      expect(new Sha256().anadir(datos).cerrar(), `${n} bytes`).toBe(huellaExterna(datos));
    }
    const datos = randomBytes(300_000);
    const sha = new Sha256();
    for (let i = 0, paso = 1; i < datos.length; i += paso, paso = (paso * 7 + 3) % 1000 + 1) sha.anadir(datos.subarray(i, i + paso));
    expect(sha.cerrar()).toBe(huellaExterna(datos));
  });

  it('da lo mismo con la función del navegador que por bloques, y se puede cancelar', async () => {
    const datos = randomBytes(9_000_000);
    const blob = new Blob([datos]);
    let leidos = 0;
    expect(await huellaDe(blob)).toBe(huellaExterna(datos));
    expect(await huellaDe(blob, { entero: 0, alAvanzar: (n) => (leidos += n) })).toBe(huellaExterna(datos));
    expect(leidos).toBe(datos.length);
    const control = new AbortController();
    await expect(huellaDe(blob, { entero: 0, senal: control.signal, alAvanzar: () => control.abort() })).rejects.toThrow('cancelado');
  });
});

describe('referencias en el texto', () => {
  it('encuentra direcciones, dominios e IP, sin los signos de la frase', () => {
    expect(valores('Mira (https://a.example/x_(y)?q=1), y www.b.example.')).toEqual(['url https://a.example/x_(y)?q=1', 'dominio a.example', 'url www.b.example', 'dominio www.b.example']);
    expect(valores('ftp://203.0.113.9:21/f y http://[2001:db8::1]:80/')).toEqual(['url ftp://203.0.113.9:21/f', 'ipv4 203.0.113.9', 'url http://[2001:db8::1]:80/', 'ipv6 2001:db8::1']);
    expect(valores('Desde 198.51.100.7, fe80::1 o ::1. Escribe a yo@correo.example o mira c.example/ruta')).toEqual([
      'ipv6 fe80::1', 'ipv6 ::1', 'ipv4 198.51.100.7', 'dominio correo.example', 'dominio c.example', 'url c.example/ruta',
    ]);
  });

  it('no confunde horas, versiones, fechas, importes ni nombres de archivo', () => {
    for (const texto of ['A las 10:20:30 o 18:30', 'Son 1.234.567 € y 300.1.1.1', 'el 01.02.2026', 'v1.2.3.4', '1.2.3.4.5', 'Fin.Vale, seguimos', 'abre notas.md y guion.py', 'std::vector y a::', '12:34:56:78', 'http:// nada', 'boda.mp4'])
      expect(valores(texto), texto).toEqual([]);
  });

  it('reconoce los hashes por su longitud, y solo si parecen hexadecimales', () => {
    const hex = (n: number) => 'a1'.repeat(n / 2);
    expect(valores([32, 40, 64, 128].map(hex).join(' '))).toEqual([`md5 ${hex(32)}`, `sha1 ${hex(40)}`, `sha256 ${hex(64)}`, `sha512 ${hex(128)}`]);
    expect(valores(`${hex(34)} ${'1'.repeat(32)} ${'g'.repeat(32)} x${hex(32)}`)).toEqual([]);
  });

  it('señala lo que está tras un enlace, y acepta como dominio lo que Telegram marcó', () => {
    const entidades = [{ type: 'text_link', text: 'banco.example', href: 'http://203.0.113.5/x' }, { type: 'plain', text: ' o ' }, { type: 'link', text: 'algo.md' }];
    const r = deTexto('', { text: entidades, text_entities: entidades });
    expect(r.filter((x) => x.oculta).map((x) => x.valor)).toEqual(['http://203.0.113.5/x', '203.0.113.5']);
    expect(r.filter((x) => !x.oculta).map((x) => x.valor)).toEqual(['banco.example', 'algo.md']);
  });
});

describe('informe técnico', () => {
  it('manifest.json lleva las huellas de los archivos y del PDF, y enlaza mensajes, adjuntos y archivos', async () => {
    const archivos = archivosDeInforme();
    const { informe, manifest } = await informar(archivos);
    expect(manifest.archivos).toHaveLength(Object.keys(archivos).length);
    for (const a of manifest.archivos) {
      expect(a.sha256, a.ruta).toBe(huellaExterna(archivos[a.ruta]!));
      expect(a.tamano).toBe(archivos[a.ruta]!.length);
    }
    expect(manifest.pdf[0].sha256).toBe(huellaExterna(await bytesDe(informe.pdf[0]!.blob)));
    expect(informe.manifest.sha256).toBe(huellaExterna(await bytesDe(informe.manifest.blob)));
    expect(manifest.origen).toMatchObject({ tipo: 'archivos', sha256: null, formato: 'json', zonasHorarias: ['UTC+02:00'], archivosDeOtrosChats: 0 });
    expect(manifest.mensajes).toHaveLength(18);
    expect(manifest.mensajes[4]).toMatchObject({ numero: 'M-0005', id: 105, fecha: '2026-09-01T10:09:00+02:00', autor: { id: 'user1002' }, respondeA: { id: 104, numero: 'M-0004' } });
    expect(manifest.mensajes[16].respondeA).toEqual({ id: 90, chat: null, numero: null });
    const usos = Object.fromEntries(manifest.archivos.map((a: { ruta: string; uso: string; mensajes: string[] }) => [a.ruta.split('/').at(-1), [a.uso, a.mensajes]]));
    expect(usos['Contrato alquiler (borrador).pdf']).toEqual(['adjunto', ['M-0011']]);
    expect(usos['notas sueltas.txt']).toEqual(['sin_citar', []]);
    expect(usos['photo_1@01-09-2026_10-06-00_thumb.jpg']![0]).toBe('miniatura');
    expect(manifest.adjuntos.find((a: { mensaje: string }) => a.mensaje === 'M-0008')).toMatchObject({ estado: 'demasiado_grande', archivo: null });
    // La huella que cita un mensaje es la del archivo adjunto.
    const contrato = manifest.archivos.find((a: { ruta: string }) => a.ruta.endsWith('.pdf'));
    expect(manifest.referencias.find((r: { tipo: string }) => r.tipo === 'sha256')).toMatchObject({ valor: contrato.sha256, mensajes: ['M-0012'] });
    expect(manifest.limites.at(-1)).toBe('Para aportarlo como prueba puede hacer falta un peritaje informático.');
  });

  it('el PDF va apaisado, con texto seleccionable, sin enlaces que pulsar y con los límites', async () => {
    const { informe } = await informar(archivosDeInforme());
    const { texto, enlaces, ancho } = await textoPdf(informe);
    expect(ancho).toBe(842);
    expect(enlaces).toBe(0);
    for (const titulo of ['1. Origen e integridad', '2. Participantes', '3. Cronología', '4. Adjuntos', '5. Inventario de archivos', '6. Referencias en los mensajes', '7. Límites']) expect(texto).toContain(titulo);
    expect(texto).toContain(huellaExterna(ADJUNTOS_INFORME['files/Contrato alquiler (borrador).pdf']!));
    expect(texto).toContain('puede hacer falta un peritaje informático');
    expect(texto).toContain('user1002');
  });

  it('sin el texto, no sale lo escrito ni el contexto, pero sí las referencias', async () => {
    const { informe, crudo, manifest } = await informar(archivosDeInforme(), { conTexto: false });
    const { texto } = await textoPdf(informe);
    for (const escrito of ['girasol', 'La fianza', 'Quién va a la visita', 'Plaza Inventada', 'Última oportunidad']) {
      expect(crudo).not.toContain(escrito);
      expect(texto).not.toContain(escrito);
    }
    expect(texto).toContain('203.0.113.45');
    expect(texto).toContain('El texto de los mensajes no se ha incluido');
    expect(manifest.incluyeTexto).toBe(false);
    expect(manifest.referencias.every((r: { contexto: unknown }) => r.contexto === null)).toBe(true);
  });

  it('en una cuenta completa no nombra los archivos ni las personas de otros chats', async () => {
    const con = (n: number, quien: string) => chat([mensaje(1, { from: quien, from_id: `user${n}`, photo: `chats/chat_${n}/photos/a.jpg` })], { name: `Chat ${n}`, id: n });
    const archivos = {
      'result.json': aJson(cuenta([con(1, 'Persona Una'), con(2, 'Persona Ajena')])),
      'chats/chat_1/photos/a.jpg': 'una', 'chats/chat_1/files/suelto.txt': 'x', 'chats/chat_2/photos/a.jpg': 'dos', 'chats/chat_10/files/otro.txt': 'y',
    };
    const { crudo, manifest } = await informar(archivos);
    expect(manifest.archivos.map((a: { ruta: string }) => a.ruta)).toEqual(['result.json', 'chats/chat_1/photos/a.jpg', 'chats/chat_1/files/suelto.txt']);
    expect(manifest.origen.archivosDeOtrosChats).toBe(2);
    expect(crudo).not.toMatch(/Ajena|chat_2|chat_10/);
  });

  it('un archivo que no se puede leer se indica, y el informe sigue', async () => {
    const { informe, manifest } = await informar(archivosDeInforme(), {}, (f, ruta) => {
      if (ruta.startsWith('voice_messages/')) f.arrayBuffer = () => Promise.reject(new DOMException('', 'NotReadableError'));
    });
    expect(manifest.archivos.filter((a: { sha256: string | null }) => a.sha256 === null).map((a: { ruta: string }) => a.ruta)).toEqual(['voice_messages/audio_1@02-09-2026_09-20-00.wav']);
    expect((await textoPdf(informe)).texto).toContain('No se ha podido leer');
  });

  it('en HTML inventaría las páginas e indica que faltan los identificadores', async () => {
    const { informe, manifest } = await informar({ ...chatEnHtml(CHAT_INFORME), ...ADJUNTOS_INFORME, 'css/style.css': 'a{}', 'images/back.png': 'x', 'images/mia.jpg': 'y' });
    const usos = Object.fromEntries(manifest.archivos.map((a: { ruta: string; uso: string }) => [a.ruta, a.uso]));
    expect(usos).toMatchObject({ 'css/style.css': 'formato', 'images/back.png': 'formato', 'images/mia.jpg': 'sin_citar', 'files/notas sueltas.txt': 'sin_citar' });
    expect(manifest.origen.formato).toBe('html');
    expect(manifest.archivos[0]).toMatchObject({ ruta: 'messages.html', uso: 'datos' });
    expect(manifest.participantes.map((p: { id: unknown }) => p.id)).toEqual([null, null, null]);
    expect(manifest.referencias.map((r: { valor: string }) => r.valor)).toContain('203.0.113.45');
    expect((await textoPdf(informe)).texto).toContain('no trae el identificador');
  });

  it('se divide cada 5.000 mensajes, y al cancelar no entrega nada', async () => {
    const archivos = { 'result.json': aJson(chatGrande(5_200)) };
    const { informe, manifest } = await informar(archivos);
    expect(manifest.pdf.map((p: { mensajes: string[] }) => p.mensajes)).toEqual([['M-0001', 'M-5000'], ['M-5001', 'M-5200']]);
    expect(manifest.mensajes).toHaveLength(5_200);
    const segunda = (await textoPdf(informe, 1)).texto;
    expect(segunda).toContain('Parte 2 de 2');
    expect(segunda).toContain('3. Cronología');
    expect(segunda).toContain('7. Límites');
    const control = new AbortController();
    const opciones = { senal: control.signal, alProgresar: ({ fase, hechos }: { fase: string; hechos: number }) => void (fase === 'exportando' && hechos > 1000 && control.abort()) };
    await expect(informar(archivos, { opciones })).rejects.toThrow(ErrorApp);
  });
});
