import { diaHora, diaLocal, duracion, enFrase, numero, plural, rangoDeDias, t, tamano } from '../i18n/indice.ts';
import { enlaceSeguro } from '../modelo/enlaces.ts';
import { localDe } from '../modelo/mensajes.ts';
import type { FichaChat, Mensaje, ResumenChat, Situado } from '../modelo/tipos.ts';
import { colorDe, esPropio, extractoDe, fraseDeServicio, lineasExtra, nombrePersona } from '../ui/lector.ts';
import { VERSION } from '../version.ts';
import type { Alcance } from './tipos.ts';
import type { Foto } from './pdf.ts';

/** Un mensaje listo para escribirlo en cualquier formato. */
export interface Entrada {
  m: Mensaje;
  /** Segundos en la hora de la exportación. */
  local: number | null;
  autor: string;
  /** El mismo que en el lector. */
  color: number;
  propio: boolean;
  /** Firma, bot y edición. */
  notas: string[];
  reenvio: string | null;
  respuesta: { id: number | null; autor: string | null; texto: string } | null;
  adjuntos: AdjuntoEscrito[];
  /** Encuestas, tareas, contactos, ubicaciones, facturas y botones. */
  especiales: { titulo: string; lineas: string[] }[];
  reacciones: string;
  /** En los mensajes de servicio, lo que pasó. */
  frase: string | null;
}

export interface AdjuntoEscrito {
  etiqueta: string;
  detalle: string;
  /** Ruta de la foto que se incluye. */
  foto: string | null;
  oculto: boolean;
}

export interface Contexto {
  chat: ResumenChat;
  fotos: boolean;
  ocultas: ReadonlySet<string>;
}

export function entradaDe(m: Mensaje, original: Situado | undefined, { chat, fotos, ocultas }: Contexto): Entrada {
  const enLocal = (fecha: number) => diaHora(fecha + (m.desfase ?? 0) * 60);
  const notas = [m.firma, m.bot && t.chat.via.replace('{detalle}', () => m.bot!)].filter((x): x is string => !!x);
  if (m.editado !== null) notas.push(enFrase(t.chat.editadoEl.replace('{detalle}', enLocal(m.editado))));
  let reenvio: string | null = null;
  if (m.reenvio) {
    const { de, fecha } = m.reenvio;
    reenvio = [t.chat.reenviado.replace('{detalle}', () => nombrePersona(de)), fecha !== null && enLocal(fecha)].filter(Boolean).join(' · ');
  }
  return {
    m,
    local: localDe(m),
    autor: m.clase === 'mensaje' ? nombrePersona(m.remitente) : '',
    color: m.remitente ? colorDe(m.remitente) : 0,
    propio: esPropio(m, chat),
    notas,
    reenvio,
    respuesta: respuestaDe(m, original),
    adjuntos: m.adjuntos.map((a) => {
      const falta = a.estado !== 'disponible' || a.ruta === null;
      const enPapelera = !falta && ocultas.has(a.ruta!);
      const motivo = falta ? t.faltan.motivos[a.estado === 'disponible' ? 'no_encontrado' : a.estado] : '';
      const titulo = [a.interprete, a.titulo].filter(Boolean).join(' – ');
      return {
        etiqueta: [t.chat.clase[a.clase], a.nombre || titulo || a.emoji].filter(Boolean).join(': '),
        detalle: [
          a.tamano !== null && tamano(a.tamano),
          a.duracion !== null && a.duracion > 0 && duracion(a.duracion),
          motivo && enFrase(t.chat.noDisponible.replace('{detalle}', enFrase(motivo))),
          enPapelera && t.documento.noIncluido,
        ]
          .filter(Boolean)
          .join(' · '),
        foto: fotos && a.clase === 'foto' && !falta && !enPapelera ? a.ruta : null,
        oculto: a.spoiler,
      };
    }),
    especiales: especialesDe(m),
    reacciones: m.reacciones.map((r) => `${r.emoji ?? (r.tipo === 'paid' ? '⭐' : t.chat.reaccionPropia)} ${numero(r.cantidad)}`).join(' · '),
    frase: m.clase === 'servicio' ? fraseDeServicio(m) : m.clase === 'no_admitido' ? t.chat.noAdmitido : null,
  };
}

function respuestaDe({ respuestaA: r }: Mensaje, original: Situado | undefined): Entrada['respuesta'] {
  if (!r) return null;
  if (r.id === null || r.chat !== null) return { id: null, autor: null, texto: t.chat.otroChat };
  if (!original) return { id: null, autor: null, texto: t.chat.respuestaPerdida };
  return { id: r.id, autor: nombrePersona(original.mensaje.remitente), texto: extractoDe(original.mensaje, []).replaceAll('\n', ' ') };
}

