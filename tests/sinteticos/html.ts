/**
 * Escribe en HTML los mismos mensajes sintéticos que `generador.ts` escribe en JSON, con la estructura, la
 * sangría y los textos en inglés de Telegram Desktop (`export_output_html.cpp`).
 */
import type { Crudo } from './generador.ts';

const POR_PAGINA = 1000;
const MESES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const s = (v: unknown): string =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replaceAll('\n', '<br>');
const div = (clase: string, dentro: string, mas = ''): string => `\n   <div class="${clase}"${mas}>\n${dentro}\n   </div>\n`;
const dos = (n: number) => String(n).padStart(2, '0');

/** «2026-09-01T10:01:00» y su instante, como los escribe el HTML. */
function fecha(m: Crudo): { titulo: string; hora: string; dia: string } {
  const local = new Date(`${String(m['date'])}Z`);
  const minutos = Math.round((local.getTime() / 1000 - Number(m['date_unixtime'])) / 60);
  const zona = `UTC${minutos < 0 ? '-' : '+'}${dos(Math.floor(Math.abs(minutos) / 60))}:${dos(Math.abs(minutos) % 60)}`;
  const hora = `${dos(local.getUTCHours())}:${dos(local.getUTCMinutes())}`;
  return {
    titulo: `${dos(local.getUTCDate())}.${dos(local.getUTCMonth() + 1)}.${local.getUTCFullYear()} ${hora}:${dos(local.getUTCSeconds())} ${zona}`,
    hora,
    dia: `${local.getUTCDate()} ${MESES[local.getUTCMonth()]} ${local.getUTCFullYear()}`,
  };
}

function entidad(e: Crudo, raiz: string): string {
  const texto = s(e['text']);
  const funcion = (nombre: string) => `<a href="" onclick="return ${nombre}(&quot;${texto.slice(1)}&quot;)">${texto}</a>`;
  switch (e['type']) {
    case 'bold': return `<strong>${texto}</strong>`;
    case 'italic': return `<em>${texto}</em>`;
    case 'code': return `<code>${texto}</code>`;
    case 'pre': return `<pre>${texto}</pre>`;
    case 'underline': return `<u>${texto}</u>`;
    case 'strikethrough': return `<s>${texto}</s>`;
    case 'blockquote': return `<blockquote>${texto}</blockquote>`;
    case 'spoiler': return `<span class="spoiler hidden" onclick="ShowSpoiler(this)"><span aria-hidden="true">${texto}</span></span>`;
    case 'link': return `<a href="${texto}">${texto}</a>`;
    case 'text_link': return `<a href="${s(e['href'])}">${texto}</a>`;
    case 'email': return `<a href="mailto:${texto}">${texto}</a>`;
    case 'phone': return `<a href="tel:${texto}">${texto}</a>`;
    case 'mention': return `<a href="https://t.me/${texto.slice(1)}">${texto}</a>`;
    case 'mention_name': return `<a href="" onclick="return ShowMentionName()">${texto}</a>`;
    case 'hashtag': return funcion('ShowHashtag');
    case 'cashtag': return funcion('ShowCashtag');
    case 'bot_command': return funcion('ShowBotCommand');
    case 'custom_emoji': {
      const ruta = String(e['document_id']);
      return ruta.startsWith('(')
        ? `<a href="" onclick="return ShowNotLoadedEmoji();">${texto}</a>`
        : `<a href = "${s(raiz + ruta)}">${texto}</a>`;
    }
    default: return texto;
  }
}
const texto = (v: unknown, raiz: string): string =>
  typeof v === 'string' ? s(v) : ((v as Crudo[] | undefined) ?? []).map((e) => entidad(e, raiz)).join('');

