import { AJUSTES_INICIALES, type Ajustes, type Condiciones, type Grupo, type Unidad } from '../analisis/tipos.ts';
import { diaLargo, porIdioma, rangoDeDias } from '../i18n/indice.ts';
import { DIA } from './fechas.ts';

/** Clasificaciones que se pueden ampliar. */
export type Clasificable =
  | 'picos' | 'comparacion' | 'participacion' | 'palabras' | 'emojis' | 'clases' | 'diasAdjuntos' | 'reacciones' | 'reaccionados'
  | 'respondidos' | 'origenes' | 'reenviadores' | 'dominios';

/** Los mensajes que hay detrás de una cifra. */
export interface ListaAbierta {
  titulo: string;
  condiciones: Condiciones;
  /** Cuántos se habían pedido ya, y el último que se abrió en el chat. */
  vistos: number;
  actual: number | null;
}

/** Lo que se encuentra igual al volver al análisis de un chat. Solo en memoria, también las palabras ocultas. */
export interface SesionAnalisis {
  ajustes: Ajustes;
  /** Las del intervalo, aunque estén a medio escribir. */
  fechas: { desde: string; hasta: string } | null;
  ampliadas: Partial<Record<Clasificable, number>>;
  lista: ListaAbierta | null;
  /** Desplazamiento de la página y dato pulsado, para volver al mismo punto. */
  regreso: { arriba: number; dato: string } | null;
}

export const ANALISIS_INICIAL: SesionAnalisis = {
  ajustes: AJUSTES_INICIALES,
  fechas: null,
  ampliadas: {},
  lista: null,
  regreso: null,
};

const mesLargo = porIdioma((idioma) => new Intl.DateTimeFormat(idioma, { month: 'long', year: 'numeric', timeZone: 'UTC' }));
const mesCorto = porIdioma((idioma) => new Intl.DateTimeFormat(idioma, { month: 'short', year: '2-digit', timeZone: 'UTC' }));
const diaCorto = porIdioma((idioma) => new Intl.DateTimeFormat(idioma, { day: 'numeric', month: 'short', timeZone: 'UTC' }));
const conMayuscula = (texto: string): string => texto.charAt(0).toUpperCase() + texto.slice(1);
const enMs = (dia: number) => dia * DIA * 1000;

export const nombreDeDia = (dia: number): string => conMayuscula(diaLargo(dia * DIA));

export function nombreDePeriodo({ inicio, fin }: Pick<Grupo, 'inicio' | 'fin'>, unidad: Unidad): string {
  if (unidad === 'dia') return nombreDeDia(inicio);
  if (unidad === 'semana') return rangoDeDias(inicio * DIA, (fin - 1) * DIA);
  return unidad === 'mes' ? conMayuscula(mesLargo().format(enMs(inicio))) : String(new Date(enMs(inicio)).getUTCFullYear());
}

/** Para el eje, donde apenas hay sitio. */
export const nombreCorto = (inicio: number, unidad: Unidad): string =>
  unidad === 'anyo' ? String(new Date(enMs(inicio)).getUTCFullYear()) : (unidad === 'mes' ? mesCorto() : diaCorto()).format(enMs(inicio));

/** De 0, sin mensajes, a 5. Con raíz, unas pocas horas muy activas no dejan en blanco el resto. */
export const nivelDe = (mensajes: number, maximo: number): number => (mensajes ? Math.max(1, Math.ceil(Math.sqrt(mensajes / maximo) * 5)) : 0);

/** Adónde lleva una flecha en una cuadrícula, o `null` si esa tecla no mueve. */
export function alMover(tecla: string, actual: number, total: number, columnas: number): number | null {
  const destinos: Record<string, number> = {
    ArrowLeft: actual - 1,
    ArrowRight: actual + 1,
    Home: 0,
    End: total - 1,
    ...(columnas < total ? { ArrowUp: actual - columnas, ArrowDown: actual + columnas } : {}),
  };
  const destino = destinos[tecla];
  return destino === undefined ? null : destino < 0 || destino >= total ? actual : destino;
}
