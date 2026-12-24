import { BlobReader, TextReader, Uint8ArrayWriter, ZipReader, ZipWriter, BlobWriter } from '@zip.js/zip.js/lib/zip-core.js';
import { describe, expect, it } from 'vitest';
import { Coleccion, coleccionDeArchivos, type EntradaArchivo } from '../../src/fuentes/coleccion.ts';
import { crearZip } from '../../src/worker/comprimir.ts';
import { buscarRepetidos } from '../../src/worker/repetidos.ts';
import { Servicio } from '../../src/worker/servicio.ts';
import { INICIO, aJson, chat, mensaje } from '../sinteticos/generador.ts';

/** Archivos que apuntan qué bytes se leen de ellos. */
function vigilados(contenidos: Record<string, Uint8Array<ArrayBuffer> | string>) {
  const abiertos: string[] = [];
  const entradas: EntradaArchivo[] = Object.entries(contenidos).map(([ruta, contenido]) => {
    const blob = new Blob([contenido]);
    return {
      ruta,
      tamano: blob.size,
      obtener: async () => {
        abiertos.push(ruta);
        return blob;
      },
    };
  });
  return { entradas, abiertos };
}

const relleno = (n: number, semilla: number) => Uint8Array.from({ length: n }, (_, i) => (i * semilla + (i >> 8)) & 255);

async function leerZip(zip: Blob) {
  const lector = new ZipReader(new BlobReader(zip));
  const salida = new Map<string, { bytes: Uint8Array; fecha: Date }>();
  for (const e of await lector.getEntries()) {
    if (!e.directory) salida.set(e.filename, { bytes: await e.getData(new Uint8ArrayWriter(), { checkSignature: true }), fecha: e.lastModDate });
  }
  return salida;
}

describe('archivos repetidos', () => {
  it('agrupa por contenido y no abre los que tienen un tamaño único', async () => {
    const { entradas, abiertos } = vigilados({ a: relleno(9000, 3), b: relleno(9000, 5), c: relleno(9000, 3), d: relleno(9001, 3), e: 'solo' });
    expect(await buscarRepetidos(entradas)).toEqual([['a', 'c']]);
    expect(new Set(abiertos)).toEqual(new Set(['a', 'b', 'c']));
  });

  it('no se fía de la muestra: compara hasta el último byte', async () => {
    const base = relleno(3_000_001, 7);
    const distinto = base.slice();
    distinto[distinto.length - 1]! ^= 1;
    const { entradas } = vigilados({ a: base, b: distinto, c: base.slice(), d: distinto.slice() });
    expect(await buscarRepetidos(entradas)).toEqual([['a', 'c'], ['b', 'd']]);
  });

  it('en un ZIP descarta con el CRC sin descomprimir, pero no confirma con él', async () => {
    const { entradas, abiertos } = vigilados({ a: 'uno', b: 'dos', c: 'uno', d: 'tre' });
    [1, 2, 1, 1].forEach((crc, i) => (entradas[i]!.crc = crc));
    expect(await buscarRepetidos(entradas)).toEqual([['a', 'c']]);
    expect(abiertos.sort()).toEqual(['a', 'c', 'd']);
  });

  it('sigue si un archivo no se puede leer, y se puede cancelar', async () => {
    const { entradas } = vigilados({ a: 'xxx', b: 'xxx', c: 'xxx' });
    entradas[1]!.obtener = () => Promise.reject(new DOMException('', 'NotReadableError'));
    expect(await buscarRepetidos(entradas)).toEqual([['a', 'c']]);
    await expect(buscarRepetidos(entradas, { senal: AbortSignal.abort() })).rejects.toMatchObject({ codigo: 'cancelado' });
  });
});

