import { anchoDeCodigo, codigoDeLetra, type Fuente } from './metricas.ts';

/** Dibujo de lo que la letra del PDF no sabe escribir. */
export interface Dibujo {
  /** En píxeles. */
  ancho: number;
  alto: number;
  /** Del origen de la letra al borde izquierdo, y de la línea base al borde de arriba. */
  izquierda: number;
  base: number;
  /** Píxeles por unidad de tamaño de letra. */
  escala: number;
  /** Lo que ocupa en la línea, en unidades de tamaño de letra. */
  avance: number;
  /** Un bit por píxel, por filas de bytes completos: toma el color del texto. */
  mascara?: Uint8Array<ArrayBuffer>;
  /** Con sus propios colores. */
  color?: { rgb: Uint8Array<ArrayBuffer>; alfa: Uint8Array<ArrayBuffer> };
}
export type Dibujar = (texto: string, estilo: { negrita: boolean; color: boolean }) => Dibujo;

export interface Foto {
  jpeg: Uint8Array<ArrayBuffer>;
  ancho: number;
  alto: number;
}

/** Texto seguido con un mismo aspecto. */
export interface Trozo {
  texto: string;
  fuente?: Fuente | undefined;
  /** Como `#004d98`. */
  color?: string | undefined;
  enlace?: string | null | undefined;
}

export interface Parrafo {
  tam?: number;
  sangria?: number;
  /** Separación por encima, que se pierde al principio de una página. */
  antes?: number;
  centrado?: boolean;
  /** Espacio que debe quedar debajo para no separarlo de lo siguiente. */
  mantener?: number;
}

export const ANCHO = 595;
export const ALTO = 842;
export const MARGEN = 44;
const ALTO_PIE = 24;
const INTERLINEA = 1.38;
const COLOR = '#34394c';

const RELLENO = 3;
const LINEA_TABLA = '#d8d3c7';
const FONDO_ENCABEZADO = '#004d98';

export interface Columna {
  titulo: string;
  ancho: number;
}

interface Glifo {
  fuente: number;
  codigo: number;
  dibujo: Dibujo;
  texto: string;
}
interface Pieza {
  texto: string;
  fuente: Fuente;
  color: string;
  enlace: string | null;
  /** En unidades de tamaño de letra. */
  ancho: number;
  /** Códigos de letra en hexadecimal, o el dibujo. */
  codigos: string;
  glifo: Glifo | null;
}
interface Palabra {
  piezas: Pieza[];
  ancho: number;
}

const NOMBRE: Record<Fuente, string> = { normal: 'F1', negrita: 'F2', cursiva: 'F3', mono: 'F4' };
const BASE: Record<Fuente, string> = { normal: 'Helvetica', negrita: 'Helvetica-Bold', cursiva: 'Helvetica-Oblique', mono: 'Courier' };
const FUENTES = Object.keys(NOMBRE) as Fuente[];
const POR_FUENTE = 255;
const AVANCE_INVISIBLE = 0.5;

/** Emoji completo (con su tono de piel y sus uniones), o una letra con sus acentos sueltos. */
const GRUPOS =
  /\p{RI}\p{RI}|\p{Emoji}(?:\p{EMod}|\uFE0F?\u20E3|\uFE0F)?(?:[\u{E0020}-\u{E007F}]+)?(?:\u200D\p{Emoji}(?:\p{EMod}|\uFE0F)?)*\p{M}*|[^]\p{M}*/gu;
const ES_EMOJI = /\p{Extended_Pictographic}|\p{RI}|\u20E3/u;
/** Las letras cambian de forma según las vecinas: se dibuja la palabra entera. */
const ENLAZADAS =
  /[\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Lao}\p{Script=Tibetan}\p{Script=Myanmar}\p{Script=Khmer}\p{Script=Mongolian}]/u;
/** Se escriben de derecha a izquierda: se dibuja la línea entera, con su orden ya resuelto. */
const DERECHA_A_IZQUIERDA = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
/** Sin espacios entre palabras: la línea se puede partir entre dos cualesquiera. */
const PARTIBLES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** Caracteres de control y marcas invisibles, menos el salto de línea y la unión de emojis. */
const INVISIBLES = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufff9-\ufffb]/g;

