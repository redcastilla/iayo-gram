import { entradaDe } from '../exportar/entrada.ts';
import type { Dibujar } from '../exportar/pdf.ts';
import type { Coleccion } from '../fuentes/coleccion.ts';
import { estaDentro, unirRuta } from '../fuentes/rutas.ts';
import { IDIOMA, plural, t } from '../i18n/indice.ts';
import { codigoDe, comprobarCancelacion } from '../modelo/errores.ts';
import { clavePersona, localDe } from '../modelo/mensajes.ts';
import type { Mensaje, ResumenChat } from '../modelo/tipos.ts';
import { nombreSeguro } from '../ui/nombres.ts';
import { VERSION, WEB } from '../version.ts';
import type { AlmacenChat } from '../worker/almacen.ts';
import { idMensaje, limitesDe, zonaDe } from './comun.ts';
import { huellaDe } from './huella.ts';
import { PdfInforme } from './pdf-informe.ts';
import { TIPOS_REFERENCIA, referenciasDe } from './referencias.ts';
import type { AdjuntoInforme, AjustesInforme, ArchivoInforme, DatosInforme, DocumentoInforme, Informe, ParticipanteInforme, Procedencia, ReferenciaInforme } from './tipos.ts';

/** Mensajes en cada PDF. */
export const POR_PARTE = 5000;
const BLOQUE = 250;

export interface ChatInformado {
  almacen: AlmacenChat;
  resumen: ResumenChat;
  titulo: string;
  procedencia: Procedencia;
  /** La exportación trae más chats: sus archivos no se nombran. */
  hermanos: boolean;
  coleccion: Coleccion;
  zip: File | null;
}

interface Medios extends AjustesInforme {
  dibujar: Dibujar;
  senal?: AbortSignal | undefined;
  alAvanzar?: ((fase: 'huellas' | 'exportando', hechos: number, total: number) => void) | undefined;
}

const idArchivo = (numero: number): string => `A-${String(numero).padStart(4, '0')}`;

/** Fecha ISO con su zona horaria, si se conoce. */
function fechaIso(m: Mensaje): string | null {
  const local = localDe(m);
  if (local === null) return null;
  const iso = new Date(local * 1000).toISOString();
  if (m.soloDia) return iso.slice(0, 10);
  return iso.slice(0, 19) + (m.desfase === null ? '' : zonaDe(m.desfase).slice(3));
}

const delFormato = (ruta: string): boolean => /^(?:css\/[^/]+\.css|js\/[^/]+\.js|images\/[^/]+\.png|(?:.+\/)?messages\d*\.html)$/i.test(ruta);

/** Los archivos de este chat, con quién los cita y sin su huella todavía. */
function inventariar({ almacen, procedencia, hermanos, coleccion }: ChatInformado): { archivos: ArchivoInforme[]; ajenos: number; adjuntos: AdjuntoInforme[] } {
  const archivos = new Map<string, ArchivoInforme>();
  const anotar = (ruta: string, uso: ArchivoInforme['uso'], mensaje?: number) => {
    let a = archivos.get(ruta);
    if (!a) archivos.set(ruta, (a = { id: idArchivo(archivos.size + 1), ruta, tamano: coleccion.obtener(ruta).tamano, sha256: null, uso, mensajes: [] }));
    if (mensaje === undefined) return a;
    if (uso === 'adjunto' && a.uso === 'miniatura') a.uso = uso;
    if (a.mensajes.at(-1) !== mensaje) a.mensajes.push(mensaje);
    return a;
  };
  for (const ruta of procedencia.datos) anotar(ruta, 'datos');
  const adjuntos: AdjuntoInforme[] = [];
  for (const { adjunto: a, posicion } of almacen.adjuntos) {
    const mensaje = posicion + 1;
    const cargado = a.estado === 'disponible' && a.ruta !== null && coleccion.buscar(a.ruta);
    const archivo = cargado ? anotar(cargado.ruta, 'adjunto', mensaje) : null;
    const mini = a.miniatura?.estado === 'disponible' && a.miniatura.ruta !== null && coleccion.buscar(a.miniatura.ruta);
    if (mini) anotar(mini.ruta, 'miniatura', mensaje);
    adjuntos.push({
      mensaje,
      clase: a.clase,
      nombre: a.nombre,
      estado: a.estado === 'disponible' && !cargado ? 'no_encontrado' : a.estado,
      archivo: archivo?.id ?? null,
      ruta: a.ruta,
      tamanoDeclarado: a.tamano,
    });
  }
  // En una cuenta completa cada chat tiene su carpeta: lo demás es de otros.
  const chats = `${unirRuta(procedencia.base, 'chats')}/`;
  const suyas = new Set([...archivos.keys()].filter((r) => r.startsWith(chats)).map((r) => chats + r.slice(chats.length).split('/', 1)[0]!));
  const esSuyo = (ruta: string) => (hermanos ? [...suyas].some((c) => estaDentro(ruta, c)) : estaDentro(ruta, procedencia.base));
  let ajenos = 0;
  for (const ruta of coleccion.rutas().sort()) {
    if (archivos.has(ruta)) continue;
    if (esSuyo(ruta)) anotar(ruta, /_thumb\.\w+$/i.test(ruta) ? 'miniatura' : delFormato(ruta.slice(unirRuta(procedencia.base, '').length)) ? 'formato' : 'sin_citar');
    else ajenos++;
  }
  return { archivos: [...archivos.values()], ajenos, adjuntos };
}

