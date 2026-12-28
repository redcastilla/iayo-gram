import { enlaceDe, servidorDe } from '../modelo/enlaces.ts';
import { clavePersona, diaDeLocal, localDe } from '../modelo/mensajes.ts';
import type { ClaseAdjunto, Mensaje, Persona as Quien } from '../modelo/tipos.ts';
import { esComun } from './comunes.ts';
import { emojisEn, normalizarEmoji, palabrasEn, textoContable } from './palabras.ts';
import type { Persona } from './tipos.ts';

export const SIN_DIA = -1;
/** Una fecha posterior al año 2200 es un dato dañado. */
const DIA_MAXIMO = 84_000;

/** Valores distintos, numerados por orden de aparición. */
export class Diccionario<T = string> {
  readonly valores: T[] = [];
  private readonly numeros = new Map<string, number>();
  numero(clave: string, crear: () => T): number {
    let n = this.numeros.get(clave);
    if (n === undefined) {
      n = this.valores.push(crear()) - 1;
      this.numeros.set(clave, n);
    }
    return n;
  }
  buscar(clave: string): number {
    return this.numeros.get(clave) ?? -1;
  }
}

/** Qué aparece en cada mensaje: `fin[f - 1]` a `fin[f]` son los suyos. */
export class Apariciones {
  readonly valores: number[] = [];
  readonly fin: number[] = [];
  inicio(fila: number): number {
    return fila ? this.fin[fila - 1]! : 0;
  }
  tiene(fila: number, valor: number): boolean {
    for (let i = this.inicio(fila); i < this.fin[fila]!; i++) if (this.valores[i] === valor) return true;
    return false;
  }
}

export const claveReaccion = (tipo: string, emoji: string | null): string =>
  emoji ? normalizarEmoji(emoji) : tipo === 'paid' ? 'pagada' : 'personalizada';

/**
 * Lo necesario para analizar un chat, en columnas con una fila por mensaje. Se crea leyéndolo una vez; después,
 * cambiar un filtro no vuelve a leer nada. No contiene los textos: solo las palabras sueltas.
 */
export class Indice {
  readonly posiciones: number[] = [];
  /** Identificador del mensaje en la exportación. */
  readonly ids: number[] = [];
  readonly dias: number[] = [];
  /** -1 si no se sabe. */
  readonly horas: number[] = [];
  readonly autores: number[] = [];
  readonly personas = new Diccionario<Persona>();
  readonly palabras = new Diccionario();
  readonly comunes: boolean[] = [];
  readonly enPalabras = new Apariciones();
  readonly emojis = new Diccionario();
  readonly enEmojis = new Apariciones();
  readonly clases = new Diccionario<ClaseAdjunto>();
  readonly enClases = new Apariciones();
  readonly dominios = new Diccionario();
  readonly enDominios = new Apariciones();
  readonly reacciones = new Diccionario();
  readonly reaccionados: { fila: number; reaccion: number; veces: number }[] = [];
  readonly origenes = new Diccionario<Persona>();
  readonly reenvios: { fila: number; origen: number }[] = [];
  /** Solo las que responden a un mensaje de este chat. */
  readonly respuestas: { fila: number; destino: number }[] = [];
  readonly fuera = { servicio: 0, noAdmitidos: 0 };
  /** Primer y último día con mensajes. */
  extremos: [number, number] | null = null;
  private readonly filas = new Map<number, number>();
  private readonly pendientes: { fila: number; id: number }[] = [];

  anotar(m: Mensaje, posicion: number): void {
    if (m.clase === 'servicio') this.fuera.servicio++;
    if (m.clase === 'no_admitido') this.fuera.noAdmitidos++;
    if (m.clase !== 'mensaje') return;
    const fila = this.posiciones.push(posicion) - 1;
    this.ids.push(m.id);
    if (!this.filas.has(m.id)) this.filas.set(m.id, fila);
    const local = localDe(m);
    const dia = local === null ? SIN_DIA : diaDeLocal(local);
    const valido = dia >= 0 && dia <= DIA_MAXIMO;
    this.dias.push(valido ? dia : SIN_DIA);
    this.horas.push(valido && !m.soloDia ? Math.floor((local! - dia * 86_400) / 3600) : -1);
    if (valido) this.extremos = this.extremos ? [Math.min(this.extremos[0], dia), Math.max(this.extremos[1], dia)] : [dia, dia];
    this.autores.push(m.remitente ? this.persona(this.personas, m.remitente) : -1);

    // Las palabras de un reenvío no las ha escrito quien lo envía.
    const texto = m.reenvio ? '' : textoContable(m.texto);
    this.poner(this.enPalabras, this.palabras, palabrasEn(texto));
    for (let i = this.comunes.length; i < this.palabras.valores.length; i++) this.comunes.push(esComun(this.palabras.valores[i]!));
    this.poner(this.enEmojis, this.emojis, emojisEn(texto));
    this.poner(this.enClases, this.clases, m.adjuntos.map((a) => a.clase));
    const enlaces = m.texto.map(enlaceDe).filter((e) => e !== null && !e.startsWith('mailto:')) as string[];
    this.poner(this.enDominios, this.dominios, enlaces.map(servidorDe));

    for (const { tipo, emoji, cantidad } of m.reacciones) {
      const clave = claveReaccion(tipo, emoji);
      if (cantidad > 0) this.reaccionados.push({ fila, reaccion: this.reacciones.numero(clave, () => clave), veces: cantidad });
    }
    if (m.reenvio) this.reenvios.push({ fila, origen: this.persona(this.origenes, m.reenvio.de) });
    if (m.respuestaA && m.respuestaA.id !== null && m.respuestaA.chat === null) this.pendientes.push({ fila, id: m.respuestaA.id });
  }

  terminar(): this {
    for (const { fila, id } of this.pendientes) {
      const destino = this.filas.get(id);
      if (destino !== undefined && destino !== fila) this.respuestas.push({ fila, destino });
    }
    this.pendientes.length = 0;
    this.filas.clear();
    return this;
  }

  private persona(donde: Diccionario<Persona>, quien: Quien): number {
    const clave = clavePersona(quien);
    const n = donde.numero(clave, () => ({ clave, id: quien.id, nombre: quien.nombre }));
    donde.valores[n]!.nombre ??= quien.nombre;
    return n;
  }

  private poner<T extends string>(donde: Apariciones, diccionario: Diccionario<T>, valores: T[]): void {
    for (const v of valores) donde.valores.push(diccionario.numero(v, () => v));
    donde.fin.push(donde.valores.length);
  }
}
