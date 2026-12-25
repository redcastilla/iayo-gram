import { es } from './es.ts';

export const t = es;
export const IDIOMA = 'es-ES';

const formato = new Intl.NumberFormat(IDIOMA, { useGrouping: 'always' });
const plurales = new Intl.PluralRules(IDIOMA);
const fecha = new Intl.DateTimeFormat(IDIOMA, { dateStyle: 'medium', timeZone: 'UTC' });
const fechaLocal = new Intl.DateTimeFormat(IDIOMA, { dateStyle: 'medium' });

export const numero = (n: number): string => formato.format(n);

export function plural(textos: { one: string; other: string }, n: number, detalle = ''): string {
  const texto = plurales.select(n) === 'one' ? textos.one : textos.other;
  return texto.replace('{n}', () => numero(n)).replace('{detalle}', () => detalle);
}

/** Segundos en hora local de la exportación. */
export const dia = (segundos: number): string => fecha.format(segundos * 1000);

/** Día en la hora de este equipo. */
export const diaLocal = (milisegundos: number): string => fechaLocal.format(milisegundos);

/** Una sola fecha si las dos son del mismo día. */
export function rangoDeDias(primera: number, ultima: number): string {
  const [desde, hasta] = [dia(primera), dia(ultima)];
  return desde === hasta ? desde : `${desde} – ${hasta}`;
}

/** Día de un mensaje, en la hora local de la exportación si se conoce. */
export const diaDe = ({ fecha, desfase }: { fecha: number | null; desfase: number | null }): string =>
  fecha === null ? '' : dia(fecha + (desfase ?? 0) * 60);

const diaEntero = new Intl.DateTimeFormat(IDIOMA, { dateStyle: 'full', timeZone: 'UTC' });
const horaCorta = new Intl.DateTimeFormat(IDIOMA, { timeStyle: 'short', timeZone: 'UTC' });
const diaYHora = new Intl.DateTimeFormat(IDIOMA, { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });
/** En hora local de la exportación, como `dia`. */
export const diaLargo = (segundos: number): string => diaEntero.format(segundos * 1000);
export const hora = (segundos: number): string => horaCorta.format(segundos * 1000);
export const diaHora = (segundos: number): string => diaYHora.format(segundos * 1000);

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
