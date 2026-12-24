import { es } from './es.ts';

export const t = es;
export const IDIOMA = 'es-ES';

const formato = new Intl.NumberFormat(IDIOMA, { useGrouping: 'always' });
const plurales = new Intl.PluralRules(IDIOMA);
const fecha = new Intl.DateTimeFormat(IDIOMA, { dateStyle: 'medium', timeZone: 'UTC' });

export const numero = (n: number): string => formato.format(n);

export function plural(textos: { one: string; other: string }, n: number, detalle = ''): string {
  const texto = plurales.select(n) === 'one' ? textos.one : textos.other;
  return texto.replace('{n}', () => numero(n)).replace('{detalle}', () => detalle);
}

/** Segundos en hora local de la exportación. */
export const dia = (segundos: number): string => fecha.format(segundos * 1000);
