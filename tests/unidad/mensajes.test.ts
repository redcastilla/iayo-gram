import { describe, expect, it } from 'vitest';
import { normalizarMensaje, textoPlano } from '../../src/formatos/json/mensajes.ts';
import { INICIO, mensaje, type Crudo } from '../sinteticos/generador.ts';

const ARCHIVOS = new Set(['photos/a.jpg', 'photos/a_thumb.jpg', 'files/doc.pdf', 'stickers/s.webp']);
const leer = (m: Crudo) => {
  const desconocidos: string[] = [];
  const resultado = normalizarMensaje(m, {
    buscar: (r) => (ARCHIVOS.has(r) ? r : null),
    campoDesconocido: (c) => void desconocidos.push(c),
  });
  return { ...resultado, desconocidos };
};

describe('fechas', () => {
  it('deduce la zona horaria comparando la hora local y la real', () => {
    expect(leer(mensaje(0))).toMatchObject({ fecha: INICIO, desfase: 120 });
  });
  it('deja la zona sin determinar en exportaciones antiguas', () => {
    const m = leer({ id: 1, type: 'message', date: '2020-05-04T10:00:00', from: 'A', from_id: 12345, text: 'x' });
    expect(m).toMatchObject({ fecha: Date.UTC(2020, 4, 4, 10) / 1000, desfase: null, remitente: { id: '12345' } });
  });
  it('no inventa ediciones ni fechas', () => {
    expect(leer(mensaje(1, { edited: '1970-01-01T01:00:00', edited_unixtime: '0' })).editado).toBeNull();
    expect(leer(mensaje(1, { edited: '1970-01-01T01:00:00' })).editado).toBeNull();
    expect(leer(mensaje(1, { date: 'ayer', date_unixtime: 'x' })).fecha).toBeNull();
  });
});

describe('texto', () => {
  it('usa las entidades y conserva sus datos', () => {
    const { texto } = leer(
      mensaje(1, {
        text_entities: [
          { type: 'text_link', text: 'enlace', href: 'https://ejemplo.test' },
          { type: 'pre', text: 'código', language: 'ts' },
          { type: 'mention_name', text: 'Laia', user_id: 77 },
          { type: 'blockquote', text: 'cita', collapsed: true },
          { type: 'custom_emoji', text: '👍', document_id: 'stickers/s.webp' },
          { type: 'custom_emoji', text: '👎', document_id: '(File not included. Change data exporting settings to download.)' },
        ],
      }),
    );
    expect(texto).toEqual([
      { tipo: 'text_link', texto: 'enlace', enlace: 'https://ejemplo.test' },
      { tipo: 'pre', texto: 'código', idioma: 'ts' },
      { tipo: 'mention_name', texto: 'Laia', usuario: '77' },
      { tipo: 'blockquote', texto: 'cita', plegado: true },
      { tipo: 'custom_emoji', texto: '👍', emoji: { ruta: 'stickers/s.webp', estado: 'disponible' } },
      { tipo: 'custom_emoji', texto: '👎', emoji: { ruta: null, estado: 'no_incluido' } },
    ]);
  });
  it('recurre a `text` si no hay entidades', () => {
    expect(textoPlano(leer({ id: 1, type: 'message', text: ['a ', { type: 'bold', text: 'b' }] }).texto)).toBe('a b');
  });
});

