import { nombreDe, normalizarRuta } from '../../fuentes/rutas.ts';
import type {
  Adjunto,
  Boton,
  ClaseAdjunto,
  Encuesta,
  EstadoArchivo,
  Fragmento,
  ListaTareas,
  Mensaje,
  Persona,
  Reaccion,
  RefArchivo,
} from '../../modelo/tipos.ts';

type Crudo = Record<string, unknown>;

export interface Contexto {
  /** Busca una ruta ya normalizada, relativa a la exportación, entre los archivos cargados. */
  buscar(ruta: string): string | null;
  /** Anota un campo que esta versión no conoce. */
  campoDesconocido?(nombre: string): void;
}

const CLASES: Record<string, ClaseAdjunto> = {
  sticker: 'pegatina',
  video_message: 'videomensaje',
  voice_message: 'voz',
  animation: 'gif',
  video_file: 'video',
  audio_file: 'audio',
};

/** Campos que se convierten al modelo común. */
const TRATADOS = new Set(
  (
    'id type date date_unixtime edited edited_unixtime from from_id actor actor_id author text text_entities ' +
    'reply_to_message_id reply_to_peer_id forwarded_from forwarded_from_id saved_from via_bot ' +
    'photo photo_file_size width height file file_name file_size thumbnail thumbnail_file_size media_type ' +
    'sticker_emoji performer title mime_type duration_seconds media_spoiler self_destruct_period_seconds ' +
    'contact_information contact_vcard contact_vcard_file_size location_information place_name address ' +
    'poll todo_list inline_bot_buttons reactions action'
  ).split(' '),
);

/** Campos conocidos que se guardan tal cual en `extra`. En los de servicio se admite cualquiera. */
const CONSERVADOS = new Set(
  (
    'rich_message giveaway_information giveaway_results invoice_information game_title game_description ' +
    'game_link paid_stars_amount live_location_period_seconds'
  ).split(' '),
);

const texto = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const numero = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const objeto = (v: unknown): Crudo | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Crudo) : null;
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objetos = (v: unknown): Crudo[] => lista(v).map(objeto).filter((x) => x !== null);
const identificador = (v: unknown): string | null => (typeof v === 'number' ? String(v) : texto(v));

/** «2026-09-21T08:26:56» leído como si fuera UTC, en segundos. */
function horaLocal(v: unknown): number | null {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(v)) return null;
  const ms = Date.parse(`${v}Z`);
  return Number.isNaN(ms) ? null : ms / 1000;
}

/**
 * `date` es la hora local de quien exportó y `date_unixtime` el instante real: su diferencia es la zona
 * horaria. Las exportaciones antiguas solo traen `date`; entonces la zona queda sin determinar.
 */
function fechas(local: unknown, unix: unknown): { fecha: number | null; desfase: number | null } {
  const hora = horaLocal(local);
  const instante = numero(unix);
  // Una fecha cero significa «sin fecha»; en hora local cae alrededor del 1 de enero de 1970.
  if (instante === null) return { fecha: hora !== null && hora > 2 * 86400 ? hora : null, desfase: null };
  if (instante <= 0) return { fecha: null, desfase: null };
  const desfase = hora === null ? null : Math.round((hora - instante) / 60);
  return { fecha: instante, desfase: desfase !== null && Math.abs(desfase) <= 14 * 60 ? desfase : null };
}

const SIN_ARCHIVO =
  /(?:^| )\((?:File|Photo) (?:(unavailable)|(exceeds maximum size)|(not included))\b[^)]*\)$/;

