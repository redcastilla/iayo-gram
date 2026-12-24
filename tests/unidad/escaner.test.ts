import { describe, expect, it } from 'vitest';
import { indexarJson, leerLote, type OpcionesLectura } from '../../src/formatos/json/escaner.ts';
import { aBytes, chat, chatGrande, cuenta, lectorDe, mensaje, type Crudo } from '../sinteticos/generador.ts';

async function leerTodo(origen: unknown, opciones: OpcionesLectura = {}) {
  const lector = lectorDe(origen instanceof Uint8Array ? origen : aBytes(origen));
  const indice = await indexarJson(lector, opciones);
  const chats = [];
  for (const c of indice.chats) {
    const mensajes: Crudo[] = [];
    let danados = 0;
    for (const lote of c.lotes) {
      const leido = await leerLote(lector, lote);
      if (!danados && !leido.danados) expect(leido.mensajes).toHaveLength(lote.mensajes);
      mensajes.push(...leido.mensajes);
      danados += leido.danados;
    }
    chats.push({ datos: c.datos, abandonado: c.abandonado, cantidad: c.mensajes, mensajes, danados });
  }
  return { chats, incompleto: indice.incompleto };
}

const DIFICILES = [
  'llaves { } y corchetes [ ] sueltos }]}]',
  'comillas " y "messages": [{"id": 1}]',
  'barra final \\',
  'barra y comilla \\" y doble \\\\" fin',
  '"},{"id":99,"type":"message"},{"',
  'ñ á € 漢字 👩‍👩‍👧‍👦 🏴󠁧󠁢󠁥󠁮󠁧󠁿 \u2028 \u0000 \t \n',
  '',
];

describe('textos difíciles', () => {
  const mensajes = DIFICILES.map((text, i) => mensaje(i + 1, { text }));
  const original = chat(mensajes, { name: 'Nombre con "comillas", {llaves} y 👍 \\' });

  it('no confunde llaves ni comillas de los textos con la estructura', async () => {
    const { chats, incompleto } = await leerTodo(original);
    expect(incompleto).toBe(false);
    expect(chats).toHaveLength(1);
    expect(chats[0]!.datos).toEqual({ name: original['name'], type: 'private_group', id: 4242 });
    expect(chats[0]!.mensajes).toEqual(mensajes);
  });

  it('da lo mismo se corte por donde se corte, también en mitad de un carácter', async () => {
    const bytes = aBytes(original);
    // Con bloques de 1 a 64 bytes, cada carácter, escape y comilla acaba partido en algún caso.
    for (let tamanoBloque = 1; tamanoBloque <= 64; tamanoBloque++) {
      const { chats } = await leerTodo(bytes, { tamanoBloque, tamanoLote: 300 });
      expect(chats[0]!.datos['name'], `bloque ${tamanoBloque}`).toBe(original['name']);
      expect(chats[0]!.mensajes, `bloque ${tamanoBloque}`).toEqual(mensajes);
    }
  });

  it('acepta un único corte en cualquier byte', async () => {
    const bytes = aBytes(chat([mensaje(1, { text: 'a\\"€👍{' })], { name: '👍"' }));
    for (let tamanoBloque = 1; tamanoBloque < bytes.length; tamanoBloque++) {
      const { chats } = await leerTodo(bytes, { tamanoBloque });
      expect(chats[0]!.mensajes[0]!['text']).toBe('a\\"€👍{');
    }
  });

  it('entiende caracteres escritos como \\u', async () => {
    const json = '{"name":"\\u007b\\"\\ud83d\\udc4d","type":"personal_chat","id":1,"messages":[{"id":1,"text":"\\u0022\\u005d"}]}';
    const { chats } = await leerTodo(aBytes(json), { tamanoBloque: 3 });
    expect(chats[0]!.datos['name']).toBe('{"👍');
    expect(chats[0]!.mensajes[0]!['text']).toBe('"]');
  });
});

describe('lotes', () => {
  it('divide un único chat grande en lotes con mensajes completos', async () => {
    const datos = chatGrande(5000);
    const lector = lectorDe(aBytes(datos));
    const { chats } = await indexarJson(lector, { tamanoLote: 50_000 });
    expect(chats[0]!.lotes.length).toBeGreaterThan(20);
    for (const lote of chats[0]!.lotes) expect(lote.fin - lote.inicio).toBeLessThan(52_000);
    const { chats: leidos } = await leerTodo(datos, { tamanoLote: 50_000, tamanoBloque: 7777 });
    expect(leidos[0]!.mensajes).toEqual(datos['messages']);
  });

  it('descarta solo el mensaje dañado', async () => {
    const json = '{"type":"personal_chat","id":1,"messages":[{"id":1},{"id":tru},{"id":3,"text":"}"}]}';
    const { chats } = await leerTodo(aBytes(json));
    expect(chats[0]!.mensajes.map((m) => m['id'])).toEqual([1, 3]);
    expect(chats[0]!.danados).toBe(1);
  });
});

describe('cuenta completa', () => {
  it('encuentra los chats y los abandonados, y nada más', async () => {
    const datos = cuenta(
      [chat([mensaje(1)], { name: 'Uno', id: 1 }), chat([], { name: null, id: 2 }), chat([mensaje(2), mensaje(3)], { id: 3 })],
      [chat([mensaje(4)], { name: 'Antiguo', id: 4 })],
    );
    for (const tamanoBloque of [1, 13, 4096]) {
      const { chats } = await leerTodo(datos, { tamanoBloque });
      expect(chats.map((c) => [c.datos['id'], c.cantidad, c.abandonado])).toEqual([
        [1, 1, false],
        [2, 0, false],
        [3, 2, false],
        [4, 1, true],
      ]);
      expect(chats[1]!.datos['name']).toBeNull();
    }
  });

  it('admite los datos del chat después de los mensajes y la marca BOM', async () => {
    const json = '\uFEFF{"messages":[{"id":1}],"id":5,"type":"bot_chat","name":"Al final"}';
    const { chats } = await leerTodo(aBytes(json), { tamanoBloque: 5 });
    expect(chats[0]!.datos).toEqual({ id: 5, type: 'bot_chat', name: 'Al final' });
  });
});

describe('archivos con problemas', () => {
  it('conserva los mensajes completos de un archivo cortado', async () => {
    const bytes = aBytes(chat([mensaje(1), mensaje(2), mensaje(3)]));
    const { chats, incompleto } = await leerTodo(bytes.slice(0, bytes.length - 60));
    expect(incompleto).toBe(true);
    expect(chats[0]!.mensajes).toEqual([mensaje(1), mensaje(2)]);
  });

  it.each(['', '   ', '[1,2]', 'hola', '{"a":1]', '{} {}', '\uFFFD\u0000'])('rechaza %j', async (texto) => {
    await expect(leerTodo(aBytes(texto))).rejects.toMatchObject({ codigo: 'json_no_valido' });
  });

  it('no encuentra chats en un JSON ajeno', async () => {
    expect((await leerTodo({ lista: [{ messages: [{ id: 1 }] }] })).chats).toEqual([]);
  });

  it('se puede cancelar', async () => {
    const control = new AbortController();
    const lectura = indexarJson(lectorDe(aBytes(chatGrande(2000))), {
      tamanoBloque: 1000,
      senal: control.signal,
      alProgresar: () => control.abort(),
    });
    await expect(lectura).rejects.toMatchObject({ codigo: 'cancelado' });
  });
});
