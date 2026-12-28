import type { Ajustes, Analisis, Condiciones, Seccion } from '../analisis/tipos.ts';
import type { Interprete, TareaHtml } from '../formatos/html/interprete.ts';
import type { Alcance, PedidoExportacion, ResultadoExportacion } from '../exportar/tipos.ts';
import type { InformeComprimido } from '../informe/tipos.ts';
import type { Textos } from '../i18n/es.ts';
import type { CodigoError } from '../modelo/errores.ts';
import type { FichaChat, Galeria, HallazgosChat, Mensaje, ResultadoAbrir, Situado } from '../modelo/tipos.ts';
import type { EntradaZip, ResultadoZip } from './comprimir.ts';
import type { Origen, Progreso } from './servicio.ts';

/** Operaciones que la interfaz pide al Worker. */
export interface Operaciones {
  abrir: { datos: { origen: Origen }; resultado: ResultadoAbrir };
  cerrar: { datos: Record<never, never>; resultado: void };
  abrirChat: { datos: { clave: string }; resultado: FichaChat };
  mensajes: { datos: { clave: string; desde: number; hasta: number }; resultado: Mensaje[] };
  porId: { datos: { clave: string; ids: number[] }; resultado: Situado[] };
  en: { datos: { clave: string; posiciones: number[] }; resultado: Situado[] };
  /** `dia`: días desde 1970, en la hora local de la exportación. */
  posicionDeDia: { datos: { clave: string; dia: number }; resultado: number | null };
  buscar: { datos: { clave: string; busqueda: string; persona: string | null }; resultado: number[] };
  buscarEnTodo: { datos: { busqueda: string }; resultado: HallazgosChat[] };
  analizar: { datos: { clave: string; ajustes: Ajustes }; resultado: Analisis };
  posicionesDe: { datos: { clave: string; condiciones: Condiciones }; resultado: number[] };
  /** Un apartado del análisis, en CSV. */
  cifras: { datos: { clave: string; seccion: Seccion; ajustes: Ajustes }; resultado: Blob };
  archivo: { datos: { ruta: string }; resultado: Blob };
  galeria: { datos: { clave: string }; resultado: Galeria };
  repetidos: { datos: { rutas: string[] }; resultado: string[][] };
  zip: { datos: { entradas: EntradaZip[]; salida?: WritableStream<Uint8Array> }; resultado: ResultadoZip };
  contar: { datos: { clave: string; alcance: Alcance }; resultado: number };
  fotos: { datos: Record<never, never>; resultado: number };
  informe: { datos: { clave: string; titulo: string; conTexto: boolean }; resultado: InformeComprimido };
  exportar: { datos: { pedido: PedidoExportacion; salida?: WritableStream<Uint8Array> }; resultado: ResultadoExportacion };
}
export type Operacion = keyof Operaciones;

export type Peticion =
  | { [O in Operacion]: { id: number; operacion: O; datos: Operaciones[O]['datos'] } }[Operacion]
  | { cancelar: number }
  /** Los textos los pone el hilo principal: el Worker no lleva dentro los diccionarios. */
  | { idioma: string; textos: Textos }
  | Interpretado;

/** Respuesta del hilo principal, el único que tiene `DOMParser`, a un `interpretar` del Worker. */
export type Interpretado =
  | { interpretado: number; resultado: Awaited<ReturnType<Interprete[TareaHtml]>> }
  | { interpretado: number; error: CodigoError };

export type Respuesta =
  | { id: number; resultado: unknown }
  | { id: number; error: CodigoError }
  | { id: number; progreso: Progreso }
  | { interpretar: number; tarea: TareaHtml; archivo: Blob };
