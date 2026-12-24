import { describe, expect, it } from 'vitest';
import { leerFecha } from '../../src/formatos/html/pagina.ts';
import { resolverEnlace } from '../../src/formatos/html/paginas.ts';
import type { Mensaje } from '../../src/modelo/tipos.ts';
import { Servicio, type Origen } from '../../src/worker/servicio.ts';
import { INICIO, aJson, chat, chatGrande, cuenta, fechaLocal, mensaje, type Crudo } from '../sinteticos/generador.ts';
import { chatEnHtml, cuentaEnHtml } from '../sinteticos/html.ts';
import { interprete } from '../sinteticos/interprete.ts';

const carpeta = (archivos: Record<string, string>): Origen => ({
  tipo: 'archivos',
  archivos: Object.entries(archivos).map(([ruta, contenido]) => ({ ruta, archivo: new File([contenido], ruta.split('/').at(-1)!) })),
});
const en = (base: string, archivos: Record<string, string>) =>
  Object.fromEntries(Object.entries(archivos).map(([ruta, c]) => [base + ruta, c]));

async function abrir(archivos: Record<string, string>, clave = '0-0') {
  const servicio = new Servicio(interprete);
  const abierto = await servicio.abrir(carpeta(archivos));
  const ficha = await servicio.abrirChat(clave);
  return { servicio, abierto, ficha, mensajes: await servicio.mensajes(clave, 0, ficha.mensajes) };
}

const GRANDE = '(File exceeds maximum size. Change data exporting settings to download.)';
const SIN_MARCAR = '(File not included. Change data exporting settings to download.)';
const ANA = { from: 'Ana Sintética', from_id: 'user7' };
const plano = (text: string) => ({ text, text_entities: [{ type: 'plain', text }] });
const sinTexto = { text: '', text_entities: [] };

