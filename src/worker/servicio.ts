import { analizar, posicionesDe } from '../analisis/calculo.ts';
import { cifrasEnCsv } from '../analisis/csv.ts';
import type { Indice } from '../analisis/indice.ts';
import type { Ajustes, Analisis, Condiciones, Seccion } from '../analisis/tipos.ts';
import { coleccionDeArchivos, type ArchivoSuelto, type Coleccion } from '../fuentes/coleccion.ts';
import { carpetaDe, nombreDe, unirRuta } from '../fuentes/rutas.ts';
import { coleccionDeZip } from '../fuentes/zip.ts';
import { detectarExportaciones, type Exportacion } from '../formatos/detectar.ts';
import type { Interprete } from '../formatos/html/interprete.ts';
import { paginasDeHtml, paginasPorCarpeta, resolverEnlace } from '../formatos/html/paginas.ts';
import { exportarChat, type Documento, type Medios } from '../exportar/chat.ts';
import { crearDibujar, prepararFoto } from '../exportar/lienzo.ts';
import type { Dibujar } from '../exportar/pdf.ts';
import type { Alcance, PedidoExportacion, ResultadoExportacion } from '../exportar/tipos.ts';
import { indexarJson, leerLote, lectorDeBlob, type ChatIndexado, type LectorBytes } from '../formatos/json/escaner.ts';
import { normalizarMensaje } from '../formatos/json/mensajes.ts';
import { crearInforme } from '../informe/informe.ts';
import type { AjustesInforme, Informe, InformeComprimido, Procedencia } from '../informe/tipos.ts';
import { ErrorApp, comprobarCancelacion } from '../modelo/errores.ts';
import { textoBuscable } from '../modelo/mensajes.ts';
import { palabrasDe } from '../modelo/texto.ts';
import {
  TIPOS_CHAT,
  type Aviso,
  type FichaChat,
  type Galeria,
  type HallazgosChat,
  type Mensaje,
  type ResultadoAbrir,
  type ResumenChat,
  type Situado,
  type TipoChat,
} from '../modelo/tipos.ts';
import { AlmacenChat, type FuentePaginas } from './almacen.ts';
import { crearZip, crearZipDe, type EntradaZip, type ResultadoZip } from './comprimir.ts';
import { buscarRepetidos } from './repetidos.ts';

export type Origen = { tipo: 'archivos'; archivos: ArchivoSuelto[] } | { tipo: 'zip'; zip: File };

export type Fase = 'abriendo' | 'descomprimiendo' | 'indexando' | 'leyendo' | 'buscando' | 'repetidos' | 'comprimiendo' | 'exportando' | 'analizando' | 'huellas';
export interface Progreso {
  fase: Fase;
  hechos: number;
  total: number;
}

export interface Opciones {
  senal?: AbortSignal | undefined;
  alProgresar?: ((p: Progreso) => void) | undefined;
}

interface ChatCargado {
  resumen: ResumenChat;
  fuente: FuentePaginas;
  procedencia: Procedencia;
}

interface ChatHtml {
  resumen: Omit<ResumenChat, 'clave'>;
  fuente: FuentePaginas;
  /** De dónde salen los mensajes. */
  paginas: string[];
}

/** Basta para leer el nombre del chat sin interpretar la página entera. */
const CABECERA_HTML = 32 * 1024;

/** Mensajes que se enseñan de cada chat al buscar en todos. */
const PRIMEROS = 3;

/** Estado de lo cargado. No depende del Worker, para poder probarlo directamente. */
export class Servicio {
  private coleccion: Coleccion | null = null;
  private zipAbierto: File | null = null;
  private chats = new Map<string, ChatCargado>();
  private abierto: { clave: string; almacen: AlmacenChat } | null = null;
  private readonly interprete: Interprete;

  constructor(interprete: Interprete) {
    this.interprete = interprete;
  }