describe('adjuntos', () => {
  const documento = (campos: Crudo) => leer(mensaje(1, { text: '', ...campos })).adjuntos[0]!;

  it('lee fotos y encuentra su miniatura', () => {
    expect(documento({ photo: 'photos/a.jpg', photo_file_size: 9, width: 3, height: 4, media_spoiler: true })).toMatchObject({
      clase: 'foto', estado: 'disponible', ruta: 'photos/a.jpg', nombre: 'a.jpg', tamano: 9, ancho: 3, spoiler: true,
      miniatura: { ruta: 'photos/a_thumb.jpg' },
    });
  });
  it.each([
    ['sticker', 'pegatina'], ['video_message', 'videomensaje'], ['voice_message', 'voz'], ['animation', 'gif'],
    ['video_file', 'video'], ['audio_file', 'audio'], [undefined, 'documento'], ['algo_nuevo', 'documento'],
  ])('clasifica %s como %s', (media_type, clase) => {
    expect(documento({ file: 'files/doc.pdf', media_type }).clase).toBe(clase);
  });
  it.each([
    ['(File exceeds maximum size. Change data exporting settings to download.)', 'demasiado_grande', null],
    ['(File not included. Change data exporting settings to download.)', 'no_incluido', null],
    ['(File unavailable, please try again later)', 'no_disponible', null],
    ['Video (File unavailable, please try again later)', 'no_disponible', null],
    ['(File algo nuevo)', 'no_disponible', null],
    ['../../secreto.txt', 'ruta_rechazada', null],
    ['javascript:alert(1)', 'ruta_rechazada', null],
    ['files/falta.pdf', 'no_encontrado', 'files/falta.pdf'],
    ['files/doc.pdf', 'disponible', 'files/doc.pdf'],
  ])('%s → %s', (file, estado, ruta) => {
    expect(documento({ file, file_name: 'original.pdf' })).toMatchObject({ estado, ruta, nombre: 'original.pdf' });
  });
  it('lee las tarjetas de contacto', () => {
    const m = leer(mensaje(1, {
      contact_information: { first_name: 'Ana', last_name: 'Prueba', phone_number: '+34 600 000 000' },
      contact_vcard: 'contacts/c.vcard',
    }));
    expect(m.contacto).toEqual({ nombre: 'Ana Prueba', telefono: '+34 600 000 000' });
    expect(m.adjuntos[0]).toMatchObject({ clase: 'contacto', estado: 'no_encontrado' });
  });
});

describe('contenidos', () => {
  it('lee respuestas, reenvíos, reacciones y botones', () => {
    const m = leer(mensaje(9, {
      reply_to_message_id: 3, reply_to_peer_id: 'channel5', forwarded_from: 'Canal', forwarded_from_id: 'channel8',
      saved_from: 'Canal', via_bot: '@bot', author: 'Firma', edited: '2026-09-01T11:00:00', edited_unixtime: String(INICIO + 3600),
      reactions: [
        { type: 'emoji', count: 2, emoji: '👍', recent: [{ from: 'Laia', from_id: 'user1', date: '2026-09-01T10:00:00' }] },
        { type: 'custom_emoji', count: 1, document_id: '555' },
      ],
      inline_bot_buttons: [[{ type: 'url', text: 'Ver', data: 'https://ejemplo.test' }]],
    }));
    expect(m).toMatchObject({
      respuestaA: { id: 3, chat: 'channel5' }, reenvio: { de: { nombre: 'Canal', id: 'channel8' }, guardadoDe: 'Canal' },
      bot: '@bot', firma: 'Firma', editado: INICIO + 3600,
      botones: [[{ tipo: 'url', texto: 'Ver', dato: 'https://ejemplo.test' }]], desconocidos: [],
    });
    expect(m.reacciones).toMatchObject([
      { emoji: '👍', cantidad: 2, recientes: [{ persona: { nombre: 'Laia' } }] },
      { emoji: null, documento: '555' },
    ]);
  });
  it('distingue un reenvío de cuenta eliminada de un mensaje normal', () => {
    expect(leer(mensaje(1, { forwarded_from: null })).reenvio).toEqual({ de: { id: null, nombre: null }, guardadoDe: null, fecha: null });
    expect(leer(mensaje(1)).reenvio).toBeNull();
  });
  it('lee encuestas, tareas y ubicaciones', () => {
    const m = leer(mensaje(1, {
      poll: { question: '¿Sí?', closed: true, total_voters: 2, answers: [{ text: ['Sí ', { type: 'bold', text: 'claro' }], voters: 2, chosen: true }] },
      todo_list: { title: 'Lista', answers: [{ id: 1, text: 'Pan' }] },
      location_information: { latitude: 40.4, longitude: -3.7 }, place_name: 'Plaza', address: 'Calle',
    }));
    expect(m.encuesta).toEqual({ pregunta: '¿Sí?', cerrada: true, votantes: 2, respuestas: [{ texto: 'Sí claro', votos: 2, elegida: true }] });
    expect(m.tareas).toEqual({ titulo: 'Lista', tareas: [{ id: 1, texto: 'Pan' }] });
    expect(m.ubicacion).toEqual({ latitud: 40.4, longitud: -3.7, lugar: 'Plaza', direccion: 'Calle' });
  });
  it('lee los mensajes de servicio y guarda sus datos', () => {
    const m = leer({
      id: 1, type: 'service', date: '2026-09-01T10:00:00', date_unixtime: String(INICIO), actor: 'Laia', actor_id: 'user1',
      action: 'edit_group_title', title: 'Nombre nuevo', members: ['Marc'], text: '', text_entities: [],
    });
    expect(m).toMatchObject({
      clase: 'servicio', remitente: { nombre: 'Laia', id: 'user1' }, servicio: { accion: 'edit_group_title' },
      extra: { title: 'Nombre nuevo', members: ['Marc'] }, desconocidos: [],
    });
  });
  it('admite mensajes no exportables, sin fecha ni remitente', () => {
    expect(leer({ id: 5, type: 'unsupported' })).toMatchObject({ id: 5, clase: 'no_admitido', fecha: null, remitente: null });
  });
});

