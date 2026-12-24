import { coleccionDeArchivos, type ArchivoSuelto, type Coleccion } from '../fuentes/coleccion.ts';
import { unirRuta } from '../fuentes/rutas.ts';
import { coleccionDeZip } from '../fuentes/zip.ts';
import { detectarExportaciones, type Exportacion } from '../formatos/detectar.ts';
import { indexarJson, leerLote, lectorDeBlob, type ChatIndexado, type LectorBytes } from '../formatos/json/escaner.ts';
import { normalizarMensaje } from '../formatos/json/mensajes.ts';
import { ErrorApp } from '../modelo/errores.ts';
import {
  TIPOS_CHAT,
  type Aviso,
  type FichaChat,
  type Mensaje,
  type ResultadoAbrir,
  type ResumenChat,
  type TipoChat,
} from '../modelo/tipos.ts';
import { AlmacenChat, type FuentePaginas } from './almacen.ts';

export type Origen = { tipo: 'archivos'; archivos: ArchivoSuelto[] } | { tipo: 'zip'; zip: File };

export type Fase = 'abriendo' | 'descomprimiendo' | 'indexando' | 'leyendo';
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
}

/** Estado de lo cargado. No depende del Worker, para poder probarlo directamente. */
export class Servicio {
  private coleccion: Coleccion | null = null;
  private chats = new Map<string, ChatCargado>();
  private abierto: { clave: string; almacen: AlmacenChat } | null = null;

  /** Si falla o se cancela, lo que hubiera abierto antes sigue disponible. */
  async abrir(origen: Origen, { senal, alProgresar }: Opciones = {}): Promise<ResultadoAbrir> {
    alProgresar?.({ fase: 'abriendo', hechos: 0, total: 0 });
    const coleccion =
      origen.tipo === 'zip' ? await coleccionDeZip(origen.zip, senal) : coleccionDeArchivos(origen.archivos);
    if (coleccion.cantidad === 0) throw new ErrorApp('sin_archivos');

    const exportaciones = detectarExportaciones(coleccion.rutas());
    const conJson = exportaciones.filter((e) => e.formato === 'json');
    if (!conJson.length) throw new ErrorApp(exportaciones.length ? 'solo_html' : 'sin_exportacion');

    const chats = new Map<string, ChatCargado>();
    const avisos: Aviso[] = [];
    if (coleccion.rechazadas) avisos.push({ codigo: 'zip_rutas_rechazadas', cantidad: coleccion.rechazadas });
    const dobles = conJson.filter((e) => e.tambienHtml).length;
    if (dobles) avisos.push({ codigo: 'tambien_html', cantidad: dobles });

    let incompletos = 0;
    for (const [n, exportacion] of conJson.entries()) {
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
        });
      });
    }
    if (!chats.size) throw new ErrorApp('json_sin_chats');
    if (incompletos) avisos.push({ codigo: 'json_incompleto', cantidad: incompletos });

    this.coleccion = coleccion;
    this.chats = chats;
    this.abierto = null;
    return { chats: [...chats.values()].map((c) => c.resumen), archivos: coleccion.cantidad, avisos };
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
    if (this.abierto?.clave !== clave) await this.abrirChat(clave);
    return this.abierto!.almacen.mensajes(desde, hasta);
  }

  async archivo(ruta: string): Promise<Blob> {
    if (!this.coleccion) throw new ErrorApp('archivo_no_encontrado');
    return this.coleccion.obtener(ruta).obtener();
  }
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
