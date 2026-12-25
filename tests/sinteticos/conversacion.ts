import { INICIO, chat, fechaLocal, mensaje, type Crudo } from './generador.ts';
import { png, tgs, wav } from './medios.ts';

const DIA = 86_400;
const plano = (text: string) => ({ type: 'plain', text });
const conEntidades = (...entidades: Crudo[]): Crudo => ({ text: entidades, text_entities: entidades });
const enDia = (id: number, dia: number, campos: Crudo = {}): Crudo => {
  const unix = INICIO + dia * DIA + id * 60;
  return mensaje(id, { date: fechaLocal(unix), date_unixtime: String(unix), ...campos });
};

const LARGO = 'Texto de relleno para que la conversación tenga alturas distintas. ';

/** Un grupo con todo lo que sabe enseñar el lector, entre mensajes corrientes. */
export const CONVERSACION: Crudo = chat(
  [
    { id: 1, type: 'service', date: fechaLocal(INICIO), date_unixtime: String(INICIO), actor: 'Laia Ejemplo', actor_id: 'user1000', action: 'create_group', title: 'Vecinos sintéticos', members: ['Marc Prueba', null], text: '', text_entities: [] },
    enDia(
      2,
      0,
      conEntidades(
        plano('Formato: '),
        { type: 'bold', text: 'negrita' },
        plano(' y '),
        { type: 'italic', text: 'cursiva' },
        plano(', '),
        { type: 'text_link', text: 'banco-seguro.example', href: 'https://otro-sitio.example/entrar' },
        plano(', '),
        { type: 'text_link', text: 'trampa', href: 'javascript:document.title=3' },
        plano(' y el final es '),
        { type: 'spoiler', text: 'el mayordomo' },
      ),
    ),
    enDia(3, 0, { reply_to_message_id: 2, text: 'Respuesta corta', edited: fechaLocal(INICIO + 900), edited_unixtime: String(INICIO + 900) }),
    enDia(4, 0, { text: 'Reunión el jueves', from: 'Marc Prueba', from_id: 'user1001', forwarded_from: 'Canal de avisos', reactions: [{ type: 'emoji', count: 3, emoji: '👍', recent: [{ from: 'Laia Ejemplo', from_id: 'user1000', date: fechaLocal(INICIO) }] }] }),
    enDia(5, 0, { text: 'Y otra cosa más', from: 'Marc Prueba', from_id: 'user1001' }),
    enDia(6, 0, { text: '', photo: 'photos/azul.png', photo_file_size: 300, width: 64, height: 64 }),
    enDia(7, 0, { text: 'La misma foto', photo: 'photos/copia.png', photo_file_size: 300, width: 64, height: 64 }),
    enDia(8, 0, { text: '', file: 'voice_messages/audio_1.wav', media_type: 'voice_message', mime_type: 'audio/wav', duration_seconds: 1 }),
    enDia(9, 0, { text: '', file: 'files/Presupuesto año.pdf', file_name: 'Presupuesto año.pdf', file_size: 2048 }),
    enDia(10, 0, { text: '', file: '(File exceeds maximum size. Change data exporting settings to download.)', media_type: 'video_file', file_name: 'boda.mp4' }),
    enDia(11, 0, { text: '', file: 'stickers/pegatina.tgs', media_type: 'sticker', width: 512, height: 512 }),
    enDia(12, 0, { text: '', poll: { question: '¿Pintamos el portal?', closed: false, total_voters: 4, answers: [{ text: 'Sí', voters: 3, chosen: true }, { text: 'No', voters: 1, chosen: false }] } }),
    enDia(13, 0, { text: '', location_information: { latitude: 41.5, longitude: 2.25 } }),
    enDia(14, 0, { text: '', contact_information: { first_name: 'Fontanería', last_name: 'Inventada', phone_number: '+00 000' } }),
    enDia(15, 0, { reply_to_message_id: 9999, text: 'Responde a uno que no está' }),
    { id: 16, type: 'service', date: fechaLocal(INICIO + 960), date_unixtime: String(INICIO + 960), actor: 'Marc Prueba', actor_id: 'user1001', action: 'pin_message', message_id: 4, text: '', text_entities: [] },
    ...Array.from({ length: 984 }, (_, i) => enDia(i + 17, Math.floor(i / 100) * 2 + 2, { text: `Mensaje corriente ${i + 17}. ${LARGO.repeat(i % 5)}` })),
    enDia(1001, 30, { reply_to_message_id: 2, text: 'El último responde al segundo' }),
  ],
  { name: 'Vecinos sintéticos' },
);

export const ADJUNTOS_CONVERSACION: Record<string, Buffer> = {
  'photos/azul.png': png(0, 77, 152),
  'photos/copia.png': png(0, 77, 152),
  'voice_messages/audio_1.wav': wav(),
  'files/Presupuesto año.pdf': Buffer.from('pdf'),
  'stickers/pegatina.tgs': tgs(),
};