const json = (valor: unknown): string => JSON.stringify(valor, null, 1);

/** Un array grande, elemento a elemento: en una sola cadena no cabría. */
class ListaJson {
  private partes: string[] = [];
  private readonly bloques: Blob[] = [];
  private tamano = 0;
  private vacia = true;

  anadir(valor: unknown): void {
    const texto = `${this.vacia ? '' : ','}\n  ${JSON.stringify(valor)}`;
    this.vacia = false;
    this.partes.push(texto);
    if ((this.tamano += texto.length) > 4_000_000) this.guardar();
  }

  private guardar(): void {
    this.bloques.push(new Blob(this.partes));
    this.partes = [];
    this.tamano = 0;
  }

  cerrar(): BlobPart[] {
    this.guardar();
    return ['[', ...this.bloques, this.vacia ? ']' : '\n ]'];
  }
}

function lista(valores: unknown[]): BlobPart[] {
  const salida = new ListaJson();
  for (const v of valores) salida.anadir(v);
  return salida.cerrar();
}

/** Lo que se escribe de cada mensaje en `manifest.json`, con los mismos nombres en todos los idiomas. */
function mensajeEnJson(m: Mensaje, numero: number, conTexto: boolean, respondeA: number | null, adjuntos: AdjuntoInforme[]): unknown {
  const contenido = {
    texto: m.texto.map((f) => f.texto).join(''),
    ...(m.encuesta ? { encuesta: m.encuesta } : {}),
    ...(m.tareas ? { tareas: m.tareas } : {}),
    ...(m.contacto ? { contacto: m.contacto } : {}),
    ...(m.ubicacion ? { ubicacion: m.ubicacion } : {}),
    ...(m.botones.length ? { botones: m.botones } : {}),
    ...(m.extra ? { otros: m.extra } : {}),
  };
  return {
    numero: idMensaje(numero),
    id: m.id,
    clase: m.clase,
    fecha: fechaIso(m),
    unix: m.soloDia ? null : m.fecha,
    autor: m.remitente,
    ...(m.firma ? { firma: m.firma } : {}),
    ...(m.bot ? { bot: m.bot } : {}),
    ...(m.editado !== null ? { editado: m.editado } : {}),
    ...(m.respuestaA ? { respondeA: { ...m.respuestaA, numero: respondeA === null ? null : idMensaje(respondeA) } } : {}),
    ...(m.reenvio ? { reenvio: m.reenvio } : {}),
    ...(m.servicio ? { servicio: conTexto ? m.servicio : { accion: m.servicio.accion } } : {}),
    ...(adjuntos.length ? { adjuntos: adjuntos.map((a) => ({ clase: a.clase, estado: a.estado, archivo: a.archivo })) } : {}),
    ...(m.reacciones.length ? { reacciones: m.reacciones } : {}),
    ...(conTexto ? contenido : {}),
  };
}

