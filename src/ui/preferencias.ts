import { guardarAjustes, leerAjustes } from './recuerdo.ts';

export const TEMAS = ['claro', 'oscuro'] as const;
export type Tema = (typeof TEMAS)[number];

/** Lo elegido a mano; `null` si no se ha elegido nada. */
export interface Preferencias {
  tema: Tema | null;
}

export const SIN_ELEGIR: Preferencias = { tema: null };

const conocido = <T extends string>(lista: readonly T[], valor: unknown): T | null => lista.find((x) => x === valor) ?? null;

/** De la dirección (`#oscuro`). Lo que no se conoce se ignora: cualquiera puede escribirla. */
export function deDireccion(ancla: string): Preferencias {
  const partes = ancla.replace(/^#/, '').toLowerCase().split('-');
  return { tema: partes.map((p) => conocido(TEMAS, p)).find((x) => x !== null) ?? null };
}

export const aDireccion = ({ tema }: Preferencias): string => [tema].filter(Boolean).join('-');

const unir = (una: Preferencias, otra: Preferencias): Preferencias => ({ tema: una.tema ?? otra.tema });

/** Manda la dirección, que se ha podido guardar en los favoritos; después, lo recordado con la casilla. */
export async function leerPreferencias(): Promise<Preferencias> {
  const guardadas = await leerAjustes().catch(() => null);
  return unir(deDireccion(location.hash), { tema: conocido(TEMAS, guardadas?.['tema']) });
}

export function aplicar({ tema }: Preferencias): void {
  document.documentElement.dataset['tema'] = tema ?? 'claro';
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
