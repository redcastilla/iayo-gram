import type {
  Adjunto,
  Boton,
  ClaseAdjunto,
  Encuesta,
  EstadoArchivo,
  Fragmento,
  Mensaje,
  Persona,
  Reaccion,
  RefArchivo,
} from '../../modelo/tipos.ts';
import { hijo, hijos, recortado, sinFormato, textoDe } from './dom.ts';

/**
 * Página de un chat (`messages.html`, `messages2.html`...). Las rutas salen tal como están escritas: el
 * Worker las resuelve contra los archivos cargados.
 */
export interface PaginaHtml {
  titulo: string | null;
  mensajes: Mensaje[];
  danados: number;
  /** Enlace a la página siguiente, si la hay. */
  siguiente: string | null;
}

/** Lo que un mensaje seguido (`joined`) hereda del anterior, y el día del último separador. */
interface Estado {
  remitente: Persona | null;
  bot: string | null;
  reenvio: Persona | null;
  dia: number | null;
  desfase: number | null;
  ultima: number | null;
}

const DIA = 86400;
const MESES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** «24 December 2026» como segundos «UTC». */
function leerDia(texto: string): number | null {
  const p = /^(\d{1,2}) ([A-Z][a-z]+) (\d{4})$/.exec(texto);
  const mes = p ? MESES.indexOf(p[2]!) : -1;
  return p && mes >= 0 ? Date.UTC(Number(p[3]), mes, Number(p[1])) / 1000 : null;
}

/** «24.12.2026 11:00:58 UTC+01:00». Las exportaciones antiguas no traen la zona. */
export function leerFecha(texto: string | null | undefined): { fecha: number | null; desfase: number | null } {
  const p = /^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d):(\d\d)(?: UTC(?:([+-])(\d\d):?(\d\d))?)?$/.exec(texto?.trim() ?? '');
  if (!p) return { fecha: null, desfase: null };
  const local = Date.UTC(+p[3]!, +p[2]! - 1, +p[1]!, +p[4]!, +p[5]!, +p[6]!) / 1000;
  // Una fecha cero significa «sin fecha».
  if (local <= 2 * DIA) return { fecha: null, desfase: null };
  if (!texto!.includes('UTC')) return { fecha: local, desfase: null };
  const desfase = p[7] ? (p[7] === '-' ? -1 : 1) * (+p[8]! * 60 + +p[9]!) : 0;
  return { fecha: local - desfase * 60, desfase };
}

/** «00:20» o «1:02:03», al principio del estado. */
function leerDuracion(texto: string): number | null {
  const p = /^(?:(\d+):)?(\d{1,2}):(\d\d)(?:,|$)/.exec(texto);
  return p ? Number(p[1] ?? 0) * 3600 + Number(p[2]) * 60 + Number(p[3]) : null;
}

const UNIDADES: Record<string, number> = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };
/** Solo es exacto el tamaño de los archivos cargados: aquí viene redondeado. */
function leerTamano(texto: string): number | null {
  const p = /(\d+(?:\.\d+)?) ?(B|KB|MB|GB)$/.exec(texto);
  return p ? Math.round(Number(p[1]) * UNIDADES[p[2]!]!) : null;
}

const conEsquema = (enlace: string) => /^[a-z][a-z0-9+.-]*:/i.test(enlace);
const pendiente = (ruta: string | null | undefined): RefArchivo | null =>
  ruta ? { ruta, estado: 'no_encontrado' } : null;

const ETIQUETAS: Record<string, string> = {
  STRONG: 'bold',
  EM: 'italic',
  CODE: 'code',
  PRE: 'pre',
  U: 'underline',
  S: 'strikethrough',
  BLOCKQUOTE: 'blockquote',
};
/** El exportador marca estas entidades con la función que las abre. Se lee su nombre; nunca se ejecuta. */
const FUNCIONES: [funcion: string, tipo: string, emoji?: EstadoArchivo][] = [
  ['ShowHashtag', 'hashtag'],
  ['ShowCashtag', 'cashtag'],
  ['ShowBotCommand', 'bot_command'],
  ['ShowMentionName', 'mention_name'],
  ['ShowNotLoadedEmoji', 'custom_emoji', 'no_incluido'],
  ['ShowNotAvailableEmoji', 'custom_emoji', 'no_disponible'],
];

const comparable = (enlace: string) => enlace.replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();

