import { simplificar } from './texto.ts';
import type { Mensaje, Persona } from './tipos.ts';

/** Identifica a una persona dentro de un chat. El HTML no trae su identificador: allí solo cuenta el nombre. */
export const clavePersona = ({ id, nombre }: Persona): string => id ?? `nombre:${nombre}`;

/** Segundos «UTC» que, escritos tal cual, dan la hora local de la exportación. */
export const localDe = ({ fecha, desfase }: Pick<Mensaje, 'fecha' | 'desfase'>): number | null =>
  fecha === null ? null : fecha + (desfase ?? 0) * 60;

export const diaDeLocal = (local: number): number => Math.floor(local / 86400);

/** Todo lo que encuentra la búsqueda en un mensaje, simplificado: texto, autor, archivos y contenido especial. */
export function textoBuscable(m: Mensaje): string {
  const partes: (string | null | undefined)[] = [
    m.texto.map((f) => f.texto).join(''),
    m.remitente?.nombre,
    m.firma,
    m.reenvio?.de.nombre,
    m.contacto?.nombre,
    m.ubicacion?.lugar,
    m.ubicacion?.direccion,
    m.servicio?.texto,
    m.encuesta?.pregunta,
    m.tareas?.titulo,
  ];
  for (const a of m.adjuntos) partes.push(a.nombre, a.titulo, a.interprete);
  for (const r of m.encuesta?.respuestas ?? []) partes.push(r.texto);
  for (const r of m.tareas?.tareas ?? []) partes.push(r.texto);
  return simplificar(partes.filter(Boolean).join('\n'));
}
