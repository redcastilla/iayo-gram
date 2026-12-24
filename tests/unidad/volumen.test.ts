import { describe, expect, it } from 'vitest';
import { indexarJson, leerLote } from '../../src/formatos/json/escaner.ts';
import { normalizarMensaje } from '../../src/formatos/json/mensajes.ts';
import { AlmacenChat } from '../../src/worker/almacen.ts';
import { chatEnorme } from '../sinteticos/generador.ts';

/** Longitud máxima de una cadena en Chrome y Edge: leer el archivo entero como texto fallaría. */
const LIMITE_CADENA = 2 ** 29 - 24;

describe('un único chat enorme', () => {
  it('abre un chat mayor que la cadena más larga posible', async () => {
    const { lector, mensajes } = chatEnorme(LIMITE_CADENA + 20_000_000);
    expect(lector.tamano).toBeGreaterThan(LIMITE_CADENA);

    const { chats, incompleto } = await indexarJson(lector);
    expect(incompleto).toBe(false);
    expect(chats).toHaveLength(1);
    const [enorme] = chats;
    expect(enorme!.mensajes).toBe(mensajes);

    const contexto = { buscar: () => null };
    const almacen = await AlmacenChat.crear('0', {
      paginas: enorme!.lotes.length,
      async leer(pagina) {
        const { mensajes: crudos, danados } = await leerLote(lector, enorme!.lotes[pagina]!);
        return { mensajes: crudos.map((m) => normalizarMensaje(m, contexto)), danados, camposDesconocidos: [] };
      },
    });
    expect(almacen.ficha.mensajes).toBe(mensajes);
    expect(almacen.ficha.participantes).toHaveLength(4);
    expect(almacen.ficha.avisos).toEqual([]);

    // Acceso directo al final y a la mitad sin volver a leer el resto.
    const [ultimo] = await almacen.mensajes(mensajes - 1, mensajes);
    expect(ultimo!.id).toBe(2000);
    expect((await almacen.mensajes(mensajes / 2 - 1, mensajes / 2 + 1)).map((m) => m.id)).toHaveLength(2);
  });
});