describe('crear un ZIP', () => {
  const archivos = { 'x/a.jpg': relleno(200_000, 3), 'x/b.txt': 'hola 👋', 'x/vacio.bin': '' };
  const entradas = [
    { ruta: 'x/a.jpg', destino: 'Fotos/año.jpg', fecha: INICIO },
    { ruta: 'x/b.txt', destino: 'Documentos/b.txt', fecha: 0 },
    { ruta: 'x/vacio.bin', destino: 'Documentos/vacio.bin', fecha: null },
  ];

  it('conserva cada byte y la fecha del mensaje', async () => {
    const progreso: number[] = [];
    const { zip, fallidos } = await crearZip(new Coleccion(vigilados(archivos).entradas), entradas, {
      alProgresar: (hechos, total) => progreso.push(hechos / total),
    });
    const leido = await leerZip(zip!);
    expect([...leido.keys()]).toEqual(entradas.map((e) => e.destino));
    expect(leido.get('Fotos/año.jpg')!.bytes).toEqual(archivos['x/a.jpg']);
    expect(leido.get('Fotos/año.jpg')!.fecha.getTime() / 1000).toBe(INICIO);
    expect(new TextDecoder().decode(leido.get('Documentos/b.txt')!.bytes)).toBe('hola 👋');
    expect(leido.get('Documentos/vacio.bin')!.bytes).toHaveLength(0);
    expect(fallidos).toEqual([]);
    expect(progreso.at(-1)).toBe(1);
    expect(progreso.every((p, i) => i === 0 || p >= progreso[i - 1]!)).toBe(true);
  });

  it('escribe lo mismo en una salida en flujo', async () => {
    const { readable, writable } = new TransformStream<Uint8Array>();
    const recibido = new Response(readable as ReadableStream<Uint8Array<ArrayBuffer>>).blob();
    expect((await crearZip(new Coleccion(vigilados(archivos).entradas), entradas, { salida: writable })).zip).toBeNull();
    expect((await leerZip(await recibido)).get('Fotos/año.jpg')!.bytes).toEqual(archivos['x/a.jpg']);
  });

  it('en flujo escribe bloques grandes sin alterar el contenido', async () => {
    const trozos: Uint8Array<ArrayBuffer>[] = [];
    const salida = new WritableStream<Uint8Array>({ write: (t) => void trozos.push(new Uint8Array(t)) });
    const grande = relleno(9_000_000, 11);
    await crearZip(new Coleccion(vigilados({ g: grande }).entradas), [{ ruta: 'g', destino: 'g', fecha: null }], { salida });
    expect(trozos.map((t) => t.length >> 20)).toEqual([4, 4, 0]);
    // «toEqual» compararía 9 millones de números uno a uno.
    expect(Buffer.from((await leerZip(new Blob(trozos))).get('g')!.bytes).equals(Buffer.from(grande))).toBe(true);
  });

  it('salta los ilegibles y dice cuáles son; si no se lee ninguno, falla', async () => {
    const { entradas: origen } = vigilados(archivos);
    origen[0]!.obtener = () => Promise.reject(new DOMException('', 'NotReadableError'));
    const { zip, fallidos } = await crearZip(new Coleccion(origen), entradas);
    expect(fallidos).toEqual(['Fotos/año.jpg']);
    expect((await leerZip(zip!)).size).toBe(2);
    await expect(crearZip(new Coleccion(origen), [entradas[0]!])).rejects.toMatchObject({ codigo: 'lectura_fallida' });
  });

  it('al cancelar, corta la salida para que no se guarde nada', async () => {
    const control = new AbortController();
    let cortada = false;
    const salida = new WritableStream<Uint8Array>({ abort: () => void (cortada = true) });
    const alProgresar = () => control.abort();
    await expect(
      crearZip(new Coleccion(vigilados(archivos).entradas), entradas, { salida, senal: control.signal, alProgresar }),
    ).rejects.toMatchObject({ codigo: 'cancelado' });
    expect(cortada).toBe(true);
  });
});

describe('galería del chat', () => {
  const datos = aJson(
    chat([
      mensaje(1, { photo: 'photos/a.jpg', photo_file_size: 999 }),
      mensaje(2, { file: 'stickers/s.webp', media_type: 'sticker', thumbnail: 'stickers/s_thumb.jpg' }),
      mensaje(3, { file: 'stickers/s.webp', media_type: 'sticker' }),
      mensaje(4, { file: 'files/copia.jpg', file_name: 'Copia.jpg' }),
      mensaje(5, { file: '(File exceeds maximum size. Change data exporting settings to download.)', file_name: 'grande.mp4', media_type: 'video_file' }),
      mensaje(6, {
        text_entities: [
          { type: 'link', text: 'ejemplo.test' },
          { type: 'text_link', text: 'pulsa', href: 'https://ejemplo.test/' },
          { type: 'text_link', text: 'malo', href: 'javascript:alert(1)' },
        ],
      }),
      mensaje(7, { text_entities: [{ type: 'link', text: 'https://ejemplo.test/' }] }),
    ]),
  );
  const archivos: Record<string, string> = {
    'Chat/result.json': datos,
    'Chat/photos/a.jpg': 'foto',
    'Chat/files/copia.jpg': 'foto',
    'Chat/stickers/s.webp': 'pega',
    'Chat/stickers/s_thumb.jpg': 'mini',
  };

  it.each(['carpeta', 'ZIP'])('%s: elementos, copias, enlaces y archivos que faltan', async (tipo) => {
    const servicio = new Servicio({ pagina: async () => null, indice: async () => null });
    if (tipo === 'ZIP') {
      const escritor = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
      for (const [ruta, contenido] of Object.entries(archivos)) await escritor.add(ruta, new TextReader(contenido));
      await servicio.abrir({ tipo: 'zip', zip: new File([await escritor.close()], 'x.zip') });
    } else {
      await servicio.abrir({
        tipo: 'archivos',
        archivos: Object.entries(archivos).map(([ruta, c]) => ({ ruta, archivo: new File([c], ruta) })),
      });
    }
    const g = await servicio.galeria('0-0');
    expect(g.elementos.map((e) => [e.nombre, e.clase, e.tamano, e.mensajes, e.miniatura])).toEqual([
      ['a.jpg', 'foto', 4, 1, null],
      ['s.webp', 'pegatina', 4, 2, 'Chat/stickers/s_thumb.jpg'],
      ['Copia.jpg', 'documento', 4, 1, null],
    ]);
    expect(g.faltan).toMatchObject([{ nombre: 'grande.mp4', clase: 'video', estado: 'demasiado_grande' }]);
    expect(g.enlaces).toMatchObject([{ url: 'https://ejemplo.test/', mensajes: 2 }]);
    expect(await servicio.repetidos(g.elementos.map((e) => e.ruta))).toEqual([['Chat/photos/a.jpg', 'Chat/files/copia.jpg']]);
    // El ZIP solo puede contener archivos cargados, aunque se pida otra ruta.
    await expect(
      servicio.zip([{ ruta: '../../fuera.txt', destino: 'x', fecha: null }], undefined),
    ).rejects.toMatchObject({ codigo: 'lectura_fallida' });
  });
});

it('las entradas de una carpeta son los archivos originales, sin copias en memoria', async () => {
  const archivo = new File(['x'], 'a');
  expect(await coleccionDeArchivos([{ ruta: 'a', archivo }]).obtener('a').obtener()).toBe(archivo);
});
