import type { ArchivoSuelto } from '../fuentes/coleccion.ts';
import type { ResultadoAbrir } from '../modelo/tipos.ts';
import type { Recordada } from './recuerdo.ts';
import { nombreDeChat } from './selector.ts';

export interface Importacion extends Omit<Recordada, 'manejador'> {
  manejador: FileSystemHandle | null;
  /** Lo ya leído en esta sesión, para volver sin pedir permiso. Nunca se guarda. */
  archivos: ArchivoSuelto[] | null;
}

export const LARGO_NOMBRE = 80;
export const recortarNombre = (nombre: string): string => [...nombre.trim()].slice(0, LARGO_NOMBRE).join('');

/** El del chat si solo hay uno; si no, el de la carpeta o el ZIP. */
export function nombreInicial({ chats }: ResultadoAbrir, archivos: ArchivoSuelto[]): string {
  if (chats.length === 1) return recortarNombre(nombreDeChat(chats[0]!));
  return recortarNombre(archivos[0]!.ruta.split('/')[0]!.replace(/\.(zip|json|html)$/i, ''));
}

/** Qué selector sirve para volver a elegirla. */
export const tipoDe = ({ manejador, archivos }: Importacion): 'carpeta' | 'archivo' => {
  if (manejador) return manejador.kind === 'file' ? 'archivo' : 'carpeta';
  return archivos?.length === 1 && !archivos[0]!.ruta.includes('/') ? 'archivo' : 'carpeta';
};

export const recordable = (i: Importacion): i is Importacion & Recordada => i.manejador !== null;

/** La que se retoma al recargar. Si no consta cuál se abrió la última, la importada más tarde. */
export const ultimaAbierta = (lista: Importacion[]): Importacion | undefined =>
  lista.find((i) => i.ultima) ?? lista.toSorted((a, b) => b.fecha - a.fecha)[0];

/** Primero las fijadas, y dentro de cada grupo, en el orden elegido. */
export const ordenadas = (lista: Importacion[]): Importacion[] =>
  lista.toSorted((a, b) => Number(b.fijada) - Number(a.fijada) || a.orden - b.orden);

/** Las nuevas van arriba. */
export const primerOrden = (lista: Importacion[]): number => Math.min(0, ...lista.map((i) => i.orden)) - 1;

/** Las dos que se intercambian al subir (-1) o bajar (1) una, o ninguna si ya está en el extremo de su grupo. */
export function mover(lista: Importacion[], id: string, sentido: -1 | 1): Importacion[] {
  const orden = ordenadas(lista);
  const n = orden.findIndex((i) => i.id === id);
  const [una, otra] = [orden[n], orden[n + sentido]];
  if (!una || !otra || una.fijada !== otra.fijada) return [];
  return [
    { ...una, orden: otra.orden },
    { ...otra, orden: una.orden },
  ];
}

/** Reconoce lo mismo elegido dos veces cuando el navegador no da acceso duradero con que compararlo. */
export function huella(archivos: ArchivoSuelto[]): string {
  let [bytes, ultima] = [0, 0];
  for (const { archivo } of archivos) {
    bytes += archivo.size;
    ultima = Math.max(ultima, archivo.lastModified);
  }
  return [archivos[0]?.ruta.split('/')[0], archivos.length, bytes, ultima].join('|');
}
