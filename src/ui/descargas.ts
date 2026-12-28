import { codigoDe } from '../modelo/errores.ts';
import type { Pedir } from '../worker/cliente.ts';
import type { PedidoExportacion } from '../exportar/tipos.ts';
import type { EntradaZip } from '../worker/comprimir.ts';
import type { Progreso } from '../worker/servicio.ts';

/** A partir de aquí, el ZIP se escribe directamente en el disco si el navegador lo permite. */
export const ZIP_GRANDE = 500_000_000;

/**
 * Extensión propia para «Guardar como»: el diálogo solo enseña archivos que terminen así, y el ZIP de la
 * exportación no aparece en la lista. Importa porque el navegador vacía el archivo elegido antes de decir a
 * la página cuál es: aquí ya no habría forma de evitarlo.
 */
export const EXTENSION_GRANDE = '.gram.zip';

type ConGuardar = typeof globalThis & {
  showSaveFilePicker?: (opciones: object) => Promise<FileSystemFileHandle>;
};

export const puedeGuardarComo = (): boolean => 'showSaveFilePicker' in globalThis;

/** `null` si se cierra el diálogo sin elegir. */
export async function guardarComo(nombre: string): Promise<FileSystemFileHandle | null> {
  try {
    return await (globalThis as ConGuardar).showSaveFilePicker!({
      suggestedName: nombre,
      startIn: 'downloads',
      excludeAcceptAllOption: true,
      types: [{ accept: { 'application/zip': [EXTENSION_GRANDE] } }],
    });
  } catch (error) {
    if (codigoDe(error) === 'cancelado') return null;
    throw error;
  }
}

export function descargar(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Archivos tal cual, conversaciones escritas en documentos o el informe técnico de un chat. */
export type Contenido = { entradas: EntradaZip[] } | { pedido: PedidoExportacion } | { informe: { clave: string; titulo: string; conTexto: boolean } };

/** Archivos que faltan en un ZIP, cuántas fotos en los documentos o la huella de `manifest.json`. */
export type Descargado = { fallidos: string[] } | { fallidas: number } | { sha256: string };

/** @param destino Nombre sin extensión, que depende de si hace falta un ZIP, o dónde escribirlo. */
export async function descargarZip(
  pedir: Pedir,
  contenido: Contenido,
  destino: string | FileSystemFileHandle,
  opciones: { senal: AbortSignal; alProgresar: (p: Progreso) => void },
): Promise<Descargado> {
  if ('informe' in contenido) {
    const resultado = await pedir('informe', contenido.informe, opciones);
    descargar(resultado.zip, `${destino as string}.zip`);
    return resultado;
  }
  if (typeof destino === 'string') {
    if ('pedido' in contenido) {
      const resultado = await pedir('exportar', contenido, opciones);
      descargar(resultado.archivo!, destino + resultado.extension);
      return resultado;
    }
    const resultado = await pedir('zip', contenido, opciones);
    descargar(resultado.zip!, `${destino}.zip`);
    return resultado;
  }
  // El archivo definitivo solo aparece al terminar: si se cancela, el navegador descarta lo escrito.
  const archivo = await destino.createWritable();
  const { readable, writable } = new TransformStream<Uint8Array<ArrayBuffer>>();
  const escritura = readable.pipeTo(archivo);
  const salida = writable as WritableStream<Uint8Array>;
  const conSalida = { ...opciones, transferir: [writable] };
  const [resultado, escrito] = await Promise.allSettled([
    'pedido' in contenido ? pedir('exportar', { ...contenido, salida }, conSalida) : pedir('zip', { ...contenido, salida }, conSalida),
    escritura,
  ]);
  if (resultado.status === 'rejected' && codigoDe(resultado.reason) === 'cancelado') throw resultado.reason;
  // Si falla el disco, el motivo está en la escritura.
  if (escrito.status === 'rejected') throw escrito.reason;
  if (resultado.status === 'rejected') throw resultado.reason;
  return resultado.value;
}
