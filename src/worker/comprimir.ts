import { BlobWriter, ZipWriter } from '@zip.js/zip.js/lib/zip-core.js';
import type { Coleccion } from '../fuentes/coleccion.ts';
import { ErrorApp, comprobarCancelacion } from '../modelo/errores.ts';

export interface EntradaZip {
  ruta: string;
  /** Nombre dentro del ZIP. */
  destino: string;
  /** Segundos Unix del mensaje. */
  fecha: number | null;
}

export interface ResultadoZip {
  /** `null` si se ha escrito en la salida indicada. */
  zip: Blob | null;
  /** Nombres de los archivos que no se pudieron leer. */
  fallidos: string[];
}

interface Opciones {
  salida?: WritableStream<Uint8Array> | undefined;
  senal?: AbortSignal | undefined;
  /** En bytes. */
  alProgresar?: ((hechos: number, total: number) => void) | undefined;
}

/** Las fechas de un ZIP empiezan en 1980. */
const PRIMERA_FECHA = Date.UTC(1980, 0, 2) / 1000;

/**
 * Copia los archivos sin recomprimir: fotos, vídeos y audio ya lo están. Se escriben de uno en uno, así que
 * con una salida en flujo la memoria no depende del tamaño del ZIP.
 */
export async function crearZip(
  coleccion: Coleccion,
  entradas: EntradaZip[],
  { salida: destinoFinal, senal, alProgresar }: Opciones = {},
): Promise<ResultadoZip> {
  const total = entradas.reduce((n, e) => n + (coleccion.buscar(e.ruta)?.tamano ?? 0), 0);
  const salida = destinoFinal && porBloques(destinoFinal);
  const enMemoria = salida ? null : new BlobWriter('application/zip');
  const escritor = new ZipWriter(salida ?? enMemoria!, { level: 0, useWebWorkers: false });
  const fallidos: string[] = [];
  let hechos = 0;
  try {
    for (const { ruta, destino, fecha } of entradas) {
      comprobarCancelacion(senal);
      const blob = await leible(coleccion, ruta, senal);
      if (!blob) {
        fallidos.push(destino);
        continue;
      }
      const antes = hechos;
      await escritor.add(destino, blob.stream(), {
        lastModDate: new Date(Math.max(fecha ?? Date.now() / 1000, PRIMERA_FECHA) * 1000),
        // Con el tamaño por delante, zip.js usa ZIP64 solo si hace falta.
        uncompressedSize: blob.size,
        ...(senal ? { signal: senal } : {}),
        onprogress: (bytes: number) => {
          alProgresar?.(antes + bytes, total);
          return undefined;
        },
      });
      hechos += blob.size;
      alProgresar?.(hechos, total);
    }
    if (fallidos.length === entradas.length) throw new ErrorApp('lectura_fallida');
    await escritor.close();
    return { zip: enMemoria ? await enMemoria.getData() : null, fallidos };
  } catch (error) {
    await salida?.abort(error).catch(() => undefined);
    throw senal?.aborted ? new ErrorApp('cancelado', error) : error;
  }
}

/** ZIP al que se van añadiendo documentos hechos aquí. Sin salida, se queda en memoria. */
export function crearZipDe(destinoFinal: WritableStream<Uint8Array> | undefined, senal?: AbortSignal) {
  const salida = destinoFinal && porBloques(destinoFinal);
  const enMemoria = salida ? null : new BlobWriter('application/zip');
  const escritor = new ZipWriter(salida ?? enMemoria!, { useWebWorkers: false });
  return {
    async anadir(nombre: string, blob: Blob, comprimir: boolean): Promise<void> {
      await escritor.add(nombre, blob.stream(), { level: comprimir ? 6 : 0, uncompressedSize: blob.size, ...(senal ? { signal: senal } : {}) });
    },
    async cerrar(): Promise<Blob | null> {
      await escritor.close();
      return enMemoria ? enMemoria.getData() : null;
    },
    abandonar: async (motivo: unknown): Promise<void> => void (await salida?.abort(motivo).catch(() => undefined)),
  };
}

const BLOQUE = 4 * 1024 * 1024;

/**
 * Junta los trozos pequeños: escribir en el disco de 4 en 4 MB es más de tres veces más rápido. Mientras se
 * guarda un bloque se prepara el siguiente, y nunca hay más de dos en memoria.
 */
function porBloques(destino: WritableStream<Uint8Array>): WritableStream<Uint8Array> {
  const escritor = destino.getWriter();
  let bloque = new Uint8Array(BLOQUE);
  let lleno = 0;
  let anterior: Promise<void> = Promise.resolve();
  return new WritableStream<Uint8Array>({
    async write(trozo) {
      for (let i = 0; i < trozo.length; ) {
        const parte = trozo.subarray(i, i + BLOQUE - lleno);
        bloque.set(parte, lleno);
        lleno += parte.length;
        i += parte.length;
        if (lleno < BLOQUE) continue;
        await anterior;
        anterior = escritor.write(bloque);
        // Si falla, el error sale al esperarlo; aquí solo se evita que conste como no atendido.
        anterior.catch(() => undefined);
        bloque = new Uint8Array(BLOQUE);
        lleno = 0;
      }
    },
    async close() {
      await anterior;
      if (lleno) await escritor.write(bloque.subarray(0, lleno));
      await escritor.close();
    },
    abort: (motivo) => escritor.abort(motivo),
  });
}

/** Comprueba que se puede leer antes de empezar su entrada: a medias, dañaría el ZIP. */
async function leible(coleccion: Coleccion, ruta: string, senal?: AbortSignal): Promise<Blob | null> {
  try {
    const blob = await coleccion.obtener(ruta).obtener(senal ? { senal } : {});
    await blob.slice(0, 1).arrayBuffer();
    return blob;
  } catch (error) {
    if (senal?.aborted) throw error;
    return null;
  }
}
