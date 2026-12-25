import { describe, expect, it } from 'vitest';
import { normalizarMensaje } from '../../src/formatos/json/mensajes.ts';
import { textoBuscable } from '../../src/modelo/mensajes.ts';
import { palabrasDe, tramosDe } from '../../src/modelo/texto.ts';
import { esPropio, extractoDe, fraseDeServicio, iniciales, resumenDe, sigueA } from '../../src/ui/lector.ts';
import { origenDe } from '../../src/fuentes/entrada.ts';
import { Servicio } from '../../src/worker/servicio.ts';
import { aJson, chat, cuenta, mensaje, type Crudo } from '../sinteticos/generador.ts';

const leer = (crudo: Crudo) => normalizarMensaje(crudo, { buscar: () => null });
const marcado = (texto: string, busqueda: string) => tramosDe(texto, palabrasDe(busqueda)).map(([a, b]) => texto.slice(a, b));

describe('resaltado', () => {
  it('encuentra lo escrito con acentos, mayúsculas y emojis, sin partir caracteres', () => {
    expect(marcado('La Reunión de reuniones', 'reunion')).toEqual(['Reunión', 'reunion']);
    expect(marcado('Reunio\u0301n', 'reunión')).toEqual(['Reunio\u0301n']);
    expect(marcado('va 👩‍👩‍👧 y 👍🏽 fin', '👍 FIN')).toEqual(['👍', 'fin']);
    expect(marcado('İstanbul y más', 'mas')).toEqual(['más']);
  });
  it('une los tramos que se solapan y no falla sin nada que buscar', () => {
    expect(marcado('banana', 'ban anan')).toEqual(['banan']);
    expect(marcado('banana', '   ')).toEqual([]);
    expect(marcado('', 'a')).toEqual([]);
  });
});

describe('mensajes del lector', () => {
  it('sabe cuáles son propios solo en un chat personal con identificadores', () => {
    const suyo = leer(mensaje(1, { from_id: 'user55' }));
    const mio = leer(mensaje(2, { from_id: 'user1' }));
    const personal = { tipo: 'personal_chat', id: '55' } as const;
    expect([suyo, mio].map((m) => esPropio(m, personal))).toEqual([false, true]);
    expect(esPropio(mio, { tipo: 'private_group', id: '55' })).toBe(false);
    expect(esPropio(mio, { tipo: 'personal_chat', id: null })).toBe(false);
  });
  it('agrupa los seguidos de la misma persona, el mismo día y sin mucho rato entre ellos', () => {
    const de = (id: number, campos: Crudo = {}) => leer(mensaje(id, { from: 'A', from_id: 'user1', ...campos }));
    expect(sigueA(de(2), de(1))).toBe(true);
    expect(sigueA(de(30), de(1))).toBe(false);
    expect(sigueA(de(2, { from_id: 'user2' }), de(1))).toBe(false);
    expect(sigueA(de(2, { forwarded_from: 'Otra' }), de(1))).toBe(false);
    expect(sigueA(de(2), undefined)).toBe(false);
  });
  it('escribe los mensajes de servicio, también los que no conoce', () => {
    const servicio = (campos: Crudo) =>
      fraseDeServicio(leer({ id: 1, type: 'service', date_unixtime: '1788249600', date: '2026-09-01T10:00:00', actor: 'Ana $& {titulo}', actor_id: 'user1', text: '', text_entities: [], ...campos }));
    expect(servicio({ action: 'edit_group_title', title: 'Nuevo' })).toBe('Ana $& {titulo} cambió el nombre del grupo a «Nuevo»');
    expect(servicio({ action: 'invite_members', members: ['B', null] })).toBe('Ana $& {titulo} añadió a B, Cuenta eliminada');
    expect(servicio({ action: 'accion_del_futuro' })).toBe('Ana $& {titulo}: accion del futuro');
    expect(servicio({ action: 'toString' })).toBe('Ana $& {titulo}: toString');
  });
  it('resume sin destapar lo oculto y recorta alrededor de lo buscado sin partir emojis', () => {
    const oculto = leer(mensaje(1, { text: '', text_entities: [{ type: 'spoiler', text: 'secreto' }] }));
    expect(resumenDe(oculto)).toBe('▒▒▒▒▒▒▒');
    const largo = leer(mensaje(2, { text: `${'👍'.repeat(300)} aguja ${'x'.repeat(400)}` }));
    const extracto = extractoDe(largo, ['aguja']);
    expect(extracto.startsWith('…👍')).toBe(true);
    expect(extracto).toContain('aguja');
    expect([...extracto].length).toBeLessThan(230);
    expect(extracto).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
  });
  it('saca las iniciales y busca en todo lo que se ve', () => {
    expect(['Ana de la Ó', 'solo', '👍', null].map((nombre) => iniciales({ id: null, nombre }))).toEqual(['AÓ', 'S', '?', '?']);
    const texto = textoBuscable(leer(mensaje(1, { text: 'Hola', file: 'files/Año.pdf', file_name: 'Año.pdf', poll: { question: '¿Sí?', closed: false, total_voters: 0, answers: [{ text: 'Quizá', voters: 0, chosen: false }] } })));
    for (const parte of ['hola', 'marc prueba', 'ano.pdf', '¿si?', 'quiza']) expect(texto).toContain(parte);
  });
});

