/** Datos inventados con la forma que escribe Telegram Desktop. Ninguno procede de una exportación real. */
import type { LectorBytes } from '../../src/formatos/json/escaner.ts';

export type Crudo = Record<string, unknown>;

const PERSONAS = ['Laia Ejemplo', 'Marc Prueba', 'Inés Ficticia', 'Óscar Inventado'];
/** 1 de septiembre de 2026, 08:00 UTC (10:00 en Madrid). */
export const INICIO = Date.UTC(2026, 8, 1, 8) / 1000;

export const fechaLocal = (unix: number, desfase = 120): string =>
  new Date((unix + desfase * 60) * 1000).toISOString().slice(0, 19);

export function mensaje(id: number, campos: Crudo = {}): Crudo {
  const unix = INICIO + id * 60;
  const quien = id % PERSONAS.length;
  const texto = typeof campos['text'] === 'string' ? campos['text'] : `Mensaje de prueba ${id}`;
  return {
    id,
    type: 'message',
    date: fechaLocal(unix),
    date_unixtime: String(unix),
    from: PERSONAS[quien],
    from_id: `user${1000 + quien}`,
    text: texto,
    text_entities: texto ? [{ type: 'plain', text: texto }] : [],
    ...campos,
  };
}

export const chat = (messages: Crudo[], campos: Crudo = {}): Crudo => ({
  name: 'Grupo sintético',
  type: 'private_group',
  id: 4242,
  ...campos,
  messages,
});

export const cuenta = (chats: Crudo[], abandonados: Crudo[] = []): Crudo => ({
  about: 'Exportación sintética con "comillas" y {llaves}.',
  personal_information: { user_id: 1, first_name: 'Persona', bio: '{"messages": [' },
  contacts: { about: '', list: [{ first_name: 'A', messages: [{ id: 1 }] }] },
  chats: { about: 'Lista [de] chats', list: chats },
  ...(abandonados.length ? { left_chats: { about: '', list: abandonados } } : {}),
});

/** Telegram Desktop sangra con un espacio. */
export const aJson = (valor: unknown): string => JSON.stringify(valor, null, 1);
export const aBytes = (valor: unknown): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(typeof valor === 'string' ? valor : aJson(valor));

export function lectorDe(bytes: Uint8Array): LectorBytes {
  return { tamano: bytes.length, leer: async (a, b) => bytes.slice(a, b) };
}

export function chatGrande(cantidad: number): Crudo {
  return chat(
    Array.from({ length: cantidad }, (_, i) =>
      i % 20 === 0
        ? mensaje(i + 1, {
            text: '',
            photo: `photos/photo_${i + 1}@01-09-2026_10-00-00.jpg`,
            photo_file_size: 1000,
            width: 800,
            height: 600,
          })
        : mensaje(i + 1, { text: `Texto ${i + 1}: ¿llaves {"a": [1, 2]} y "comillas"? 👩‍👩‍👧 \\ fin` }),
    ),
  );
}

/**
 * Un único chat de cualquier tamaño, generado al leerlo: no ocupa memoria ni disco. Repite un mismo tramo
 * de mensajes hasta alcanzar los bytes pedidos.
 */
export function chatEnorme(bytesMinimos: number): { lector: LectorBytes; mensajes: number } {
  const porTramo = 2000;
  const tramo = aBytes(
    Array.from({ length: porTramo }, (_, i) => aJson(mensaje(i + 1, { text: `{"[ñ👍\\" ${'x'.repeat(200)}` }))).join(',\n'),
  );
  const cabecera = aBytes('{"name":"Enorme","type":"private_supergroup","id":7,"messages":[\n');
  const coma = aBytes(',\n');
  const pie = aBytes('\n]}');
  const paso = tramo.length + coma.length;
  const tramos = Math.ceil(bytesMinimos / paso);
  const finMensajes = cabecera.length + tramos * paso - coma.length;
  const lector: LectorBytes = {
    tamano: finMensajes + pie.length,
    async leer(inicio, fin) {
      const salida = new Uint8Array(fin - inicio);
      const poner = (parte: Uint8Array, donde: number) => {
        const a = Math.max(inicio, donde);
        const b = Math.min(fin, donde + parte.length);
        if (a < b) salida.set(parte.subarray(a - donde, b - donde), a - inicio);
      };
      poner(cabecera, 0);
      const primero = Math.max(0, Math.floor((inicio - cabecera.length) / paso));
      const ultimo = Math.min(tramos - 1, Math.floor((fin - cabecera.length) / paso));
      for (let i = primero; i <= ultimo; i++) {
        const donde = cabecera.length + i * paso;
        poner(tramo, donde);
        if (i < tramos - 1) poner(coma, donde + tramo.length);
      }
      poner(pie, finMensajes);
      return salida;
    },
  };
  return { lector, mensajes: tramos * porTramo };
}
