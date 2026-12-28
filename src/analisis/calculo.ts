import { SIN_DIA, type Apariciones, type Diccionario, type Indice } from './indice.ts';
import type { Ajustes, Analisis, Comparacion, Condiciones, Cuenta, DePersona, Destacado, Grupo, Lista, Persona, Rango, Unidad } from './tipos.ts';

const MS = 86_400_000;
export const UNIDADES: Unidad[] = ['dia', 'semana', 'mes', 'anyo'];
/** Más barras no se distinguen ni se manejan bien. */
export const MAX_GRUPOS = 750;
const LARGO: Record<Unidad, number> = { dia: 1, semana: 7, mes: 28, anyo: 365 };
/** Lo que se envía de cada clasificación. El CSV las trae enteras. */
const EN_PANTALLA = 200;

/** 0 es lunes. El 1 de enero de 1970 fue jueves. */
export const diaDeLaSemana = (dia: number): number => (dia + 3) % 7;

export function inicioDe(dia: number, unidad: Unidad): number {
  if (unidad === 'dia') return dia;
  if (unidad === 'semana') return dia - diaDeLaSemana(dia);
  const fecha = new Date(dia * MS);
  return Date.UTC(fecha.getUTCFullYear(), unidad === 'mes' ? fecha.getUTCMonth() : 0, 1) / MS;
}
export function finDe(inicio: number, unidad: Unidad): number {
  if (unidad === 'dia') return inicio + 1;
  if (unidad === 'semana') return inicio + 7;
  const fecha = new Date(inicio * MS);
  return Date.UTC(fecha.getUTCFullYear() + (unidad === 'anyo' ? 1 : 0), unidad === 'mes' ? fecha.getUTCMonth() + 1 : 0, 1) / MS;
}

/** Todos los periodos seguidos, también los que no tienen mensajes. */
function agrupar(porDia: Map<number, number>, unidad: Unidad): Grupo[] {
  if (!porDia.size) return [];
  const suma = new Map<number, number>();
  let [primero, ultimo] = [Infinity, -Infinity];
  for (const [dia, mensajes] of porDia) {
    const inicio = inicioDe(dia, unidad);
    suma.set(inicio, (suma.get(inicio) ?? 0) + mensajes);
    primero = Math.min(primero, inicio);
    ultimo = Math.max(ultimo, inicio);
  }
  const salida: Grupo[] = [];
  for (let inicio = primero; inicio <= ultimo; ) {
    const fin = finDe(inicio, unidad);
    salida.push({ inicio, fin, mensajes: suma.get(inicio) ?? 0 });
    inicio = fin;
  }
  return salida;
}

/** Primer y último día, o `null` si cuenta todo, también lo que no tiene fecha. */
function limitesDe({ extremos }: Indice, rango: Rango): [number, number] | null {
  if (rango.tipo === 'todo') return null;
  if (rango.tipo === 'fechas') return [rango.desde, rango.hasta];
  const ultimo = extremos?.[1] ?? 0;
  return [ultimo - rango.dias + 1, ultimo];
}
const dentro = (dia: number, limites: [number, number] | null): boolean =>
  !limites || (dia !== SIN_DIA && dia >= limites[0] && dia <= limites[1]);

const sumar = <K>(mapa: Map<K, number>, clave: K, cantidad = 1): void => void mapa.set(clave, (mapa.get(clave) ?? 0) + cantidad);

function cortar<T>(todos: T[], limite: number): Lista<T> {
  return { total: todos.length, primeros: todos.slice(0, limite) };
}

