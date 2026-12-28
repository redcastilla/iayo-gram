import { chat, fechaLocal, type Crudo } from './generador.ts';
import { wav } from './medios.ts';

/**
 * Un grupo de senderismo inventado, para las capturas del README. Las personas no existen, los lugares tampoco, y las
 * fotos son dibujos que crea `scripts/capturas.mts`.
 */
const PERSONAS = [
  ['Lucía Ejemplo', 'user2001'],
  ['Marc Prueba', 'user2002'],
  ['Aina Inventada', 'user2003'],
  ['Óscar Ficticio', 'user2004'],
  ['Vera Muestra', 'user2005'],
] as const;
const PRIMERO = Date.UTC(2026, 2, 2, 7) / 1000;
const DIA = 86_400;

const FRASES = [
  '¿Quién se apunta el domingo?',
  'Yo voy, y llevo la cafetera ☕',
  'La ruta del barranco está preciosa ahora mismo',
  'Llevad agua de sobra, que en la cima no hay fuente',
  'He mirado el tiempo y da sol todo el fin de semana ☀️',
  'Quedamos en la plaza a las ocho',
  'Me duelen las piernas, pero mereció la pena 😂',
  'El sendero de la ermita es más corto y tiene sombra',
  'Puedo llevar a dos personas en el coche',
  '¿Paramos a comer en el refugio?',
  'Perfecto, me encargo de reservar mesa',
  'Que nadie se olvide de las botas',
  'La próxima ruta la elige Vera 🎉',
  'Subimos despacio, que no hay prisa',
  'Desde la cima se veía el mar',
  'Gracias por organizarlo todo ❤️',
];
export const FOTOS = ['amanecer en la cima', 'bosque del barranco', 'refugio nevado', 'laguna escondida', 'mirador del valle', 'atardecer de vuelta'];
export const rutaDeFoto = (i: number): string => `photos/${FOTOS[i]}.png`;

const plano = (text: string): Crudo => ({ type: 'plain', text });
const con = (...partes: Crudo[]): Crudo => ({ text: partes, text_entities: partes });

/** Siempre el mismo resultado: las capturas solo cambian si cambia la aplicación. */
function azar(): () => number {
  let x = 20260302;
  return () => (x = (x * 48271) % 2147483647) / 2147483647;
}

export function excursion(): Crudo {
  const n = azar();
  const mensajes: Crudo[] = [];
  const poner = (unix: number, quien: number, campos: Crudo) => {
    const [from, from_id] = PERSONAS[quien]!;
    mensajes.push({ id: mensajes.length + 1, type: 'message', date: fechaLocal(unix), date_unixtime: String(unix), from, from_id, text: '', text_entities: [], ...campos });
    return mensajes.length;
  };
  for (let dia = 0; dia < 180; dia++) {
    const finDeSemana = [4, 5, 6].includes(dia % 7);
    const cuantos = Math.floor(n() * (finDeSemana ? 14 : 5) * (0.5 + Math.sin(dia / 28) ** 2));
    const horas = Array.from({ length: cuantos }, () => (n() < 0.7 ? 11 + n() * 4.5 : n() * 13) * 3600).sort((a, b) => a - b);
    for (const h of horas) {
      const suyo = Math.floor(n() ** 1.6 * PERSONAS.length);
      const frase = FRASES[Math.floor(n() * FRASES.length)]!;
      poner(Math.round(PRIMERO + dia * DIA + h), suyo, {
        ...con(plano(frase)),
        ...(n() < 0.18 && { reactions: [{ type: 'emoji', count: 1 + Math.floor(n() * 4), emoji: ['👍', '❤️', '😂', '🔥'][Math.floor(n() * 4)] }] }),
        ...(n() < 0.12 && mensajes.length > 3 && { reply_to_message_id: mensajes.length - Math.floor(n() * 3) }),
      });
    }
  }
  // El último día, con un poco de todo.
  const hoy = PRIMERO + 181 * DIA;
  const en = (minutos: number) => hoy + minutos * 60;
  poner(en(0), 0, con(plano('Buenos días 👋 Resumen de la '), { type: 'bold', text: 'ruta del domingo' }, plano(': 12 km, 540 m de subida y comida en el refugio.')));
  const foto = poner(en(4), 1, { ...con(plano('Así estaba la cima al llegar')), photo: rutaDeFoto(0), width: 960, height: 640, reactions: [{ type: 'emoji', count: 4, emoji: '❤️' }, { type: 'emoji', count: 2, emoji: '🔥' }] });
  poner(en(9), 2, { ...con(plano('¡Qué maravilla! ¿La puedo usar para el cartel?')), reply_to_message_id: foto });
  poner(en(12), 1, con(plano('Claro. El mapa está en '), { type: 'link', text: 'https://rutas.example/cima' }));
  poner(en(20), 3, { poll: { question: '¿Adónde vamos la próxima vez?', closed: false, total_voters: 5, answers: [{ text: 'Laguna escondida', voters: 3, chosen: true }, { text: 'Bosque del barranco', voters: 2, chosen: false }] } });
  poner(en(26), 4, { file: 'voice_messages/audio_1.wav', media_type: 'voice_message', mime_type: 'audio/wav', duration_seconds: 1 });
  for (let i = 1; i < FOTOS.length; i++) poner(en(30 + i), i % PERSONAS.length, { photo: rutaDeFoto(i), width: 960, height: 640 });
  poner(en(40), 0, { ...con(plano('El plan de la próxima ruta')), file: 'files/plan de la ruta.pdf', file_name: 'plan de la ruta.pdf', mime_type: 'application/pdf' });
  poner(en(44), 2, con(plano('Me lo guardo. La sorpresa es '), { type: 'spoiler', text: 'chocolate con churros' }));
  return chat(mensajes, { name: 'Senderistas de ejemplo', type: 'private_group', id: 778001 });
}

/** Los adjuntos que no son fotos. */
export const OTROS_ADJUNTOS: Record<string, Buffer> = { 'voice_messages/audio_1.wav': wav(), 'files/plan de la ruta.pdf': Buffer.from('%PDF-1.4\n% Inventado\n') };