  /** Si falla o se cancela, lo que hubiera abierto antes sigue disponible. */
  async abrir(origen: Origen, { senal, alProgresar }: Opciones = {}): Promise<ResultadoAbrir> {
    alProgresar?.({ fase: 'abriendo', hechos: 0, total: 0 });
    const coleccion =
      origen.tipo === 'zip' ? await coleccionDeZip(origen.zip, senal) : coleccionDeArchivos(origen.archivos);
    if (coleccion.cantidad === 0) throw new ErrorApp('sin_archivos');

    const exportaciones = detectarExportaciones(coleccion.rutas());
    if (!exportaciones.length) throw new ErrorApp('sin_exportacion');
    const conJson = exportaciones.filter((e) => e.formato === 'json');
    const conHtml = exportaciones.length - conJson.length;

    const chats = new Map<string, ChatCargado>();
    const avisos: Aviso[] = [];
    if (coleccion.rechazadas) avisos.push({ codigo: 'zip_rutas_rechazadas', cantidad: coleccion.rechazadas });
    const dobles = conJson.filter((e) => e.tambienHtml).length;
    if (dobles) avisos.push({ codigo: 'tambien_html', cantidad: dobles });

    if (conHtml) avisos.push({ codigo: 'formato_html', cantidad: conHtml });

    const paginas = conHtml ? paginasPorCarpeta(coleccion.rutas()) : new Map<string, string[]>();
    let incompletos = 0;
    for (const [n, exportacion] of exportaciones.entries()) {
      comprobarCancelacion(senal);
      if (exportacion.formato === 'html') {
        alProgresar?.({ fase: 'indexando', hechos: n, total: exportaciones.length });
        const encontrados = await this.indexarHtml(exportacion, coleccion, paginas, senal);
        // Un «messages.html» ajeno no debe impedir abrir las demás exportaciones.
        if (!encontrados && exportaciones.length === 1) throw new ErrorApp('html_no_valido');
        encontrados?.forEach(({ resumen, fuente, paginas: datos }, i) => {
          const clave = `${n}-${i}`;
          chats.set(clave, { resumen: { clave, ...resumen }, fuente, procedencia: { formato: 'html', base: exportacion.base, datos } });
        });
        continue;
      }
      const blob = await coleccion.obtener(exportacion.principal).obtener({
        ...(senal ? { senal } : {}),
        alProgresar: (hechos, total) => alProgresar?.({ fase: 'descomprimiendo', hechos, total }),
      });
      const lector = lectorDeBlob(blob);
      const indice = await indexarJson(lector, {
        senal,
        alProgresar: (hechos, total) => alProgresar?.({ fase: 'indexando', hechos, total }),
      });
      if (indice.incompleto) incompletos++;
      indice.chats.forEach((chat, i) => {
        const clave = `${n}-${i}`;
        chats.set(clave, {
          resumen: resumir(clave, chat),
          fuente: paginasDeJson(lector, chat, coleccion, exportacion),
          procedencia: { formato: 'json', base: exportacion.base, datos: [exportacion.principal] },
        });
      });
    }
    if (!chats.size) throw new ErrorApp('sin_chats');
    if (incompletos) avisos.push({ codigo: 'json_incompleto', cantidad: incompletos });

    this.coleccion = coleccion;
    this.zipAbierto = origen.tipo === 'zip' ? origen.zip : null;
    this.chats = chats;
    this.abierto = null;
    return { chats: [...chats.values()].map((c) => c.resumen), archivos: coleccion.cantidad, avisos };
  }

  /** Suelta lo abierto, al quitar esa importación de la lista. */
  cerrar(): void {
    this.coleccion = null;
    this.zipAbierto = null;
    this.chats = new Map();
    this.abierto = null;
  }

  /** `null` si los archivos no son de Telegram Desktop. */
  private async indexarHtml(
    { base, principal }: Exportacion,
    coleccion: Coleccion,
    paginas: Map<string, string[]>,
    senal?: AbortSignal,
  ): Promise<ChatHtml[] | null> {
    const deCarpeta = (carpetas: string[]) => this.chatsPorCarpeta(carpetas, base, principal, coleccion, paginas, senal);
    if (nombreDe(principal).toLowerCase() !== 'export_results.html') {
      const chats = await deCarpeta([base]);
      return chats.length ? chats : null;
    }
    const lista = coleccion.buscar(unirRuta(base, 'lists/chats.html'));
    const entradas = lista && (await this.interprete.indice(await lista.obtener()));
    if (!entradas) {
      const raiz = unirRuta(base, 'chats');
      return deCarpeta([...paginas.keys()].filter((c) => carpetaDe(c) === raiz).sort());
    }
    return entradas.map(({ enlace, ...resumen }) => {
      const primera = enlace === null ? null : resolverEnlace(enlace, carpetaDe(lista.ruta), base);
      const suyas = (primera !== null && paginas.get(carpetaDe(primera))) || [];
      const falta = resumen.mensajes > 0 && (primera === null || !coleccion.buscar(primera));
      return {
        resumen: { ...resumen, id: null },
        fuente: { ...paginasDeHtml(suyas, base, coleccion, this.interprete), incompleta: falta },
        paginas: suyas,
      };
    });
  }