/** Un mensaje de cada clase, todos con equivalente en los dos formatos. */
const VARIADOS: Crudo[] = [
  { ...mensaje(1), type: 'service', from: undefined, from_id: undefined, actor: 'Ana', actor_id: 'user7', action: 'create_group', ...sinTexto },
  mensaje(2, {
    text_entities: [
      { type: 'plain', text: 'Línea 1\n  Línea <b>2</b> & "fin" ' },
      { type: 'bold', text: 'negrita\npartida' },
      { type: 'italic', text: 'cursiva' },
      { type: 'plain', text: ' ' },
      { type: 'underline', text: 'sub' },
      { type: 'strikethrough', text: 'tachado' },
      { type: 'code', text: 'a < b' },
      { type: 'pre', text: 'uno\n  dos' },
      { type: 'blockquote', text: 'cita' },
      { type: 'spoiler', text: 'secreto' },
      { type: 'link', text: 'https://ejemplo.test/a?b=1&c=2' },
      { type: 'text_link', text: 'aquí', href: 'https://ejemplo.test/' },
      { type: 'email', text: 'a@ejemplo.test' },
      { type: 'phone', text: '+34600000000' },
      { type: 'mention', text: '@ejemplo' },
      { type: 'mention_name', text: 'Ana', user_id: 7 },
      { type: 'hashtag', text: '#uno' },
      { type: 'cashtag', text: '$EUR' },
      { type: 'bot_command', text: '/start' },
      { type: 'custom_emoji', text: '😀', document_id: 'stickers/e.webp' },
      { type: 'custom_emoji', text: '😎', document_id: SIN_MARCAR },
    ],
  }),
  mensaje(3, { ...ANA, ...plano('primero') }),
  mensaje(4, { ...ANA, ...plano('seguido'), reply_to_message_id: 2 }),
  mensaje(5, { ...ANA, ...sinTexto, photo: 'photos/a.jpg', photo_file_size: 4 }),
  mensaje(6, { ...sinTexto, photo: GRANDE, photo_file_size: 2048 }),
  mensaje(7, { ...sinTexto, media_type: 'video_file', file: 'video_files/v.mp4', thumbnail: 'video_files/v.mp4_thumb.jpg', duration_seconds: 65 }),
  mensaje(8, { ...sinTexto, media_type: 'video_file', file: GRANDE, file_size: 9437184, duration_seconds: 3723 }),
  mensaje(9, { ...sinTexto, media_type: 'video_message', file: 'round_video_messages/r.mp4', thumbnail: 'round_video_messages/r.mp4_thumb.jpg', duration_seconds: 9 }),
  mensaje(10, { ...sinTexto, media_type: 'voice_message', file: 'voice_messages/a.ogg', duration_seconds: 12 }),
  mensaje(11, { ...sinTexto, media_type: 'animation', file: 'video_files/g.mp4', thumbnail: 'video_files/g.mp4_thumb.jpg' }),
  mensaje(12, { ...sinTexto, media_type: 'sticker', file: 'stickers/s.webp', thumbnail: 'stickers/s.webp_thumb.jpg' }),
  mensaje(13, { ...sinTexto, media_type: 'sticker', file: 'stickers/s.tgs', thumbnail: 'stickers/s.tgs_thumb.jpg', sticker_emoji: '👍' }),
  mensaje(14, { ...sinTexto, media_type: 'sticker', file: SIN_MARCAR, file_size: 1024, sticker_emoji: '🎉' }),
  mensaje(15, { ...sinTexto, media_type: 'audio_file', file: 'files/c.mp3', performer: 'Grupo', title: 'Canción – en directo', duration_seconds: 200 }),
  mensaje(16, { ...plano('con pie'), file: 'files/Año #1 100%.pdf', file_name: 'Año #1 100%.pdf' }),
  mensaje(17, { ...sinTexto, file: 'files/falta.zip', file_name: 'falta.zip', file_size: 100 }),
  mensaje(18, { ...sinTexto, contact_information: { first_name: 'Eva', last_name: 'Inventada', phone_number: '+34 600 000 001' }, contact_vcard: 'contacts/c.vcard' }),
  mensaje(19, { ...sinTexto, location_information: { latitude: 41.5, longitude: -2.25 } }),
  mensaje(20, { ...sinTexto, location_information: { latitude: 1, longitude: 2 }, place_name: 'Bar «El 7»', address: 'Calle Falsa, 3' }),
  mensaje(21, {
    ...sinTexto,
    poll: { question: '¿Sí - o no?', closed: true, total_voters: 3, answers: [{ text: 'Sí', voters: 2, chosen: true }, { text: '- No', voters: 1, chosen: false }, { text: 'Quizá', voters: 0, chosen: false }] },
  }),
  mensaje(22, { ...ANA, ...plano('reenvío'), forwarded_from: 'Canal inventado', forwarded_from_id: 'channel5' }),
  { ...mensaje(23, { ...ANA, ...plano('reenvío seguido'), forwarded_from: 'Canal inventado', forwarded_from_id: 'channel5' }), date: fechaLocal(INICIO + 22 * 60 + 1), date_unixtime: String(INICIO + 22 * 60 + 1) },
  mensaje(24, { ...ANA, ...plano('de cuenta eliminada'), forwarded_from: null }),
  mensaje(25, { from: null, from_id: 'user99', ...plano('de cuenta eliminada') }),
  mensaje(26, { ...plano('con bot'), via_bot: '@bot_de_prueba' }),
  mensaje(27, {
    reactions: [
      { type: 'emoji', count: 1, emoji: '❤', recent: [{ from: 'Ana Sintética', from_id: 'user7', date: '2026-09-01T10:00:00' }] },
      { type: 'emoji', count: 12, emoji: '👍', recent: [{ from: 'Ana Sintética', from_id: 'user7', date: '2026-09-01T10:00:00' }] },
      { type: 'custom_emoji', count: 3, document_id: 'stickers/e.webp' },
      { type: 'paid', count: 50 },
    ],
  }),
  mensaje(28, {
    author: 'Firma',
    inline_bot_buttons: [
      [{ type: 'url', text: 'Abrir', data: 'https://ejemplo.test/x' }, { type: 'callback', text: 'Elegir', data: "a\\b'c" }],
      [{ type: 'switch_inline', text: 'Compartir' }],
    ],
  }),
  { ...mensaje(29), type: 'service', from: undefined, from_id: undefined, actor: 'Laia', actor_id: 'user1000', action: 'phone_call', duration_seconds: 34, ...sinTexto },
  { ...mensaje(30), type: 'service', from: undefined, from_id: undefined, actor: 'Ana', actor_id: 'user7', action: 'edit_group_photo', photo: 'photos/g.jpg', ...sinTexto },
  // Otro día, y otro desfase: el cambio de hora de octubre.
  { ...mensaje(31), date: '2026-11-02T00:10:00', date_unixtime: String(Date.UTC(2026, 10, 1, 23, 10) / 1000) },
  // Mensaje de un grupo antes de convertirse en supergrupo.
  { ...mensaje(32), id: -999_999_000 },
];
const ARCHIVOS = {
  'photos/a.jpg': 'foto', 'photos/a_thumb.jpg': 'x', 'photos/g.jpg': 'foto', 'photos/g_thumb.jpg': 'x', 'video_files/v.mp4': 'v', 'video_files/v.mp4_thumb.jpg': 'x',
  'round_video_messages/r.mp4': 'r', 'voice_messages/a.ogg': 'o', 'video_files/g.mp4': 'g', 'stickers/s.webp': 's', 'stickers/s.webp_thumb.jpg': 'x',
  'stickers/s.tgs': 't', 'stickers/s.tgs_thumb.jpg': 'x', 'stickers/e.webp': 'e', 'files/c.mp3': 'm', 'files/Año #1 100%.pdf': 'pdf', 'contacts/c.vcard': 'c',
};