function leerEnlace(a: Element, texto: string): Fragmento {
  const funcion = a.getAttribute('onclick') ?? '';
  for (const [nombre, tipo, estado] of FUNCIONES) {
    if (funcion.includes(`${nombre}(`)) return estado ? { tipo, texto, emoji: { ruta: null, estado } } : { tipo, texto };
  }
  const enlace = a.getAttribute('href') ?? '';
  if (!enlace) return { tipo: 'plain', texto };
  if (!conEsquema(enlace)) return { tipo: 'custom_emoji', texto, emoji: { ruta: enlace, estado: 'no_encontrado' } };
  if (enlace === `mailto:${texto}`) return { tipo: 'email', texto };
  if (enlace === `tel:${texto}`) return { tipo: 'phone', texto };
  if (texto.startsWith('@') && enlace.endsWith(`/${texto.slice(1)}`)) return { tipo: 'mention', texto };
  return comparable(enlace) === comparable(texto) ? { tipo: 'link', texto } : { tipo: 'text_link', texto, enlace };
}

function leerTexto(bloque: Element | null): Fragmento[] {
  const salida: Fragmento[] = [];
  for (const nodo of bloque?.childNodes ?? []) {
    const texto = textoDe(nodo);
    if (!texto) continue;
    let f: Fragmento = { tipo: 'plain', texto };
    if (nodo.nodeType === 1 && nodo.nodeName !== 'BR') {
      const e = nodo as Element;
      if (nodo.nodeName === 'A') f = leerEnlace(e, texto);
      else if (e.classList.contains('spoiler')) f.tipo = 'spoiler';
      else f.tipo = ETIQUETAS[nodo.nodeName] ?? 'plain';
    }
    const anterior = salida.at(-1);
    if (f.tipo === 'plain' && anterior?.tipo === 'plain') anterior.texto += texto;
    else salida.push(f);
  }
  return salida;
}

const EN_LINEA = new Set(['A', 'B', 'BUTTON', 'CODE', 'DEL', 'EM', 'I', 'INS', 'MARK', 'S', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'U']);

/** Mensaje enriquecido: en esta fase, su texto por líneas. Los archivos se leen aparte. */
function textoRico(bloque: Element): string {
  let salida = '';
  const visitar = (nodo: Node): void => {
    if (nodo.nodeType === 3) salida += sinFormato(nodo.nodeValue ?? '');
    else if (nodo.nodeName === 'BR') salida += '\n';
    else if (nodo.nodeType === 1 && !(nodo as Element).classList.contains('media_wrap')) {
      const propia = !EN_LINEA.has(nodo.nodeName);
      if (propia) salida += '\n';
      nodo.childNodes.forEach(visitar);
      if (propia) salida += '\n';
    }
  };
  bloque.childNodes.forEach(visitar);
  return salida.replace(/ *\n\s*/g, '\n').trim();
}

const nombreDePersona = (texto: string): Persona => ({ id: null, nombre: texto === 'Deleted Account' || !texto ? null : texto });

/** «Nombre via @bot», y en los reenvíos también la fecha original. */
function leerNombre(e: Element): { persona: Persona; bot: string | null; fecha: number | null } {
  let texto = '';
  for (const nodo of e.childNodes) if (nodo.nodeType === 3) texto += sinFormato(nodo.nodeValue ?? '');
  texto = texto.trim();
  const via = /^(.*?) via (@\w+)$/s.exec(texto);
  return {
    persona: nombreDePersona((via ? via[1]! : texto).trim()),
    bot: via ? via[2]! : null,
    fecha: leerFecha(hijo(e, 'date')?.getAttribute('title')).fecha,
  };
}

function adjunto(clase: ClaseAdjunto, ref: RefArchivo, datos: Partial<Adjunto> = {}): Adjunto {
  return {
    clase,
    ...ref,
    nombre: null,
    tamano: null,
    tamanoAproximado: false,
    mime: null,
    duracion: null,
    ancho: null,
    alto: null,
    miniatura: null,
    emoji: null,
    interprete: null,
    titulo: null,
    spoiler: false,
    autodestruccion: null,
    ...datos,
  };
}

const CON_MINIATURA: [envoltorio: string, clase: ClaseAdjunto][] = [
  ['photo_wrap', 'foto'],
  ['sticker_wrap', 'pegatina'],
  ['animated_wrap', 'gif'],
  ['video_file_wrap', 'video'],
];

