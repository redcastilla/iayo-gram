import type { ClaseAdjunto } from '../modelo/tipos.ts';

export type Unidad = 'dia' | 'semana' | 'mes' | 'anyo';

/** Días desde 1970 en la hora de la exportación, los dos incluidos. */
export type Rango = { tipo: 'todo' } | { tipo: 'dias'; dias: number } | { tipo: 'fechas'; desde: number; hasta: number };

/** Lo elegido en la vista. Solo vive en memoria, también las palabras ocultas. */
export interface Ajustes {
  rango: Rango;
  /** Sin unidad, la que mejor encaje con la duración. */
  evolucion: { unidad: Unidad | null; persona: string | null };
  /** Compara dentro de todo el chat. Sin periodos, los dos últimos. */
  comparacion: { unidad: Exclude<Unidad, 'dia'>; a: number | null; b: number | null };
  palabras: { persona: string | null; comunes: boolean; ocultas: string[] };
  adjuntos: { clase: ClaseAdjunto | null };
}

export const AJUSTES_INICIALES: Ajustes = {
  rango: { tipo: 'todo' },
  evolucion: { unidad: null, persona: null },
  comparacion: { unidad: 'mes', a: null, b: null },
  palabras: { persona: null, comunes: false, ocultas: [] },
  adjuntos: { clase: null },
};

/** Qué mensajes hay detrás de una cifra: los que cumplen todo lo indicado. */
export interface Condiciones {
  rango: Rango;
  desde?: number;
  hasta?: number;
  persona?: string | null;
  /** De 0 (lunes) a 6. */
  diaSemana?: number;
  hora?: number;
  palabra?: string;
  emoji?: string;
  /** `todas`: que lleve algún adjunto. */
  clase?: ClaseAdjunto | 'todas';
  reaccion?: string;
  /** Posición del mensaje al que responden. */
  respuestaA?: number;
  origen?: string;
  reenviado?: true;
  dominio?: string;
}

/** Los primeros de una clasificación, y cuántos hay. */
export interface Lista<T> {
  total: number;
  primeros: T[];
}
export interface Persona {
  clave: string;
  id: string | null;
  nombre: string | null;
}
export interface DePersona extends Persona {
  mensajes: number;
}
export interface Cuenta {
  clave: string;
  veces: number;
  mensajes: number;
}
export interface Grupo {
  /** Primer día, y el siguiente al último. */
  inicio: number;
  fin: number;
  mensajes: number;
}
export interface Destacado {
  posicion: number;
  veces: number;
}

export interface Comparacion {
  opciones: Grupo[];
  a: Grupo;
  b: Grupo;
  /** El chat empieza o termina a mitad del periodo. */
  incompletos: { a: boolean; b: boolean };
  personas: Lista<Persona & { a: number; b: number }>;
}

export interface Analisis {
  mensajes: number;
  participantes: number;
  diasActivos: number;
  adjuntos: number;
  /** Primer y último día con mensajes. */
  desde: number | null;
  hasta: number | null;
  /** Mensajes contados sin fecha, y los que no se cuentan nunca. */
  sinFecha: number;
  fuera: { servicio: number; noAdmitidos: number };
  evolucion: { unidad: Unidad; unidades: Unidad[]; grupos: Grupo[] };
  picos: Lista<{ dia: number; mensajes: number }>;
  comparacion: Comparacion | null;
  participacion: Lista<DePersona>;
  palabras: Lista<Cuenta>;
  emojis: Lista<Cuenta>;
  clases: { clase: ClaseAdjunto; veces: number; mensajes: number }[];
  diasAdjuntos: Lista<{ dia: number; veces: number }>;
  /** 7 días por 24 horas, desde el lunes a las 0. */
  calor: number[];
  reacciones: Lista<Cuenta>;
  reaccionados: Lista<Destacado>;
  respondidos: Lista<Destacado>;
  origenes: Lista<DePersona>;
  reenviadores: Lista<DePersona>;
  dominios: Lista<Cuenta>;
}

export const SECCIONES = [
  'evolucion', 'calor', 'picos', 'comparacion', 'participacion', 'palabras', 'adjuntos', 'reacciones', 'reaccionados',
  'respondidos', 'reenvios', 'dominios',
] as const;
export type Seccion = (typeof SECCIONES)[number];
