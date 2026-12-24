import type { EntradaArchivo } from '../fuentes/coleccion.ts';
import { ErrorApp, comprobarCancelacion } from '../modelo/errores.ts';

const MUESTRA = 4096;
const BLOQUE = 1024 * 1024;
const A_LA_VEZ = 8;

interface Opciones {
  senal?: AbortSignal | undefined;
  alProgresar?: ((hechos: number, total: number) => void) | undefined;
}

/**
 * Grupos de rutas con contenido idéntico, en el orden recibido.
 *
 * Solo lee lo imprescindible. Si el tamaño no se repite, el archivo no se abre. De los demás basta el CRC
 * del ZIP o 4 KB del centro para descartar casi todos, y solo los que siguen coincidiendo se comparan
 * enteros, byte a byte.
 */
export async function buscarRepetidos(
  entradas: EntradaArchivo[],
  { senal, alProgresar }: Opciones = {},
): Promise<string[][]> {
  const candidatos = agrupar(entradas.filter((e) => e.tamano > 0), (e) => `${e.tamano}:${e.crc ?? ''}`).flat();
  const claves = new Map<EntradaArchivo, string>();
  let siguiente = 0;
  let hechos = 0;
  await Promise.all(
    Array.from({ length: A_LA_VEZ }, async () => {
      while (siguiente < candidatos.length) {
        comprobarCancelacion(senal);
        const entrada = candidatos[siguiente++]!;
        const clave = await claveDe(entrada).catch(() => null);
        if (clave !== null) claves.set(entrada, clave);
        alProgresar?.(++hechos, candidatos.length);
      }
    }),
  );
  const legibles = candidatos.filter((e) => claves.has(e));
  const grupos: string[][] = [];
  for (const parecidos of agrupar(legibles, (e) => claves.get(e)!)) {
    comprobarCancelacion(senal);
    grupos.push(...(await confirmar(parecidos, senal)));
  }
  return grupos;
}

async function claveDe({ tamano, crc, obtener }: EntradaArchivo): Promise<string> {
  if (crc !== undefined) return `${tamano}:${crc}`;
  const inicio = Math.max(0, (tamano - MUESTRA) >> 1);
  const bytes = new Uint8Array(await (await obtener()).slice(inicio, inicio + MUESTRA).arrayBuffer());
  let a = 0x811c9dc5;
  let b = 7;
  for (const x of bytes) {
    a = Math.imul(a ^ x, 0x01000193);
    b = (Math.imul(b, 31) + x) | 0;
  }
  return `${tamano}:${a}:${b}`;
}

/** Separa por contenido real un grupo que solo parece igual. */
async function confirmar(parecidos: EntradaArchivo[], senal?: AbortSignal): Promise<string[][]> {
  const clases: { modelo: Blob; rutas: string[] }[] = [];
  for (const entrada of parecidos) {
    comprobarCancelacion(senal);
    try {
      const blob = await entrada.obtener(senal ? { senal } : {});
      let clase: (typeof clases)[number] | undefined;
      for (const c of clases) {
        if (await mismoContenido(c.modelo, blob, senal)) {
          clase = c;
          break;
        }
      }
      if (clase) clase.rutas.push(entrada.ruta);
      else clases.push({ modelo: blob, rutas: [entrada.ruta] });
    } catch (error) {
      // Un archivo ilegible se queda en su propia tarjeta.
      if (senal?.aborted) throw new ErrorApp('cancelado', error);
    }
  }
  return clases.map((c) => c.rutas).filter((rutas) => rutas.length > 1);
}

export async function mismoContenido(a: Blob, b: Blob, senal?: AbortSignal): Promise<boolean> {
  if (a.size !== b.size) return false;
  for (let i = 0; i < a.size; i += BLOQUE) {
    comprobarCancelacion(senal);
    const [x, y] = await Promise.all([a, b].map((c) => c.slice(i, i + BLOQUE).arrayBuffer()));
    if (!iguales(x!, y!)) return false;
  }
  return true;
}

function iguales(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const palabras = a.byteLength >> 2;
  const x = new Uint32Array(a, 0, palabras);
  const y = new Uint32Array(b, 0, palabras);
  for (let i = 0; i < palabras; i++) if (x[i] !== y[i]) return false;
  const restoA = new Uint8Array(a, palabras * 4);
  const restoB = new Uint8Array(b, palabras * 4);
  return restoA.every((v, i) => v === restoB[i]);
}

/** Solo los grupos con más de un elemento. */
function agrupar<T>(lista: T[], clave: (e: T) => string): T[][] {
  const grupos = new Map<string, T[]>();
  for (const e of lista) {
    const c = clave(e);
    const grupo = grupos.get(c);
    if (grupo) grupo.push(e);
    else grupos.set(c, [e]);
  }
  return [...grupos.values()].filter((g) => g.length > 1);
}