/** Pegatinas, GIF y videomensajes comparten clase con fotos y vídeos: los distingue el título. */
const GENERICOS: Record<string, (titulo: string) => ClaseAdjunto> = {
  media_photo: (t) => (t === 'Sticker' ? 'pegatina' : 'foto'),
  media_video: (t) => (t === 'Video message' ? 'videomensaje' : t === 'Animation' ? 'gif' : 'video'),
  media_voice_message: () => 'voz',
  media_audio_file: () => 'audio',
  media_file: () => 'documento',
};

function motivo(descripcion: string): EstadoArchivo {
  if (descripcion.startsWith('Exceeds maximum size')) return 'demasiado_grande';
  if (descripcion.startsWith('Not included')) return 'no_incluido';
  return 'no_disponible';
}

function leerArchivoGenerico(clase: ClaseAdjunto, caja: Element, titulo: string, descripcion: string, estado: string): Adjunto {
  const ref = pendiente(caja.getAttribute('href')) ?? { ruta: null, estado: motivo(descripcion) };
  const datos: Partial<Adjunto> = { miniatura: pendiente(hijo(caja, 'thumb')?.getAttribute('src')) };
  const tamano = leerTamano(estado);
  if (tamano !== null) {
    datos.tamano = tamano;
    datos.tamanoAproximado = true;
  }
  if (clase === 'documento') datos.nombre = titulo === 'File' ? null : titulo;
  else if (clase === 'pegatina') datos.emoji = (tamano === null ? estado : estado.replace(/(?:^|, )[^,]*$/, '')) || null;
  else datos.duracion = leerDuracion(estado);
  if (clase === 'audio' && titulo !== 'Audio file') {
    const partes = titulo.split(' – ');
    const esNombre = /\.\w{2,4}$/.test(titulo) || partes.length < 2;
    if (esNombre) datos.nombre = titulo;
    else {
      datos.interprete = partes[0]!;
      datos.titulo = partes.slice(1).join(' – ');
    }
  }
  return adjunto(clase, ref, datos);
}

function leerEncuesta(caja: Element): Encuesta {
  return {
    pregunta: recortado(hijo(caja, 'question')),
    cerrada: recortado(hijo(caja, 'details')) === 'Final results',
    votantes: Number(/^\d+/.exec(recortado(hijo(caja, 'total')))?.[0] ?? 0),
    respuestas: hijos(caja, 'answer').map((r) => {
      const detalle = hijo(r, 'details');
      const votos = recortado(detalle);
      return {
        texto: textoDeRespuesta(r, detalle),
        votos: Number(/^\d+/.exec(votos)?.[0] ?? 0),
        elegida: votos.endsWith('chosen vote'),
      };
    }),
  };
}

function textoDeRespuesta(r: Element, detalle: Element | null): string {
  let texto = '';
  for (const nodo of r.childNodes) if (nodo !== detalle) texto += textoDe(nodo);
  return texto.trim().replace(/^- /, '').trim();
}

