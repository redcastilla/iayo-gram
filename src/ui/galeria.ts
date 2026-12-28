import { porIdioma } from '../i18n/indice.ts';
import type { ClaseAdjunto, Elemento, Galeria } from '../modelo/tipos.ts';
import { ANALISIS_INICIAL, type SesionAnalisis } from './analisis.ts';
import { LECTOR_INICIAL, type SesionLector } from './lector.ts';
import { palabrasDe, simplificar } from '../modelo/texto.ts';

/** Categorías de archivos, en el orden en que se muestran. */
export const CATEGORIAS = [
  'fotos', 'videos', 'videomensajes', 'voz', 'audio', 'gif', 'pegatinas', 'documentos',
] as const;
export type Categoria = (typeof CATEGORIAS)[number];
export type VistaGaleria = 'todo' | 'chat' | Categoria | 'enlaces' | 'faltan' | 'papelera' | 'ficha' | 'analisis';
export type OrdenGaleria = 'original' | 'nombre' | 'tamano';

const CATEGORIA_DE: Record<ClaseAdjunto, Categoria> = {
  foto: 'fotos',
  video: 'videos',
  videomensaje: 'videomensajes',
  voz: 'voz',
  audio: 'audio',
  gif: 'gif',
  pegatina: 'pegatinas',
  documento: 'documentos',
  contacto: 'documentos',
};
export const categoriaDe = ({ clase }: { clase: ClaseAdjunto }): Categoria => CATEGORIA_DE[clase];

/** Una tarjeta: un archivo y, si las hay, sus copias idénticas. */
export interface Tarjeta extends Elemento {
  copias: number;
}

/**
 * Lo que la persona ha hecho en la galería de un chat. Solo vive en memoria: la papelera es esta lista de
 * archivos ocultos y no toca los originales.
 */
export interface SesionGaleria {
  vista: VistaGaleria;
  busqueda: string;
  orden: OrdenGaleria;
  seleccion: ReadonlySet<string>;
  /** Ruta oculta y si estaba seleccionada, para restaurarla igual. */
  papelera: ReadonlyMap<string, boolean>;
  /** `null` mientras no se han buscado. */
  repetidos: string[][] | null;
  lector: SesionLector;
  analisis: SesionAnalisis;
}

export const SESION_INICIAL: SesionGaleria = {
  vista: 'todo',
  busqueda: '',
  orden: 'original',
  seleccion: new Set(),
  papelera: new Map(),
  repetidos: null,
  lector: LECTOR_INICIAL,
  analisis: ANALISIS_INICIAL,
};

export function aPapelera(sesion: SesionGaleria, rutas: Iterable<string>): SesionGaleria {
  const seleccion = new Set(sesion.seleccion);
  const papelera = new Map(sesion.papelera);
  for (const ruta of rutas) if (!papelera.has(ruta)) papelera.set(ruta, seleccion.delete(ruta));
  return { ...sesion, seleccion, papelera };
}

export function restaurar(sesion: SesionGaleria, rutas: Iterable<string>): SesionGaleria {
  const seleccion = new Set(sesion.seleccion);
  const papelera = new Map(sesion.papelera);
  for (const ruta of [...rutas]) {
    if (papelera.get(ruta)) seleccion.add(ruta);
    papelera.delete(ruta);
  }
  return { ...sesion, seleccion, papelera };
}

export function seleccionar(sesion: SesionGaleria, rutas: Iterable<string>, marcar: boolean): SesionGaleria {
  const seleccion = new Set(sesion.seleccion);
  for (const ruta of rutas) {
    if (marcar) seleccion.add(ruta);
    else seleccion.delete(ruta);
  }
  return { ...sesion, seleccion };
}

/** De cada copia, el archivo que la representa en la galería. */
export const principales = (repetidos: string[][] | null): ReadonlyMap<string, string> =>
  new Map((repetidos ?? []).flatMap(([primera, ...copias]) => copias.map((c) => [c, primera!] as const)));

/** Junta en la sesión las marcas de los archivos que han resultado ser el mismo. */
export function anotarRepetidos(sesion: SesionGaleria, repetidos: string[][]): SesionGaleria {
  const principal = principales(repetidos);
  const seleccion = new Set([...sesion.seleccion].map((r) => principal.get(r) ?? r));
  const papelera = new Map<string, boolean>();
  for (const [ruta, marcada] of sesion.papelera) {
    const destino = principal.get(ruta) ?? ruta;
    papelera.set(destino, marcada || papelera.get(destino) === true);
  }
  // Si una copia estaba en la papelera, lo que se ocultó fue ese contenido.
  for (const [ruta, marcada] of papelera) papelera.set(ruta, seleccion.delete(ruta) || marcada);
  return { ...sesion, seleccion, papelera, repetidos };
}

/** Todas las rutas que están en la papelera, con sus copias idénticas. */
export function ocultasDe({ papelera, repetidos }: SesionGaleria): string[] {
  const copias = (repetidos ?? []).filter((grupo) => grupo.some((ruta) => papelera.has(ruta)));
  return [...new Set([...papelera.keys(), ...copias.flat()])];
}

export function tarjetasDe({ elementos }: Galeria, repetidos: string[][] | null): Tarjeta[] {
  const grupoDe = new Map<string, string[]>();
  for (const grupo of repetidos ?? []) for (const ruta of grupo) grupoDe.set(ruta, grupo);
  const porGrupo = new Map<string[], Tarjeta>();
  const salida: Tarjeta[] = [];
  for (const e of elementos) {
    const grupo = grupoDe.get(e.ruta);
    const previa = grupo && porGrupo.get(grupo);
    if (previa) {
      previa.copias++;
      previa.mensajes += e.mensajes;
      continue;
    }
    const tarjeta = { ...e, copias: 1 };
    if (grupo) porGrupo.set(grupo, tarjeta);
    salida.push(tarjeta);
  }
  return salida;
}

const alfabetico = porIdioma((idioma) => new Intl.Collator(idioma, { numeric: true, sensitivity: 'base' }));

/** Busca en nombres y extensiones, sin acentos ni mayúsculas; deben aparecer todas las palabras. */
export function buscar<T>(lista: T[], busqueda: string, texto: (e: T) => string): T[] {
  const palabras = palabrasDe(busqueda);
  if (!palabras.length) return lista;
  return lista.filter((e) => {
    const suyo = simplificar(texto(e));
    return palabras.every((p) => suyo.includes(p));
  });
}

export function ordenar(lista: Tarjeta[], orden: OrdenGaleria): Tarjeta[] {
  if (orden === 'nombre') return lista.toSorted((a, b) => alfabetico().compare(a.nombre, b.nombre));
  if (orden === 'tamano') return lista.toSorted((a, b) => b.tamano - a.tamano);
  return lista;
}
