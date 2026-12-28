import { ca } from './ca.ts';
import { de } from './de.ts';
import { en } from './en.ts';
import { es, type Textos } from './es.ts';
import { fr } from './fr.ts';
import { ponerIdioma } from './indice.ts';
import { it } from './it.ts';
import { pt } from './pt.ts';

/** Con el nombre de cada idioma en el propio idioma, para que lo encuentre quien no entienda el actual. */
export const IDIOMAS = {
  es: { nombre: 'Español', region: 'es-ES', textos: es },
  en: { nombre: 'English', region: 'en-GB', textos: en },
  ca: { nombre: 'Català', region: 'ca-ES', textos: ca },
  fr: { nombre: 'Français', region: 'fr-FR', textos: fr },
  de: { nombre: 'Deutsch', region: 'de-DE', textos: de },
  it: { nombre: 'Italiano', region: 'it-IT', textos: it },
  pt: { nombre: 'Português', region: 'pt-PT', textos: pt },
} satisfies Record<string, { nombre: string; region: string; textos: Textos }>;
export type Idioma = keyof typeof IDIOMAS;
export const CODIGOS = Object.keys(IDIOMAS) as Idioma[];

/** El primero de los idiomas del navegador que esté traducido; si no hay ninguno, inglés. */
export const delNavegador = (preferidos: readonly string[]): Idioma => {
  const cortos = preferidos.map((p) => p.toLowerCase().split('-')[0]);
  return cortos.map((c) => CODIGOS.find((x) => x === c)).find((x) => x !== undefined) ?? 'en';
};

export const cambiarA = (idioma: Idioma): void => ponerIdioma(IDIOMAS[idioma].region, IDIOMAS[idioma].textos);