  /** Sin lista de chats, el nombre de cada uno está al principio de su primera página. */
  private async chatsPorCarpeta(
    carpetas: string[],
    base: string,
    principal: string,
    coleccion: Coleccion,
    paginas: Map<string, string[]>,
    senal?: AbortSignal,
  ): Promise<ChatHtml[]> {
    const salida: ChatHtml[] = [];
    for (const carpeta of carpetas) {
      comprobarCancelacion(senal);
      const suyas = paginas.get(carpeta) ?? [principal];
      const primera = suyas[0]!;
      const pagina = await this.interprete.pagina((await coleccion.obtener(primera).obtener()).slice(0, CABECERA_HTML));
      if (!pagina) continue;
      salida.push({
        resumen: { nombre: pagina.titulo, tipo: 'desconocido', id: null, abandonado: false, mensajes: null },
        fuente: {
          ...paginasDeHtml(suyas, base, coleccion, this.interprete),
          incompleta: /^messages\d+\.html$/i.test(nombreDe(primera)),
        },
        paginas: suyas,
      });
    }
    return salida;
  }

  async abrirChat(clave: string, { senal, alProgresar }: Opciones = {}): Promise<FichaChat> {
    if (this.abierto?.clave === clave) return this.abierto.almacen.ficha;
    const chat = this.chats.get(clave);
    if (!chat) throw new ErrorApp('chat_no_encontrado');
    const almacen = await AlmacenChat.crear(clave, chat.fuente, {
      senal,
      alProgresar: (hechos, total) => alProgresar?.({ fase: 'leyendo', hechos, total }),
    });
    this.abierto = { clave, almacen };
    return almacen.ficha;
  }

  async mensajes(clave: string, desde: number, hasta: number): Promise<Mensaje[]> {
    return (await this.almacen(clave)).mensajes(desde, hasta);
  }

  async porId(clave: string, ids: number[]): Promise<Situado[]> {
    return (await this.almacen(clave)).porId(ids);
  }

  async en(clave: string, posiciones: number[]): Promise<Situado[]> {
    return (await this.almacen(clave)).en(posiciones);
  }

  async posicionDeDia(clave: string, dia: number): Promise<number | null> {
    return (await this.almacen(clave)).posicionDeDia(dia);
  }

  async buscar(clave: string, busqueda: string, persona: string | null, { senal, alProgresar }: Opciones = {}): Promise<number[]> {
    return (await this.almacen(clave)).buscar(busqueda, persona, {
      senal,
      alProgresar: (hechos, total) => alProgresar?.({ fase: 'buscando', hechos, total }),
    });
  }

  private async indice(clave: string, { senal, alProgresar }: Opciones): Promise<Indice> {
    return (await this.almacen(clave, { senal, alProgresar })).indiceDeAnalisis({
      senal,
      alProgresar: (hechos, total) => alProgresar?.({ fase: 'analizando', hechos, total }),
    });
  }

  async analizar(clave: string, ajustes: Ajustes, opciones: Opciones = {}): Promise<Analisis> {
    return analizar(await this.indice(clave, opciones), ajustes);
  }

  /** Mensajes que hay detrás de una cifra del análisis. */
  async posicionesDe(clave: string, condiciones: Condiciones, opciones: Opciones = {}): Promise<number[]> {
    return posicionesDe(await this.indice(clave, opciones), condiciones);
  }

  async cifras(clave: string, seccion: Seccion, ajustes: Ajustes, opciones: Opciones = {}): Promise<Blob> {
    return cifrasEnCsv(await this.indice(clave, opciones), seccion, ajustes);
  }

  /** Busca en todos los chats sin abrirlos: no cambia el que se está viendo. */
  async buscarEnTodo(busqueda: string, { senal, alProgresar }: Opciones = {}): Promise<HallazgosChat[]> {
    const palabras = palabrasDe(busqueda);
    if (!palabras.length) return [];
    const total = [...this.chats.values()].reduce((n, c) => n + c.fuente.paginas, 0);
    const salida: HallazgosChat[] = [];
    let hechos = 0;
    for (const [clave, { fuente }] of this.chats) {
      const hallazgos: HallazgosChat = { clave, total: 0, primeros: [] };
      let posicion = 0;
      for (let p = 0; p < fuente.paginas; p++) {
        comprobarCancelacion(senal);
        for (const mensaje of (await fuente.leer(p)).mensajes) {
          const texto = textoBuscable(mensaje);
          if (palabras.every((x) => texto.includes(x))) {
            hallazgos.total++;
            if (hallazgos.primeros.length < PRIMEROS) hallazgos.primeros.push({ posicion, mensaje });
          }
          posicion++;
        }
        alProgresar?.({ fase: 'buscando', hechos: ++hechos, total });
      }
      if (hallazgos.total) salida.push(hallazgos);
    }
    return salida;
  }

