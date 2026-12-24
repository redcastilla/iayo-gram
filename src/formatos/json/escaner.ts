import { ErrorApp, comprobarCancelacion } from '../../modelo/errores.ts';

/**
 * Lector de `result.json` por bloques.
 *
 * Recorre los bytes una sola vez, sin convertir el archivo en una cadena (los navegadores limitan su
 * tamaño, y una exportación grande lo supera). De cada chat anota sus datos y, en lugar de los mensajes,
 * los tramos de bytes (lotes) donde están. Cada lote se interpreta después por separado, así que da igual
 * que el archivo tenga cientos de chats o uno solo enorme.
 *
 * Trabajar con bytes es seguro en UTF-8: los octetos de un carácter de varios bytes son siempre >= 0x80 y
 * no se confunden con comillas ni llaves. Los caracteres partidos entre dos bloques no importan aquí, y los
 * lotes siempre empiezan y acaban en los límites de un mensaje.
 */

export interface LectorBytes {
  readonly tamano: number;
  leer(inicio: number, fin: number): Promise<Uint8Array>;
}

export function lectorDeBlob(blob: Blob): LectorBytes {
  return {
    tamano: blob.size,
    leer: async (inicio, fin) => new Uint8Array(await blob.slice(inicio, fin).arrayBuffer()),
  };
}

/** Tramo `[inicio, fin)` con mensajes completos separados por comas. */
export interface Lote {
  inicio: number;
  fin: number;
  mensajes: number;
}

export interface ChatIndexado {
  datos: Record<string, unknown>;
  abandonado: boolean;
  mensajes: number;
  lotes: Lote[];
}

export interface IndiceJson {
  chats: ChatIndexado[];
  /** El archivo acaba antes de tiempo: se conservan los mensajes completos. */
  incompleto: boolean;
}

interface Contenedor {
  objeto: boolean;
  clave: string | null;
  esperaClave: boolean;
  esChat: boolean;
  abandonado: boolean;
  datos: Record<string, unknown>;
  chat: ChatIndexado | null;
}

const COMILLA = 0x22;
const BARRA = 0x5c;
const LLAVE_A = 0x7b;
const LLAVE_C = 0x7d;
const CORCHETE_A = 0x5b;
const CORCHETE_C = 0x5d;
const COMA = 0x2c;
const DOS_PUNTOS = 0x3a;

/** Los nombres de chat y las claves son cortos; lo que pase de aquí no interesa al índice. */
const MAX_VALOR = 16 * 1024;
export const TAMANO_LOTE = 1024 * 1024;
export const TAMANO_BLOQUE = 4 * 1024 * 1024;

const DATOS_DE_CHAT = new Set(['name', 'type', 'id']);

export class EscanerJson {
  readonly chats: ChatIndexado[] = [];
  private readonly tamanoLote: number;
  private readonly pila: Contenedor[] = [];
  private base = 0;
  private empezado = false;
  private terminado = false;

  // Cadena o literal en curso fuera de los mensajes.
  private enCadena = false;
  private escape = false;
  private enLiteral = false;
  private readonly valor = new Uint8Array(MAX_VALOR);
  private largo = 0;
  private readonly texto = new TextDecoder();

  // Dentro del array `messages` de un chat.
  private actual: ChatIndexado | null = null;
  private profundidad = 0;
  private inicioMensaje = 0;
  private lote: Lote | null = null;

  constructor(tamanoLote = TAMANO_LOTE) {
    this.tamanoLote = tamanoLote;
  }

  consumir(bloque: Uint8Array): void {
    let i = 0;
    if (this.base === 0 && bloque[0] === 0xef && bloque[1] === 0xbb && bloque[2] === 0xbf) i = 3;
    while (i < bloque.length) {
      i = this.actual ? this.recorrerMensajes(bloque, i) : this.recorrerGeneral(bloque, i);
    }
    this.base += bloque.length;
  }

  terminar(): IndiceJson {
    if (!this.empezado) throw new ErrorApp('json_no_valido');
    const incompleto = !this.terminado;
    if (this.actual) this.cerrarLote();
    for (const c of this.pila) this.guardarChat(c);
    return { chats: this.chats, incompleto };
  }

