import { describe, expect, it } from 'vitest';
import { diaDeLaSemana, finDe, inicioDe } from '../../src/analisis/calculo.ts';
import { esComun } from '../../src/analisis/comunes.ts';
import { cambio } from '../../src/analisis/csv.ts';
import { emojisEn, palabrasEn, textoContable } from '../../src/analisis/palabras.ts';
import { AJUSTES_INICIALES, SECCIONES, type Ajustes, type Condiciones, type Seccion } from '../../src/analisis/tipos.ts';
import { Servicio } from '../../src/worker/servicio.ts';
import { aJson, chat, mensaje, type Crudo } from '../sinteticos/generador.ts';
import { chatEnHtml } from '../sinteticos/html.ts';
import { interprete } from '../sinteticos/interprete.ts';

/** A las `hora` UTC de ese día, con la hora de Madrid en verano (dos más). */
const en = (fecha: string, hora = 10): Crudo => {
  const unix = Date.parse(`${fecha}T${String(hora).padStart(2, '0')}:15:00Z`) / 1000;
  return { date: new Date((unix + 7200) * 1000).toISOString().slice(0, 19), date_unixtime: String(unix) };
};
const dia = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`) / 86_400_000;
const de = (nombre: string | null, id: string): Crudo => ({ from: nombre, from_id: id });
const ANA = de('Ana Ficticia', 'user1');
const BEA = de('Bea Inventada', 'user2');

const DATOS = chat([
  { id: 1, type: 'service', ...en('2026-06-29'), actor: 'Ana Ficticia', actor_id: 'user1', action: 'create_group', title: 'x', text: '', text_entities: [] },
  mensaje(2, { ...ANA, ...en('2026-06-29'), text: 'Mañana la Reunión 🎉🎉' }),
  mensaje(3, { ...BEA, ...en('2026-06-29', 23), text: 'reunión, sí', reply_to_message_id: 2 }),
  mensaje(4, { ...ANA, ...en('2026-07-01'), text: '', photo: 'photos/a.jpg', reactions: [{ type: 'emoji', count: 3, emoji: '👍' }, { type: 'emoji', count: 1, emoji: '❤' }] }),
  mensaje(5, { ...ANA, ...en('2026-07-01'), text: 'Paella secreta', forwarded_from: 'Canal inventado', forwarded_from_id: 'channel9', reply_to_message_id: 2 }),
  mensaje(6, {
    ...BEA, ...en('2026-08-05'),
    text: [], text_entities: [
      { type: 'plain', text: 'Paella en ' }, { type: 'link', text: 'https://www.recetas.example/paella' }, { type: 'plain', text: ' o ' },
      { type: 'text_link', text: 'este sitio', href: 'https://recetas.example/otra' }, { type: 'plain', text: ' o escribe a ' }, { type: 'email', text: 'cocina@recetas.example' },
      { type: 'spoiler', text: 'azafrán' },
    ],
    file: 'files/a.pdf', reactions: [{ type: 'emoji', count: 2, emoji: '👍' }, { type: 'custom_emoji', count: 1, document_id: 'x' }],
  }),
  mensaje(7, { ...de(null, 'user3'), date: '1970-01-01T01:00:00', date_unixtime: '0', text: 'paella' }),
  { id: 8, type: 'unsupported' },
]);

async function abrir(datos: unknown = DATOS) {
  const servicio = new Servicio(interprete);
  const { chats } = await servicio.abrir({ tipo: 'archivos', archivos: [{ ruta: 'result.json', archivo: new File([aJson(datos)], 'result.json') }] });
  const clave = chats[0]!.clave;
  await servicio.abrirChat(clave);
  return {
    analizar: (cambios: Partial<Ajustes> = {}) => servicio.analizar(clave, { ...AJUSTES_INICIALES, ...cambios }),
    posiciones: (c: Partial<Condiciones>) => servicio.posicionesDe(clave, { rango: { tipo: 'todo' }, ...c }),
    csv: async (seccion: Seccion, cambios: Partial<Ajustes> = {}) =>
      Buffer.from(await (await servicio.cifras(clave, seccion, { ...AJUSTES_INICIALES, ...cambios })).arrayBuffer()).toString('utf8'),
    servicio, clave,
  };
}
const sueltas = (texto: string) => palabrasEn(textoContable([{ tipo: 'plain', texto }]));

describe('palabras', () => {
  it('no cuenta direcciones, dominios ni correos, aunque Telegram no los haya marcado', () => {
    expect(sueltas('Mira https://un-sitio.example/ruta?a=b#c y www.otro.es/x, o tienda.com. Escribe a ana.b@correo.cat ¡ya!')).toEqual(['mira', 'escribe', 'ya']);
    expect(sueltas('(web:https://a.example/b) MAYUS.COM ftp://c.example/d sub.dominio.co.uk/ruta')).toEqual(['web']);
    expect(textoContable([{ tipo: 'text_link', texto: 'banco.es', enlace: 'https://otro.example' }, { tipo: 'text_link', texto: 'pulsa aquí', enlace: 'https://otro.example' }]).trim()).toBe('pulsa aquí');
  });

  it('un punto sin espacio detrás no convierte dos palabras en un dominio', () => {
    expect(sueltas('Llegué al fin.Vale informe.pdf p.ej. 3.5')).toEqual(['llegué', 'al', 'fin', 'vale', 'informe', 'pdf', 'ej']);
  });

  it('respeta acentos, palabras partidas por el formato y el punto volado', () => {
    expect(palabrasEn(textoContable([{ tipo: 'bold', texto: 'Ca' }, { tipo: 'plain', texto: 'mión del col·legi' }]))).toEqual(['camión', 'del', 'col·legi']);
    expect(palabrasEn('ma\u006e\u0303ana')).toEqual(['mañana']);
  });

  it('deja fuera menciones, órdenes y lo oculto', () => {
    expect(textoContable([{ tipo: 'mention', texto: '@alguien' }, { tipo: 'bot_command', texto: '/ayuda' }, { tipo: 'spoiler', texto: 'final' }, { tipo: 'hashtag', texto: '#viaje' }]).trim()).toBe('#viaje');
  });

  it('cuenta los emojis compuestos como uno e iguala sus dos formas', () => {
    expect(emojisEn('👩‍👩‍👧 👍🏽 🇪🇸 1️⃣ ❤ ❤️ 5 # ©')).toEqual(['👩‍👩‍👧', '👍🏽', '🇪🇸', '1️⃣', '❤️', '❤️']);
  });

  it('conoce las palabras comunes de los siete idiomas', () => {
    for (const p of ['que', 'También', 'amb', 'the', 'avec', 'nicht', 'perché', 'não']) expect(esComun(p), p).toBe(true);
    for (const p of ['paella', 'reunión', 'gracias']) expect(esComun(p), p).toBe(false);
  });
});

describe('periodos', () => {
  it('las semanas empiezan en lunes, y los meses y años acaban donde toca', () => {
    expect(diaDeLaSemana(dia('2026-06-29'))).toBe(0);
    expect(inicioDe(dia('2026-07-05'), 'semana')).toBe(dia('2026-06-29'));
    expect(finDe(dia('2028-02-01'), 'mes')).toBe(dia('2028-03-01'));
    expect(finDe(inicioDe(dia('2026-07-05'), 'anyo'), 'anyo')).toBe(dia('2027-01-01'));
  });

  it('sin mensajes antes no hay porcentaje de cambio', () => {
    expect(cambio(0, 5)).toBeNull();
    expect(cambio(4, 1)).toBe(-75);
  });
});

describe('recuentos', () => {
  it('cuenta mensajes, personas, días y adjuntos, sin los avisos de servicio', async () => {
    const { analizar } = await abrir();
    const a = await analizar();
    expect([a.mensajes, a.participantes, a.diasActivos, a.adjuntos, a.sinFecha]).toEqual([6, 3, 4, 2, 1]);
    expect(a.fuera).toEqual({ servicio: 1, noAdmitidos: 1 });
    expect(a.participacion.primeros.map((p) => [p.nombre, p.mensajes])).toEqual([['Ana Ficticia', 3], ['Bea Inventada', 2], [null, 1]]);
    // En hora local, el mensaje de las 23:15 UTC es del día siguiente.
    expect(a.picos.primeros[0]).toEqual({ dia: dia('2026-07-01'), mensajes: 2 });
    expect(a.calor[1 * 24 + 1]).toBe(1);
    expect(a.calor.reduce((x, y) => x + y)).toBe(5);
    expect(a.evolucion.unidad).toBe('dia');
    expect(a.evolucion.grupos).toHaveLength(dia('2026-08-05') - dia('2026-06-29') + 1);
    expect(a.clases).toEqual([{ clase: 'documento', veces: 1, mensajes: 1 }, { clase: 'foto', veces: 1, mensajes: 1 }].sort((x, y) => (x.clase < y.clase ? -1 : 1)));
  });

  it('las palabras, sin reenvíos, ocultos, comunes ni las ocultadas a mano', async () => {
    const { analizar } = await abrir();
    const claves = async (palabras: Partial<Ajustes['palabras']>) => (await analizar({ palabras: { ...AJUSTES_INICIALES.palabras, ...palabras } })).palabras.primeros.map((p) => [p.clave, p.veces]);
    expect(await claves({})).toEqual([['paella', 2], ['reunión', 2], ['escribe', 1], ['mañana', 1], ['sitio', 1]]);
    expect((await claves({ comunes: true })).map(([p]) => p)).toEqual(expect.arrayContaining(['la', 'sí', 'en', 'este']));
    expect((await claves({ ocultas: ['paella'] })).map(([p]) => p)).not.toContain('paella');
    expect(await claves({ persona: 'user2' })).toEqual([['escribe', 1], ['paella', 1], ['reunión', 1], ['sitio', 1]]);
    expect((await analizar()).emojis.primeros).toEqual([{ clave: '🎉', veces: 2, mensajes: 1 }]);
  });

  it('reacciones, respuestas, reenvíos y dominios', async () => {
    const { analizar } = await abrir();
    const a = await analizar();
    expect(a.reacciones.primeros).toEqual([{ clave: '👍', veces: 5, mensajes: 2 }, { clave: 'personalizada', veces: 1, mensajes: 1 }, { clave: '❤️', veces: 1, mensajes: 1 }].sort((x, y) => y.veces - x.veces || (x.clave < y.clave ? -1 : 1)));
    expect(a.reaccionados.primeros).toEqual([{ posicion: 3, veces: 4 }, { posicion: 5, veces: 3 }]);
    expect(a.respondidos.primeros).toEqual([{ posicion: 1, veces: 2 }]);
    expect(a.origenes.primeros.map((o) => [o.nombre, o.mensajes])).toEqual([['Canal inventado', 1]]);
    expect(a.reenviadores.primeros.map((o) => [o.nombre, o.mensajes])).toEqual([['Ana Ficticia', 1]]);
    expect(a.dominios.primeros).toEqual([{ clave: 'recetas.example', veces: 2, mensajes: 1 }]);
  });

  it('el rango limita todo menos la comparación, y deja fuera lo que no tiene fecha', async () => {
    const { analizar } = await abrir();
    const julio = await analizar({ rango: { tipo: 'fechas', desde: dia('2026-07-01'), hasta: dia('2026-07-31') } });
    expect([julio.mensajes, julio.sinFecha, julio.diasActivos]).toEqual([2, 0, 1]);
    expect(julio.palabras.total).toBe(0);
    // Responde a un mensaje de junio, pero la respuesta es de julio.
    expect(julio.respondidos.primeros).toEqual([{ posicion: 1, veces: 1 }]);
    expect(julio.comparacion!.opciones).toHaveLength(3);
    // Desde el último mensaje del chat, no desde hoy.
    expect((await analizar({ rango: { tipo: 'dias', dias: 30 } })).mensajes).toBe(1);
    expect((await analizar({ rango: { tipo: 'dias', dias: 36 } })).mensajes).toBe(3);
  });

  it('compara dos periodos y avisa de los incompletos', async () => {
    const { analizar } = await abrir();
    const c = (await analizar()).comparacion!;
    expect([c.a.inicio, c.a.mensajes, c.b.inicio, c.b.mensajes]).toEqual([dia('2026-07-01'), 2, dia('2026-08-01'), 1]);
    expect(c.incompletos).toEqual({ a: false, b: true });
    expect(c.personas.primeros.map((p) => [p.nombre, p.a, p.b])).toEqual([['Ana Ficticia', 2, 0], ['Bea Inventada', 0, 1]]);
    const elegida = (await analizar({ comparacion: { unidad: 'mes', a: dia('2026-06-01'), b: dia('2026-07-01') } })).comparacion!;
    expect([elegida.a.mensajes, elegida.b.mensajes, elegida.incompletos.a]).toEqual([2, 2, true]);
  });

  it('un chat vacío o sin fechas no falla', async () => {
    const vacio = await (await abrir(chat([]))).analizar();
    expect([vacio.mensajes, vacio.comparacion, vacio.evolucion.grupos]).toEqual([0, null, []]);
    const sinFecha = await (await abrir(chat([mensaje(1, { date: undefined, date_unixtime: undefined })]))).analizar();
    expect([sinFecha.mensajes, sinFecha.sinFecha, sinFecha.desde]).toEqual([1, 1, null]);
  });

  it('en HTML salen las mismas cifras que en JSON, salvo el identificador', async () => {
    const datos = chat([
      mensaje(1, { ...ANA, ...en('2026-07-01'), text: 'Paella el domingo 🎉' }),
      mensaje(2, { ...BEA, ...en('2026-07-02'), text: 'Paella, paella', reply_to_message_id: 1 }),
    ]);
    const servicio = new Servicio(interprete);
    const archivos = Object.entries(chatEnHtml(datos)).map(([ruta, contenido]) => ({ ruta, archivo: new File([contenido as BlobPart], ruta) }));
    const { chats } = await servicio.abrir({ tipo: 'archivos', archivos });
    const html = await servicio.analizar(chats[0]!.clave, AJUSTES_INICIALES);
    const json = await (await abrir(datos)).analizar();
    const sinIds = (a: typeof html) => ({ ...a, participacion: a.participacion.primeros.map((p) => [p.nombre, p.mensajes]), comparacion: a.comparacion && { a: a.comparacion.a, b: a.comparacion.b } });
    expect(sinIds(html)).toEqual(sinIds(json));
  });
});

describe('mensajes detrás de cada cifra', () => {
  it('cada recuento coincide con su lista', async () => {
    const { analizar, posiciones } = await abrir();
    const a = await analizar();
    for (const p of a.participacion.primeros) expect(await posiciones({ persona: p.clave })).toHaveLength(p.mensajes);
    for (const p of a.palabras.primeros) expect(await posiciones({ palabra: p.clave })).toHaveLength(p.mensajes);
    for (const e of a.emojis.primeros) expect(await posiciones({ emoji: e.clave })).toHaveLength(e.mensajes);
    for (const r of a.reacciones.primeros) expect(await posiciones({ reaccion: r.clave })).toHaveLength(r.mensajes);
    for (const d of a.dominios.primeros) expect(await posiciones({ dominio: d.clave })).toHaveLength(d.mensajes);
    for (const o of a.origenes.primeros) expect(await posiciones({ origen: o.clave })).toHaveLength(o.mensajes);
    for (const c of a.clases) expect(await posiciones({ clase: c.clase })).toHaveLength(c.mensajes);
    for (const g of a.evolucion.grupos) expect(await posiciones({ desde: g.inicio, hasta: g.fin - 1 })).toHaveLength(g.mensajes);
    for (const [i, n] of a.calor.entries()) if (n) expect(await posiciones({ diaSemana: Math.floor(i / 24), hora: i % 24 })).toHaveLength(n);
    expect(await posiciones({ respuestaA: 1 })).toEqual([2, 4]);
    expect(await posiciones({ clase: 'todas' })).toEqual([3, 5]);
    expect(await posiciones({ reenviado: true, persona: 'user1' })).toEqual([4]);
    expect(await posiciones({ persona: 'nadie' })).toEqual([]);
    expect(await posiciones({ palabra: 'inexistente' })).toEqual([]);
  });
});

describe('CSV', () => {
  it('todos llevan BOM, punto y coma, finales de Windows y cabecera', async () => {
    const { csv } = await abrir();
    for (const s of SECCIONES) {
      const texto = await csv(s);
      expect(texto.startsWith('\ufeff'), s).toBe(true);
      const filas = texto.slice(1).split('\r\n');
      expect(filas.at(-1)).toBe('');
      expect(filas.length, s).toBeGreaterThan(2);
      expect(new Set(filas.slice(0, -1).map((f) => f.split(';').length)).size, s).toBe(1);
    }
  });

  it('trae las cifras de la pantalla, con coma decimal', async () => {
    const { csv } = await abrir();
    expect((await csv('participacion')).slice(1).split('\r\n')).toEqual(['Persona;Identificador;Mensajes;Porcentaje', 'Ana Ficticia;user1;3;50', 'Bea Inventada;user2;2;33,3', 'Cuenta eliminada;user3;1;16,7', '']);
    expect(await csv('respondidos')).toContain('2;2026-06-29;Ana Ficticia;2');
    expect(await csv('comparacion')).toContain('Mensajes del 2026-07-01 al 2026-07-31;Mensajes del 2026-08-01 al 2026-08-31');
    expect(await csv('comparacion')).toContain('Bea Inventada;user2;0;1;1;\r\n');
    expect(await csv('palabras', { palabras: { persona: null, comunes: false, ocultas: ['paella'] } })).not.toContain('paella');
  });

  it('protege los nombres que parecen fórmulas', async () => {
    const { csv } = await abrir(chat([mensaje(1, { from: '=1+1', from_id: 'user1' })]));
    expect(await csv('participacion')).toContain(`"'=1+1";user1;1;100`);
  });
});

describe('volumen', () => {
  it('se puede cancelar mientras lee, y después empieza de nuevo', async () => {
    const { servicio, clave } = await abrir();
    const control = new AbortController();
    control.abort();
    await expect(servicio.analizar(clave, AJUSTES_INICIALES, { senal: control.signal })).rejects.toThrow();
    expect((await servicio.analizar(clave, AJUSTES_INICIALES)).mensajes).toBe(6);
  });

  it('100.000 mensajes: lee una vez y después responde al momento', async () => {
    const TOTAL = 100_000;
    const { analizar } = await abrir(chat(Array.from({ length: TOTAL }, (_, i) => mensaje(i + 1, { text: `Hola número ${i % 5000} variedad${String.fromCharCode(97 + (i % 26))} 🎉` }))));
    expect((await analizar()).mensajes).toBe(TOTAL);
    const inicio = performance.now();
    const a = await analizar({ palabras: { persona: 'user1001', comunes: false, ocultas: ['hola'] } });
    expect(performance.now() - inicio).toBeLessThan(1500);
    expect(a.emojis.primeros[0]!.veces).toBe(TOTAL / 4);
  }, 60_000);
});
