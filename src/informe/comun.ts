import { t } from '../i18n/indice.ts';
import type { DatosInforme } from './tipos.ts';

export const idMensaje = (numero: number): string => `M-${String(numero).padStart(4, '0')}`;

export const zonaDe = (desfase: number): string => {
  const m = Math.abs(desfase);
  return `UTC${desfase < 0 ? '-' : '+'}${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Lo que el informe no puede asegurar. */
export function limitesDe({ origen, conTexto }: DatosInforme): string[] {
  const { limites } = t.informe;
  return [
    limites.autenticidad,
    limites.huellas,
    limites.firma,
    ...(origen.formato === 'html' ? [limites.html] : []),
    limites.referencias,
    ...(conTexto ? [] : [limites.sinTexto]),
    limites.peritaje,
  ];
}