/** Cuenta valores numerados: cuántas veces sale cada uno y en cuántos mensajes. */
class Contador {
  private readonly veces: Uint32Array;
  private readonly mensajes: Uint32Array;
  private readonly ultima: Int32Array;
  constructor(cuantos: number) {
    this.veces = new Uint32Array(cuantos);
    this.mensajes = new Uint32Array(cuantos);
    this.ultima = new Int32Array(cuantos).fill(-1);
  }
  sumar(valor: number, fila: number, veces = 1): void {
    this.veces[valor]! += veces;
    if (this.ultima[valor] === fila) return;
    this.ultima[valor] = fila;
    this.mensajes[valor]!++;
  }
  anotar(donde: Apariciones, fila: number): void {
    for (let i = donde.inicio(fila); i < donde.fin[fila]!; i++) this.sumar(donde.valores[i]!, fila);
  }
  lista<T extends string>({ valores }: Diccionario<T>, limite: number, vale: (n: number) => boolean = () => true): Lista<Cuenta & { clave: T }> {
    const elegidos: number[] = [];
    for (let n = 0; n < valores.length; n++) if (this.veces[n] && vale(n)) elegidos.push(n);
    elegidos.sort((a, b) => this.veces[b]! - this.veces[a]! || (valores[a]! < valores[b]! ? -1 : 1));
    return {
      total: elegidos.length,
      primeros: elegidos.slice(0, limite).map((n) => ({ clave: valores[n]!, veces: this.veces[n]!, mensajes: this.mensajes[n]! })),
    };
  }
}

const dePersonas = (cuentas: Map<number, number>, personas: Diccionario<Persona>): DePersona[] =>
  [...cuentas].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([n, mensajes]) => ({ ...personas.valores[n]!, mensajes }));
const deDias = (porDia: Map<number, number>): [number, number][] => [...porDia].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
const deFilas = ({ posiciones }: Indice, cuentas: Map<number, number>): Destacado[] =>
  [...cuentas].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([fila, veces]) => ({ posicion: posiciones[fila]!, veces }));

/** Usa todo el chat: con pocos días elegidos no habría nada que comparar. */
function comparar(indice: Indice, { unidad, a, b }: Ajustes['comparacion'], limite: number): Comparacion | null {
  const { dias, autores, personas, extremos } = indice;
  const porDia = new Map<number, number>();
  for (const dia of dias) if (dia !== SIN_DIA) sumar(porDia, dia);
  const opciones = agrupar(porDia, unidad);
  if (!opciones.length || !extremos) return null;
  const buscar = (inicio: number | null, otro: Grupo) => opciones.find((g) => g.inicio === inicio) ?? otro;
  const segundo = buscar(b, opciones.at(-1)!);
  const primero = buscar(a, opciones.at(-2) ?? opciones[0]!);
  const suyos = new Map<number, { a: number; b: number }>();
  dias.forEach((dia, fila) => {
    const autor = autores[fila]!;
    if (dia === SIN_DIA || autor < 0) return;
    for (const [cual, g] of [['a', primero], ['b', segundo]] as const) {
      if (dia < g.inicio || dia >= g.fin) continue;
      let suyo = suyos.get(autor);
      if (!suyo) suyos.set(autor, (suyo = { a: 0, b: 0 }));
      suyo[cual]++;
    }
  });
  const incompleto = (g: Grupo) => g.inicio < extremos[0] || g.fin - 1 > extremos[1];
  return {
    opciones,
    a: primero,
    b: segundo,
    incompletos: { a: incompleto(primero), b: incompleto(segundo) },
    personas: cortar(
      [...suyos].sort((x, y) => y[1].a + y[1].b - x[1].a - x[1].b || x[0] - y[0]).map(([n, c]) => ({ ...personas.valores[n]!, ...c })),
      limite,
    ),
  };
}

