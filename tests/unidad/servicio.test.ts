import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js/lib/zip-core.js';
import { describe, expect, it } from 'vitest';
import { origenDe } from '../../src/fuentes/entrada.ts';
import type { ArchivoSuelto } from '../../src/fuentes/coleccion.ts';
import { Servicio, type Origen, type Progreso } from '../../src/worker/servicio.ts';
import { aJson, chat, chatGrande, cuenta, mensaje } from '../sinteticos/generador.ts';

/** Estos tests solo abren JSON. */
const interprete = { pagina: async () => null, indice: async () => null };

const suelto = (ruta: string, contenido = 'x'): ArchivoSuelto => ({
  ruta,
  archivo: new File([contenido], ruta.split('/').at(-1)!),
});
const carpeta = (archivos: Record<string, string>): Origen => ({
  tipo: 'archivos',
  archivos: Object.entries(archivos).map(([ruta, contenido]) => suelto(ruta, contenido)),
});

async function zip(archivos: Record<string, string>, password?: string): Promise<Origen> {
  const escritor = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
  for (const [ruta, contenido] of Object.entries(archivos)) {
    await escritor.add(ruta, new TextReader(contenido), password ? { password } : {});
  }
  return { tipo: 'zip', zip: new File([await escritor.close()], 'exportacion.zip') };
}

const CON_ADJUNTOS = {
  'Chat/result.json': aJson(
    chat([
      mensaje(1, { photo: 'photos/a.jpg' }),
      mensaje(2, { file: 'files/Año.pdf', file_name: 'Año.pdf' }),
      mensaje(3, { file: 'files/falta.pdf' }),
      mensaje(4, { file: '../../fuera.txt' }),
      mensaje(5, { file: '(File exceeds maximum size. Change data exporting settings to download.)', media_type: 'video_file' }),
    ]),
  ),
  'Chat/photos/a.jpg': 'foto',
  'Chat/photos/a_thumb.jpg': 'mini',
  // Nombre en forma descompuesta y con otras mayúsculas, como puede llegar de macOS o Windows.
  'Chat/files/AN\u0303O.pdf': 'pdf',
};

describe('abrir una exportación', () => {
  it.each([
    ['carpeta', async () => carpeta(CON_ADJUNTOS)],
    ['ZIP', () => zip(CON_ADJUNTOS)],
  ])('%s: relaciona los adjuntos con sus archivos', async (_nombre, origen) => {
    const servicio = new Servicio(interprete);
    const { chats, archivos } = await servicio.abrir(await origen());
    expect(archivos).toBe(4);
    expect(chats).toEqual([
      { clave: '0-0', nombre: 'Grupo sintético', tipo: 'private_group', id: '4242', abandonado: false, mensajes: 5 },
    ]);
    const ficha = await servicio.abrirChat('0-0');
    expect(ficha.mensajes).toBe(5);
    expect(ficha.estados).toEqual({ disponible: 2, no_encontrado: 1, ruta_rechazada: 1, demasiado_grande: 1 });
    expect(ficha.adjuntos).toEqual([
      { clase: 'documento', total: 3, disponibles: 1 },
      { clase: 'foto', total: 1, disponibles: 1 },
      { clase: 'video', total: 1, disponibles: 0 },
    ]);
    expect(ficha.avisos).toEqual([{ codigo: 'rutas_rechazadas', cantidad: 1 }]);

    const [foto, pdf] = await servicio.mensajes('0-0', 0, 2);
    expect(await (await servicio.archivo(foto!.adjuntos[0]!.ruta!)).text()).toBe('foto');
    expect(await (await servicio.archivo(pdf!.adjuntos[0]!.ruta!)).text()).toBe('pdf');
  });

  it('abre solo result.json, sin adjuntos', async () => {
    const servicio = new Servicio(interprete);
    await servicio.abrir(origenDe([suelto('result.json', CON_ADJUNTOS['Chat/result.json'])]));
    expect((await servicio.abrirChat('0-0')).estados).toMatchObject({ no_encontrado: 3 });
  });

  it('abre una cuenta completa y chats sin nombre', async () => {
    const servicio = new Servicio(interprete);
    const { chats } = await servicio.abrir(
      carpeta({
        'result.json': aJson(
          cuenta(
            [chat([mensaje(1)], { name: undefined, type: 'saved_messages' }), chat([mensaje(1), mensaje(2)], { name: null, type: 'personal_chat' })],
            [chat([mensaje(1)], { type: 'tipo_nuevo' })],
          ),
        ),
      }),
    );
    expect(chats.map((c) => [c.nombre, c.tipo, c.mensajes, c.abandonado])).toEqual([
      [null, 'saved_messages', 1, false],
      [null, 'personal_chat', 2, false],
      ['Grupo sintético', 'desconocido', 1, true],
    ]);
    expect((await servicio.abrirChat('0-1')).mensajes).toBe(2);
  });

  it('con JSON y HTML usa el JSON y lo avisa', async () => {
    const { chats, avisos } = await new Servicio(interprete).abrir(carpeta({ ...CON_ADJUNTOS, 'Chat/messages.html': '<html>' }));
    expect(chats).toHaveLength(1);
    expect(avisos).toEqual([{ codigo: 'tambien_html', cantidad: 1 }]);
  });

  it('avisa si el JSON está cortado', async () => {
    const json = CON_ADJUNTOS['Chat/result.json'];
    const { avisos } = await new Servicio(interprete).abrir(carpeta({ 'result.json': json.slice(0, -40) }));
    expect(avisos).toEqual([{ codigo: 'json_incompleto', cantidad: 1 }]);
  });

  it('descarta las rutas peligrosas de un ZIP sin perder el resto', async () => {
    const { archivos, avisos } = await new Servicio(interprete).abrir(
      await zip({ 'result.json': CON_ADJUNTOS['Chat/result.json'], '../fuera.txt': 'x', '/absoluta.txt': 'x' }),
    );
    expect(archivos).toBe(1);
    expect(avisos).toEqual([{ codigo: 'zip_rutas_rechazadas', cantidad: 2 }]);
  });
});