const duracion = (n: unknown): string => {
  const t = Number(n ?? 0);
  const h = Math.floor(t / 3600);
  return `${h ? `${h}:` : ''}${dos(Math.floor((t % 3600) / 60))}:${dos(t % 60)}`;
};
const tamano = (n: unknown): string => {
  const b = Number(n ?? 0);
  return b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`;
};

function motivo(ruta: string): string {
  if (ruta.includes('exceeds')) return 'Exceeds maximum size, change data exporting settings to download.';
  if (ruta.includes('not included')) return 'Not included, change data exporting settings to download.';
  return 'Unavailable, please try again later.';
}

function generico(clases: string, titulo: unknown, estado: string, enlace = '', descripcion = '', miniatura = ''): string {
  const cuerpo =
    (titulo ? div('title bold', s(titulo)) : '') +
    (descripcion ? div('description', s(descripcion)) : '') +
    (estado ? div('status details', s(estado)) : '');
  const dentro =
    (miniatura ? `<img class="thumb pull_left" src="${s(miniatura)}"/>` : div('fill pull_left', '')) + div('body', cuerpo);
  return div(
    'media_wrap clearfix',
    enlace
      ? `\n    <a class="media clearfix pull_left block_link ${clases}" href="${s(enlace)}">\n${dentro}\n    </a>\n`
      : div(`media clearfix pull_left ${clases}`, dentro),
  );
}

const envuelto = (clase: string, enlace: string, img: string, miniatura: string, antes = ''): string =>
  div(
    'media_wrap clearfix',
    `\n    <a class="${clase} clearfix pull_left" href="${s(enlace)}">\n${antes}<img class="${img}" style="width: 1px" src="${s(miniatura)}"/>\n    </a>\n`,
  );

const votos = (n: number): string => (n > 1 ? `${n} votes` : n > 0 ? '1 vote' : 'No votes');

function medio(m: Crudo, raiz: string): string {
  const foto = m['photo'] as string | undefined;
  if (foto) {
    return foto.startsWith('(')
      ? generico('media_photo', 'Photo', `800x600, ${tamano(m['photo_file_size'])}`, '', motivo(foto))
      : envuelto('photo_wrap', raiz + foto, 'photo', raiz + foto.replace(/(\.\w+)$/, '_thumb$1'));
  }
  const archivo = m['file'] as string | undefined;
  if (archivo) {
    const falta = archivo.startsWith('(');
    const enlace = falta ? '' : raiz + archivo;
    const porque = falta ? motivo(archivo) : '';
    const mini = m['thumbnail'] ? raiz + String(m['thumbnail']) : '';
    const peso = tamano(m['file_size']);
    const tiempo = duracion(m['duration_seconds']) + (falta ? `, ${peso}` : '');
    switch (m['media_type']) {
      case 'sticker':
        return mini && !falta && !archivo.endsWith('.tgs')
          ? envuelto('sticker_wrap', enlace, 'sticker', mini)
          : generico('media_photo', 'Sticker', String(m['sticker_emoji'] ?? '') + (falta ? `, ${peso}` : ''), enlace, porque);
      case 'animation':
        return mini && !falta
          ? envuelto('animated_wrap', enlace, 'animated', mini, div('video_play_bg', div('gif_play', 'GIF')))
          : generico('media_video', 'Animation', peso, enlace, porque);
      case 'video_file':
        return mini && !falta
          ? envuelto('video_file_wrap', enlace, 'video_file', mini, div('video_play_bg', div('video_play', '')) + div('video_duration', tiempo))
          : generico('media_video', 'Video file', tiempo, enlace, porque);
      case 'video_message': return generico('media_video', 'Video message', tiempo, enlace, porque, mini);
      case 'voice_message': return generico('media_voice_message', 'Voice message', tiempo, enlace, porque);
      case 'audio_file':
        return generico(
          'media_audio_file',
          m['performer'] && m['title'] ? `${m['performer']} – ${m['title']}` : (m['file_name'] ?? 'Audio file'),
          tiempo, enlace, porque,
        );
      default: return generico('media_file', m['file_name'] ?? 'File', peso, enlace, porque);
    }
  }
  const contacto = m['contact_information'] as Crudo | undefined;
  if (contacto) {
    const tarjeta = m['contact_vcard'] as string | undefined;
    return generico('media_contact', `${contacto['first_name']} ${contacto['last_name']}`, `${contacto['phone_number']}${tarjeta ? ' - vCard' : ''}`, tarjeta ? raiz + tarjeta : '');
  }
  const lugar = m['location_information'] as Crudo | undefined;
  if (lugar) {
    const punto = `${lugar['latitude']},${lugar['longitude']}`;
    const mapa = `https://maps.google.com/maps?q=${punto}&ll=${punto}&z=16`;
    return m['place_name']
      ? generico('media_venue', m['place_name'], '', mapa, String(m['address']))
      : generico('media_location', 'Location', punto.replace(',', ', '), mapa);
  }
  const encuesta = m['poll'] as Crudo | undefined;
  if (encuesta) {
    const respuestas = (encuesta['answers'] as Crudo[]).map((r) =>
      div('answer', `- ${texto(r['text'], raiz)}${r['voters'] ? ` <span class="details">${votos(Number(r['voters']))}${r['chosen'] ? ', chosen vote' : ''}</span>` : ''}`),
    );
    return div('media_wrap clearfix', div('media_poll',
      div('question bold', texto(encuesta['question'], raiz)) +
      div('details', encuesta['closed'] ? 'Final results' : 'Anonymous poll') +
      respuestas.join('') + div('total details&#x09;', votos(Number(encuesta['total_voters'])))));
  }
  const tareas = m['todo_list'] as Crudo | undefined;
  if (tareas) {
    return div('media_wrap clearfix', div('media_poll',
      div('question bold', texto(tareas['title'], raiz)) + div('details', 'To-do List') +
      (tareas['answers'] as Crudo[]).map((r) => div('answer', `- ${texto(r['text'], raiz)}`)).join('')));
  }
  return '';
}