const suelto = (contenido: string) => origenDe([{ ruta: 'Chat/result.json', archivo: new File([contenido], 'result.json') }]);

describe('posiciones y búsqueda en el Worker', () => {
  const DIA = 86_400;
  const en = (id: number, dia: number, campos: Crudo = {}): Crudo => {
    const base = mensaje(id, campos);
    const unix = Number(base['date_unixtime']) + dia * DIA;
    return { ...base, date_unixtime: String(unix), date: new Date((unix + 7200) * 1000).toISOString().slice(0, 19) };
  };
  it('encuentra por identificador, por día y por texto', async () => {
    const servicio = new Servicio({ pagina: async () => null, indice: async () => null });
    await servicio.abrir(suelto(aJson(chat([en(10, 0), en(20, 0, { text: 'Avería' }), en(30, 5), en(41, 9, { text: 'otra averia' })]))));
    const c = '0-0';
    expect((await servicio.porId(c, [41, 999, 10, 41])).map((s) => [s.posicion, s.mensaje.id])).toEqual([[0, 10], [3, 41]]);
    const dia = Math.floor(Date.UTC(2026, 8, 1) / 1000 / DIA);
    expect(await Promise.all([-3, 0, 1, 5, 6, 50].map((d) => servicio.posicionDeDia(c, dia + d)))).toEqual([0, 0, 2, 2, 3, 3]);
    expect(await servicio.buscar(c, 'AVERIA', null)).toEqual([1, 3]);
    expect(await servicio.buscar(c, 'averia', 'user1001')).toEqual([3]);
    expect(await servicio.buscar(c, '', 'user1000')).toEqual([1]);
    expect(await servicio.buscar(c, '  ', null)).toEqual([]);
  });
  it('busca en todos los chats sin cerrar el que está abierto, y se puede cancelar', async () => {
    const servicio = new Servicio({ pagina: async () => null, indice: async () => null });
    const muchos = chat(Array.from({ length: 5 }, (_, i) => mensaje(i + 1, { text: `aguja ${i}` })), { name: 'Muchos' });
    await servicio.abrir(suelto(aJson(cuenta([chat([mensaje(1)]), muchos], [chat([mensaje(1, { text: 'Aguja' })])]))));
    await servicio.abrirChat('0-0');
    const hallados = await servicio.buscarEnTodo('aguja');
    expect(hallados.map((h) => [h.clave, h.total, h.primeros.map((p) => p.posicion)])).toEqual([['0-1', 5, [0, 1, 2]], ['0-2', 1, [0]]]);
    const control = new AbortController();
    control.abort();
    await expect(servicio.buscarEnTodo('aguja', { senal: control.signal })).rejects.toThrow();
    await expect(servicio.buscar('0-1', 'aguja', null, { senal: control.signal })).rejects.toThrow();
  });
});