  private async almacen(clave: string, opciones: Opciones = {}): Promise<AlmacenChat> {
    if (this.abierto?.clave !== clave) await this.abrirChat(clave, opciones);
    return this.abierto!.almacen;
  }

  async galeria(clave: string, opciones: Opciones = {}): Promise<Galeria> {
    await this.abrirChat(clave, opciones);
    const archivos = this.archivos();
    return this.abierto!.almacen.galeria((ruta) => archivos.buscar(ruta)?.tamano ?? 0);
  }

  /** Grupos de rutas con el mismo contenido. Se pide aparte porque puede tardar. */
  async repetidos(rutas: string[], { senal, alProgresar }: Opciones = {}): Promise<string[][]> {
    const archivos = this.archivos();
    const entradas = rutas.map((ruta) => archivos.buscar(ruta)).filter((e) => e !== null);
    return buscarRepetidos(entradas, {
      senal,
      alProgresar: (hechos, total) => alProgresar?.({ fase: 'repetidos', hechos, total }),
    });
  }

  async archivo(ruta: string, { senal }: Opciones = {}): Promise<Blob> {
    return this.archivos()
      .obtener(ruta)
      .obtener(senal ? { senal } : {});
  }

  async zip(
    entradas: EntradaZip[],
    salida: WritableStream<Uint8Array> | undefined,
    { senal, alProgresar }: Opciones = {},
  ): Promise<ResultadoZip> {
    return crearZip(this.archivos(), entradas, {
      salida,
      senal,
      alProgresar: (hechos, total) => alProgresar?.({ fase: 'comprimiendo', hechos, total }),
    });
  }

  private async tramosDe(clave: string, alcance: Alcance, opciones: Opciones = {}): Promise<[number, number][]> {
    const almacen = await this.almacen(clave);
    switch (alcance.tipo) {
      case 'todo':
        return almacen.total ? [[0, almacen.total]] : [];
      case 'fechas':
        return almacen.tramosDeDias(alcance.desde, alcance.hasta);
      case 'marcadores':
        return juntar(almacen.posicionesDe(alcance.ids));
      case 'resultados':
        return juntar(await this.buscar(clave, alcance.busqueda, alcance.persona, opciones));
    }
  }

  /** Cuántos mensajes se exportarían. */
  async contar(clave: string, alcance: Alcance, opciones: Opciones = {}): Promise<number> {
    return (await this.tramosDe(clave, alcance, opciones)).reduce((n, [a, b]) => n + b - a, 0);
  }

  /** Fotos que hay entre los archivos, para calcular cuánto ocupará una exportación. */
  fotos(): number {
    return this.archivos().rutas().filter((r) => /(^|\/)photos\/[^/]+$/i.test(r) && !/_thumb\.\w+$/i.test(r)).length;
  }

  /**
   * Escribe conversaciones en documentos. Un solo documento se entrega tal cual; varios, en un ZIP.
   * @param medios Solo se cambia en los tests: fuera del navegador no se puede dibujar.
   */
  async exportar(
    { chats, formatos, fotos }: PedidoExportacion,
    salida: WritableStream<Uint8Array> | undefined,
    { senal, alProgresar }: Opciones = {},
    medios: Medios = { dibujar: crearDibujar(), foto: async (ruta) => prepararFoto(await this.archivo(ruta)).catch(() => null) },
  ): Promise<ResultadoExportacion> {
    const total = chats.reduce((n, { chat }) => n + (chat.mensajes ?? 0), 0);
    let fallidas = 0;
    let previos = 0;
    let primero: (Documento & { carpeta: string | null }) | null = null;
    let zip: ReturnType<typeof crearZipDe> | null = null;
    const meter = (d: NonNullable<typeof primero>) => {
      zip ??= crearZipDe(salida, senal);
      // El PDF ya va comprimido.
      return zip.anadir(`${d.carpeta ? `${d.carpeta}/` : ''}${d.nombre}.${d.extension}`, d.blob, d.extension !== 'pdf');
    };
    try {
      for (const pedido of chats) {
        const { clave } = pedido.chat;
        const almacen = await this.almacen(clave, senal ? { senal } : {});
        const tramos = await this.tramosDe(clave, pedido.alcance, { senal });
        const suyos = tramos.reduce((n, [a, b]) => n + b - a, 0);
        const { fallidas: n } = await exportarChat(almacen, pedido, tramos, {
          formatos,
          fotos,
          medios: { ...medios, foto: (ruta) => medios.foto(ruta).catch(() => null) },
          senal,
          alAvanzar: (hechos) => alProgresar?.({ fase: 'exportando', hechos: previos + hechos, total: chats.length === 1 ? suyos : Math.max(total, previos + hechos) }),
          alEntregar: async (d) => {
            const documento = { ...d, carpeta: pedido.carpeta };
            // Hasta que no llega el segundo, no se sabe si hace falta un ZIP.
            if (!zip && !primero && !salida) return void (primero = documento);
            if (primero) await meter(primero);
            primero = null;
            await meter(documento);
          },
        });
        fallidas += n;
        previos += suyos;
      }
      const unico = primero as Documento | null;
      if (unico) return { archivo: unico.blob, extension: `.${unico.extension}`, fallidas };
      return { archivo: await (zip ?? crearZipDe(salida, senal)).cerrar(), extension: '.zip', fallidas };
    } catch (error) {
      await (zip as ReturnType<typeof crearZipDe> | null)?.abandonar(error);
      if (!zip) await salida?.abort(error).catch(() => undefined);
      throw senal?.aborted ? new ErrorApp('cancelado', error) : error;
    }
  }