const avatar = (nombre: unknown, titulo = ''): string =>
  div('userpic userpic1', div('initials', s(String(nombre ?? 'D').trim().slice(0, 1)), titulo ? ` title="${s(titulo)}"` : ''));

function reacciones(m: Crudo, raiz: string): string {
  const lista = m['reactions'] as Crudo[] | undefined;
  if (!lista?.length) return '';
  const una = (r: Crudo): string => {
    const recientes = (r['recent'] as Crudo[] | undefined) ?? [];
    const emoji = r['type'] === 'paid' ? '⭐' : r['type'] === 'custom_emoji' ? `<a href = "${s(raiz + String(r['document_id']))}">👋</a>` : s(r['emoji']);
    return `\n<span class="reaction${r['type'] === 'paid' ? ' paid' : ''}">\n<span class="emoji">\n${emoji}\n   </span>\n` +
      (recientes.length ? `\n<span class="userpics">\n${recientes.map((p) => avatar(p['from'], String(p['from'] ?? ''))).join('')}\n   </span>\n` : '') +
      (!recientes.length || Number(r['count']) > recientes.length ? `\n<span class="count">\n${r['count']}\n   </span>\n` : '') +
      '\n   </span>\n';
  };
  return `\n<span class="reactions">\n${lista.map(una).join('')}\n   </span>\n`;
}

function botones(m: Crudo): string {
  const filas = m['inline_bot_buttons'] as Crudo[][] | undefined;
  if (!filas) return '';
  const uno = (b: Crudo): string => {
    const aviso = `${b['data'] ? `Data: ${b['data']} | ` : ''}Type: ${b['type']}`.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
    const atributo = b['type'] === 'url' ? `href="${s(b['data'])}"` : `onclick="${s(`return ShowTextCopied('${aviso}');`)}"`;
    return div('bot_button', `\n<a ${atributo}>\n${div('', s(b['text']))}\n</a>\n`);
  };
  return `\n<table class="bot_buttons_table">\n<tbody>\n${filas
    .map((f) => `\n<tr>\n<td class="bot_button_row">\n${f.map(uno).join(div('bot_button_column_separator', ''))}\n</td>\n</tr>\n`)
    .join('')}\n</tbody>\n</table>\n`;
}

const servicio = (id: number, contenido: string, foto = ''): string =>
  div('message service', div('body details', contenido) + foto, ` id="message${id}"`);

