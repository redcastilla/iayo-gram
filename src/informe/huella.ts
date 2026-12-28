import { comprobarCancelacion } from '../modelo/errores.ts';

const K = new Uint32Array(64);
const INICIAL = new Uint32Array(8);
{
  // Las constantes son decimales de raíces de números primos; una tabla escrita a mano podría llevar una errata.
  const decimales = (raiz: number) => ((raiz - Math.floor(raiz)) * 2 ** 32) | 0;
  let n = 0;
  for (let p = 2; n < 64; p++) {
    let primo = true;
    for (let d = 2; d * d <= p && primo; d++) primo = p % d !== 0;
    if (!primo) continue;
    if (n < 8) INICIAL[n] = decimales(Math.sqrt(p));
    K[n++] = decimales(Math.cbrt(p));
  }
}

/** SHA-256 por partes: la función del navegador necesita el archivo entero en memoria. */
export class Sha256 {
  private readonly h = INICIAL.slice();
  private readonly w = new Uint32Array(64);
  private readonly resto = new Uint8Array(64);
  private pendientes = 0;
  private total = 0;

  anadir(datos: Uint8Array): this {
    this.total += datos.length;
    let i = 0;
    if (this.pendientes) {
      i = Math.min(64 - this.pendientes, datos.length);
      this.resto.set(datos.subarray(0, i), this.pendientes);
      this.pendientes += i;
      if (this.pendientes < 64) return this;
      this.bloques(this.resto, 0, 64);
      this.pendientes = 0;
    }
    const fin = i + ((datos.length - i) & ~63);
    this.bloques(datos, i, fin);
    this.resto.set(datos.subarray(fin));
    this.pendientes = datos.length - fin;
    return this;
  }

  /** Huella en hexadecimal. Después no se puede añadir nada más. */
  cerrar(): string {
    const bits = this.total * 8;
    const cola = new Uint8Array(this.pendientes < 56 ? 64 : 128);
    cola.set(this.resto.subarray(0, this.pendientes));
    cola[this.pendientes] = 0x80;
    const vista = new DataView(cola.buffer);
    vista.setUint32(cola.length - 8, Math.floor(bits / 2 ** 32));
    vista.setUint32(cola.length - 4, bits % 2 ** 32);
    this.bloques(cola, 0, cola.length);
    return [...this.h].map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  private bloques(datos: Uint8Array, desde: number, hasta: number): void {
    const { h, w } = this;
    for (let p = desde; p < hasta; p += 64) {
      for (let i = 0, j = p; i < 16; i++, j += 4) w[i] = (datos[j]! << 24) | (datos[j + 1]! << 16) | (datos[j + 2]! << 8) | datos[j + 3]!;
      for (let i = 16; i < 64; i++) {
        const [x, y] = [w[i - 15]!, w[i - 2]!];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
      }
      let a = h[0]! | 0, b = h[1]! | 0, c = h[2]! | 0, d = h[3]! | 0;
      let e = h[4]! | 0, f = h[5]! | 0, g = h[6]! | 0, z = h[7]! | 0;
      for (let i = 0; i < 64; i++) {
        const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (z + s1 + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
        const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        z = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      h[0]! += a;
      h[1]! += b;
      h[2]! += c;
      h[3]! += d;
      h[4]! += e;
      h[5]! += f;
      h[6]! += g;
      h[7]! += z;
    }
  }
}

/** Hasta aquí se lee entero y lo calcula el navegador, que es más rápido. */
export const ENTERO = 64 * 1024 * 1024;
const BLOQUE = 4 * 1024 * 1024;

/** @param alAvanzar Bytes leídos desde la última llamada. */
export async function huellaDe(
  blob: Blob,
  { senal, alAvanzar, entero = ENTERO }: { senal?: AbortSignal | undefined; alAvanzar?: ((bytes: number) => void) | undefined; entero?: number } = {},
): Promise<string> {
  comprobarCancelacion(senal);
  // `subtle` solo existe en contextos seguros; si algún navegador no considera así a `file://`, se usa el propio.
  const subtle = globalThis.crypto?.subtle as SubtleCrypto | undefined;
  if (subtle && blob.size <= entero) {
    const huella = new Uint8Array(await subtle.digest('SHA-256', await blob.arrayBuffer()));
    alAvanzar?.(blob.size);
    return [...huella].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  const sha = new Sha256();
  for (let i = 0; i < blob.size; i += BLOQUE) {
    comprobarCancelacion(senal);
    const datos = new Uint8Array(await blob.slice(i, i + BLOQUE).arrayBuffer());
    sha.anadir(datos);
    alAvanzar?.(datos.length);
  }
  return sha.cerrar();
}
