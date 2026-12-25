/** Para buscar sin distinguir acentos ni mayúsculas. */
export const simplificar = (texto: string): string => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Palabras de una búsqueda, ya simplificadas. Deben aparecer todas. */
export const palabrasDe = (busqueda: string): string[] => [...new Set(simplificar(busqueda).split(/\s+/).filter(Boolean))];

/** Tramos `[inicio, fin)` del texto original en los que aparece alguna de las palabras, sin solaparse. */
export function tramosDe(texto: string, palabras: string[]): [inicio: number, fin: number][] {
  if (!palabras.length || !texto) return [];
  // Al simplificar cambia la longitud: hay que saber de dónde sale cada carácter.
  let simple = '';
  const origen: number[] = [];
  let n = 0;
  for (const caracter of texto) {
    const suyo = simplificar(caracter);
    for (let i = 0; i < suyo.length; i++) origen.push(n);
    simple += suyo;
    n += caracter.length;
  }
  origen.push(n);
  const tramos: [number, number][] = [];
  for (const palabra of palabras) {
    for (let i = simple.indexOf(palabra); i >= 0; i = simple.indexOf(palabra, i + palabra.length)) {
      const ultimo = origen[i + palabra.length - 1]!;
      tramos.push([origen[i]!, ultimo + (texto.codePointAt(ultimo)! > 0xffff ? 2 : 1)]);
    }
  }
  tramos.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const salida: [number, number][] = [];
  for (const [inicio, fin] of tramos) {
    const anterior = salida.at(-1);
    if (anterior && inicio <= anterior[1]) anterior[1] = Math.max(anterior[1], fin);
    else salida.push([inicio, fin]);
  }
  return salida;
}