  /**
   * Informe técnico de un chat entero, sin filtros ni papelera.
   * @param dibujar Solo se cambia en los tests: fuera del navegador no se puede dibujar.
   */
  async informe(clave: string, titulo: string, ajustes: AjustesInforme, { senal, alProgresar }: Opciones = {}, dibujar: Dibujar = crearDibujar()): Promise<Informe> {
    const almacen = await this.almacen(clave, { senal, alProgresar });
    const { resumen, procedencia } = this.chats.get(clave)!;
    const hermanos = [...this.chats.values()].filter((c) => c.procedencia.base === procedencia.base).length > 1;
    return crearInforme(
      { almacen, resumen, titulo, procedencia, hermanos, coleccion: this.archivos(), zip: this.zipAbierto },
      { ...ajustes, dibujar, senal, alAvanzar: (fase, hechos, total) => alProgresar?.({ fase, hechos, total }) },
    );
  }

  async informeEnZip(clave: string, titulo: string, ajustes: AjustesInforme, opciones: Opciones = {}, dibujar?: Dibujar): Promise<InformeComprimido> {
    const { pdf, manifest } = await this.informe(clave, titulo, ajustes, opciones, dibujar);
    const zip = crearZipDe(undefined, opciones.senal);
    // El PDF ya va comprimido.
    for (const d of pdf) await zip.anadir(d.nombre, d.blob, false);
    await zip.anadir(manifest.nombre, manifest.blob, true);
    comprobarCancelacion(opciones.senal);
    return { zip: (await zip.cerrar())!, sha256: manifest.sha256 };
  }

  private archivos(): Coleccion {
    if (!this.coleccion) throw new ErrorApp('archivo_no_encontrado');
    return this.coleccion;
  }
}

/** Posiciones seguidas, como tramos `[desde, hasta)`. */
function juntar(posiciones: number[]): [number, number][] {
  const salida: [number, number][] = [];
  for (const p of posiciones) {
    const ultimo = salida.at(-1);
    if (ultimo?.[1] === p) ultimo[1]++;
    else salida.push([p, p + 1]);
  }
  return salida;
}

function resumir(clave: string, chat: ChatIndexado): ResumenChat {
  const { name, type, id } = chat.datos;
  const tipo = TIPOS_CHAT.find((t) => t === type) as TipoChat | undefined;
  return {
    clave,
    nombre: typeof name === 'string' && name !== '' ? name : null,
    tipo: tipo ?? 'desconocido',
    id: typeof id === 'number' || typeof id === 'string' ? String(id) : null,
    abandonado: chat.abandonado,
    mensajes: chat.mensajes,
  };
}

function paginasDeJson(
  lector: LectorBytes,
  chat: ChatIndexado,
  coleccion: Coleccion,
  { base }: Exportacion,
): FuentePaginas {
  return {
    paginas: chat.lotes.length,
    async leer(pagina) {
      const { mensajes, danados } = await leerLote(lector, chat.lotes[pagina]!);
      const campos = new Set<string>();
      const contexto = {
        buscar: (ruta: string) => coleccion.buscar(unirRuta(base, ruta))?.ruta ?? null,
        campoDesconocido: (nombre: string) => void campos.add(nombre),
      };
      return {
        mensajes: mensajes.map((m) => normalizarMensaje(m, contexto)),
        danados,
        camposDesconocidos: [...campos],
      };
    },
  };
}
