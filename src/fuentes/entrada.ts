import { ErrorApp } from '../modelo/errores.ts';
import type { Origen } from '../worker/servicio.ts';
import type { ArchivoSuelto } from './coleccion.ts';

/** Decide si lo elegido es un ZIP o un conjunto de archivos. */
export function origenDe(archivos: ArchivoSuelto[]): Origen {
  if (!archivos.length) throw new ErrorApp('sin_archivos');
  // Una carpeta puede llevar ZIP como adjuntos: solo cuentan los que se abren sueltos.
  const zips = archivos.filter((a) => /\.zip$/i.test(a.ruta));
  if (zips.length === archivos.length) {
    if (zips.length > 1) throw new ErrorApp('varios_zip');
    return { tipo: 'zip', zip: zips[0]!.archivo };
  }
  return { tipo: 'archivos', archivos };
}

export function archivosDeSelector(lista: FileList): ArchivoSuelto[] {
  return Array.from(lista, (archivo) => ({ ruta: archivo.webkitRelativePath || archivo.name, archivo }));
}

const ESPERA_CARPETA = 4000;

type ConManejador = DataTransferItem & {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
};

/**
 * Archivos y carpetas soltados sobre la página.
 *
 * Con `file://`, Chrome y Edge no dejan listar una carpeta con la API clásica (`EncodingError`), así que
 * se intenta después con la moderna. Si ninguna responde, la interfaz propone el botón de carpeta.
 */
export async function archivosSoltados(datos: DataTransfer): Promise<ArchivoSuelto[]> {
  // Todo esto debe pedirse antes del primer `await`: después, el navegador vacía `items`.
  const elementos = Array.from(datos.items)
    .filter((item) => item.kind === 'file')
    .map((item: ConManejador) => {
      const manejador = item.getAsFileSystemHandle?.();
      manejador?.catch(() => null);
      return { entrada: item.webkitGetAsEntry(), manejador, archivo: item.getAsFile() };
    });

  const salida: ArchivoSuelto[] = [];
  for (const { entrada, manejador, archivo } of elementos) {
    if (!entrada?.isDirectory) {
      if (archivo) salida.push({ ruta: archivo.name, archivo });
      continue;
    }
    try {
      salida.push(...(await recorrerEntrada(entrada as FileSystemDirectoryEntry)));
    } catch (error) {
      const carpeta = manejador ? await conLimite(manejador, ESPERA_CARPETA) : null;
      if (carpeta?.kind !== 'directory') throw new ErrorApp('carpeta_no_legible', error);
      salida.push(...(await recorrerManejador(carpeta as FileSystemDirectoryHandle, carpeta.name)));
    }
  }
  return salida;
}

function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promesa.catch(() => null),
    new Promise<null>((resolver) => setTimeout(() => resolver(null), ms)),
  ]);
}

async function recorrerEntrada(raiz: FileSystemDirectoryEntry): Promise<ArchivoSuelto[]> {
  const salida: ArchivoSuelto[] = [];
  const pendientes = [raiz];
  for (let carpeta = pendientes.pop(); carpeta; carpeta = pendientes.pop()) {
    const lector = carpeta.createReader();
    for (;;) {
      // Devuelve los elementos por tandas, hasta una vacía.
      const tanda = await new Promise<FileSystemEntry[]>((ok, mal) => lector.readEntries(ok, mal));
      if (!tanda.length) break;
      for (const e of tanda) {
        if (e.isDirectory) pendientes.push(e as FileSystemDirectoryEntry);
        else {
          const archivo = await new Promise<File>((ok, mal) => (e as FileSystemFileEntry).file(ok, mal));
          salida.push({ ruta: e.fullPath.replace(/^\/+/, ''), archivo });
        }
      }
    }
  }
  return salida;
}

async function recorrerManejador(raiz: FileSystemDirectoryHandle, base: string): Promise<ArchivoSuelto[]> {
  const salida: ArchivoSuelto[] = [];
  for await (const [nombre, hijo] of raiz.entries()) {
    const ruta = `${base}/${nombre}`;
    if (hijo.kind === 'directory') {
      salida.push(...(await recorrerManejador(hijo as FileSystemDirectoryHandle, ruta)));
    } else salida.push({ ruta, archivo: await (hijo as FileSystemFileHandle).getFile() });
  }
  return salida;
}
