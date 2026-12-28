import type { ClaseAdjunto, EstadoArchivo, TipoChat } from '../modelo/tipos.ts';
import type { TipoReferencia } from './referencias.ts';

/** De qué archivos salen los mensajes de un chat. */
export interface Procedencia {
  formato: 'json' | 'html';
  /** Carpeta de su exportación. */
  base: string;
  datos: string[];
}

export interface AjustesInforme {
  /** Sin él, tampoco salen el contexto de las referencias ni lo que contienen encuestas, tareas o contactos. */
  conTexto: boolean;
}

export interface ArchivoInforme {
  id: string;
  ruta: string;
  tamano: number;
  /** `null` si no se ha podido leer. */
  sha256: string | null;
  /** `formato`: páginas, estilos e iconos con los que Telegram Desktop presenta su HTML. */
  uso: 'datos' | 'adjunto' | 'miniatura' | 'formato' | 'sin_citar';
  /** Mensajes que lo citan, por su número en el informe. */
  mensajes: number[];
}

export interface AdjuntoInforme {
  mensaje: number;
  clase: ClaseAdjunto;
  nombre: string | null;
  estado: EstadoArchivo;
  /** Identificador del archivo en el inventario. */
  archivo: string | null;
  ruta: string | null;
  /** El que declara la exportación. */
  tamanoDeclarado: number | null;
}

export interface ReferenciaInforme {
  tipo: TipoReferencia;
  valor: string;
  /** En algún mensaje la dirección no se lee: está tras un enlace o un botón. */
  oculta: boolean;
  mensajes: number[];
  /** En el primer mensaje que la cita; `null` en un informe sin textos. */
  contexto: string | null;
}

export interface ParticipanteInforme {
  id: string | null;
  nombre: string | null;
  mensajes: number;
  /** Número de su primer mensaje. */
  primero: number;
}

export interface OrigenInforme {
  tipo: 'zip' | 'archivos';
  /** Solo un ZIP tiene nombre, tamaño y huella propios. */
  nombre: string | null;
  tamano: number | null;
  sha256: string | null;
  formato: 'json' | 'html';
  zonas: string[];
  /** Archivos de otros chats de la misma exportación: solo cuántos son. */
  ajenos: number;
}

export interface DatosInforme {
  titulo: string;
  tipo: TipoChat;
  idChat: string | null;
  generado: Date;
  conTexto: boolean;
  mensajes: number;
  servicio: number;
  /** Segundos en la hora de la exportación. */
  primera: number | null;
  ultima: number | null;
  origen: OrigenInforme;
  participantes: ParticipanteInforme[];
  adjuntos: AdjuntoInforme[];
  archivos: ArchivoInforme[];
  referencias: ReferenciaInforme[];
  avisos: string[];
}

export interface DocumentoInforme {
  nombre: string;
  blob: Blob;
  sha256: string;
}

export interface InformeComprimido {
  zip: Blob;
  /** La de `manifest.json`. */
  sha256: string;
}

export interface Informe {
  pdf: DocumentoInforme[];
  manifest: DocumentoInforme;
}
