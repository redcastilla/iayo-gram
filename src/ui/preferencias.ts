import { CODIGOS, cambiarA, delNavegador, type Idioma } from '../i18n/idiomas.ts';
import { guardarAjustes, leerAjustes } from './recuerdo.ts';

export const TEMAS = ['claro', 'oscuro'] as const;
export type Tema = (typeof TEMAS)[number];

/** Lo elegido a mano; `null` en lo que no se haya elegido. */
export interface Preferencias {
  idioma: Idioma | null;
  tema: Tema | null;
}

const conocido = <T extends string>(lista: readonly T[], valor: unknown): T | null => lista.find((x) => x === valor) ?? null;

/** De la dirección (`#en-oscuro`). Lo que no se conoce se ignora: cualquiera puede escribirla. */
export function deDireccion(ancla: string): Preferencias {
  const partes = ancla.replace(/^#/, '').toLowerCase().split('-');
  const primero = <T extends string>(lista: readonly T[]) => partes.map((p) => conocido(lista, p)).find((x) => x !== null) ?? null;
  return { idioma: primero(CODIGOS), tema: primero(TEMAS) };
}

export const aDireccion = ({ idioma, tema }: Preferencias): string => [idioma, tema].filter(Boolean).join('-');

/** Manda la dirección, que se ha podido guardar en los favoritos; después, lo recordado con la casilla. */
export async function leerPreferencias(): Promise<Preferencias> {
  const guardadas = await leerAjustes().catch(() => null);
  const { idioma, tema } = deDireccion(location.hash);
  return { idioma: idioma ?? conocido(CODIGOS, guardadas?.['idioma']), tema: tema ?? conocido(TEMAS, guardadas?.['tema']) };
}

/** El idioma que se ve: el elegido o, si no, el del navegador. */
export const idiomaDe = ({ idioma }: Preferencias): Idioma => idioma ?? delNavegador(navigator.languages);

export function aplicar(p: Preferencias): void {
  const idioma = idiomaDe(p);
  cambiarA(idioma);
  document.documentElement.lang = idioma;
  document.documentElement.dataset['tema'] = p.tema ?? 'claro';
}

/**
 * Con la casilla activada se guarda en el navegador. Sin ella va al final de la dirección, que sobrevive a una
 * recarga sin guardar nada.
 */
export async function asentar(p: Preferencias): Promise<void> {
  const guardadas = await guardarAjustes({ ...p }).catch(() => false);
  const ancla = guardadas ? '' : aDireccion(p);
  if (ancla !== location.hash.slice(1)) history.replaceState(history.state, '', location.href.split('#')[0] + (ancla && `#${ancla}`));
}