function especialesDe(m: Mensaje): Entrada['especiales'] {
  const salida: Entrada['especiales'] = [];
  if (m.encuesta) {
    const { pregunta, cerrada, votantes, respuestas } = m.encuesta;
    salida.push({
      titulo: [t.chat.encuesta, cerrada && t.chat.cerrada].filter(Boolean).join(' · '),
      lineas: [
        pregunta,
        ...respuestas.map((r) => `– ${r.texto}: ${plural(t.chat.votos, r.votos)}${r.elegida ? ` (${t.chat.tuVoto})` : ''}`),
        plural(t.chat.votantes, votantes),
      ],
    });
  }
  if (m.tareas) salida.push({ titulo: t.chat.tareas, lineas: [m.tareas.titulo, ...m.tareas.tareas.map((x) => `– ${x.texto}`)] });
  if (m.contacto) salida.push({ titulo: t.chat.contacto, lineas: [[m.contacto.nombre, m.contacto.telefono].filter(Boolean).join(' · ')] });
  if (m.ubicacion) {
    const { lugar, direccion, latitud, longitud } = m.ubicacion;
    const coordenadas = t.chat.coordenadas.replace('{a}', String(latitud)).replace('{b}', String(longitud));
    salida.push({ titulo: t.chat.ubicacion, lineas: [lugar, direccion, coordenadas].filter((x): x is string => !!x) });
  }
  for (const [titulo, detalle] of m.extra ? lineasExtra(m.extra) : []) salida.push({ titulo, lineas: detalle ? [detalle] : [] });
  if (m.botones.length) {
    const lineas = m.botones.flat().map((b) => {
      const href = b.tipo === 'url' && b.dato ? enlaceSeguro(b.dato) : null;
      return href ? `${b.texto} (${href})` : b.texto;
    });
    salida.push({ titulo: t.chat.botones, lineas: lineas.map((l) => `– ${l}`) });
  }
  return salida;
}

/** Lo que encabeza cada documento. */
export interface Cabecera {
  titulo: string;
  lineas: string[];
  /** Va seguido del nombre de la aplicación, que lleva sus colores. */
  creado: string;
  version: string;
}

export function cabeceraDe(titulo: string, chat: ResumenChat, ficha: FichaChat, alcance: Alcance, cantidad: number, periodo: [number, number] | null): Cabecera {
  const textos = t.documento;
  let que: string = textos.alcances[alcance.tipo];
  if (alcance.tipo === 'resultados') {
    const persona = ficha.participantes.find((p) => (p.id ?? `nombre:${p.nombre}`) === alcance.persona);
    const partes = [
      alcance.busqueda.trim() && textos.resultadosDe.replace('{detalle}', () => alcance.busqueda.trim()),
      alcance.persona !== null && textos.dePersona.replace('{detalle}', () => nombrePersona(persona ?? null)),
    ];
    que = partes.filter(Boolean).join(' · ') || textos.resultados;
  }
  if (alcance.tipo === 'fechas') {
    const [a, b] = [alcance.desde, alcance.hasta].map((d) => rangoDeDias(d * 86_400, d * 86_400)) as [string, string];
    que = a === b ? textos.unDia.replace('{detalle}', a) : textos.fechas.replace('{a}', a).replace('{b}', b);
  }
  return {
    titulo,
    lineas: [
      [t.tipos[chat.tipo], que, plural(t.mensajes, cantidad)].join(' · '),
      ...(periodo && alcance.tipo !== 'fechas' ? [textos.periodo.replace('{detalle}', rangoDeDias(...periodo))] : []),
      textos.horas,
    ],
    creado: textos.creado.replace('{detalle}', diaLocal(Date.now())),
    version: `Gram ${VERSION}`,
  };
}

export interface Parte {
  numero: number;
  /** Posiciones dentro de lo exportado, desde 1. */
  desde: number;
  hasta: number;
  hayMas: boolean;
}
/** `null` si solo hay una. */
export const nombreDeParte = ({ numero: n, desde, hasta, hayMas }: Parte): string | null =>
  n === 1 && !hayMas
    ? null
    : t.documento.partePosiciones.replace('{n}', numero(n)).replace('{a}', numero(desde)).replace('{b}', numero(hasta));

/** Un documento, o una de sus partes. */
export interface Escritor {
  /** @param fotos Las que pide el mensaje, ya reducidas; `null` si no se han podido leer. */
  anadir(e: Entrada, fotos: ReadonlyMap<string, Foto | null>): void | Promise<void>;
  cerrar(parte: Parte): Blob | Promise<Blob>;
}

/** Título de un día, si no es el del mensaje anterior. */
export function crearSeparador(escribir: (local: number | null) => string): (local: number | null) => string | null {
  let anterior: number | null | undefined;
  return (local) => {
    const dia = local === null ? null : Math.floor(local / 86_400);
    if (dia === anterior) return null;
    anterior = dia;
    return escribir(local);
  };
}
