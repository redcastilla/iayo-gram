import { describe, expect, it } from 'vitest';
import type { ResumenChat } from '../../src/modelo/tipos.ts';
import { SIN_FILTRO, filtrarChats, nombreDeChat } from '../../src/ui/selector.ts';

const uno = (clave: string, nombre: string | null, tipo: ResumenChat['tipo'], mensajes: number | null = 1): ResumenChat => ({
  clave, nombre, tipo, mensajes, id: null, abandonado: false,
});
const CHATS = [
  uno('a', null, 'saved_messages', 5),
  uno('b', 'Excursión a Ávila', 'private_supergroup', 90),
  uno('c', 'excursion 10', 'grupo', null),
  uno('d', 'Excursión 9', 'canal', 7),
  uno('e', null, 'canal', 3),
  uno('f', null, 'personal_chat', 2),
];
const claves = (cambios: Partial<typeof SIN_FILTRO>) => filtrarChats(CHATS, { ...SIN_FILTRO, ...cambios }).map((c) => c.clave).join('');

describe('selector de chats', () => {
  it('busca sin acentos ni mayúsculas y con varias palabras', () => {
    expect(claves({ busqueda: 'EXCURSION' })).toBe('bcd');
    expect(claves({ busqueda: ' avila  excur ' })).toBe('b');
    expect(claves({ busqueda: 'guardados' })).toBe('a');
    expect(claves({ busqueda: '.*' })).toBe('');
  });
  it('filtra por tipo, venga del JSON o del HTML', () => {
    expect(claves({ grupo: 'grupos' })).toBe('bc');
    expect(claves({ grupo: 'canales', busqueda: '9' })).toBe('d');
  });
  it('ordena sin alterar la lista original', () => {
    expect(claves({ orden: 'nombre', busqueda: 'excursion' })).toBe('dcb');
    expect(claves({ orden: 'mensajes' })).toBe('bdaefc');
    expect(claves({})).toBe('abcdef');
  });
  it('nombra los chats sin nombre', () => {
    expect(CHATS.map(nombreDeChat)).toEqual(['Mensajes guardados', 'Excursión a Ávila', 'excursion 10', 'Excursión 9', 'Canal eliminado', 'Cuenta eliminada']);
  });
});