function bloque(m: Crudo, previo: Crudo | null, raiz: string): string {
  const id = Number(m['id']);
  const nombre = s(m['from'] ?? 'Deleted Account');
  if (m['type'] === 'unsupported') {
    return servicio(id, 'This message is not supported by this version of Telegram Desktop. Please update the application.');
  }
  if (m['type'] === 'service' && m['action'] !== 'phone_call') {
    const foto = m['photo'] as string | undefined;
    const imagen = foto
      ? div('userpic_wrap', foto.startsWith('(')
        ? avatar(m['actor'])
        : `\n<a class="userpic_link" href="${s(raiz + foto)}">\n<img class="userpic" src="${s(raiz + foto.replace(/(\.\w+)$/, '_thumb$1'))}"/>\n</a>\n`)
      : '';
    return servicio(id, `${s(m['actor'])} did &laquo;${s(m['action'])}&raquo;`, imagen);
  }
  const { titulo, hora } = fecha(m);
  const quien = m['from_id'] ?? m['actor_id'];
  const igual = (campo: string) => previo?.[campo] === m[campo];
  const seguido =
    previo !== null && previo['type'] === 'message' && previo['from_id'] === quien && igual('via_bot') && igual('forwarded_from') &&
    Math.abs(Number(previo['date_unixtime']) - Number(m['date_unixtime'])) <= (m['forwarded_from'] ? 1 : 900) &&
    String(previo['date']).slice(0, 10) === String(m['date']).slice(0, 10);
  const via = m['via_bot'] ? ` via ${s(m['via_bot'])}` : '';
  const reenviado = 'forwarded_from' in m;
  const autor = m['type'] === 'service' ? s(m['actor']) : nombre;

  const llamada = m['type'] === 'service'
    ? generico(`media_call${m['duration_seconds'] ? ' success' : ''}`, 'Laia', m['duration_seconds'] ? `Incoming (${m['duration_seconds']} seconds)` : 'Missed')
    : '';
  const respuesta = m['reply_to_message_id']
    ? div('reply_to details', m['reply_to_peer_id']
      ? 'In reply to a message in another chat'
      : `In reply to <a href="#go_to_message${m['reply_to_message_id']}" onclick="return GoToMessage(${m['reply_to_message_id']})">this message</a>`)
    : '';
  const cuerpo = texto(m['text_entities'], raiz);
  let contenido =
    respuesta + llamada + medio(m, raiz) + (cuerpo ? div('text', cuerpo) : '') + botones(m) +
    (m['author'] ? div('signature details', s(m['author'])) : '');
  if (reenviado) {
    const origen = s(m['forwarded_from'] ?? 'Deleted Account');
    contenido =
      (seguido ? '' : div('pull_left forwarded userpic_wrap', avatar(origen))) +
      div('forwarded body',
        (seguido ? '' : div('from_name', `${origen}${via} <span class="date details" title="24.08.2026 10:00:05 UTC+02:00"> 24.08.2026 10:00:05</span>`)) + contenido);
  }
  return div(
    `message default clearfix${seguido ? ' joined' : ''}`,
    (seguido ? '' : div('pull_left userpic_wrap', avatar(autor))) +
      div('body', div('pull_right date details', hora, ` title="${titulo}"`) +
        (seguido ? '' : div('from_name', autor + ' ' + (reenviado ? '' : via))) + contenido + reacciones(m, raiz)),
    ` id="message${id}"`,
  );
}

const pagina = (cabecera: string, cuerpo: string): string =>
  `<!DOCTYPE html>\n<html>\n <head>\n  <meta charset="utf-8"/>\n<title>Exported Data</title>\n  <script src="js/script.js" type="text/javascript">\n\n  </script>\n </head>\n <body onload="CheckLocation();">\n${div('page_wrap', `${div('page_header', div('content', div('text bold', cabecera)))}${cuerpo}`)}\n </body>\n</html>\n`;