/** Quita lo que el HTML no trae, para comparar todo lo demás campo a campo. */
function comparable(m: Mensaje): unknown {
  const servicio = m.clase === 'servicio';
  return {
    ...m,
    fecha: servicio && m.servicio?.accion !== 'phone_call' ? 'solo el día' : m.fecha,
    soloDia: null,
    remitente: servicio ? null : m.remitente?.nombre,
    servicio: null,
    extra: null,
    texto: m.texto.map(({ usuario: _, ...f }) => f),
    reenvio: m.reenvio && { de: m.reenvio.de.nombre },
    reacciones: m.reacciones.map((r) => ({ ...r, recientes: r.recientes.map((p) => p.persona.nombre) })),
    adjuntos: m.adjuntos.map((a) => ({
      ...a,
      tamano: a.estado === 'disponible' ? null : a.tamano,
      tamanoAproximado: null,
      ancho: null,
      alto: null,
      emoji: a.miniatura?.ruta?.includes('.webp') ? null : a.emoji,
    })),
  };
}

describe('JSON y HTML dan el mismo resultado', () => {
  const datos = chat(VARIADOS);
  const json = abrir({ 'result.json': aJson(datos), ...ARCHIVOS });
  const html = abrir({ ...chatEnHtml(datos), ...ARCHIVOS });

  it('mensaje a mensaje', async () => {
    const [a, b] = await Promise.all([json, html]);
    expect(b.mensajes).toHaveLength(VARIADOS.length);
    b.mensajes.forEach((m, i) => expect(comparable(m), `mensaje ${VARIADOS[i]!['id']}`).toEqual(comparable(a.mensajes[i]!)));
  });

  it('en la ficha', async () => {
    const [a, b] = await Promise.all([json, html]);
    const sinId = (f: typeof a.ficha) => f.participantes.map((p) => [p.nombre, p.mensajes]);
    expect(sinId(b.ficha)).toEqual(sinId(a.ficha));
    expect({ ...b.ficha, participantes: 0, primera: 0 }).toEqual({ ...a.ficha, participantes: 0, primera: 0 });
    expect(b.abierto.avisos).toEqual([{ codigo: 'formato_html', cantidad: 1 }]);
    expect(b.abierto.chats[0]).toMatchObject({ nombre: 'Grupo sintético', tipo: 'desconocido', mensajes: null });
  });

  it('el HTML añade lo que el JSON no trae y marca lo inexacto', async () => {
    const { mensajes } = await html;
    const de = (id: number) => mensajes.find((m) => m.id === id)!;
    expect(de(22).reenvio!.fecha).toBe(Date.UTC(2026, 7, 24, 8, 0, 5) / 1000);
    expect(de(1)).toMatchObject({ soloDia: true, desfase: 120, fecha: Date.UTC(2026, 7, 31, 22) / 1000 });
    expect(de(30)).toMatchObject({ soloDia: true, fecha: de(29).fecha });
    expect(de(29).servicio).toEqual({ accion: 'phone_call', texto: 'Incoming (34 seconds)' });
    expect(de(8).adjuntos[0]).toMatchObject({ tamano: 9437184, tamanoAproximado: true });
    expect(de(16).adjuntos[0]).toMatchObject({ tamano: 3, tamanoAproximado: false });
  });
});