/** @param limite Elementos de cada clasificación; sin límite, para el CSV. */
export function analizar(indice: Indice, ajustes: Ajustes, limite = EN_PANTALLA): Analisis {
  const { dias, horas, autores, personas, enClases, clases } = indice;
  const limites = limitesDe(indice, ajustes.rango);
  const incluida = dias.map((dia) => dentro(dia, limites));
  const autorDe = (clave: string | null) => (clave === null ? null : personas.buscar(clave));
  const [enEvolucion, enPalabras] = [autorDe(ajustes.evolucion.persona), autorDe(ajustes.palabras.persona)];
  const clase = ajustes.adjuntos.clase === null ? null : clases.buscar(ajustes.adjuntos.clase);

  const porDia = new Map<number, number>();
  const evolucion = new Map<number, number>();
  const porAutor = new Map<number, number>();
  const adjuntosPorDia = new Map<number, number>();
  const calor = Array.from({ length: 168 }, () => 0);
  const [palabras, emojis] = [new Contador(indice.palabras.valores.length), new Contador(indice.emojis.valores.length)];
  const [porClase, dominios] = [new Contador(clases.valores.length), new Contador(indice.dominios.valores.length)];
  let [mensajes, adjuntos, sinFecha] = [0, 0, 0];

  for (let fila = 0; fila < dias.length; fila++) {
    if (!incluida[fila]) continue;
    const [dia, autor] = [dias[fila]!, autores[fila]!];
    mensajes++;
    if (autor >= 0) sumar(porAutor, autor);
    const [inicio, fin] = [enClases.inicio(fila), enClases.fin[fila]!];
    adjuntos += fin - inicio;
    porClase.anotar(enClases, fila);
    dominios.anotar(indice.enDominios, fila);
    if (enPalabras === null || autor === enPalabras) {
      palabras.anotar(indice.enPalabras, fila);
      emojis.anotar(indice.enEmojis, fila);
    }
    if (dia === SIN_DIA) {
      sinFecha++;
      continue;
    }
    sumar(porDia, dia);
    if (enEvolucion === null || autor === enEvolucion) sumar(evolucion, dia);
    for (let i = inicio; i < fin; i++) if (clase === null || enClases.valores[i] === clase) sumar(adjuntosPorDia, dia);
    if (horas[fila]! >= 0) calor[diaDeLaSemana(dia) * 24 + horas[fila]!]!++;
  }

  const reacciones = new Contador(indice.reacciones.valores.length);
  const porReacciones = new Map<number, number>();
  for (const { fila, reaccion, veces } of indice.reaccionados) {
    if (!incluida[fila]) continue;
    reacciones.sumar(reaccion, fila, veces);
    sumar(porReacciones, fila, veces);
  }
  const porRespuestas = new Map<number, number>();
  for (const { fila, destino } of indice.respuestas) if (incluida[fila]) sumar(porRespuestas, destino);
  const [porOrigen, porReenviador] = [new Map<number, number>(), new Map<number, number>()];
  for (const { fila, origen } of indice.reenvios) {
    if (!incluida[fila]) continue;
    sumar(porOrigen, origen);
    if (autores[fila]! >= 0) sumar(porReenviador, autores[fila]!);
  }

  let [desde, hasta] = [Infinity, -Infinity];
  for (const dia of porDia.keys()) [desde, hasta] = [Math.min(desde, dia), Math.max(hasta, dia)];
  const duracion = porDia.size ? hasta - desde + 1 : 0;
  const unidades = UNIDADES.filter((u) => u === 'anyo' || duracion / LARGO[u] <= MAX_GRUPOS);
  const automatica = duracion <= 45 ? 'dia' : duracion <= 370 ? 'semana' : duracion <= 3700 ? 'mes' : 'anyo';
  const unidad = ajustes.evolucion.unidad && unidades.includes(ajustes.evolucion.unidad) ? ajustes.evolucion.unidad : automatica;
  // Con una persona elegida, el gráfico abarca lo mismo que sin ella.
  for (const extremo of porDia.size ? [desde, hasta] : []) sumar(evolucion, extremo, 0);

  const { comunes, ocultas } = ajustes.palabras;
  const escondidas = new Set(ocultas.map((p) => indice.palabras.buscar(p)));
  return {
    mensajes,
    participantes: porAutor.size,
    diasActivos: porDia.size,
    adjuntos,
    desde: porDia.size ? desde : null,
    hasta: porDia.size ? hasta : null,
    sinFecha,
    fuera: indice.fuera,
    evolucion: { unidad, unidades, grupos: agrupar(evolucion, unidad) },
    picos: cortar(deDias(porDia).map(([dia, n]) => ({ dia, mensajes: n })), limite),
    comparacion: comparar(indice, ajustes.comparacion, limite),
    participacion: cortar(dePersonas(porAutor, personas), limite),
    palabras: palabras.lista(indice.palabras, limite, (n) => (comunes || !indice.comunes[n]) && !escondidas.has(n)),
    emojis: emojis.lista(indice.emojis, limite),
    clases: porClase.lista(clases, Infinity).primeros.map(({ clave, ...c }) => ({ clase: clave, ...c })),
    diasAdjuntos: cortar(deDias(adjuntosPorDia).map(([dia, veces]) => ({ dia, veces })), limite),
    calor,
    reacciones: reacciones.lista(indice.reacciones, limite),
    reaccionados: cortar(deFilas(indice, porReacciones), limite),
    respondidos: cortar(deFilas(indice, porRespuestas), limite),
    origenes: cortar(dePersonas(porOrigen, indice.origenes), limite),
    reenviadores: cortar(dePersonas(porReenviador, personas), limite),
    dominios: dominios.lista(indice.dominios, limite),
  };
}

