import {
  BlobReader,
  BlobWriter,
  ERR_BAD_FORMAT,
  ERR_ENCRYPTED,
  ERR_EOCDR_NOT_FOUND,
  ERR_SPLIT_ZIP_FILE,
  ERR_UNSUPPORTED_COMPRESSION,
  ERR_UNSUPPORTED_ENCRYPTION,
  ZipReader,
  configure,
  type FileEntry,
} from '@zip.js/zip.js/lib/zip-core.js';
import { ErrorApp, comprobarCancelacion } from '../modelo/errores.ts';
import { Coleccion, type EntradaArchivo } from './coleccion.ts';

// Ya se ejecuta dentro de un Worker: la descompresión usa la API nativa del navegador, sin WASM.
configure({ useWebWorkers: false, useCompressionStream: true });

const TIPOS: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav',
  pdf: 'application/pdf', json: 'application/json',
};

function errorDeZip(error: unknown): unknown {
  if (error instanceof ErrorApp || !(error instanceof Error)) return error;
  if (error.name === 'AbortError') return new ErrorApp('cancelado', error);
  if (error.name === 'NotReadableError') return new ErrorApp('lectura_fallida', error);
  switch (error.message) {
    case ERR_ENCRYPTED:
    case ERR_UNSUPPORTED_ENCRYPTION:
      return new ErrorApp('zip_cifrado', error);
    case ERR_SPLIT_ZIP_FILE:
    case ERR_UNSUPPORTED_COMPRESSION:
      return new ErrorApp('zip_no_admitido', error);
    case ERR_BAD_FORMAT:
    case ERR_EOCDR_NOT_FOUND:
    default:
      return new ErrorApp('zip_danado', error);
  }
}

/** Lee solo el directorio del ZIP; el contenido se descomprime archivo a archivo cuando hace falta. */
export async function coleccionDeZip(zip: Blob, senal?: AbortSignal): Promise<Coleccion> {
  try {
    const lector = new ZipReader(new BlobReader(zip));
    const entradas: EntradaArchivo[] = [];
    let cifrados = 0;
    // Los nombres peligrosos los descarta Coleccion uno a uno, sin perder el resto del ZIP.
    for await (const e of lector.getEntriesGenerator({ filenameValidation: 'tolerant' })) {
      comprobarCancelacion(senal);
      if (e.directory) continue;
      if (e.encrypted) cifrados++;
      entradas.push(entradaDeZip(e));
    }
    if (cifrados > 0 && cifrados === entradas.length) throw new ErrorApp('zip_cifrado');
    return new Coleccion(entradas);
  } catch (error) {
    throw errorDeZip(error);
  }
}

function entradaDeZip(e: FileEntry): EntradaArchivo {
  return {
    ruta: e.filename,
    tamano: e.uncompressedSize,
    ...(e.crc32 === undefined ? {} : { crc: e.crc32 }),
    async obtener({ senal, alProgresar } = {}) {
      const extension = e.filename.slice(e.filename.lastIndexOf('.') + 1).toLowerCase();
      try {
        return await e.getData(new BlobWriter(TIPOS[extension] ?? ''), {
          ...(senal ? { signal: senal } : {}),
          ...(alProgresar
            ? {
                onprogress: (hechos: number, total: number) => {
                  alProgresar(hechos, total);
                  return undefined;
                },
              }
            : {}),
        });
      } catch (error) {
        throw errorDeZip(error);
      }
    },
  };
}