describe('páginas', () => {
  const paginado = chatGrande(2050);
  it('une las páginas de un chat de más de 1.000 mensajes, en orden', async () => {
    const paginas = chatEnHtml(paginado);
    expect(Object.keys(paginas)).toEqual(['messages.html', 'messages2.html', 'messages3.html']);
    // El sistema puede entregar los archivos en cualquier orden.
    const { ficha, mensajes, servicio } = await abrir(Object.fromEntries(Object.entries(paginas).reverse()));
    expect(ficha).toMatchObject({ mensajes: 2050, avisos: [] });
    expect(mensajes.map((m) => m.id)).toEqual(Array.from({ length: 2050 }, (_, i) => i + 1));
    expect(mensajes.every((m) => m.remitente?.nombre)).toBe(true);
    expect((await servicio.mensajes('0-0', 1998, 2002)).map((m) => m.id)).toEqual([1999, 2000, 2001, 2002]);
  });

  it.each([
    ['la primera', 'messages.html'],
    ['una intermedia', 'messages2.html'],
    ['la última', 'messages3.html'],
  ])('avisa si falta %s', async (_cual, archivo) => {
    const { [archivo]: _, ...resto } = chatEnHtml(paginado);
    const { ficha } = await abrir(resto);
    expect(ficha.avisos).toEqual([{ codigo: 'faltan_paginas', cantidad: 1 }]);
  });

  it('un chat sin mensajes no inventa ninguno', async () => {
    expect((await abrir(chatEnHtml(chat([])))).ficha).toMatchObject({ mensajes: 0, avisos: [] });
  });

  it('ordena la página 10 después de la 9', async () => {
    const paginas = Object.fromEntries(
      Array.from({ length: 11 }, (_, i) => [`messages${i ? i + 1 : ''}.html`, chatEnHtml(chat([mensaje(i + 1)]))['messages.html']!]),
    );
    expect((await abrir(paginas)).mensajes.map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
});

describe('cuenta completa en HTML', () => {
  const datos = cuenta(
    [
      chat([mensaje(1)], { name: undefined, type: 'saved_messages' }),
      chat(VARIADOS, { name: 'Familia <sintética>' }),
      chat([mensaje(1)], { name: 'Replies', type: 'personal_chat' }),
      chat([], { name: null, type: 'private_supergroup' }),
      chat([mensaje(1)], { name: 'Bot', type: 'bot_chat' }),
    ],
    [chat([mensaje(1)], { name: 'Canal antiguo', type: 'public_channel' })],
  );
  const archivos = { ...cuentaEnHtml(datos), ...en('chats/chat_002/', ARCHIVOS) };

  it('lee la lista sin abrir los chats', async () => {
    const leidos: string[] = [];
    const servicio = new Servicio({ ...interprete, pagina: (a) => (leidos.push('página'), interprete.pagina(a)) });
    const { chats } = await servicio.abrir(carpeta(en('Export/', archivos)));
    expect(leidos).toEqual([]);
    expect(chats.map((c) => [c.nombre, c.tipo, c.mensajes, c.abandonado])).toEqual([
      [null, 'saved_messages', 1, false],
      ['Familia <sintética>', 'grupo', VARIADOS.length, false],
      ['Replies', 'personal_chat', 1, false],
      [null, 'grupo', 0, false],
      ['Bot', 'bot_chat', 1, false],
      ['Canal antiguo', 'canal', 1, true],
    ]);
    expect(await servicio.abrirChat('0-3')).toMatchObject({ mensajes: 0, avisos: [] });
  });

  it('resuelve los adjuntos, que suben hasta la raíz', async () => {
    const suelto = await abrir({ ...chatEnHtml(chat(VARIADOS)), ...ARCHIVOS });
    for (const base of ['', 'Export/']) {
      const { ficha } = await abrir(en(base, archivos), '0-1');
      expect(ficha.estados).toEqual(suelto.ficha.estados);
    }
  });

  it('abre la carpeta de un solo chat, aunque se haya renombrado o venga sin carpeta', async () => {
    const uno = Object.fromEntries(
      Object.entries(archivos).filter(([r]) => r.startsWith('chats/chat_002/')).map(([r, c]) => [r.slice(15), c]),
    );
    const suelto = await abrir({ ...chatEnHtml(chat(VARIADOS)), ...ARCHIVOS });
    for (const base of ['', 'chat_002/', 'Familia/']) {
      const { ficha, abierto } = await abrir(en(base, uno));
      expect(ficha.estados).toEqual(suelto.ficha.estados);
      expect(abierto.chats[0]!.nombre).toBe('Familia <sintética>');
    }
  });

  it('sin la lista, toma los nombres de cada chat; y avisa si falta un chat de la lista', async () => {
    const { 'lists/chats.html': _, ...sinLista } = archivos;
    const { abierto } = await abrir(sinLista);
    expect(abierto.chats.map((c) => c.nombre)).toContain('Canal antiguo');
    const { 'chats/chat_001/messages.html': __, ...sinChat } = archivos;
    expect((await abrir(sinChat)).ficha.avisos).toEqual([{ codigo: 'faltan_paginas', cantidad: 1 }]);
  });
});

describe('contenido hostil', () => {
  it('trata el HTML del mensaje como texto', async () => {
    const ataque = '<img src=x onerror=alert(1)></div><div class="message default" id="message99">';
    const { mensajes } = await abrir(chatEnHtml(chat([mensaje(1, { ...plano(ataque), from: ataque })], { name: ataque })));
    expect(mensajes).toHaveLength(1);
    expect(mensajes[0]).toMatchObject({ remitente: { nombre: ataque }, texto: [{ tipo: 'plain', texto: ataque }] });
  });

  it('rechaza las rutas que salen de la carpeta', async () => {
    const malas = ['../fuera.txt', '../../../fuera.txt', '../../otro/fuera.txt', 'C:/Windows/x', '/etc/passwd', 'files/../../x', 'javascript:alert(1)', 'file:///x'];
    const datos = chat(malas.map((file, i) => mensaje(i + 1, { ...sinTexto, file, file_name: 'x' })));
    const { ficha } = await abrir(en('A/', chatEnHtml(datos)));
    expect(ficha.estados).toEqual({ ruta_rechazada: malas.length });
  });

  it('un documento HTML adjunto no se toma por una exportación, y una página ajena no estropea las demás', async () => {
    const datos = chat([mensaje(1, { ...sinTexto, file: 'files/messages.html' })]);
    const { abierto } = await abrir({ ...en('A/', { ...chatEnHtml(datos), 'files/messages.html': '<p>' }), 'B/messages.html': '<p>otra cosa' });
    expect(abierto.chats).toHaveLength(1);
  });

  it('rechaza un HTML que no es de Telegram Desktop', async () => {
    await expect(abrir({ 'Chat/messages.html': '<html>' })).rejects.toMatchObject({ codigo: 'html_no_valido' });
  });

  it('cuenta los mensajes ilegibles y sigue', async () => {
    const paginas = chatEnHtml(chat([mensaje(1), mensaje(2), mensaje(3)]));
    paginas['messages.html'] = paginas['messages.html']!.replace('id="message2"', 'id="otro"');
    const { ficha } = await abrir(paginas);
    expect(ficha).toMatchObject({ mensajes: 2, avisos: [{ codigo: 'mensajes_danados', cantidad: 1 }] });
  });
});

describe('piezas', () => {
  it.each([
    ['24.12.2026 11:00:58 UTC+01:00', Date.UTC(2026, 11, 24, 10, 0, 58) / 1000, 60],
    ['24.12.2026 11:00:58 UTC-03:30', Date.UTC(2026, 11, 24, 14, 30, 58) / 1000, -210],
    ['24.12.2026 11:00:58 UTC', Date.UTC(2026, 11, 24, 11, 0, 58) / 1000, 0],
    ['24.12.2026 11:00:58', Date.UTC(2026, 11, 24, 11, 0, 58) / 1000, null],
    ['01.01.1970 01:00:00 UTC+01:00', null, null],
    ['ayer', null, null],
    [null, null, null],
  ])('fecha %j', (texto, fecha, desfase) => expect(leerFecha(texto)).toEqual({ fecha, desfase }));

  it('un enlace nunca sale de la exportación', () => {
    expect(resolverEnlace('../../chats/chat_001/a.jpg', 'E/chats/chat_001', 'E')).toBe('E/chats/chat_001/a.jpg');
    expect(resolverEnlace('../../a.jpg', 'E/chats/chat_001', 'E')).toBe('E/a.jpg');
    expect(resolverEnlace('../../../a.jpg', 'E/chats/chat_001', 'E')).toBeNull();
    expect(resolverEnlace('../a.jpg', 'E', 'E')).toBeNull();
  });
});