describe('errores', () => {
  it.each<[string, () => Origen | Promise<Origen>]>([
    ['sin_exportacion', () => carpeta({ 'foto.jpg': 'x', 'otra.txt': 'x' })],
    ['json_no_valido', () => carpeta({ 'result.json': 'no es json' })],
    ['sin_chats', () => carpeta({ 'result.json': '{"a":1}' })],
    ['zip_danado', () => ({ tipo: 'zip', zip: new File(['esto no es un zip'], 'a.zip') })],
    ['zip_cifrado', () => zip({ 'result.json': '{}' }, 'clave')],
    ['sin_archivos', () => zip({})],
    ['varios_zip', () => origenDe([suelto('a.zip'), suelto('b.zip')])],
  ])('%s', async (codigo, origen) => {
    await expect((async () => new Servicio(interprete).abrir(await origen()))()).rejects.toMatchObject({ codigo });
  });

  it('un ZIP adjunto dentro de una carpeta no se confunde con la exportación', () => {
    expect(origenDe([suelto('Chat/result.json'), suelto('Chat/files/a.zip')]).tipo).toBe('archivos');
  });

  it('si falla o se cancela, lo abierto antes sigue disponible', async () => {
    const servicio = new Servicio(interprete);
    await servicio.abrir(carpeta(CON_ADJUNTOS));
    await expect(servicio.abrir(carpeta({ 'result.json': '[]' }))).rejects.toMatchObject({ codigo: 'json_no_valido' });
    const control = new AbortController();
    control.abort();
    await expect(servicio.abrir(carpeta(CON_ADJUNTOS), { senal: control.signal })).rejects.toMatchObject({ codigo: 'cancelado' });
    expect((await servicio.abrirChat('0-0')).mensajes).toBe(5);
  });
});

describe('chat de 100.000 mensajes', () => {
  it('se abre y da acceso a cualquier tramo', async () => {
    const datos = chatGrande(100_000);
    const servicio = new Servicio(interprete);
    const fases = new Set<Progreso['fase']>();
    const { chats } = await servicio.abrir(carpeta({ 'result.json': aJson(datos) }), {
      alProgresar: (p) => fases.add(p.fase),
    });
    expect(chats[0]!.mensajes).toBe(100_000);
    const ficha = await servicio.abrirChat('0-0', { alProgresar: (p) => fases.add(p.fase) });
    expect(ficha).toMatchObject({ mensajes: 100_000, estados: { no_encontrado: 5000 }, avisos: [] });
    expect([...fases]).toEqual(['abriendo', 'indexando', 'leyendo']);
    for (const desde of [0, 49_999, 99_990]) {
      const tramo = await servicio.mensajes('0-0', desde, desde + 10);
      expect(tramo.map((m) => m.id)).toEqual(Array.from({ length: 10 }, (_, i) => desde + i + 1));
    }
    expect(await servicio.mensajes('0-0', 99_999, 200_000)).toHaveLength(1);
    expect(await servicio.mensajes('0-0', -5, 1)).toHaveLength(1);
  });
});
