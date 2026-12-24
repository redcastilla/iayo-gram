import type { Interprete, TareaHtml } from '../formatos/html/interprete.ts';
import type { CodigoError } from '../modelo/errores.ts';
import type { FichaChat, Galeria, Mensaje, ResultadoAbrir } from '../modelo/tipos.ts';
import type { EntradaZip, ResultadoZip } from './comprimir.ts';
import type { Origen, Progreso } from './servicio.ts';

/** Operaciones que la interfaz pide al Worker. */
export interface Operaciones {
  abrir: { datos: { origen: Origen }; resultado: ResultadoAbrir };
  cerrar: { datos: Record<never, never>; resultado: void };
  abrirChat: { datos: { clave: string }; resultado: FichaChat };
  mensajes: { datos: { clave: string; desde: number; hasta: number }; resultado: Mensaje[] };
  archivo: { datos: { ruta: string }; resultado: Blob };
  galeria: { datos: { clave: string }; resultado: Galeria };
  repetidos: { datos: { rutas: string[] }; resultado: string[][] };
  zip: { datos: { entradas: EntradaZip[]; salida?: WritableStream<Uint8Array> }; resultado: ResultadoZip };
}
export type Operacion = keyof Operaciones;

export type Peticion =
  | { [O in Operacion]: { id: number; operacion: O; datos: Operaciones[O]['datos'] } }[Operacion]
  | { cancelar: number }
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