describe('mensajes enriquecidos', () => {
  it('extrae el texto y los archivos de los bloques', () => {
    const plano = (text: unknown) => ({ type: 'plain', text });
    const m = leer(mensaje(1, {
      text: undefined, text_entities: undefined,
      rich_message: { rtl: false, part: false, blocks: [
        { type: 'heading', level: 1, text: { type: 'concat', text: [plano('Título '), { type: 'bold', text: plano('fuerte') }] } },
        { type: 'list', items: [{ content: 'text', text: plano('uno') }, { content: 'blocks', blocks: [{ type: 'paragraph', text: plano('dos') }] }] },
        { type: 'photo', photo: 'photos/a.jpg', photo_file_size: 5, spoiler: true, caption: { text: plano('pie') } },
        { type: 'video', file_skip_reason: 'file_size', media_type: 'video_file', file_name: 'v.mp4' },
        { type: 'table', rows: [{ cells: [{ text: plano('celda') }] }] },
      ] },
    }));
    expect(textoPlano(m.texto)).toBe('Título fuerte\nuno\ndos\npie\ncelda');
    expect(m.adjuntos).toMatchObject([
      { clase: 'foto', estado: 'disponible', tamano: 5, spoiler: true },
      { clase: 'video', estado: 'demasiado_grande', nombre: 'v.mp4' },
    ]);
    expect(m.extra).toHaveProperty('rich_message');
    expect(m.desconocidos).toEqual([]);
  });
  it('aguanta un anidamiento abusivo', () => {
    let bloque: Crudo = { type: 'quote', text: { type: 'plain', text: 'fondo' } };
    for (let i = 0; i < 3000; i++) bloque = { type: 'quote', blocks: [bloque] };
    expect(leer(mensaje(1, { rich_message: { blocks: [bloque] } })).texto).toEqual([]);
  });
});

describe('datos inesperados', () => {
  it('conserva y avisa de los campos desconocidos', () => {
    const m = leer(mensaje(1, { campo_nuevo: { a: 1 }, paid_stars_amount: 5 }));
    expect(m.extra).toEqual({ campo_nuevo: { a: 1 }, paid_stars_amount: 5 });
    expect(m.desconocidos).toEqual(['campo_nuevo']);
  });
  it('no se rompe con tipos equivocados ni altera prototipos', () => {
    const raro = JSON.parse(
      '{"id":"7","type":3,"date":[],"from":{},"text":9,"text_entities":{},"photo":{},"file":5,"poll":[],"reactions":[null,1,{}],' +
        '"inline_bot_buttons":[null,[2]],"todo_list":"x","rich_message":null,"__proto__":{"contaminado":true}}',
    ) as Crudo;
    const m = leer(raro);
    expect(m).toMatchObject({ id: 7, clase: 'mensaje', fecha: null, texto: [], adjuntos: [] });
    expect(({} as Crudo)['contaminado']).toBeUndefined();
    expect((m.extra as Crudo)['contaminado']).toBeUndefined();
  });
});