/** Archivos `messages.html`, `messages2.html`... de un chat. En una cuenta completa, `raiz` es «../../chats/chat_001/». */
export function chatEnHtml(chat: Crudo, raiz = ''): Record<string, string> {
  const mensajes = chat['messages'] as Crudo[];
  const archivo = (n: number) => `messages${n ? n + 1 : ''}.html`;
  const salida: Record<string, string> = {};
  const total = Math.max(1, Math.ceil(mensajes.length / POR_PAGINA));
  let separador = 0;
  for (let n = 0; n < total; n++) {
    let previo: Crudo | null = null;
    let dia = '';
    const bloques: string[] = [];
    if (n > 0) bloques.push(`\n<a class="pagination block_link" href="${archivo(n - 1)}">\nPrevious messages\n</a>\n`);
    for (const m of mensajes.slice(n * POR_PAGINA, (n + 1) * POR_PAGINA)) {
      if (m['date'] && fecha(m).dia !== dia) {
        dia = fecha(m).dia;
        bloques.push(servicio(--separador, dia));
      }
      bloques.push(bloque(m, previo, raiz));
      previo = m;
    }
    if (n < total - 1) bloques.push(`\n<a class="pagination block_link" href="${archivo(n + 1)}">\nNext messages\n</a>\n`);
    if (!mensajes.length) bloques.push(servicio(-1, 'No exported messages'));
    salida[archivo(n)] = pagina(s(chat['name'] ?? 'Deleted Account'), div('page_body chat_page', div('history', bloques.join(''))));
  }
  return salida;
}

const TIPO: Record<string, string> = {
  saved_messages: 'private', replies: 'private', verification_codes: 'private', personal_chat: 'private', bot_chat: 'bot',
  private_group: 'group', private_supergroup: 'group', public_supergroup: 'group', private_channel: 'channel', public_channel: 'channel',
};
const PROPIO: Record<string, string> = { saved_messages: 'Saved messages', replies: 'Replies', verification_codes: 'Verification Codes' };

/** Cuenta completa: `export_results.html`, `lists/chats.html` y `chats/chat_NNN/`. */
export function cuentaEnHtml(cuenta: Crudo): Record<string, string> {
  const salida: Record<string, string> = {
    'export_results.html': pagina('Exported Data', div('page_body', '')),
  };
  const lista = (clave: string) => ((cuenta[clave] as Crudo | undefined)?.['list'] as Crudo[] | undefined) ?? [];
  let numero = 0;
  const entradas = (chats: Crudo[]): string =>
    div('entry_list', chats.map((chat) => {
      const carpeta = `chats/chat_${String(++numero).padStart(3, '0')}/`;
      const cantidad = (chat['messages'] as Crudo[]).length;
      const tipo = String(chat['type']);
      if (cantidad) {
        for (const [nombre, html] of Object.entries(chatEnHtml(chat, `../../${carpeta}`))) salida[carpeta + nombre] = html;
      }
      const nombre = PROPIO[tipo] ?? chat['name'] ?? (TIPO[tipo] === 'group' ? 'Deleted Group' : TIPO[tipo] === 'channel' ? 'Deleted Channel' : 'Deleted Account');
      const dentro =
        div('pull_left userpic_wrap', div(`userpic userpic${PROPIO[tipo] ? 4 : 1}`, div('initials', 'X'))) +
        div('body', div('pull_right info details', TIPO[tipo] ?? 'unknown') + div('name bold', `${s(nombre)} `) +
          div('details_entry details', cantidad === 1 ? '1 message' : cantidad ? `${cantidad} messages` : 'No messages'));
      return cantidad
        ? `\n<a class="entry block_link clearfix" href="../${carpeta}messages.html#allow_back">\n${dentro}\n</a>\n`
        : div('entry clearfix', dentro);
    }).join(''));
  const abandonados = lista('left_chats');
  salida['lists/chats.html'] = pagina('Chats', div('page_body list_page',
    div('page_about details', 'Lista sintética de chats.') + entradas(lista('chats')) +
    (abandonados.length ? div('page_about details', 'Otra lista.') + entradas(abandonados) : '')));
  return salida;
}
