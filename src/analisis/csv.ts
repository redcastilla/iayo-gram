import { crearCsv } from '../exportar/texto.ts';
import { t } from '../i18n/indice.ts';
import { diaDeLaSemana, adjuntosPorDia, analizar } from './calculo.ts';
import { SIN_DIA, type Indice } from './indice.ts';
import type { Ajustes, Destacado, Grupo, Persona, Seccion } from './tipos.ts';

const enIso = (dia: number): string => new Date(dia * 86_400_000).toISOString().slice(0, 10);
const nombre = (p: Persona): string => p.nombre ?? t.sinNombre.cuenta;
/** Un decimal basta. Con más, la suma no cuadra mejor y se lee peor. */
export const porcentaje = (parte: number, total: number): number | null => (total ? Math.round((parte / total) * 1000) / 10 : null);
/** Cuánto cambia de `a` a `b`. Desde cero no hay porcentaje que valga. */
export const cambio = (a: number, b: number): number | null => porcentaje(b - a, a);

/** Las cifras de un apartado, con los ajustes que se ven en pantalla y sin recortar la lista. */
export function cifrasEnCsv(indice: Indice, seccion: Seccion, ajustes: Ajustes): Blob {
  const { fila, cerrar } = crearCsv();
  const a = analizar(indice, ajustes, Infinity);
  const c = t.analisis.columnas;
  const deQuien = (clave: string | null) => {
    const suya = clave === null ? undefined : indice.personas.valores[indice.personas.buscar(clave)];
    return suya ? nombre(suya) : t.analisis.todas;
  };
  const destacados = (lista: Destacado[], columna: string) => {
    fila([c.id, c.fecha, c.persona, columna]);
    const filas = new Map(indice.posiciones.map((posicion, n) => [posicion, n]));
    for (const { posicion, veces } of lista) {
      const n = filas.get(posicion)!;
      const [dia, autor] = [indice.dias[n]!, indice.personas.valores[indice.autores[n]!]];
      fila([indice.ids[n]!, dia === SIN_DIA ? null : enIso(dia), autor ? nombre(autor) : null, veces]);
    }
  };

  switch (seccion) {
    case 'evolucion':
      fila([c.desde, c.hasta, c.persona, c.mensajes]);
      for (const g of a.evolucion.grupos) fila([enIso(g.inicio), enIso(g.fin - 1), deQuien(ajustes.evolucion.persona), g.mensajes]);
      break;
    case 'calor':
      fila([c.diaSemana, c.hora, c.mensajes]);
      a.calor.forEach((mensajes, i) => fila([t.analisis.diasSemana[Math.floor(i / 24)]!, i % 24, mensajes]));
      break;
    case 'picos':
      fila([c.fecha, c.diaSemana, c.mensajes]);
      for (const { dia, mensajes } of a.picos.primeros) fila([enIso(dia), t.analisis.diasSemana[diaDeLaSemana(dia)]!, mensajes]);
      break;
    case 'comparacion': {
      const comparacion = a.comparacion;
      if (!comparacion) break;
      const periodo = (g: Grupo) => t.analisis.columnaPeriodo.replace('{desde}', enIso(g.inicio)).replace('{hasta}', enIso(g.fin - 1));
      fila([c.persona, c.identificador, periodo(comparacion.a), periodo(comparacion.b), c.cambio, c.cambioPorcentaje]);
      const [antes, despues] = [comparacion.a.mensajes, comparacion.b.mensajes];
      fila([t.analisis.total, null, antes, despues, despues - antes, cambio(antes, despues)]);
      for (const p of comparacion.personas.primeros) fila([nombre(p), p.id, p.a, p.b, p.b - p.a, cambio(p.a, p.b)]);
      break;
    }
    case 'participacion':
      fila([c.persona, c.identificador, c.mensajes, c.porcentaje]);
      for (const p of a.participacion.primeros) fila([nombre(p), p.id, p.mensajes, porcentaje(p.mensajes, a.mensajes)]);
      break;
    case 'palabras': {
      fila([c.tipo, c.termino, c.persona, c.veces, c.mensajes]);
      const quien = deQuien(ajustes.palabras.persona);
      for (const p of a.palabras.primeros) fila([t.analisis.palabra, p.clave, quien, p.veces, p.mensajes]);
      for (const e of a.emojis.primeros) fila([t.analisis.emoji, e.clave, quien, e.veces, e.mensajes]);
      break;
    }
    case 'adjuntos': {
      fila([c.fecha, c.tipo, c.cantidad]);
      const dias = [...adjuntosPorDia(indice, ajustes.rango)].sort((x, y) => x[0] - y[0]);
      for (const [dia, clases] of dias) {
        for (const { clase } of a.clases) {
          const cantidad = clases.get(clase);
          if (cantidad) fila([dia === SIN_DIA ? null : enIso(dia), t.clases[clase], cantidad]);
        }
      }
      break;
    }
    case 'reacciones':
      fila([c.reaccion, c.veces, c.mensajes]);
      for (const r of a.reacciones.primeros) fila([textoReaccion(r.clave), r.veces, r.mensajes]);
      break;
    case 'reaccionados':
      destacados(a.reaccionados.primeros, c.reacciones);
      break;
    case 'respondidos':
      destacados(a.respondidos.primeros, c.respuestas);
      break;
    case 'reenvios':
      fila([c.tipo, c.nombre, c.identificador, c.mensajes]);
      for (const o of a.origenes.primeros) fila([t.analisis.origen, nombre(o), o.id, o.mensajes]);
      for (const p of a.reenviadores.primeros) fila([t.analisis.reenvia, nombre(p), p.id, p.mensajes]);
      break;
    case 'dominios':
      fila([c.dominio, c.veces, c.mensajes]);
      for (const d of a.dominios.primeros) fila([d.clave, d.veces, d.mensajes]);
  }
  return cerrar();
}

export const textoReaccion = (clave: string): string =>
  clave === 'pagada' || clave === 'personalizada' ? t.analisis.reaccion[clave] : clave;
