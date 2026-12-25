import { ErrorApp, codigoDe, comprobarCancelacion } from '../modelo/errores.ts';
import type { ArchivoSuelto } from './coleccion.ts';

/** Lo que se abre, y el acceso para volver a leerlo si el navegador lo da. */
export interface Elegido {
  archivos: ArchivoSuelto[];
  /** Solo si es una única carpeta o un único archivo. */
  manejador: FileSystemHandle | null;
}

type ConPermiso = FileSystemHandle & {
  queryPermission(opciones: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(opciones: { mode: 'read' }): Promise<PermissionState>;
};
type ConSelectores = typeof globalThis & {
  showDirectoryPicker(opciones: { mode: 'read' }): Promise<FileSystemDirectoryHandle>;
  showOpenFilePicker(opciones: object): Promise<FileSystemFileHandle[]>;
};

/** Firefox no da acceso duradero a una carpeta, así que no puede recordar importaciones. */
export const puedeRecordar = (): boolean =>
  'showDirectoryPicker' in globalThis && 'showOpenFilePicker' in globalThis && 'databases' in indexedDB;

/** Selector del navegador que da acceso duradero, solo de lectura. `null` si se cierra sin elegir. */
export async function elegirEnDisco(tipo: 'carpeta' | 'archivo'): Promise<FileSystemHandle[] | null> {
  const navegador = globalThis as ConSelectores;
  try {
    return tipo === 'carpeta'
      ? [await navegador.showDirectoryPicker({ mode: 'read' })]
      : await navegador.showOpenFilePicker({
          multiple: true,
          types: [{ accept: { 'application/zip': ['.zip'], 'application/json': ['.json'], 'text/html': ['.html'] } }],
        });
  } catch (error) {
    if (codigoDe(error) === 'cancelado') return null;
    throw error;
  }
}

export async function leerElegidos(elegidos: FileSystemHandle[], senal?: AbortSignal): Promise<Elegido> {
  const archivos = (await Promise.all(elegidos.map((m) => archivosDe(m, senal)))).flat();
  return { archivos, manejador: elegidos.length === 1 ? elegidos[0]! : null };
}

/** Si ya se puede leer, sin preguntar nada. */
export const tienePermiso = (manejador: FileSystemHandle): Promise<boolean> =>
  (manejador as ConPermiso).queryPermission({ mode: 'read' }).then(
    (permiso) => permiso === 'granted',
    () => false,
  );

/** Vuelve a leer una importación recordada. El navegador puede preguntar si se le permite. */
export async function releer(manejador: FileSystemHandle, senal?: AbortSignal): Promise<ArchivoSuelto[]> {
  const permiso = await (manejador as ConPermiso).requestPermission({ mode: 'read' }).catch(() => 'denied');
  comprobarCancelacion(senal);
  if (permiso !== 'granted') throw new ErrorApp('sin_permiso');
  try {
    return await archivosDe(manejador, senal);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') throw new ErrorApp('importacion_movida', error);
    throw error;
  }
}

export async function archivosDe(manejador: FileSystemHandle, senal?: AbortSignal): Promise<ArchivoSuelto[]> {
  if (manejador.kind === 'directory') {
    return recorrer(manejador as FileSystemDirectoryHandle, manejador.name, senal);
  }
  return [{ ruta: manejador.name, archivo: await (manejador as FileSystemFileHandle).getFile() }];
}

async function recorrer(raiz: FileSystemDirectoryHandle, base: string, senal?: AbortSignal): Promise<ArchivoSuelto[]> {
  const partes: Promise<ArchivoSuelto[]>[] = [];
  for await (const [nombre, hijo] of raiz.entries()) {
    comprobarCancelacion(senal);
    const ruta = `${base}/${nombre}`;
    const parte =
      hijo.kind === 'directory'
        ? recorrer(hijo as FileSystemDirectoryHandle, ruta, senal)
        : (hijo as FileSystemFileHandle).getFile().then((archivo) => [{ ruta, archivo }]);
    // El error sale al esperarlas todas; esto evita que conste como no atendido mientras se recorre el resto.
    parte.catch(() => undefined);
    partes.push(parte);
  }
  return (await Promise.all(partes)).flat();
}