const n = (valor: number): string => String(Math.round(valor * 100) / 100);
const rgb = (color: string): string => color.slice(1).match(/../g)!.map((c) => n(parseInt(c, 16) / 255)).join(' ');
const dos = (codigo: number): string => codigo.toString(16).padStart(2, '0');
const utf16 = (texto: string): string => Array.from({ length: texto.length }, (_, i) => texto.charCodeAt(i).toString(16).padStart(4, '0')).join('');
const cadena = (texto: string): string => `(${texto.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '')})`;

const zonaDeEnlace = (enlace: string, x: number, base: number, ancho: number, tam: number): string =>
  `<< /Type /Annot /Subtype /Link /Rect [${[x, base - tam * 0.25, x + ancho, base + tam * 0.85].map(n).join(' ')}] /Border [0 0 0] /A << /S /URI /URI ${cadena(enlace)} >> >>`;

export async function comprimir(datos: Uint8Array<ArrayBuffer> | string): Promise<Uint8Array<ArrayBuffer>> {
  const flujo = new Blob([datos]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

/**
 * Escribe un PDF en A4. El texto es texto de verdad: se puede seleccionar, copiar y buscar. Los emojis y los
 * demás alfabetos son letras de una fuente propia cuyo dibujo es una imagen, así que también se copian, y cada
 * una se guarda una sola vez aunque se repita.
 */
export class Pdf {
  private readonly partes: (string | Uint8Array<ArrayBuffer>)[] = [];
  private readonly posiciones: number[] = [0];
  private escritos = 0;
  private readonly raiz = this.reservar();
  private readonly arbol = this.reservar();
  private readonly recursos = this.reservar();
  private readonly paginas: { contenido: number; enlaces: string[]; extra: string[] }[] = [];
  private ordenes: string[] = [];
  private enlaces: string[] = [];
  private y = MARGEN;
  private readonly pendientes: Promise<void>[] = [];
  private readonly glifos = new Map<string, Glifo>();
  private readonly fotos = new Map<string, number>();
  /** Líneas de derecha a izquierda, dibujadas enteras. */
  private readonly laminas: Dibujo[] = [];
  private readonly dibujar: Dibujar;

  private readonly ancho: number;
  private readonly alto: number;

  constructor(dibujar: Dibujar, { apaisado = false } = {}) {
    this.dibujar = dibujar;
    [this.ancho, this.alto] = apaisado ? [ALTO, ANCHO] : [ANCHO, ALTO];
    this.escribir('%PDF-1.5\n%\u00e2\u00e3\u00cf\u00d3\n');
  }

  private escribir(parte: string | Uint8Array<ArrayBuffer>): void {
    // Fuera de las imágenes, todo es ASCII; la marca inicial va byte a byte.
    const bytes = typeof parte === 'string' ? Uint8Array.from(parte, (c) => c.charCodeAt(0)) : parte;
    this.partes.push(bytes);
    this.escritos += bytes.length;
  }

  private reservar(): number {
    return this.posiciones.push(0) - 1;
  }

  private objeto(id: number, texto: string, flujo?: Uint8Array<ArrayBuffer>): void {
    this.posiciones[id] = this.escritos;
    if (!flujo) return this.escribir(`${id} 0 obj\n${texto}\nendobj\n`);
    this.escribir(`${id} 0 obj\n${texto.replace(/>>$/, `/Length ${flujo.length} >>`)}\nstream\n`);
    this.escribir(flujo);
    this.escribir('\nendstream\nendobj\n');
  }

  /** Espera a lo que se esté comprimiendo, para no acumularlo. */
  async vaciar(): Promise<void> {
    await Promise.all(this.pendientes.splice(0));
  }

  private terminarPagina(): void {
    const contenido = this.reservar();
    this.paginas.push({ contenido, enlaces: this.enlaces, extra: [] });
    const texto = this.ordenes.join('\n');
    this.pendientes.push(comprimir(texto).then((flujo) => this.objeto(contenido, '<< /Filter /FlateDecode >>', flujo)));
    this.ordenes = [];
    this.enlaces = [];
    this.y = MARGEN;
  }

  private get fondo(): number {
    return this.alto - MARGEN - ALTO_PIE;
  }

  /** Pasa de página si no cabe. */
  asegurar(alto: number): void {
    if (this.y + alto > this.fondo && this.y > MARGEN) this.terminarPagina();
  }

  espacio(alto: number): void {
    if (this.y > MARGEN) this.y += alto;
  }

  /** Raya de lado a lado. */
  raya(color: string): void {
    this.ordenes.push(`${rgb(color)} RG .7 w ${MARGEN} ${n(this.alto - this.y)} m ${this.ancho - MARGEN} ${n(this.alto - this.y)} l S`);
    this.y += 6;
  }

  parrafo(trozos: Trozo[], { tam = 10.5, sangria = 0, antes = 0, centrado = false, mantener = 0 }: Parrafo = {}): void {
    const alto = tam * INTERLINEA;
    const maximo = this.ancho - 2 * MARGEN - sangria;
    this.espacio(antes);
    this.asegurar(alto + mantener);
    for (const linea of partirEnLineas(this.palabras(trozos), maximo / tam)) {
      this.asegurar(alto);
      this.linea(linea, tam, MARGEN + sangria, maximo, centrado, this.y, this.ordenes, this.enlaces);
      this.y += alto;
    }
  }

  /** Deja una línea en blanco que se escribe más tarde, cuando se sepa qué poner. */
  hueco(tam: number): (trozos: Trozo[]) => void {
    const alto = tam * INTERLINEA;
    this.asegurar(alto);
    const [pagina, y] = [this.paginas.length, this.y];
    this.y += alto;
    return (trozos) => this.suelta(trozos, tam, pagina, y);
  }

  private suelta(trozos: Trozo[], tam: number, pagina: number, y: number, aLaDerecha = false): void {
    const { extra, enlaces } = this.paginas[pagina]!;
    const [linea] = partirEnLineas(this.palabras(trozos), Infinity);
    const ocupa = linea!.reduce((s, p) => s + p.ancho, 0) * tam;
    this.linea(linea!, tam, aLaDerecha ? this.ancho - MARGEN - ocupa : MARGEN, this.ancho - 2 * MARGEN, false, y, extra, enlaces);
  }

  /**
   * Empieza una tabla y devuelve cómo añadirle filas. El encabezado se repite en cada página.
   * @param columnas Su ancho es proporcional: entre todas ocupan la página.
   */
  tabla(columnas: Columna[], { tam = 8, encabezado = true }: { tam?: number; encabezado?: boolean } = {}): (celdas: Trozo[][]) => void {
    const alto = tam * INTERLINEA;
    const suma = columnas.reduce((s, c) => s + c.ancho, 0);
    const anchos = columnas.map((c) => (c.ancho / suma) * (this.ancho - 2 * MARGEN));
    const repartir = (celdas: Trozo[][]) => celdas.map((trozos, i) => partirEnLineas(this.palabras(trozos), (anchos[i]! - 2 * RELLENO) / tam));
    const pintar = (lineas: Pieza[][][], desde: number, cuantas: number, fondo?: string) => {
      const total = cuantas * alto + 2 * RELLENO;
      if (fondo) this.ordenes.push(`${rgb(fondo)} rg ${MARGEN} ${n(this.alto - this.y - total)} ${n(this.ancho - 2 * MARGEN)} ${n(total)} re f`);
      let x = MARGEN;
      lineas.forEach((suyas, i) => {
        suyas.slice(desde, desde + cuantas).forEach((linea, k) => {
          this.linea(linea, tam, x + RELLENO, anchos[i]! - 2 * RELLENO, false, this.y + RELLENO + k * alto, this.ordenes, this.enlaces);
        });
        x += anchos[i]!;
      });
      this.y += total;
      this.ordenes.push(`${rgb(LINEA_TABLA)} RG .5 w ${MARGEN} ${n(this.alto - this.y)} m ${n(this.ancho - MARGEN)} ${n(this.alto - this.y)} l S`);
    };
    const titulos = encabezado ? repartir(columnas.map((c) => [{ texto: c.titulo, fuente: 'negrita', color: '#ffffff' }])) : null;
    const encabezar = () => titulos && pintar(titulos, 0, Math.max(...titulos.map((l) => l.length)), FONDO_ENCABEZADO);
    const caben = () => Math.floor((this.fondo - this.y - 2 * RELLENO) / alto);
    const porPagina = Math.floor((this.fondo - MARGEN - 4 * RELLENO) / alto) - 2;
    let empezada = false;
    return (celdas) => {
      const lineas = repartir(celdas);
      const total = Math.max(...lineas.map((l) => l.length));
      if (!empezada) {
        // El encabezado no se queda solo al final de una página.
        this.asegurar(alto * (Math.min(total, 3) + 2) + 4 * RELLENO);
        encabezar();
        empezada = true;
      }
      for (let hechas = 0; hechas < total; ) {
        const faltan = total - hechas;
        // Una fila solo se parte si es larga: así no se separa un mensaje corto en dos páginas.
        if (caben() < faltan && (caben() < 3 || faltan < porPagina / 3)) {
          this.terminarPagina();
          encabezar();
        }
        const ahora = Math.max(1, Math.min(faltan, caben()));
        pintar(lineas, hechas, ahora);
        hechas += ahora;
      }
    };
  }

  /** @param clave Una misma foto solo se guarda una vez. */
  foto(clave: string, { jpeg, ancho, alto }: Foto, { sangria = 0, maximoAlto = 300 }: { sangria?: number; maximoAlto?: number } = {}): void {
    let id = this.fotos.get(clave);
    if (id === undefined) {
      this.fotos.set(clave, (id = this.reservar()));
      this.objeto(id, `<< /Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>`, jpeg);
    }
    // A 96 píxeles por pulgada, una foto pequeña no se agranda.
    const escala = Math.min(0.75, (this.ancho - 2 * MARGEN - sangria) / ancho, maximoAlto / alto);
    const [w, h] = [ancho * escala, alto * escala];
    this.espacio(3);
    this.asegurar(h + 4);
    this.ordenes.push(`q ${n(w)} 0 0 ${n(h)} ${n(MARGEN + sangria)} ${n(this.alto - this.y - h)} cm /X${id} Do Q`);
    this.y += h + 4;
  }

  private linea(piezas: Pieza[], tam: number, x: number, maximo: number, centrado: boolean, y: number, ordenes: string[], enlaces: string[]): void {
    const texto = piezas.map((p) => p.texto).join('');
    if (DERECHA_A_IZQUIERDA.test(texto)) {
      const [primera] = piezas;
      const dibujo = this.dibujar(texto, { negrita: primera!.fuente === 'negrita', color: ES_EMOJI.test(texto) });
      const ancho = Math.min(dibujo.avance, maximo / tam);
      const fuerte = /\p{L}/u.exec(texto);
      if (fuerte && DERECHA_A_IZQUIERDA.test(fuerte[0]) && !centrado) x += maximo - ancho * tam;
      if (centrado) x += (maximo - ancho * tam) / 2;
      const base = this.alto - y - tam * 1.02;
      const punto = (tam * ancho) / dibujo.avance / dibujo.escala;
      this.laminas.push(dibujo);
      ordenes.push(
        `q ${rgb(primera!.color)} rg ${n(dibujo.ancho * punto)} 0 0 ${n(dibujo.alto * punto)} ${n(x + dibujo.izquierda * punto)} ${n(base - (dibujo.alto - dibujo.base) * punto)} cm /L${this.laminas.length} Do Q`,
      );
      // El texto va aparte, sin dibujo: los lectores esperan estas letras en el orden en que se ven.
      const letras = ordenVisual(texto).map((letra) => this.invisible(letra));
      const paso = (ancho * tam) / letras.length;
      const escritas = letras.map((g, i) => `/G${g.fuente} ${n(tam)} Tf 1 0 0 1 ${n(x + i * paso)} ${n(base)} Tm <${dos(g.codigo)}> Tj`);
      ordenes.push(`BT ${n((paso / tam / AVANCE_INVISIBLE) * 100)} Tz\n${escritas.join('\n')}\n100 Tz ET`);
      const enlace = piezas.find((p) => p.enlace)?.enlace;
      if (enlace) enlaces.push(zonaDeEnlace(enlace, x, base, ancho * tam, tam));
      return;
    }
    const ocupa = piezas.reduce((s, p) => s + p.ancho, 0) * tam;
    if (centrado) x += (maximo - ocupa) / 2;
    const base = this.alto - y - tam * 1.02;
    let [fuente, color] = ['', ''];
    const salida: string[] = ['BT'];
    for (let i = 0; i < piezas.length; ) {
      const p = piezas[i]!;
      let fin = i + 1;
      let { codigos, ancho } = p;
      // Lo que sigue con el mismo aspecto se escribe de una vez.
      for (; !p.glifo && fin < piezas.length; fin++) {
        const q = piezas[fin]!;
        if (q.glifo || q.fuente !== p.fuente || q.color !== p.color || q.enlace !== p.enlace) break;
        codigos += q.codigos;
        ancho += q.ancho;
      }
      // Un dibujo más ancho que la línea se encoge.
      const escala = p.glifo ? Math.min(1, ancho / p.glifo.dibujo.avance) : 1;
      const suya = `/${p.glifo ? `G${p.glifo.fuente}` : NOMBRE[p.fuente]} ${n(tam * escala)} Tf`;
      if (suya !== fuente) salida.push((fuente = suya));
      if (p.color !== color) salida.push(`${rgb((color = p.color))} rg`);
      salida.push(`1 0 0 1 ${n(x)} ${n(base)} Tm <${p.glifo ? dos(p.glifo.codigo) : codigos}> Tj`);
      if (p.enlace) enlaces.push(zonaDeEnlace(p.enlace, x, base, ancho * tam, tam));
      x += ancho * tam;
      i = fin;
    }
    salida.push('ET');
    if (piezas.length) ordenes.push(salida.join('\n'));
  }

  /** `null` es un salto de línea, y una palabra de solo espacios, un sitio por el que partir. */
  private palabras(trozos: Trozo[]): (Palabra | null)[] {
    const salida: (Palabra | null)[] = [];
    let abierta = false;
    const poner = (piezas: Pieza[], seguida: boolean) => {
      const ancho = piezas.reduce((s, p) => s + p.ancho, 0);
      const anterior = salida.at(-1);
      if (abierta && seguida && anterior) {
        anterior.piezas.push(...piezas);
        anterior.ancho += ancho;
      } else salida.push({ piezas, ancho });
      abierta = seguida;
    };
    for (const { texto, fuente = 'normal', color = COLOR, enlace = null } of trozos) {
      const aspecto = { fuente, color, enlace };
      const limpio = texto.replace(/\r\n?/g, '\n').replaceAll('\t', '    ').replace(INVISIBLES, '').normalize('NFC');
      for (const [parte] of limpio.matchAll(/\n|[ \u00a0]+|[^\n \u00a0]+/g)) {
        if (parte === '\n') {
          salida.push(null);
          abierta = false;
        } else if (parte[0] === ' ' || parte[0] === '\u00a0') poner([this.escrita(parte, aspecto)!], false);
        else {
          const entera = this.escrita(parte, aspecto);
          if (entera) poner([entera], true);
          else if (ENLAZADAS.test(parte)) poner([this.dibujada(parte, aspecto)], true);
          else {
            for (const grupo of parte.match(/[\x21-\x7e]+(?![\uFE0F\u20E3\p{M}])|[^]+?(?=[\x21-\x7e]{2}|$)/gu) ?? []) {
              const escrita = this.escrita(grupo, aspecto);
              if (escrita) poner([escrita], true);
              else for (const letra of grupo.match(GRUPOS)!) poner([this.escrita(letra, aspecto) ?? this.dibujada(letra, aspecto)], !PARTIBLES.test(letra));
            }
          }
        }
      }
    }
    return salida;
  }

  private escrita(texto: string, aspecto: Pick<Pieza, 'fuente' | 'color' | 'enlace'>): Pieza | null {
    let codigos = '';
    let ancho = 0;
    for (const c of texto) {
      const codigo = codigoDeLetra(c);
      if (codigo === undefined) return null;
      codigos += codigo.toString(16);
      ancho += anchoDeCodigo(codigo, aspecto.fuente);
    }
    return { texto, ...aspecto, ancho: ancho / 1000, codigos, glifo: null };
  }

  private dibujada(texto: string, aspecto: Pick<Pieza, 'fuente' | 'color' | 'enlace'>): Pieza {
    const glifo = this.glifoDe(texto, aspecto.fuente === 'negrita', ES_EMOJI.test(texto));
    return { texto, ...aspecto, ancho: glifo.dibujo.avance, codigos: '', glifo };
  }

  private glifoDe(texto: string, negrita: boolean, color: boolean): Glifo {
    // Un emoji es igual en negrita.
    return this.glifo(`${negrita && !color ? 'n' : ''}|${texto}`, texto, () => this.dibujar(texto, { negrita, color }));
  }

  private invisible(letra: string): Glifo {
    return this.glifo(`i|${letra}`, letra, () => ({ ancho: 0, alto: 0, izquierda: 0, base: 0, escala: 1, avance: AVANCE_INVISIBLE }));
  }

  private glifo(clave: string, texto: string, dibujar: () => Dibujo): Glifo {
    let glifo = this.glifos.get(clave);
    if (!glifo) {
      const orden = this.glifos.size;
      glifo = { fuente: Math.floor(orden / POR_FUENTE), codigo: (orden % POR_FUENTE) + 1, dibujo: dibujar(), texto };
      this.glifos.set(clave, glifo);
    }
    return glifo;
  }

  /** @param pie Lo que se escribe al pie de cada página, a la izquierda y a la derecha. */
  async cerrar(titulo: string, idioma: string, fecha: Date, pie: (pagina: number, total: number) => [Trozo[], Trozo[]], antes?: () => unknown): Promise<Blob> {
    if (this.ordenes.length || !this.paginas.length) this.terminarPagina();
    antes?.();
    const total = this.paginas.length;
    const hijas = this.paginas.map(() => this.reservar());
    this.paginas.forEach(({ contenido, enlaces, extra }, i) => {
      const [izquierda, derecha] = pie(i + 1, total);
      this.suelta(izquierda, 8, i, this.alto - MARGEN);
      this.suelta(derecha, 8, i, this.alto - MARGEN, true);
      const suyo = this.reservar();
      const texto = extra.join('\n');
      this.objeto(suyo, '<< >>', Uint8Array.from(texto, (c) => c.charCodeAt(0)));
      this.objeto(
        hijas[i]!,
        `<< /Type /Page /Parent ${this.arbol} 0 R /MediaBox [0 0 ${this.ancho} ${this.alto}] /Resources ${this.recursos} 0 R /Contents [${contenido} 0 R ${suyo} 0 R]${enlaces.length ? ` /Annots [${enlaces.join(' ')}]` : ''} >>`,
      );
    });
    await this.vaciar();
    const dibujadas = await this.fuentesDibujadas();
    const fuentes = FUENTES.map((f) => `/${NOMBRE[f]} << /Type /Font /Subtype /Type1 /BaseFont /${BASE[f]} /Encoding /WinAnsiEncoding >>`);
    const imagenes = [...this.fotos.values()].map((id) => `/X${id} ${id} 0 R`);
    for (const [i, dibujo] of this.laminas.entries()) imagenes.push(`/L${i + 1} ${await this.imagen(dibujo)} 0 R`);
    this.objeto(this.recursos, `<< /Font << ${[...fuentes, ...dibujadas].join(' ')} >> /XObject << ${imagenes.join(' ')} >> >>`);
    this.objeto(this.arbol, `<< /Type /Pages /Count ${total} /Kids [${hijas.map((id) => `${id} 0 R`).join(' ')}] >>`);
    this.objeto(this.raiz, `<< /Type /Catalog /Pages ${this.arbol} 0 R /Lang (${idioma}) /ViewerPreferences << /DisplayDocTitle true >> >>`);
    const datos = this.reservar();
    const cuando = fecha.toISOString().replace(/\D/g, '').slice(0, 14);
    this.objeto(datos, `<< /Title <feff${utf16(titulo)}> /Producer (IAyo Gram) /CreationDate (D:${cuando}Z) >>`);

    const indice = this.escritos;
    const lineas = this.posiciones.slice(1).map((p) => `${String(p).padStart(10, '0')} 00000 n \n`);
    this.escribir(`xref\n0 ${this.posiciones.length}\n0000000000 65535 f \n${lineas.join('')}`);
    this.escribir(`trailer\n<< /Size ${this.posiciones.length} /Root ${this.raiz} 0 R /Info ${datos} 0 R >>\nstartxref\n${indice}\n%%EOF\n`);
    return new Blob(this.partes, { type: 'application/pdf' });
  }

  private async imagen({ ancho, alto, color, mascara }: Dibujo): Promise<number> {
    const id = this.reservar();
    const medidas = `/Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /Filter /FlateDecode`;
    if (color) {
      const alfa = this.reservar();
      this.objeto(alfa, `<< ${medidas} /ColorSpace /DeviceGray /BitsPerComponent 8 >>`, await comprimir(color.alfa));
      this.objeto(id, `<< ${medidas} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${alfa} 0 R >>`, await comprimir(color.rgb));
    } else this.objeto(id, `<< ${medidas} /ImageMask true /BitsPerComponent 1 /Decode [1 0] >>`, await comprimir(mascara!));
    return id;
  }

  private async fuentesDibujadas(): Promise<string[]> {
    const todos = [...this.glifos.values()];
    const salida: string[] = [];
    for (let i = 0; i < todos.length; i += POR_FUENTE) {
      const suyos = todos.slice(i, i + POR_FUENTE);
      const trazos: string[] = [];
      const imagenes: string[] = [];
      for (const { codigo, dibujo } of suyos) {
        const { ancho, alto, izquierda, base, escala, avance, color } = dibujo;
        const mil = (v: number) => n((v * 1000) / escala);
        const trazo = this.reservar();
        trazos.push(`/g${codigo} ${trazo} 0 R`);
        if (!ancho) {
          this.objeto(trazo, '<< >>', Uint8Array.from(`${n(avance * 1000)} 0 d0`, (c) => c.charCodeAt(0)));
          continue;
        }
        imagenes.push(`/I${codigo} ${await this.imagen(dibujo)} 0 R`);
        const caja = [izquierda, base - alto, izquierda + ancho, base].map(mil);
        // `d0`: con sus colores; `d1`: con el del texto.
        const medida = color ? `${n(avance * 1000)} 0 d0` : `${n(avance * 1000)} 0 ${caja.join(' ')} d1`;
        const orden = `${medida}\nq ${mil(ancho)} 0 0 ${mil(alto)} ${caja[0]} ${caja[1]} cm /I${codigo} Do Q`;
        this.objeto(trazo, '<< >>', Uint8Array.from(orden, (c) => c.charCodeAt(0)));
      }
      const texto = this.reservar();
      this.objeto(texto, '<< /Filter /FlateDecode >>', await comprimir(mapaDeTexto(suyos)));
      const ultimo = suyos.length;
      const fuente = this.reservar();
      this.objeto(
        fuente,
        `<< /Type /Font /Subtype /Type3 /FontBBox [0 0 0 0] /FontMatrix [.001 0 0 .001 0 0] /FirstChar 1 /LastChar ${ultimo} /Widths [${suyos.map((g) => n(g.dibujo.avance * 1000)).join(' ')}] /Encoding << /Type /Encoding /Differences [1 ${suyos.map((g) => `/g${g.codigo}`).join(' ')}] >> /CharProcs << ${trazos.join(' ')} >> /Resources << /XObject << ${imagenes.join(' ')} >> >> /ToUnicode ${texto} 0 R >>`,
      );
      salida.push(`/G${i / POR_FUENTE} ${fuente} 0 R`);
    }
    return salida;
  }
}

/** Qué texto corresponde a cada dibujo, para copiarlo y buscarlo. */
function mapaDeTexto(glifos: Glifo[]): string {
  const bloques: string[] = [];
  for (let i = 0; i < glifos.length; i += 100) {
    const lista = glifos.slice(i, i + 100);
    bloques.push(`${lista.length} beginbfchar\n${lista.map((g) => `<${dos(g.codigo)}> <${utf16(g.texto)}>`).join('\n')}\nendbfchar`);
  }
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /IAyo def\n/CMapType 2 def\n1 begincodespacerange\n<01> <ff>\nendcodespacerange\n${bloques.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}

/** Letras de una línea con árabe o hebreo, de izquierda a derecha según se ven. Los números y el resto conservan su sentido. */
export function ordenVisual(texto: string): string[] {
  const alReves = DERECHA_A_IZQUIERDA.test(/\p{L}/u.exec(texto)?.[0] ?? '');
  const tramos: { alReves: boolean; letras: string[] }[] = [];
  let sueltas: string[] = [];
  for (const letra of texto.match(GRUPOS) ?? []) {
    const suya = DERECHA_A_IZQUIERDA.test(letra) ? true : /[\p{L}\p{N}]/u.test(letra) ? false : null;
    // Los espacios y signos siguen a sus vecinas si las dos van en el mismo sentido; si no, el de la línea.
    if (suya === null) {
      sueltas.push(letra);
      continue;
    }
    const ultimo = tramos.at(-1);
    if (ultimo?.alReves === suya) ultimo.letras.push(...sueltas, letra);
    else {
      if (sueltas.length) tramos.push({ alReves, letras: sueltas });
      tramos.push({ alReves: suya, letras: [letra] });
    }
    sueltas = [];
  }
  if (sueltas.length) tramos.push({ alReves, letras: sueltas });
  const vistos = tramos.map((t) => (t.alReves ? t.letras.reverse() : t.letras));
  return (alReves ? vistos.reverse() : vistos).flat();
}

const esEspacio = ({ piezas }: Palabra): boolean => /^[ \u00a0]/.test(piezas[0]!.texto);

/** Reparte las palabras en líneas. Solo se parte una palabra si no cabe en una línea entera. */
export function partirEnLineas(palabras: (Palabra | null)[], maximo: number): Pieza[][] {
  const lineas: Pieza[][] = [];
  let linea: Pieza[] = [];
  let ocupado = 0;
  let espacio: Palabra | null = null;
  const cerrar = () => {
    lineas.push(linea);
    linea = [];
    ocupado = 0;
    espacio = null;
  };
  for (const palabra of palabras) {
    if (!palabra) {
      cerrar();
      continue;
    }
    if (esEspacio(palabra)) {
      // Solo se escribe si después cabe otra palabra.
      espacio = palabra;
      continue;
    }
    const hueco: Palabra | null = espacio;
    if (hueco && ocupado + hueco.ancho + palabra.ancho <= maximo) {
      linea.push(...hueco.piezas);
      ocupado += hueco.ancho;
    } else if (ocupado && ocupado + (hueco?.ancho ?? 0) + palabra.ancho > maximo) cerrar();
    espacio = null;
    if (ocupado + palabra.ancho <= maximo) {
      linea.push(...palabra.piezas);
      ocupado += palabra.ancho;
      continue;
    }
    for (const pieza of palabra.piezas) {
      for (const letra of pieza.glifo ? [pieza] : letrasDe(pieza)) {
        if (ocupado && ocupado + letra.ancho > maximo) cerrar();
        linea.push(letra);
        ocupado += letra.ancho;
      }
    }
  }
  lineas.push(linea);
  return lineas;
}

const letrasDe = (p: Pieza): Pieza[] =>
  [...p.texto].map((texto, i) => {
    const codigos = p.codigos.slice(i * 2, i * 2 + 2);
    return { ...p, texto, codigos, ancho: anchoDeCodigo(parseInt(codigos, 16), p.fuente) / 1000 };
  });