  /** Bucle principal: solo cuenta niveles y salta cadenas hasta cerrar el array de mensajes. */
  private recorrerMensajes(b: Uint8Array, desde: number): number {
    let { enCadena, escape, profundidad } = this;
    let i = desde;
    const n = b.length;
    for (; i < n; i++) {
      const c = b[i]!;
      if (enCadena) {
        if (escape) escape = false;
        else if (c === BARRA) escape = true;
        else if (c === COMILLA) enCadena = false;
      } else if (c === COMILLA) {
        enCadena = true;
      } else if (c === LLAVE_A || c === CORCHETE_A) {
        if (profundidad++ === 0) this.inicioMensaje = this.base + i;
      } else if (c === LLAVE_C || c === CORCHETE_C) {
        if (profundidad === 0) {
          if (c !== CORCHETE_C) throw new ErrorApp('json_no_valido');
          this.cerrarLote();
          this.actual = null;
          i++;
          break;
        }
        if (--profundidad === 0) this.anotarMensaje(this.base + i + 1);
      }
    }
    this.enCadena = enCadena;
    this.escape = escape;
    this.profundidad = profundidad;
    return i;
  }

  private anotarMensaje(fin: number): void {
    this.lote ??= { inicio: this.inicioMensaje, fin, mensajes: 0 };
    this.lote.fin = fin;
    this.lote.mensajes++;
    this.actual!.mensajes++;
    if (fin - this.lote.inicio >= this.tamanoLote) this.cerrarLote();
  }

  private cerrarLote(): void {
    if (this.lote) this.actual!.lotes.push(this.lote);
    this.lote = null;
  }

  /** Resto del documento: sigue las claves para saber qué objetos son chats. */
  private recorrerGeneral(b: Uint8Array, desde: number): number {
    for (let i = desde; i < b.length; i++) {
      const c = b[i]!;
      if (this.enCadena) {
        if (!this.escape && c === COMILLA) {
          this.enCadena = false;
          this.cerrarCadena();
          continue;
        }
        this.escape = !this.escape && c === BARRA;
        this.acumular(c);
        continue;
      }
      if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09) {
        this.cerrarLiteral();
        continue;
      }
      if (this.terminado) throw new ErrorApp('json_no_valido');
      if (!this.empezado) {
        if (c !== LLAVE_A) throw new ErrorApp('json_no_valido');
        this.empezado = true;
      }
      switch (c) {
        case COMILLA:
          this.enCadena = true;
          this.escape = false;
          this.largo = 0;
          break;
        case LLAVE_A:
        case CORCHETE_A:
          if (this.abrir(c === LLAVE_A)) return i + 1;
          break;
        case LLAVE_C:
        case CORCHETE_C:
          this.cerrarLiteral();
          this.cerrar(c === LLAVE_C);
          break;
        case COMA: {
          this.cerrarLiteral();
          const cima = this.pila.at(-1);
          if (cima?.objeto) {
            cima.esperaClave = true;
            cima.clave = null;
          }
          break;
        }
        case DOS_PUNTOS:
          break;
        default:
          if (!this.enLiteral) {
            this.enLiteral = true;
            this.largo = 0;
          }
          this.acumular(c);
      }
    }
    return b.length;
  }

  private acumular(c: number): void {
    if (this.largo < MAX_VALOR) this.valor[this.largo] = c;
    this.largo++;
  }

  private cerrarCadena(): void {
    const cima = this.pila.at(-1);
    if (!cima?.objeto) return;
    const interesa = cima.esperaClave || (cima.esChat && DATOS_DE_CHAT.has(cima.clave ?? ''));
    let texto: string | null = null;
    if (interesa && this.largo <= MAX_VALOR) {
      texto = this.interpretar(`"${this.texto.decode(this.valor.subarray(0, this.largo))}"`) as string;
    }
    if (cima.esperaClave) {
      cima.clave = texto;
      cima.esperaClave = false;
    } else if (interesa) {
      cima.datos[cima.clave!] = texto;
    }
  }

  private cerrarLiteral(): void {
    if (!this.enLiteral) return;
    this.enLiteral = false;
    const cima = this.pila.at(-1);
    if (cima?.esChat && DATOS_DE_CHAT.has(cima.clave ?? '') && this.largo <= MAX_VALOR) {
      cima.datos[cima.clave!] = this.interpretar(this.texto.decode(this.valor.subarray(0, this.largo)));
    }
  }

  private interpretar(json: string): unknown {
    try {
      return JSON.parse(json);
    } catch (error) {
      throw new ErrorApp('json_no_valido', error);
    }
  }

  /** Devuelve `true` si acaba de entrar en un array de mensajes. */
  private abrir(objeto: boolean): boolean {
    const cima = this.pila.at(-1);
    if (!objeto && cima?.esChat && cima.clave === 'messages' && !cima.chat) {
      cima.chat = { datos: cima.datos, abandonado: cima.abandonado, mensajes: 0, lotes: [] };
      this.actual = cima.chat;
      this.profundidad = 0;
      return true;
    }
    const [, lista, elementos] = this.pila;
    const raiz = this.pila[0]?.clave;
    const enLista =
      this.pila.length === 3 &&
      (raiz === 'chats' || raiz === 'left_chats') &&
      lista!.clave === 'list' &&
      !elementos!.objeto;
    this.pila.push({
      objeto,
      clave: null,
      esperaClave: objeto,
      esChat: objeto && (this.pila.length === 0 || enLista),
      abandonado: enLista && raiz === 'left_chats',
      datos: {},
      chat: null,
    });
    return false;
  }

  private cerrar(objeto: boolean): void {
    const c = this.pila.pop();
    if (!c || c.objeto !== objeto) throw new ErrorApp('json_no_valido');
    this.guardarChat(c);
    if (this.pila.length === 0) this.terminado = true;
  }

  private guardarChat(c: Contenedor): void {
    if (c.chat) this.chats.push(c.chat);
  }
}

