import type { ResumenChat } from '../modelo/tipos.ts';

export const FORMATOS = ['html', 'pdf', 'txt', 'csv'] as const;
export type Formato = (typeof FORMATOS)[number];

/** Qué mensajes se exportan. */
export type Alcance =
  | { tipo: 'todo' }
  | { tipo: 'resultados'; busqueda: string; persona: string | null }
  /** Identificadores de los mensajes marcados. */
  | { tipo: 'marcadores'; ids: number[] }
  /** Días desde 1970, en la hora de la exportación y con los dos incluidos. */
  | { tipo: 'fechas'; desde: number; hasta: number };

export interface PedidoChat {
  chat: ResumenChat;
  /** Nombre que encabeza los documentos y da nombre a los archivos. */
  titulo: string;
  /** Carpeta dentro del ZIP, si hay varios chats. */
  carpeta: string | null;
  alcance: Alcance;
  /** Rutas en la papelera de la galería: no se incluyen. */
  ocultas: string[];
}

export interface PedidoExportacion {
  chats: PedidoChat[];
  formatos: Formato[];
  fotos: boolean;
}

export interface ResultadoExportacion {
  /** Un documento suelto o un ZIP; `null` si se ha escrito en la salida indicada. */
  archivo: Blob | null;
  extension: string;
  /** Fotos disponibles que no se han podido leer. */
  fallidas: number;
}
