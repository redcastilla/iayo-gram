import { t } from '../i18n/indice.ts';
import { clavePersona, diaDeLocal, localDe } from '../modelo/mensajes.ts';
import { tramosDe } from '../modelo/texto.ts';
import type { Mensaje, Persona, ResumenChat } from '../modelo/tipos.ts';

/** Lo que se estaba haciendo en el lector de un chat, para encontrarlo igual al volver. */
export interface SesionLector {
  /** Primer mensaje a la vista. */
  posicion: number;
  /** Mensaje al que se ha saltado desde fuera del lector. */
  destacado: number | null;
  busqueda: string;
  /** Clave de la persona por la que se filtra. */
  persona: string | null;
  panel: 'buscar' | 'marcadores';
}
export const LECTOR_INICIAL: SesionLector = { posicion: 0, destacado: null, busqueda: '', persona: null, panel: 'buscar' };

export const nombrePersona = (p: Persona | null): string => p?.nombre ?? t.sinNombre.cuenta;

export const COLORES = 8;
/** Siempre el mismo para la misma persona. */
export function colorDe(p: Persona): number {
  let n = 7;
  for (const c of clavePersona(p)) n = (n * 31 + c.codePointAt(0)!) % 1_000_003;
  return n % COLORES;
}

export function iniciales(p: Persona | null): string {
  const partes = (p?.nombre ?? '').split(/\s+/).map((x) => /[\p{L}\p{N}]/u.exec(x)?.[0]).filter(Boolean);
  return [partes[0], partes.length > 1 ? partes.at(-1) : ''].join('').toUpperCase() || '?';
}

/**
 * Si un mensaje es de quien hizo la exportación. Solo se sabe en un chat personal en JSON: el identificador del
 * chat es el de la otra persona.
 */
export function esPropio(m: Mensaje, chat: Pick<ResumenChat, 'tipo' | 'id'>): boolean {
  const autor = m.remitente?.id;
  return m.clase === 'mensaje' && chat.tipo === 'personal_chat' && !!chat.id && !!autor && /^user\d+$/.test(autor) && autor !== `user${chat.id}`;
}

export const mismoDia = (a: Mensaje, b: Mensaje): boolean => {
  const [x, y] = [localDe(a), localDe(b)];
  return x === null || y === null ? x === y : diaDeLocal(x) === diaDeLocal(y);
};

const SEGUIDOS = 10 * 60;
/** Continúa al anterior: no hace falta repetir quién escribe. */
export function sigueA(m: Mensaje, anterior: Mensaje | undefined): boolean {
  if (!anterior || m.clase !== 'mensaje' || anterior.clase !== 'mensaje' || !mismoDia(m, anterior)) return false;
  if (!m.remitente || !anterior.remitente || clavePersona(m.remitente) !== clavePersona(anterior.remitente)) return false;
  if (m.reenvio || anterior.reenvio || m.bot !== anterior.bot) return false;
  return Math.abs((m.fecha ?? 0) - (anterior.fecha ?? 0)) <= SEGUIDOS;
}

const cadena = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** Sorteos, facturas y juegos: lo que se entiende sin conocer todos sus campos. */
export function lineasExtra(extra: Record<string, unknown>): [titulo: string, detalle: string][] {
  const unir = (...valores: unknown[]) => valores.map(cadena).filter(Boolean).join(' · ');
  const lineas: [string, string][] = [];
  const factura = extra['invoice_information'];
  if (typeof factura === 'object' && factura !== null) {
    const f = factura as Record<string, unknown>;
    lineas.push([t.chat.factura, unir(f['title'], f['description'], f['amount'], f['currency'])]);
  }
  if (extra['game_title'] !== undefined) lineas.push([t.chat.juego, unir(extra['game_title'], extra['game_description'])]);
  if (extra['giveaway_information'] !== undefined || extra['giveaway_results'] !== undefined || extra['giveaway'] !== undefined) lineas.push([t.chat.sorteo, cadena(extra['giveaway'])]);
  if (cadena(extra['media'])) lineas.push(['', cadena(extra['media'])]);
  return lineas;
}

/** Frase de un mensaje de servicio. En HTML ya viene escrita, en inglés. */
export function fraseDeServicio(m: Mensaje): string {
  if (!m.servicio) return '';
  if (m.servicio.texto) return m.servicio.texto;
  const { accion } = m.servicio;
  const extra = m.extra ?? {};
  const miembros = Array.isArray(extra['members']) ? extra['members'].map((x) => cadena(x) || t.sinNombre.cuenta) : [];
  const datos: Record<string, string> = {
    quien: m.remitente?.nombre ?? t.chat.alguien,
    titulo: cadena(extra['title']) || cadena(extra['new_title']),
    miembros: miembros.join(', ') || t.chat.alguien,
    segundos: cadena(extra['duration_seconds']),
    accion: accion.replaceAll('_', ' '),
  };
  const conocida = Object.hasOwn(t.chat.servicio, accion) ? t.chat.servicio[accion as keyof typeof t.chat.servicio] : t.chat.otroServicio;
  return conocida.replace(/\{(\w+)\}/g, (_, clave: string) => datos[clave] ?? '');
}

/** Una línea que resume el mensaje: su texto o, si no tiene, lo que lleva. */
export function resumenDe(m: Mensaje): string {
  const texto = m.texto.map((f) => (f.tipo === 'spoiler' ? '▒'.repeat(Math.min(8, f.texto.length)) : f.texto)).join('').trim();
  if (texto) return texto;
  if (m.clase === 'servicio') return fraseDeServicio(m);
  if (m.clase === 'no_admitido') return t.chat.noAdmitido;
  if (m.encuesta) return `${t.chat.encuesta}: ${m.encuesta.pregunta}`;
  if (m.tareas) return `${t.chat.tareas}: ${m.tareas.titulo}`;
  if (m.contacto) return `${t.chat.contacto}: ${m.contacto.nombre}`;
  if (m.ubicacion) return [t.chat.ubicacion, m.ubicacion.lugar].filter(Boolean).join(': ');
  const [a] = m.adjuntos;
  return a ? [t.chat.clase[a.clase], a.titulo ?? a.nombre].filter(Boolean).join(': ') : t.chat.sinTexto;
}

const ANTES = 40;
const LARGO = 180;
/** Trozo del mensaje en el que aparece lo buscado. */
export function extractoDe(m: Mensaje, palabras: string[]): string {
  const candidatos = [
    resumenDe(m),
    ...m.adjuntos.flatMap((a) => [a.nombre, [a.interprete, a.titulo].filter(Boolean).join(' – ')]),
    ...(m.encuesta?.respuestas ?? []).map((r) => r.texto),
    ...(m.tareas?.tareas ?? []).map((r) => r.texto),
    m.ubicacion?.direccion,
    m.reenvio?.de.nombre,
  ].filter((x): x is string => !!x);
  const elegido = candidatos.find((c) => tramosDe(c, palabras).length) ?? candidatos[0]!;
  const inicio = tramosDe(elegido, palabras)[0]?.[0] ?? 0;
  // Se corta entre caracteres completos, para no partir un emoji.
  const antes = [...elegido.slice(0, inicio)];
  const resto = [...elegido.slice(inicio)];
  const previo = antes.length > ANTES ? `…${antes.slice(-ANTES).join('')}` : antes.join('');
  return previo + (resto.length > LARGO ? `${resto.slice(0, LARGO).join('')}…` : resto.join(''));
}