/** Añade al mensaje su adjunto o su contenido especial. */
function leerMedio(envoltorio: Element, m: Mensaje): void {
  const caja = envoltorio.firstElementChild;
  if (!caja) return;
  const es = (clase: string) => caja.classList.contains(clase);

  for (const [nombre, clase] of CON_MINIATURA) {
    if (!es(nombre)) continue;
    m.adjuntos.push(
      adjunto(clase, pendiente(caja.getAttribute('href')) ?? { ruta: null, estado: 'no_disponible' }, {
        miniatura: pendiente(caja.querySelector('img')?.getAttribute('src')),
        duracion: leerDuracion(recortado(hijo(caja, 'video_duration'))),
      }),
    );
    return;
  }
  if (es('media_poll')) {
    if (recortado(hijo(caja, 'details')) === 'To-do List') {
      m.tareas = {
        titulo: recortado(hijo(caja, 'question')),
        tareas: hijos(caja, 'answer').map((r) => ({ id: null, texto: textoDeRespuesta(r, null) })),
      };
    } else m.encuesta = leerEncuesta(caja);
    return;
  }

  const cuerpo = hijo(caja, 'body');
  const titulo = recortado(hijo(cuerpo, 'title'));
  const descripcion = recortado(hijo(cuerpo, 'description'));
  const estado = recortado(hijo(cuerpo, 'status'));
  const enlace = caja.getAttribute('href') ?? '';
  for (const [clase, deTitulo] of Object.entries(GENERICOS)) {
    if (es(clase)) {
      m.adjuntos.push(leerArchivoGenerico(deTitulo(titulo), caja, titulo, descripcion, estado));
      return;
    }
  }
  if (es('media_contact')) {
    m.contacto = { nombre: titulo, telefono: estado.replace(/ - vCard$/, '') || null };
    const tarjeta = pendiente(enlace);
    if (tarjeta) m.adjuntos.push(adjunto('contacto', tarjeta));
  } else if (es('media_location') || es('media_live_location') || es('media_venue')) {
    const p = /[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(enlace);
    const lugar = es('media_venue');
    if (p) {
      m.ubicacion = {
        latitud: Number(p[1]),
        longitud: Number(p[2]),
        lugar: (lugar && titulo) || null,
        direccion: (lugar && descripcion) || null,
      };
    }
  } else if (es('media_call')) {
    // En JSON una llamada es un mensaje de servicio.
    m.clase = 'servicio';
    m.servicio = { accion: 'phone_call', texto: estado };
    const segundos = /\((\d+) seconds\)$/.exec(estado);
    if (segundos) m.extra = { duration_seconds: Number(segundos[1]) };
  } else if (es('media_game')) {
    m.extra = { game_title: titulo, game_description: descripcion, game_link: enlace };
  } else if (es('media_invoice')) {
    m.extra = { invoice_information: { title: titulo, description: descripcion, amount: estado } };
  } else {
    m.extra = { [es('media_giveaway') ? 'giveaway' : 'media']: textoRico(caja) };
  }
}

function leerRespuesta(e: Element | null): Mensaje['respuestaA'] {
  if (!e) return null;
  const id = /#go_to_message(-?\d+)$/.exec(e.querySelector('a')?.getAttribute('href') ?? '');
  // Sin enlace, responde a un mensaje de otro chat que el HTML no identifica.
  return { id: id ? Number(id[1]) : null, chat: null };
}

function leerReacciones(bloque: Element | null): Reaccion[] {
  return hijos(bloque, 'reaction').map((r) => {
    const emoji = hijo(r, 'emoji');
    const propio = emoji?.querySelector('a');
    const recientes = Array.from(hijo(r, 'userpics')?.querySelectorAll('.initials') ?? []).map((i) => ({
      persona: nombreDePersona((i.getAttribute('title') ?? '').trim()),
      fecha: null,
    }));
    const pagada = r.classList.contains('paid');
    return {
      tipo: pagada ? 'paid' : propio ? 'custom_emoji' : 'emoji',
      // Si se ve a todas las personas, el HTML no repite el número.
      cantidad: Number(recortado(hijo(r, 'count')) || recientes.length),
      emoji: pagada || propio ? null : recortado(emoji) || null,
      documento: propio?.getAttribute('href') || null,
      recientes,
    };
  });
}

function leerBotones(tabla: Element | null): Boton[][] {
  return Array.from(tabla?.querySelectorAll('.bot_button_row') ?? []).map((fila) =>
    hijos(fila, 'bot_button').map((b) => {
      const a = b.querySelector('a');
      const enlace = a?.getAttribute('href');
      const datos = a?.getAttribute('onclick') ?? '';
      const dato = /\('Data: (.*?) \| (?:Forward text|Type): /s.exec(datos)?.[1];
      return {
        tipo: enlace ? 'url' : (/Type: (\w+)'\);$/.exec(datos)?.[1] ?? (datos ? 'unknown' : 'url')),
        texto: recortado(b),
        dato: enlace || dato?.replace(/\\(.)/gs, '$1') || null,
      };
    }),
  );
}

const vacio = (id: number, clase: Mensaje['clase']): Mensaje => ({
  id,
  clase,
  fecha: null,
  desfase: null,
  soloDia: false,
  remitente: null,
  firma: null,
  texto: [],
  adjuntos: [],
  editado: null,
  respuestaA: null,
  reenvio: null,
  bot: null,
  reacciones: [],
  encuesta: null,
  tareas: null,
  contacto: null,
  ubicacion: null,
  servicio: null,
  botones: [],
  extra: null,
});

/**
 * Los separadores de fecha se numeran -1, -2... Los mensajes de un grupo anterior a su conversión en
 * supergrupo también son negativos, pero rondan los mil millones.
 */
const esSeparador = (id: number) => id < 0 && id > -500_000_000;

function leerServicio(e: Element, id: number, estado: Estado): Mensaje | null {
  const texto = recortado(hijo(e, 'body'));
  if (esSeparador(id)) {
    estado.dia = leerDia(texto) ?? estado.dia;
    return null;
  }
  const noAdmitido = texto.startsWith('This message is not supported by this version of Telegram Desktop');
  const m = vacio(id, noAdmitido ? 'no_admitido' : 'servicio');
  if (!noAdmitido) m.servicio = { accion: 'unknown', texto };
  if (estado.dia !== null) {
    // Sin hora propia: el principio del día, o la del mensaje anterior para no romper el orden.
    const inicio = estado.dia - (estado.desfase ?? 0) * 60;
    const { ultima } = estado;
    m.fecha = ultima !== null && ultima > inicio && ultima < inicio + DIA ? ultima : inicio;
    m.desfase = estado.desfase;
    m.soloDia = true;
  }
  const foto = hijo(e, 'userpic_wrap');
  if (foto) {
    const ref = pendiente(foto.querySelector('a.userpic_link')?.getAttribute('href'));
    m.adjuntos.push(
      adjunto('foto', ref ?? { ruta: null, estado: 'no_disponible' }, {
        miniatura: pendiente(foto.querySelector('img')?.getAttribute('src')),
      }),
    );
  }
  return m;
}

function leerMensaje(e: Element, id: number, estado: Estado): Mensaje {
  const m = vacio(id, 'mensaje');
  const cuerpo = hijo(e, 'body');
  const { fecha, desfase } = leerFecha(hijo(cuerpo, 'date')?.getAttribute('title'));
  m.fecha = fecha;
  m.desfase = desfase;
  estado.ultima = fecha ?? estado.ultima;
  estado.desfase = desfase ?? estado.desfase;

  const reenviado = hijo(cuerpo, 'forwarded', 'body');
  const contenido = reenviado ?? cuerpo;
  const autor = hijo(cuerpo, 'from_name');
  if (autor) {
    const { persona, bot } = leerNombre(autor);
    estado.remitente = persona;
    estado.bot = bot;
  }
  if (reenviado) {
    const origen = hijo(reenviado, 'from_name');
    let original: number | null = null;
    if (origen) {
      const { persona, bot, fecha: cuando } = leerNombre(origen);
      estado.reenvio = persona;
      estado.bot = bot;
      original = cuando;
    }
    m.reenvio = { de: estado.reenvio ?? { id: null, nombre: null }, guardadoDe: null, fecha: original };
  }
  m.remitente = estado.remitente;
  m.bot = estado.bot;
  m.respuestaA = leerRespuesta(hijo(contenido, 'reply_to'));
  m.firma = recortado(hijo(contenido, 'signature')) || null;
  for (const medio of hijos(contenido, 'media_wrap')) leerMedio(medio, m);

  const texto = hijo(contenido, 'text');
  if (texto?.classList.contains('rich_message')) {
    const plano = textoRico(texto);
    if (plano) m.texto = [{ tipo: 'plain', texto: plano }];
    for (const medio of texto.querySelectorAll('.media_wrap')) leerMedio(medio, m);
  } else m.texto = leerTexto(texto);

  m.botones = leerBotones(hijo(contenido, 'bot_buttons_table'));
  m.reacciones = leerReacciones(hijo(cuerpo, 'reactions'));
  return m;
}

export function leerPagina(doc: Document): PaginaHtml | null {
  const historia = doc.querySelector('.chat_page .history');
  if (!historia) return null;
  const mensajes: Mensaje[] = [];
  let danados = 0;
  let siguiente: string | null = null;
  const estado: Estado = {
    remitente: null,
    bot: null,
    reenvio: null,
    dia: null,
    // Un mensaje de servicio puede ir antes que el primero con hora.
    desfase: leerFecha(historia.querySelector('.message.default > .body > .date')?.getAttribute('title')).desfase,
    ultima: null,
  };
  for (const e of historia.children) {
    if (e.classList.contains('pagination')) {
      if (mensajes.length) siguiente = e.getAttribute('href');
      continue;
    }
    if (!e.classList.contains('message')) continue;
    const id = /^message(-?\d+)$/.exec(e.id);
    if (!id) {
      danados++;
      continue;
    }
    const m = e.classList.contains('service')
      ? leerServicio(e, Number(id[1]), estado)
      : leerMensaje(e, Number(id[1]), estado);
    if (m) mensajes.push(m);
  }
  const titulo = recortado(doc.querySelector('.page_header .text'));
  return { titulo: titulo === 'Deleted Account' || !titulo ? null : titulo, mensajes, danados, siguiente };
}