export interface OpcionesLectura {
  tamanoBloque?: number;
  tamanoLote?: number;
  senal?: AbortSignal | undefined;
  alProgresar?: ((hechos: number, total: number) => void) | undefined;
}

export async function indexarJson(lector: LectorBytes, opciones: OpcionesLectura = {}): Promise<IndiceJson> {
  const { tamanoBloque = TAMANO_BLOQUE, tamanoLote, senal, alProgresar } = opciones;
  const escaner = new EscanerJson(tamanoLote);
  for (let inicio = 0; inicio < lector.tamano; inicio += tamanoBloque) {
    comprobarCancelacion(senal);
    const fin = Math.min(inicio + tamanoBloque, lector.tamano);
    escaner.consumir(await lector.leer(inicio, fin));
    alProgresar?.(fin, lector.tamano);
  }
  return escaner.terminar();
}

/** Interpreta un lote. Si algún mensaje está dañado, se descarta solo ese. */
export async function leerLote(
  lector: LectorBytes,
  lote: Lote,
): Promise<{ mensajes: Record<string, unknown>[]; danados: number }> {
  const bytes = await lector.leer(lote.inicio, lote.fin);
  const decodificador = new TextDecoder();
  try {
    return soloObjetos(JSON.parse(`[${decodificador.decode(bytes)}]`) as unknown[], 0);
  } catch {
    const validos: unknown[] = [];
    let danados = 0;
    for (const [inicio, fin] of elementos(bytes)) {
      try {
        validos.push(JSON.parse(decodificador.decode(bytes.subarray(inicio, fin))));
      } catch {
        danados++;
      }
    }
    return soloObjetos(validos, danados);
  }
}

function soloObjetos(valores: unknown[], danados: number) {
  const mensajes = valores.filter(
    (v): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v),
  );
  return { mensajes, danados: danados + valores.length - mensajes.length };
}

function* elementos(b: Uint8Array): Generator<[number, number]> {
  let enCadena = false;
  let profundidad = 0;
  let inicio = 0;
  for (let i = 0; i < b.length; i++) {
    const c = b[i]!;
    if (enCadena) {
      if (c === BARRA) i++;
      else if (c === COMILLA) enCadena = false;
    } else if (c === COMILLA) enCadena = true;
    else if (c === LLAVE_A || c === CORCHETE_A) {
      if (profundidad++ === 0) inicio = i;
    } else if ((c === LLAVE_C || c === CORCHETE_C) && --profundidad === 0) yield [inicio, i + 1];
  }
}
