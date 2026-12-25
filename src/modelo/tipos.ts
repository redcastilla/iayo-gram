/** Modelo común: los parsers de JSON y HTML producen estos mismos tipos. */

export const TIPOS_CHAT = [
  'saved_messages',
  'replies',
  'verification_codes',
  'personal_chat',
  'bot_chat',
  'private_group',
  'private_supergroup',
  'public_supergroup',
  'private_channel',
  'public_channel',
] as const;
/** El HTML solo dice «grupo» o «canal», y nada si se exportó un único chat. */
export type TipoChat = (typeof TIPOS_CHAT)[number] | 'grupo' | 'canal' | 'desconocido';

export interface ResumenChat {
  /** Identificador interno, único entre todo lo cargado. */
  clave: string;
  /** `null` si la exportación no trae nombre (Mensajes guardados o cuenta eliminada). */
  nombre: string | null;
  tipo: TipoChat;
  id: string | null;
  abandonado: boolean;
  /** `null` si no se sabe hasta abrirlo: un chat suelto en HTML. */
  mensajes: number | null;
}

export interface Persona {
  id: string | null;
  nombre: string | null;
}

export type ClaseAdjunto =
  | 'foto'
  | 'video'
  | 'videomensaje'
  | 'voz'
  | 'audio'
  | 'gif'
  | 'pegatina'
  | 'documento'
  | 'contacto';

export type EstadoArchivo =
  | 'disponible'
  /** La exportación lo cita, pero no está entre los archivos cargados. */
  | 'no_encontrado'
  /** Tipo de archivo no marcado al exportar. */
  | 'no_incluido'
  | 'demasiado_grande'
  | 'no_disponible'
  /** La ruta intenta salir de la carpeta o apunta a otro sitio. */
  | 'ruta_rechazada';

export interface RefArchivo {
  /** Ruta dentro de los archivos cargados; solo si está disponible o no encontrado. */
  ruta: string | null;
  estado: EstadoArchivo;
}

export interface Adjunto extends RefArchivo {
  clase: ClaseAdjunto;
  nombre: string | null;
  tamano: number | null;
  /** En HTML, el tamaño de los archivos que faltan viene redondeado. */
  tamanoAproximado: boolean;
  mime: string | null;
  duracion: number | null;
  ancho: number | null;
  alto: number | null;
  miniatura: RefArchivo | null;
  emoji: string | null;
  interprete: string | null;
  titulo: string | null;
  spoiler: boolean;
  autodestruccion: number | null;
}

export interface Fragmento {
  /** Tipo de entidad de Telegram (`plain`, `bold`, `text_link`...). */
  tipo: string;
  texto: string;
  /** Sin validar: la interfaz solo enlaza `http`, `https` y `mailto`. */
  enlace?: string;
  idioma?: string;
  usuario?: string;
  plegado?: boolean;
  emoji?: RefArchivo;
}

export interface Reaccion {
  tipo: string;
  cantidad: number;
  emoji: string | null;
  documento: string | null;
  recientes: { persona: Persona; fecha: string | null }[];
}

export interface Encuesta {
  pregunta: string;
  cerrada: boolean;
  votantes: number;
  respuestas: { texto: string; votos: number; elegida: boolean }[];
}

export interface ListaTareas {
  titulo: string;
  tareas: { id: number | null; texto: string }[];
}

export interface Boton {
  tipo: string;
  texto: string;
  dato: string | null;
}

export interface Mensaje {
  id: number;
  clase: 'mensaje' | 'servicio' | 'no_admitido';
  /** Segundos Unix. */
  fecha: number | null;
  /** Minutos respecto a UTC; `null` si la exportación no permite saberlo. */
  desfase: number | null;
  /** Los mensajes de servicio en HTML no traen la hora: `fecha` solo indica el día. */
  soloDia: boolean;
  remitente: Persona | null;
  firma: string | null;
  texto: Fragmento[];
  adjuntos: Adjunto[];
  editado: number | null;
  /** `id` es `null` si responde a un mensaje de otro chat que el HTML no identifica. */
  respuestaA: { id: number | null; chat: string | null } | null;
  /** La fecha original solo viene en el HTML. */
  reenvio: { de: Persona; guardadoDe: string | null; fecha: number | null } | null;
  bot: string | null;
  reacciones: Reaccion[];
  encuesta: Encuesta | null;
  tareas: ListaTareas | null;
  contacto: { nombre: string; telefono: string | null } | null;
  ubicacion: { latitud: number; longitud: number; lugar: string | null; direccion: string | null } | null;
  /** El HTML no trae la acción, sino la frase ya escrita en inglés. */
  servicio: { accion: string; texto: string | null } | null;
  botones: Boton[][];
  /** Datos sin tratamiento propio: sorteos, facturas, juegos, bloques enriquecidos y campos nuevos. */
  extra: Record<string, unknown> | null;
}

export type CodigoAviso =
  | 'tambien_html'
  | 'formato_html'
  | 'faltan_paginas'
  | 'json_incompleto'
  | 'zip_rutas_rechazadas'
  | 'mensajes_danados'
  | 'mensajes_no_admitidos'
  | 'campos_desconocidos'
  | 'rutas_rechazadas'
  | 'sin_zona_horaria';

export interface Aviso {
  codigo: CodigoAviso;
  cantidad: number;
  /** Solo nombres de campos, nunca contenido de mensajes. */
  detalle?: string[];
}

export interface FichaChat {
  clave: string;
  mensajes: number;
  servicio: number;
  participantes: (Persona & { mensajes: number })[];
  /** Fechas en la hora local de la exportación, como segundos «UTC». */
  primera: number | null;
  ultima: number | null;
  adjuntos: { clase: ClaseAdjunto; total: number; disponibles: number }[];
  estados: Partial<Record<EstadoArchivo, number>>;
  avisos: Aviso[];
}

interface EnChat {
  /** Posición en el chat del primer mensaje en que aparece. */
  posicion: number;
  /** Segundos Unix del primer mensaje en que aparece. */
  fecha: number | null;
  desfase: number | null;
}

/** Un archivo disponible de la galería. Si varios mensajes citan la misma ruta, solo hay uno. */
export interface Elemento extends EnChat {
  /** También lo identifica. */
  ruta: string;
  clase: ClaseAdjunto;
  nombre: string;
  tamano: number;
  /** Mensajes en los que aparece. */
  mensajes: number;
  duracion: number | null;
  miniatura: string | null;
  spoiler: boolean;
}

export interface Faltante extends EnChat {
  clase: ClaseAdjunto;
  nombre: string | null;
  estado: Exclude<EstadoArchivo, 'disponible'>;
  tamano: number | null;
  tamanoAproximado: boolean;
  duracion: number | null;
}

export interface EnlaceChat extends EnChat {
  /** Ya validado: `http`, `https` o `mailto`. */
  url: string;
  mensajes: number;
}

export interface Galeria {
  elementos: Elemento[];
  faltan: Faltante[];
  enlaces: EnlaceChat[];
}

/** Un mensaje y su posición en el chat. */
export interface Situado {
  posicion: number;
  mensaje: Mensaje;
}

/** Lo encontrado en un chat al buscar en todos. */
export interface HallazgosChat {
  clave: string;
  total: number;
  /** Solo los primeros. */
  primeros: Situado[];
}

export interface ResultadoAbrir {
  chats: ResumenChat[];
  archivos: number;
  avisos: Aviso[];
}
