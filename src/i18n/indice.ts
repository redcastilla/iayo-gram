import type { Textos } from './es.ts';

/**
 * Los textos del idioma elegido. Cambian con `ponerIdioma`: hay que leerlos al usarlos, nunca guardarlos en una
 * constante. Los diccionarios no se importan aquí, para que el Worker no los lleve dentro.
 */
export let t: Textos;
/** El idioma con su región, como `es-ES`. */
export let IDIOMA: string;

export function ponerIdioma(idioma: string, textos: Textos): void {
  IDIOMA = idioma;
  t = textos;
}

/** Algo que se construye una vez por idioma, como los formatos de fecha. */
export function porIdioma<T>(crear: (idioma: string) => T): () => T {
  let hecho: { idioma: string; valor: T } | undefined;
  return () => {
    if (hecho?.idioma !== IDIOMA) hecho = { idioma: IDIOMA, valor: crear(IDIOMA) };
    return hecho!.valor;
  };
}

const deFecha = (opciones: Intl.DateTimeFormatOptions) => porIdioma((idioma) => new Intl.DateTimeFormat(idioma, opciones));
const formato = porIdioma((idioma) => new Intl.NumberFormat(idioma, { useGrouping: 'always' }));
const plurales = porIdioma((idioma) => new Intl.PluralRules(idioma));
const fecha = deFecha({ dateStyle: 'medium', timeZone: 'UTC' });
const fechaLocal = deFecha({ dateStyle: 'medium' });

export const numero = (n: number): string => formato().format(n);

/** Un rótulo dentro de una frase: sin la mayúscula inicial, salvo en alemán, donde los nombres la llevan siempre. */
export const enFrase = (texto: string): string =>
  IDIOMA.startsWith('de') ? texto : texto.replace(/^(?!Telegram)\p{Lu}(?!\p{Lu})/u, (x) => x.toLowerCase());

export function plural(textos: { one: string; other: string }, n: number, detalle = ''): string {
  const texto = plurales().select(n) === 'one' ? textos.one : textos.other;
  return texto.replace('{n}', () => numero(n)).replace('{detalle}', () => detalle);
}

/** Segundos en hora local de la exportación. */
export const dia = (segundos: number): string => fecha().format(segundos * 1000);

/** Día en la hora de este equipo. */
export const diaLocal = (milisegundos: number): string => fechaLocal().format(milisegundos);

/** Una sola fecha si las dos son del mismo día. */
export function rangoDeDias(primera: number, ultima: number): string {
  const [desde, hasta] = [dia(primera), dia(ultima)];
  return desde === hasta ? desde : `${desde} – ${hasta}`;
}

/** Día de un mensaje, en la hora local de la exportación si se conoce. */
export const diaDe = ({ fecha, desfase }: { fecha: number | null; desfase: number | null }): string =>
  fecha === null ? '' : dia(fecha + (desfase ?? 0) * 60);

const diaEntero = deFecha({ dateStyle: 'full', timeZone: 'UTC' });
const horaCorta = deFecha({ timeStyle: 'short', timeZone: 'UTC' });
const diaYHora = deFecha({ dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });
/** En hora local de la exportación, como `dia`. */
export const diaLargo = (segundos: number): string => diaEntero().format(segundos * 1000);
export const hora = (segundos: number): string => horaCorta().format(segundos * 1000);
export const diaHora = (segundos: number): string => diaYHora().format(segundos * 1000);

const UNIDADES = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;

export function tamano(bytes: number): string {
  let i = 0;
  let n = bytes;
  // 999,95 ya se redondearía a 1.000.
  while (n >= 999.95 && i < UNIDADES.length - 1) {
    n /= 1000;
    i++;
  }
  return new Intl.NumberFormat(IDIOMA, {
    style: 'unit',
    unit: UNIDADES[i]!,
    unitDisplay: i ? 'short' : 'long',
    maximumFractionDigits: n < 100 ? 1 : 0,
  }).format(n);
}

export function duracion(segundos: number): string {
  const s = Math.round(segundos);
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  const dos = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${dos(m)}:${dos(s % 60)}` : `${m}:${dos(s % 60)}`;
}