export function resolverArchivo(valor: unknown, contexto: Contexto): RefArchivo | null {
  const crudo = texto(valor);
  if (crudo === null) return null;
  const motivo = SIN_ARCHIVO.exec(crudo);
  if (motivo || /^\((?:File|Photo) /.test(crudo)) {
    return { ruta: null, estado: motivo?.[2] ? 'demasiado_grande' : motivo?.[3] ? 'no_incluido' : 'no_disponible' };
  }
  const ruta = normalizarRuta(crudo);
  if (ruta === null) return { ruta: null, estado: 'ruta_rechazada' };
  const encontrada = contexto.buscar(ruta);
  return encontrada === null ? { ruta, estado: 'no_encontrado' } : { ruta: encontrada, estado: 'disponible' };
}

/** Los exportadores HTML dejan `foto_thumb.jpg` junto a `foto.jpg`; el JSON no siempre lo cita. */
function miniaturaVecina(valor: unknown, contexto: Contexto): RefArchivo | null {
  const ruta = typeof valor === 'string' ? normalizarRuta(valor) : null;
  const vecina = ruta?.replace(/(\.[^./]+)$/, '_thumb$1');
  if (!vecina || vecina === ruta) return null;
  const encontrada = contexto.buscar(vecina);
  return encontrada === null ? null : { ruta: encontrada, estado: 'disponible' };
}

export function leerTexto(valor: unknown, contexto: Contexto): Fragmento[] {
  if (typeof valor === 'string') return valor ? [{ tipo: 'plain', texto: valor }] : [];
  const salida: Fragmento[] = [];
  for (const parte of lista(valor)) {
    if (typeof parte === 'string') {
      if (parte) salida.push({ tipo: 'plain', texto: parte });
      continue;
    }
    const o = objeto(parte);
    if (!o || typeof o['text'] !== 'string') continue;
    const f: Fragmento = { tipo: texto(o['type']) ?? 'unknown', texto: o['text'] };
    const enlace = texto(o['href']);
    const idioma = texto(o['language']);
    const usuario = identificador(o['user_id']);
    if (enlace) f.enlace = enlace;
    if (idioma) f.idioma = idioma;
    if (usuario) f.usuario = usuario;
    if (typeof o['collapsed'] === 'boolean') f.plegado = o['collapsed'];
    if (f.tipo === 'custom_emoji') {
      const emoji = resolverArchivo(o['document_id'], contexto);
      if (emoji) f.emoji = emoji;
    }
    salida.push(f);
  }
  return salida;
}

export const textoPlano = (fragmentos: Fragmento[]): string => fragmentos.map((f) => f.texto).join('');
const textoSimple = (v: unknown, c: Contexto): string => textoPlano(leerTexto(v, c));

function persona(nombre: unknown, id: unknown): Persona | null {
  const p = { nombre: texto(nombre), id: identificador(id) };
  return p.nombre === null && p.id === null ? null : p;
}

function adjunto(clase: ClaseAdjunto, ref: RefArchivo, m: Crudo, datos: Partial<Adjunto>): Adjunto {
  return {
    clase,
    ...ref,
    nombre: ref.ruta ? nombreDe(ref.ruta) : null,
    tamano: null,
    tamanoAproximado: false,
    mime: null,
    duracion: null,
    ancho: numero(m['width']),
    alto: numero(m['height']),
    miniatura: null,
    emoji: null,
    interprete: null,
    titulo: null,
    spoiler: m['media_spoiler'] === true,
    autodestruccion: numero(m['self_destruct_period_seconds']),
    ...datos,
  };
}

function leerAdjuntos(m: Crudo, contexto: Contexto): Adjunto[] {
  const salida: Adjunto[] = [];
  const foto = resolverArchivo(m['photo'], contexto);
  if (foto) {
    salida.push(
      adjunto('foto', foto, m, {
        tamano: numero(m['photo_file_size']),
        miniatura: miniaturaVecina(m['photo'], contexto),
      }),
    );
  }
  const archivo = resolverArchivo(m['file'], contexto);
  if (archivo) {
    const datos: Partial<Adjunto> = {
      tamano: numero(m['file_size']),
      mime: texto(m['mime_type']),
      duracion: numero(m['duration_seconds']),
      miniatura: resolverArchivo(m['thumbnail'], contexto) ?? miniaturaVecina(m['file'], contexto),
      emoji: texto(m['sticker_emoji']),
      interprete: texto(m['performer']),
      titulo: texto(m['title']),
    };
    const nombre = texto(m['file_name']);
    if (nombre) datos.nombre = nombre;
    const tipo = texto(m['media_type']);
    salida.push(adjunto((tipo && CLASES[tipo]) || 'documento', archivo, m, datos));
  }
  const tarjeta = resolverArchivo(m['contact_vcard'], contexto);
  if (tarjeta) {
    salida.push(adjunto('contacto', tarjeta, m, { tamano: numero(m['contact_vcard_file_size']) }));
  }
  return salida;
}

/** Bloque enriquecido cuyo contenido va en una línea propia. */
const CON_TEXTO = ['title', 'author', 'text', 'formula', 'description'] as const;
const ANIDADOS = ['blocks', 'block', 'items', 'rows', 'cells', 'articles', 'caption', 'credit'] as const;
const ARCHIVOS_RICOS: [campo: string, clase: ClaseAdjunto][] = [
  ['photo', 'foto'],
  ['poster_photo', 'foto'],
  ['file', 'documento'],
];
const MAX_NIVELES = 64;

/** Texto de una entidad enriquecida, que puede anidar otras. */
function textoRico(v: unknown, nivel = 0): string {
  if (typeof v === 'string') return v;
  if (nivel > MAX_NIVELES) return '';
  if (Array.isArray(v)) return v.map((x) => textoRico(x, nivel + 1)).join('');
  const o = objeto(v);
  if (!o) return '';
  for (const campo of ['text', 'formula']) {
    if (o[campo] !== undefined) return textoRico(o[campo], nivel + 1);
  }
  return '';
}

/**
 * `rich_message` sustituye al texto normal. En esta fase se extraen su texto y sus archivos; la estructura
 * completa queda en `extra` para que el lector la pinte.
 */
function leerRico(v: unknown, contexto: Contexto): { texto: Fragmento[]; adjuntos: Adjunto[] } {
  const lineas: string[] = [];
  const adjuntos: Adjunto[] = [];
  const visitar = (valor: unknown, nivel: number): void => {
    if (nivel > MAX_NIVELES) return;
    if (Array.isArray(valor)) {
      for (const x of valor) visitar(x, nivel + 1);
      return;
    }
    const o = objeto(valor);
    if (!o) return;
    for (const [campo, clase] of ARCHIVOS_RICOS) {
      const motivo = texto(o[`${campo}_skip_reason`]);
      const ref: RefArchivo | null = motivo
        ? { ruta: null, estado: MOTIVOS_RICOS[motivo] ?? 'no_disponible' }
        : resolverArchivo(o[campo], contexto);
      if (!ref) continue;
      const tipo = campo === 'file' ? texto(o['media_type']) : null;
      adjuntos.push(
        adjunto((tipo && CLASES[tipo]) || clase, ref, o, {
          tamano: numero(o[`${campo}_file_size`]) ?? numero(o['file_size']),
          mime: texto(o['mime_type']),
          duracion: numero(o['duration_seconds']),
          spoiler: o['spoiler'] === true,
          emoji: texto(o['sticker_emoji']),
          ...(campo === 'file' && texto(o['file_name']) ? { nombre: texto(o['file_name']) } : {}),
        }),
      );
    }
    for (const campo of CON_TEXTO) {
      const linea = textoRico(o[campo]);
      if (linea) lineas.push(linea);
    }
    for (const campo of ANIDADOS) {
      const hijo = o[campo];
      const esTexto = (campo === 'caption' || campo === 'credit') && !objeto(hijo);
      if (!esTexto) visitar(hijo, nivel + 1);
      else if (textoRico(hijo)) lineas.push(textoRico(hijo));
    }
  };
  visitar(objeto(v)?.['blocks'], 0);
  return { texto: lineas.length ? [{ tipo: 'plain', texto: lineas.join('\n') }] : [], adjuntos };
}

const MOTIVOS_RICOS: Record<string, EstadoArchivo> = {
  unavailable: 'no_disponible',
  file_type: 'no_incluido',
  file_size: 'demasiado_grande',
  date_limits: 'no_incluido',
};

function leerReacciones(v: unknown): Reaccion[] {
  return objetos(v).map((r) => ({
    tipo: texto(r['type']) ?? 'unknown',
    cantidad: numero(r['count']) ?? 0,
    emoji: texto(r['emoji']),
    documento: texto(r['document_id']),
    recientes: objetos(r['recent']).map((p) => ({
      persona: { nombre: texto(p['from']), id: identificador(p['from_id']) },
      fecha: texto(p['date']),
    })),
  }));
}

function leerEncuesta(v: unknown, c: Contexto): Encuesta | null {
  const o = objeto(v);
  return (
    o && {
      pregunta: textoSimple(o['question'], c),
      cerrada: o['closed'] === true,
      votantes: numero(o['total_voters']) ?? 0,
      respuestas: objetos(o['answers']).map((r) => ({
        texto: textoSimple(r['text'], c),
        votos: numero(r['voters']) ?? 0,
        elegida: r['chosen'] === true,
      })),
    }
  );
}

function leerTareas(v: unknown, c: Contexto): ListaTareas | null {
  const o = objeto(v);
  return (
    o && {
      titulo: textoSimple(o['title'], c),
      tareas: objetos(o['answers']).map((t) => ({ id: numero(t['id']), texto: textoSimple(t['text'], c) })),
    }
  );
}

function leerContacto(v: unknown): Mensaje['contacto'] {
  const o = objeto(v);
  if (!o) return null;
  const nombre = [texto(o['first_name']), texto(o['last_name'])].filter(Boolean).join(' ');
  return { nombre, telefono: texto(o['phone_number']) };
}

function leerUbicacion(m: Crudo): Mensaje['ubicacion'] {
  const o = objeto(m['location_information']);
  const latitud = numero(o?.['latitude']);
  const longitud = numero(o?.['longitude']);
  if (latitud === null || longitud === null) return null;
  return { latitud, longitud, lugar: texto(m['place_name']), direccion: texto(m['address']) };
}

function leerBotones(v: unknown): Boton[][] {
  return lista(v).map((fila) =>
    objetos(fila).map((b) => ({
      tipo: texto(b['type']) ?? 'unknown',
      texto: texto(b['text']) ?? '',
      dato: texto(b['data']) ?? texto(b['dataBase64']),
    })),
  );
}

export function normalizarMensaje(m: Crudo, contexto: Contexto): Mensaje {
  const tipo = m['type'];
  const servicio = tipo === 'service';
  const { fecha, desfase } = fechas(m['date'], m['date_unixtime']);

  const sobrantes = Object.entries(m).filter(([campo]) => !TRATADOS.has(campo));
  if (!servicio && contexto.campoDesconocido) {
    for (const [campo] of sobrantes) if (!CONSERVADOS.has(campo)) contexto.campoDesconocido(campo);
  }
  // En los mensajes de servicio, `title` es el nombre nuevo del grupo y no el de una canción.
  if (servicio && m['title'] !== undefined) sobrantes.push(['title', m['title']]);
  if (servicio && m['duration_seconds'] !== undefined) sobrantes.push(['duration_seconds', m['duration_seconds']]);

  const rico = m['rich_message'] === undefined ? null : leerRico(m['rich_message'], contexto);
  const entidades = leerTexto(m['text_entities'], contexto);
  const respuesta = numero(m['reply_to_message_id']);
  const origen = persona(m['forwarded_from'], m['forwarded_from_id']);
  // `forwarded_from: null` es un reenvío de una cuenta eliminada.
  const reenviado = origen !== null || 'forwarded_from' in m;

  return {
    id: numero(m['id']) ?? 0,
    clase: servicio ? 'servicio' : tipo === 'unsupported' ? 'no_admitido' : 'mensaje',
    fecha,
    desfase,
    soloDia: false,
    remitente: servicio ? persona(m['actor'], m['actor_id']) : persona(m['from'], m['from_id']),
    firma: texto(m['author']),
    texto: rico?.texto ?? (entidades.length ? entidades : leerTexto(m['text'], contexto)),
    adjuntos: [...leerAdjuntos(m, contexto), ...(rico?.adjuntos ?? [])],
    editado: fechas(m['edited'], m['edited_unixtime']).fecha,
    respuestaA: respuesta === null ? null : { id: respuesta, chat: identificador(m['reply_to_peer_id']) },
    reenvio: reenviado
      ? { de: origen ?? { id: null, nombre: null }, guardadoDe: texto(m['saved_from']), fecha: null }
      : null,
    bot: texto(m['via_bot']),
    reacciones: leerReacciones(m['reactions']),
    encuesta: leerEncuesta(m['poll'], contexto),
    tareas: leerTareas(m['todo_list'], contexto),
    contacto: leerContacto(m['contact_information']),
    ubicacion: leerUbicacion(m),
    servicio: servicio ? { accion: texto(m['action']) ?? 'unknown', texto: null } : null,
    botones: leerBotones(m['inline_bot_buttons']),
    // fromEntries define propiedades propias: un campo «__proto__» no altera el prototipo.
    extra: sobrantes.length ? Object.fromEntries(sobrantes) : null,
  };
}
