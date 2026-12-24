import { nombreDe } from '../fuentes/rutas.ts';
import { enlaceDe } from '../modelo/enlaces.ts';
import { comprobarCancelacion } from '../modelo/errores.ts';
import type {
  Adjunto,
  Aviso,
  CodigoAviso,
  Elemento,
  EnlaceChat,
  EstadoArchivo,
  FichaChat,
  Galeria,
  Mensaje,
  Persona,
} from '../modelo/tipos.ts';

export interface PaginaMensajes {
  mensajes: Mensaje[];
  danados: number;
  camposDesconocidos: string[];
  /** La página enlaza con otra que no está entre los archivos cargados. */
  faltaSiguiente?: boolean;
}

/** De dónde salen los mensajes: lotes del JSON o archivos `messagesN.html`. */
export interface FuentePaginas {
  readonly paginas: number;
  /** Se sabe que faltan mensajes sin necesidad de leer. */
  readonly incompleta?: boolean;
  leer(pagina: number): Promise<PaginaMensajes>;
}

export interface AdjuntoIndexado {
  posicion: number;
  adjunto: Adjunto;
  fecha: number | null;
  desfase: number | null;
}

const PAGINAS_EN_MEMORIA = 12;

/**
 * Un chat abierto. En memoria solo quedan la posición de cada página, los adjuntos y los totales; los
 * mensajes se vuelven a interpretar al pedirlos, con una pequeña caché. Así el consumo no depende del
 * tamaño del chat.
 */
export class AlmacenChat {
  readonly adjuntos: AdjuntoIndexado[] = [];
  private readonly enlaces = new Map<string, EnlaceChat>();
  /** Primera posición de cada página, más el total al final. */
  private readonly inicios: number[] = [0];
  private readonly fuente: FuentePaginas;
  private readonly cache = new Map<number, Promise<PaginaMensajes>>();
  private resumen!: FichaChat;

  private constructor(fuente: FuentePaginas) {
    this.fuente = fuente;
  }

  static async crear(
    clave: string,
    fuente: FuentePaginas,
    opciones: { senal?: AbortSignal | undefined; alProgresar?: ((hechos: number, total: number) => void) | undefined } = {},
  ): Promise<AlmacenChat> {
    const almacen = new AlmacenChat(fuente);
    const ficha = new Ficha(fuente.incompleta ?? false);
    for (let p = 0; p < fuente.paginas; p++) {
      comprobarCancelacion(opciones.senal);
      const pagina = await fuente.leer(p);
      const inicio = almacen.inicios.at(-1)!;
      pagina.mensajes.forEach((m, i) => {
        ficha.anotar(m);
        const { fecha, desfase } = m;
        for (const adjunto of m.adjuntos) almacen.adjuntos.push({ posicion: inicio + i, adjunto, fecha, desfase });
        almacen.anotarEnlaces(m);
      });
      ficha.anotarPagina(pagina);
      almacen.inicios.push(inicio + pagina.mensajes.length);
      opciones.alProgresar?.(p + 1, fuente.paginas);
    }
    almacen.resumen = ficha.terminar(clave, almacen.adjuntos);
    return almacen;
  }

  get ficha(): FichaChat {
    return this.resumen;
  }

  private anotarEnlaces({ texto, fecha, desfase }: Mensaje): void {
    const vistos = new Set<string>();
    for (const f of texto) {
      const url = enlaceDe(f);
      if (url === null || vistos.has(url)) continue;
      vistos.add(url);
      const conocido = this.enlaces.get(url);
      if (conocido) conocido.mensajes++;
      else this.enlaces.set(url, { url, mensajes: 1, fecha, desfase });
    }
  }

  /** @param tamanoDe Tamaño real de un archivo cargado; el que declara la exportación puede no serlo. */
  galeria(tamanoDe: (ruta: string) => number): Galeria {
    const elementos = new Map<string, Elemento>();
    const faltan: Galeria['faltan'] = [];
    for (const { adjunto: a, fecha, desfase } of this.adjuntos) {
      if (a.estado !== 'disponible' || a.ruta === null) {
        faltan.push({
          clase: a.clase,
          nombre: a.nombre ?? (a.ruta && nombreDe(a.ruta)),
          estado: a.estado === 'disponible' ? 'no_encontrado' : a.estado,
          tamano: a.tamano,
          tamanoAproximado: a.tamanoAproximado,
          duracion: a.duracion,
          fecha,
          desfase,
        });
        continue;
      }
      const conocido = elementos.get(a.ruta);
      if (conocido) {
        conocido.mensajes++;
        continue;
      }
      elementos.set(a.ruta, {
        ruta: a.ruta,
        clase: a.clase,
        nombre: a.nombre || nombreDe(a.ruta),
        tamano: tamanoDe(a.ruta),
        mensajes: 1,
        duracion: a.duracion,
        miniatura: a.miniatura?.estado === 'disponible' ? a.miniatura.ruta : null,
        spoiler: a.spoiler,
        fecha,
        desfase,
      });
    }
    return { elementos: [...elementos.values()], faltan, enlaces: [...this.enlaces.values()] };
  }

