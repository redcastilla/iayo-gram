/** Para buscar sin distinguir acentos ni mayúsculas. */
export const simplificar = (texto: string): string => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
