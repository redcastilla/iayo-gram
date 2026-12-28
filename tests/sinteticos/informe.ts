import { createHash } from 'node:crypto';
import { INICIO, aJson, chat, fechaLocal, type Crudo } from './generador.ts';
import { png, wav } from './medios.ts';

const LAIA = { from: 'Laia Ejemplo', from_id: 'user1000' };
const MARC = { from: 'Marc Prueba', from_id: 'user1001' };
const INES = { from: 'Инна Выдуманная', from_id: 'user1002' };

const plano = (text: string): Crudo => ({ type: 'plain', text });
const partes = (...entidades: Crudo[]): Crudo => ({ text: entidades, text_entities: entidades });
const texto = (t: string): Crudo => ({ text: t, text_entities: t ? [plano(t)] : [] });
const hacia = (minutos: number): Crudo => ({ date: fechaLocal(INICIO + minutos * 60), date_unixtime: String(INICIO + minutos * 60) });
const de = (id: number, minutos: number, quien: Crudo, campos: Crudo): Crudo => ({ id, type: 'message', ...hacia(minutos), ...quien, ...texto(''), ...campos });
const aviso = (id: number, minutos: number, quien: Crudo, campos: Crudo): Crudo => ({ id, type: 'service', ...hacia(minutos), actor: quien['from'], actor_id: quien['from_id'], text: '', text_entities: [], ...campos });

const CONTRATO = Buffer.from('%PDF-1.4\n% Contrato inventado para el ejemplo\n');
const HUELLA_CONTRATO = createHash('sha256').update(CONTRATO).digest('hex');

/** Los adjuntos de la conversación. `files/video_visita.mp4` se cita, pero no está. */
export const ADJUNTOS_INFORME: Record<string, Buffer> = {
  'photos/photo_1@01-09-2026_10-06-00.jpg': png(217, 183, 121),
  'photos/photo_1@01-09-2026_10-06-00_thumb.jpg': png(217, 183, 121, 16),
  'files/Contrato alquiler (borrador).pdf': CONTRATO,
  'voice_messages/audio_1@02-09-2026_09-20-00.wav': wav(),
  'files/notas sueltas.txt': Buffer.from('Este archivo no lo cita ningún mensaje.'),
};

/** Un alquiler inventado. Los dominios y las IP son de los reservados para ejemplos. */
export const CHAT_INFORME: Crudo = chat(
  [
    aviso(101, 0, LAIA, { action: 'create_group', title: 'Piso de ejemplo', members: ['Marc Prueba', 'Инна Выдуманная'] }),
    de(102, 2, LAIA, texto('Hola a los dos 👋. Abro este grupo para hablar del alquiler del piso.')),
    de(103, 4, MARC, partes(plano('El anuncio es '), { type: 'link', text: 'https://pisos.example/anuncio/4821?ref=chat' }, plano('. ¿Os parece bien el precio?'))),
    de(104, 6, MARC, { ...texto('Esta es la foto del salón'), photo: 'photos/photo_1@01-09-2026_10-06-00.jpg', photo_file_size: 180, width: 64, height: 64 }),
    de(105, 9, INES, { ...texto('Me gusta. ¿Se puede visitar el jueves?'), reply_to_message_id: 104, reactions: [{ type: 'emoji', count: 2, emoji: '👍' }] }),
    de(106, 15, LAIA, { ...partes(plano('El jueves a las '), { type: 'bold', text: '18:30' }, plano('. La fianza son 900 €.')), edited: fechaLocal(INICIO + 1200), edited_unixtime: String(INICIO + 1200) }),
    de(107, 31, MARC, { poll: { question: '¿Quién va a la visita?', closed: false, total_voters: 3, answers: [{ text: 'Voy', voters: 2, chosen: true }, { text: 'No puedo', voters: 1, chosen: false }] } }),
    de(108, 1400, MARC, { file: '(File exceeds maximum size. Change data exporting settings to download.)', file_name: 'video_visita.mp4', media_type: 'video_file', mime_type: 'video/mp4', duration_seconds: 95 }),
    de(109, 1402, INES, { ...texto('En ese vídeo no se oye nada. Os mando un audio.') }),
    de(110, 1403, INES, { file: 'voice_messages/audio_1@02-09-2026_09-20-00.wav', media_type: 'voice_message', mime_type: 'audio/wav', duration_seconds: 1 }),
    de(111, 1500, LAIA, { ...texto('Borrador del contrato'), file: 'files/Contrato alquiler (borrador).pdf', file_name: 'Contrato alquiler (borrador).pdf', mime_type: 'application/pdf', file_size: CONTRATO.length }),
    de(112, 1502, LAIA, texto(`Su SHA-256 es ${HUELLA_CONTRATO}, para que comprobéis que es el mismo.`)),
    de(113, 2900, MARC, {
      forwarded_from: 'Avisos inventados',
      ...partes(plano('Para reservar, paga hoy en '), { type: 'text_link', text: 'pisos.example/reserva', href: 'http://203.0.113.45/pago?id=4821' }, plano('. Última oportunidad.')),
    }),
    de(114, 2904, INES, { ...texto('Cuidado: ese enlace no va a la web del anuncio. Responde desde 2001:db8::7a y el correo es de cobros@reservas-rapidas.example'), reply_to_message_id: 113 }),
    de(115, 2910, LAIA, partes(plano('No paguéis nada. La clave del portal es '), { type: 'spoiler', text: 'girasol' }, plano('. La contraseña del wifi la doy en persona.'))),
    de(116, 2915, MARC, { location_information: { latitude: 40.0, longitude: -3.5 }, place_name: 'Plaza Inventada', address: 'Calle de Ejemplo, 1' }),
    de(117, 2920, LAIA, { ...texto('El informe viejo tenía el MD5 9e107d9d372bb6826bd81d3542a419d6'), reply_to_message_id: 90 }),
    aviso(118, 2925, LAIA, { action: 'pin_message', message_id: 115 }),
  ],
  { name: 'Piso de ejemplo', id: 777001 },
);

export const archivosDeInforme = (): Record<string, Buffer> => ({ 'result.json': Buffer.from(aJson(CHAT_INFORME)), ...ADJUNTOS_INFORME });