/** PDF y `manifest.json` de un chat entero. La huella de `manifest.json` no cabe dentro de él: se entrega aparte. */
export async function crearInforme(chat: ChatInformado, { conTexto, dibujar, senal, alAvanzar }: Medios): Promise<Informe> {
  const { almacen, resumen, titulo, coleccion, zip, procedencia } = chat;
  const generado = new Date();
  const { archivos, ajenos, adjuntos } = inventariar(chat);

  const bytes = archivos.reduce((n, a) => n + a.tamano, zip?.size ?? 0);
  let leidos = 0;
  const alLeer = (n: number) => alAvanzar?.('huellas', (leidos += n), bytes);
  const huellaZip = zip && (await huellaDe(zip, { senal, alAvanzar: alLeer }));
  for (const a of archivos) {
    comprobarCancelacion(senal);
    try {
      const blob = await coleccion.obtener(a.ruta).obtener(senal ? { senal } : {});
      a.sha256 = await huellaDe(blob, { senal, alAvanzar: alLeer });
    } catch (error) {
      comprobarCancelacion(senal);
      if (codigoDe(error) === 'cancelado') throw error;
    }
  }

  const participantes = new Map<string, ParticipanteInforme>(
    almacen.ficha.participantes.map((p) => [clavePersona(p), { id: p.id, nombre: p.nombre, mensajes: p.mensajes, primero: 0 }]),
  );
  const zonas = new Set<number>();
  const referencias = new Map<string, ReferenciaInforme>();
  const porMensaje = new Map<number, AdjuntoInforme[]>();
  for (const a of adjuntos) porMensaje.set(a.mensaje, [...(porMensaje.get(a.mensaje) ?? []), a]);

  const { ficha } = almacen;
  const datos: DatosInforme = {
    titulo,
    tipo: resumen.tipo,
    idChat: resumen.id,
    generado,
    conTexto,
    mensajes: ficha.mensajes,
    servicio: ficha.servicio,
    primera: ficha.primera,
    ultima: ficha.ultima,
    origen: {
      tipo: zip ? 'zip' : 'archivos',
      nombre: zip?.name ?? null,
      tamano: zip?.size ?? null,
      sha256: huellaZip,
      formato: procedencia.formato,
      zonas: [],
      ajenos,
    },
    participantes: [],
    adjuntos,
    archivos,
    referencias: [],
    avisos: ficha.avisos.map(({ codigo, cantidad, detalle }) => plural(t.avisos[codigo], cantidad, detalle?.join(', '))),
  };

  const anotar = (m: Mensaje, numero: number) => {
    if (m.desfase !== null) zonas.add(m.desfase);
    if (m.clase === 'mensaje' && m.remitente) {
      const p = participantes.get(clavePersona(m.remitente));
      if (p && !p.primero) p.primero = numero;
    }
    for (const { contexto, ...r } of referenciasDe(m)) {
      const clave = `${r.tipo}|${r.valor}`;
      const conocida = referencias.get(clave);
      if (!conocida) referencias.set(clave, { ...r, mensajes: [numero], contexto: conTexto ? contexto : null });
      else {
        conocida.mensajes.push(numero);
        conocida.oculta ||= r.oculta;
      }
    }
  };

  // La portada lleva los participantes y las zonas horarias: hay que haber leído todo antes de escribirla.
  const total = almacen.total;
  const recorrer = async (hacer: (m: Mensaje, numero: number) => void | Promise<void>, desde: number, hasta: number, previos: number) => {
    for (let i = desde; i < hasta; i += BLOQUE) {
      comprobarCancelacion(senal);
      const mensajes = await almacen.mensajes(i, Math.min(hasta, i + BLOQUE));
      for (const [k, m] of mensajes.entries()) await hacer(m, i + k + 1);
      alAvanzar?.('exportando', previos + i + mensajes.length, total * 2);
      // Deja pasar los mensajes del hilo principal, como el de cancelar.
      await new Promise((seguir) => setTimeout(seguir));
    }
  };
  await recorrer(anotar, 0, total, 0);
  datos.participantes = [...participantes.values()];
  datos.origen.zonas = [...zonas].sort((a, b) => a - b).map(zonaDe);
  datos.referencias = [...referencias.values()].sort((a, b) => TIPOS_REFERENCIA.indexOf(a.tipo) - TIPOS_REFERENCIA.indexOf(b.tipo) || a.mensajes[0]! - b.mensajes[0]!);

  const enJson = new ListaJson();
  const pdf: (DocumentoInforme & { mensajes: [string, string] | null })[] = [];
  const base = `${nombreSeguro(titulo)} - ${t.informe.archivo}`;
  const partes = Math.max(1, Math.ceil(total / POR_PARTE));
  for (let parte = 1; parte <= partes; parte++) {
    const [desde, hasta] = [(parte - 1) * POR_PARTE, Math.min(total, parte * POR_PARTE)];
    const documento = new PdfInforme(datos, dibujar, { numero: parte, total: partes });
    if (parte === 1) documento.portada();
    documento.empezarCronologia(desde + 1, hasta);
    await recorrer(
      async (m, numero) => {
        const suyos = porMensaje.get(numero) ?? [];
        const { respuestaA: r } = m;
        const [posicion] = r && r.id !== null && r.chat === null ? almacen.posicionesDe([r.id]) : [];
        const respondeA = posicion === undefined ? null : posicion + 1;
        const entrada = entradaDe(m, undefined, { chat: resumen, fotos: false, ocultas: new Set() });
        documento.mensaje(numero, entrada, suyos, respondeA);
        await documento.vaciar();
        enJson.anadir(mensajeEnJson(m, numero, conTexto, respondeA, suyos));
      },
      desde,
      hasta,
      total,
    );
    if (parte === partes) documento.anexos();
    const blob = await documento.cerrar(IDIOMA);
    const nombre = `${partes === 1 ? base : t.documento.archivoParte.replace('{detalle}', () => base).replace('{n}', String(parte))}.pdf`;
    pdf.push({ nombre, blob, sha256: await huellaDe(blob, { senal }), mensajes: total ? [idMensaje(desde + 1), idMensaje(hasta)] : null });
  }

  const conId = <T extends { mensajes: number[] }>(x: T) => ({ ...x, mensajes: x.mensajes.map(idMensaje) });
  const cabecera = {
    esquema: 1,
    aplicacion: { nombre: 'IAyo Gram', version: VERSION, web: WEB },
    generado: generado.toISOString(),
    incluyeTexto: conTexto,
    limites: limitesDe(datos),
    avisos: datos.avisos,
    pdf: pdf.map(({ nombre, blob, sha256, mensajes }) => ({ nombre, tamano: blob.size, sha256, mensajes })),
    origen: {
      tipo: datos.origen.tipo,
      nombre: datos.origen.nombre,
      tamano: datos.origen.tamano,
      sha256: datos.origen.sha256,
      formato: datos.origen.formato,
      zonasHorarias: datos.origen.zonas,
      archivosDeOtrosChats: datos.origen.ajenos,
    },
    chat: { nombre: resumen.nombre, titulo, tipo: resumen.tipo, id: resumen.id, mensajes: ficha.mensajes, deServicio: ficha.servicio },
  };
  const manifest = new Blob(
    [
      json(cabecera).slice(0, -2),
      ',\n "participantes": ',
      ...lista(datos.participantes.map((p) => ({ ...p, primero: p.primero ? idMensaje(p.primero) : null }))),
      ',\n "archivos": ',
      ...lista(archivos.map(conId)),
      ',\n "adjuntos": ',
      ...lista(adjuntos.map((a) => ({ ...a, mensaje: idMensaje(a.mensaje) }))),
      ',\n "referencias": ',
      ...lista(datos.referencias.map(conId)),
      ',\n "mensajes": ',
      ...enJson.cerrar(),
      '\n}\n',
    ],
    { type: 'application/json' },
  );
  comprobarCancelacion(senal);
  return {
    pdf: pdf.map(({ nombre, blob, sha256 }) => ({ nombre, blob, sha256 })),
    manifest: { nombre: 'manifest.json', blob: manifest, sha256: await huellaDe(manifest, { senal }) },
  };
}