/** Adjuntos de cada día y clase, para el CSV. Los que no tienen fecha van en `SIN_DIA`. */
export function adjuntosPorDia(indice: Indice, rango: Rango): Map<number, Map<string, number>> {
  const { dias, enClases, clases } = indice;
  const limites = limitesDe(indice, rango);
  const salida = new Map<number, Map<string, number>>();
  dias.forEach((dia, fila) => {
    if (!dentro(dia, limites)) return;
    for (let i = enClases.inicio(fila); i < enClases.fin[fila]!; i++) {
      let suyos = salida.get(dia);
      if (!suyos) salida.set(dia, (suyos = new Map()));
      sumar(suyos, clases.valores[enClases.valores[i]!]!);
    }
  });
  return salida;
}

/** Posiciones, en el orden del chat, de los mensajes que hay detrás de una cifra. */
export function posicionesDe(indice: Indice, c: Condiciones): number[] {
  const { dias, horas, autores, posiciones } = indice;
  const limites = limitesDe(indice, c.rango);
  const pruebas: ((fila: number) => boolean)[] = [(f) => dentro(dias[f]!, limites)];
  if (c.desde !== undefined) pruebas.push((f) => dias[f]! !== SIN_DIA && dias[f]! >= c.desde!);
  if (c.hasta !== undefined) pruebas.push((f) => dias[f]! !== SIN_DIA && dias[f]! <= c.hasta!);
  if (c.persona != null) {
    const autor = indice.personas.buscar(c.persona);
    pruebas.push((f) => autor >= 0 && autores[f] === autor);
  }
  if (c.diaSemana !== undefined) pruebas.push((f) => dias[f]! !== SIN_DIA && diaDeLaSemana(dias[f]!) === c.diaSemana);
  if (c.hora !== undefined) pruebas.push((f) => horas[f] === c.hora);
  const contiene = (donde: Apariciones, valor: number) => void pruebas.push((f) => donde.tiene(f, valor));
  if (c.palabra !== undefined) contiene(indice.enPalabras, indice.palabras.buscar(c.palabra));
  if (c.emoji !== undefined) contiene(indice.enEmojis, indice.emojis.buscar(c.emoji));
  if (c.dominio !== undefined) contiene(indice.enDominios, indice.dominios.buscar(c.dominio));
  if (c.clase === 'todas') pruebas.push((f) => indice.enClases.fin[f]! > indice.enClases.inicio(f));
  else if (c.clase !== undefined) contiene(indice.enClases, indice.clases.buscar(c.clase));
  const entre = (filas: number[]) => {
    const suyas = new Set(filas);
    pruebas.push((f) => suyas.has(f));
  };
  if (c.reaccion !== undefined) {
    const suya = indice.reacciones.buscar(c.reaccion);
    entre(indice.reaccionados.filter((r) => r.reaccion === suya).map((r) => r.fila));
  }
  if (c.respuestaA !== undefined) entre(indice.respuestas.filter((r) => posiciones[r.destino] === c.respuestaA).map((r) => r.fila));
  if (c.origen !== undefined) {
    const suyo = indice.origenes.buscar(c.origen);
    entre(indice.reenvios.filter((r) => r.origen === suyo).map((r) => r.fila));
  }
  if (c.reenviado) entre(indice.reenvios.map((r) => r.fila));
  return posiciones.filter((_, fila) => pruebas.every((prueba) => prueba(fila)));
}
