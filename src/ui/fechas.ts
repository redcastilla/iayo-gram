export const DIA = 86_400;

/** Días desde 1970 como los escribe `<input type="date">`. */
export const enIso = (dia: number): string => new Date(dia * DIA * 1000).toISOString().slice(0, 10);

/** `null` mientras la fecha no esté completa: al teclear el año pasa por «0002». */
export const aDia = (iso: string): number | null => (/^[1-9]\d{3}-\d\d-\d\d$/.test(iso) ? Date.parse(`${iso}T00:00Z`) / 1000 / DIA : null);

/** Primer y último día del chat, en la hora de la exportación. */
export const extremosDe = ({ primera, ultima }: { primera: number | null; ultima: number | null }): readonly [number, number] | null =>
  primera === null || ultima === null ? null : [Math.floor(primera / DIA), Math.floor(ultima / DIA)];