  get total(): number {
    return this.inicios.at(-1)!;
  }

  /** Mensajes de las posiciones `[desde, hasta)`. */
  async mensajes(desde: number, hasta: number): Promise<Mensaje[]> {
    const inicio = Math.max(0, Math.trunc(desde));
    const fin = Math.min(this.total, Math.trunc(hasta));
    const salida: Mensaje[] = [];
    for (let p = this.paginaDe(inicio); p < this.fuente.paginas && this.inicios[p]! < fin; p++) {
      const { mensajes } = await this.pagina(p);
      const base = this.inicios[p]!;
      for (const m of mensajes.slice(Math.max(0, inicio - base), Math.max(0, fin - base))) salida.push(m);
    }
    return salida;
  }

  private paginaDe(posicion: number): number {
    let a = 0;
    let b = this.inicios.length - 1;
    while (a < b) {
      const medio = (a + b + 1) >> 1;
      if (this.inicios[medio]! <= posicion) a = medio;
      else b = medio - 1;
    }
    return a;
  }

  private pagina(p: number): Promise<PaginaMensajes> {
    const guardada = this.cache.get(p);
    if (guardada) {
      this.cache.delete(p);
      this.cache.set(p, guardada);
      return guardada;
    }
    const lectura = this.fuente.leer(p);
    this.cache.set(p, lectura);
    // Un fallo de lectura no debe quedarse en la caché.
    lectura.catch(() => this.cache.delete(p));
    if (this.cache.size > PAGINAS_EN_MEMORIA) this.cache.delete(this.cache.keys().next().value!);
    return lectura;
  }
}

class Ficha {
  private mensajes = 0;
  private servicio = 0;
  private readonly participantes = new Map<string, Persona & { mensajes: number }>();
  private primera: number | null = null;
  private ultima: number | null = null;
  private noAdmitidos = 0;
  private danados = 0;
  private sinZona = 0;
  private readonly campos = new Map<string, number>();
  private faltanPaginas: boolean;

  constructor(faltanPaginas: boolean) {
    this.faltanPaginas = faltanPaginas;
  }

  anotar(m: Mensaje): void {
    this.mensajes++;
    if (m.clase === 'servicio') this.servicio++;
    if (m.clase === 'no_admitido') this.noAdmitidos++;
    if (m.fecha !== null) {
      const local = m.fecha + (m.desfase ?? 0) * 60;
      if (this.primera === null || local < this.primera) this.primera = local;
      if (this.ultima === null || local > this.ultima) this.ultima = local;
      if (m.desfase === null) this.sinZona++;
    }
    if (m.clase !== 'mensaje' || !m.remitente) return;
    const { id, nombre } = m.remitente;
    const clave = id ?? `nombre:${nombre}`;
    const persona = this.participantes.get(clave);
    if (persona) {
      persona.mensajes++;
      persona.nombre ??= nombre;
    } else this.participantes.set(clave, { id, nombre, mensajes: 1 });
  }

  anotarPagina({ danados, camposDesconocidos, faltaSiguiente }: PaginaMensajes): void {
    if (faltaSiguiente) this.faltanPaginas = true;
    this.danados += danados;
    for (const c of camposDesconocidos) this.campos.set(c, (this.campos.get(c) ?? 0) + 1);
  }

  terminar(clave: string, adjuntos: AdjuntoIndexado[]): FichaChat {
    const clases = new Map<Adjunto['clase'], { total: number; disponibles: number }>();
    const estados: Partial<Record<EstadoArchivo, number>> = {};
    for (const { adjunto } of adjuntos) {
      const c = clases.get(adjunto.clase) ?? { total: 0, disponibles: 0 };
      c.total++;
      if (adjunto.estado === 'disponible') c.disponibles++;
      clases.set(adjunto.clase, c);
      estados[adjunto.estado] = (estados[adjunto.estado] ?? 0) + 1;
    }
    const avisos: Aviso[] = [];
    const avisar = (codigo: CodigoAviso, cantidad: number, detalle?: string[]) => {
      if (cantidad > 0) avisos.push(detalle ? { codigo, cantidad, detalle } : { codigo, cantidad });
    };
    avisar('faltan_paginas', Number(this.faltanPaginas));
    avisar('mensajes_danados', this.danados);
    avisar('mensajes_no_admitidos', this.noAdmitidos);
    avisar('rutas_rechazadas', estados.ruta_rechazada ?? 0);
    avisar('sin_zona_horaria', this.sinZona);
    avisar(
      'campos_desconocidos',
      this.campos.size,
      [...this.campos.keys()].slice(0, 20).map((c) => c.slice(0, 60)),
    );
    return {
      clave,
      mensajes: this.mensajes,
      servicio: this.servicio,
      participantes: [...this.participantes.values()].sort((a, b) => b.mensajes - a.mensajes),
      primera: this.primera,
      ultima: this.ultima,
      adjuntos: [...clases]
        .map(([clase, c]) => ({ clase, ...c }))
        .sort((a, b) => b.total - a.total),
      estados,
      avisos,
    };
  }
}
