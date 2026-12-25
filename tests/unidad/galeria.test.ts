import { describe, expect, it } from 'vitest';
import { duracion, rangoDeDias, tamano } from '../../src/i18n/indice.ts';
import { enlaceSeguro } from '../../src/modelo/enlaces.ts';
import type { Elemento } from '../../src/modelo/tipos.ts';
import {
  SESION_INICIAL,
  aPapelera,
  anotarRepetidos,
  buscar,
  ordenar,
  restaurar,
  seleccionar,
  tarjetasDe,
} from '../../src/ui/galeria.ts';
import { nombreDeZip, nombreSeguro, rutasDeZip } from '../../src/ui/nombres.ts';
import { leerPegatina } from '../../src/ui/pegatina.ts';

const elemento = (ruta: string, campos: Partial<Elemento> = {}): Elemento => ({
  ruta,
  clase: 'foto',
  nombre: ruta.split('/').at(-1)!,
  tamano: 10,
  mensajes: 1,
  duracion: null,
  miniatura: null,
  spoiler: false,
  posicion: 0,
  fecha: null,
  desfase: null,
  ...campos,
});
const galeria = (...elementos: Elemento[]) => ({ elementos, faltan: [], enlaces: [] });
const tarjetas = (...elementos: Elemento[]) => tarjetasDe(galeria(...elementos), null);

describe('papelera y selección', () => {
  const s = seleccionar(SESION_INICIAL, ['a', 'b'], true);

  it('oculta sin perder la marca, y restaura cada archivo como estaba', () => {
    const quitados = aPapelera(s, ['a', 'c']);
    expect([...quitados.seleccion]).toEqual(['b']);
    expect([...quitados.papelera]).toEqual([['a', true], ['c', false]]);
    const vuelta = restaurar(quitados, ['a', 'c']);
    expect([...vuelta.seleccion].sort()).toEqual(['a', 'b']);
    expect(vuelta.papelera.size).toBe(0);
  });

  it('no modifica la sesión anterior ni pierde la marca si se repite', () => {
    const una = aPapelera(s, ['a']);
    expect(aPapelera(una, ['a']).papelera.get('a')).toBe(true);
    expect(s.papelera.size).toBe(0);
    expect(s.seleccion.size).toBe(2);
  });

  it('al descubrir copias idénticas, junta sus marcas', () => {
    const marcada = anotarRepetidos(seleccionar(SESION_INICIAL, ['b2'], true), [['b', 'b2']]);
    expect([...marcada.seleccion]).toEqual(['b']);
    const oculta = anotarRepetidos(aPapelera(seleccionar(SESION_INICIAL, ['b'], true), ['b2']), [['b', 'b2']]);
    expect(oculta.seleccion.size).toBe(0);
    expect([...oculta.papelera]).toEqual([['b', true]]);
  });
});

describe('tarjetas', () => {
  it('una sola por contenido, en su primera posición y con los mensajes sumados', () => {
    const g = galeria(elemento('a'), elemento('b', { mensajes: 3 }), elemento('c'), elemento('d', { mensajes: 2 }));
    expect(tarjetasDe(g, [['b', 'd']]).map((x) => [x.ruta, x.copias, x.mensajes])).toEqual([
      ['a', 1, 1],
      ['b', 2, 5],
      ['c', 1, 1],
    ]);
    expect(g.elementos[1]!.mensajes).toBe(3);
  });

  it('busca por nombre o extensión y ordena sin alterar la lista', () => {
    const lista = tarjetas(elemento('Acción 10.PDF', { tamano: 5 }), elemento('accion 9.jpg', { tamano: 50 }));
    expect(buscar(lista, 'ACCION pdf', (e) => e.nombre).map((e) => e.ruta)).toEqual(['Acción 10.PDF']);
    expect(ordenar(lista, 'nombre').map((e) => e.ruta)).toEqual(['accion 9.jpg', 'Acción 10.PDF']);
    expect(ordenar(lista, 'tamano')[0]!.tamano).toBe(50);
    expect(ordenar(lista, 'original')).toBe(lista);
  });
});

describe('nombres para guardar', () => {
  it.each([
    ['../../fuera.txt', '.._.._fuera.txt'],
    ['C:\\Windows\\a.dll', 'C__Windows_a.dll'],
    ['con.txt', '_con.txt'],
    ['LPT1', '_LPT1'],
    ['a?*<>|".jpg', 'a______.jpg'],
    ['foto\u202egpj.exe', 'fotogpj.exe'],
    ['fin. . ', 'fin'],
    ['..', 'archivo'],
    ['', 'archivo'],
    ['a\u0000\nb.txt', 'ab.txt'],
    ['Año (1).pdf', 'Año (1).pdf'],
  ])('%j → %j', (original, seguro) => expect(nombreSeguro(original)).toBe(seguro));

  it('recorta los nombres muy largos sin perder la extensión ni partir un emoji', () => {
    const n = nombreSeguro(`${'a'.repeat(115)}${'👍'.repeat(20)}.jpeg`);
    expect(n.length).toBeLessThanOrEqual(120);
    expect(n.endsWith('.jpeg')).toBe(true);
    expect(n.isWellFormed()).toBe(true);
  });

  it('no repite nombres en el ZIP, tampoco si solo cambian las mayúsculas', () => {
    const lista = tarjetas(
      elemento('1', { nombre: 'Foto.jpg' }),
      elemento('2', { nombre: 'foto.jpg' }),
      elemento('3', { nombre: 'foto (2).jpg' }),
      elemento('4', { nombre: 'FOTO.JPG' }),
      elemento('5', { nombre: 'foto.jpg', clase: 'documento' }),
    );
    const planas = rutasDeZip(lista, null);
    expect(new Set(planas.map((r) => r.toLowerCase())).size).toBe(5);
    expect(planas.slice(0, 2)).toEqual(['Foto.jpg', 'foto (2).jpg']);
    expect(rutasDeZip(lista, (e) => e.clase)[4]).toBe('documento/foto.jpg');
  });

  it('numera miles de nombres iguales sin atascarse', () => {
    const rutas = rutasDeZip(tarjetas(...Array.from({ length: 20_000 }, (_, i) => elemento(String(i), { nombre: 'sticker.webp' }))), null);
    expect(new Set(rutas).size).toBe(20_000);
  });

  it('el nombre del ZIP nunca coincide con uno abierto', () => {
    const ahora = new Date(2026, 11, 24, 9, 5, 7);
    const nombre = nombreDeZip('Notas de voz', ahora, new Set());
    expect(nombre).toBe('iayo-gram-notas-de-voz-20261224-090507.zip');
    expect(nombreDeZip('Notas de voz', ahora, new Set([nombre]))).toBe('iayo-gram-notas-de-voz-20261224-090507-2.zip');
    expect(nombreDeZip('todo', ahora, new Set(), '.gram.zip')).toMatch(/^iayo-gram-todo-.*\.gram\.zip$/);
  });
});

describe('formatos', () => {
  it('muestra una sola fecha si todo es del mismo día', () => {
    const dia = Date.UTC(2026, 8, 21) / 1000;
    expect(rangoDeDias(dia, dia + 86_399)).toBe('21 sept 2026');
    // Un minuto a cada lado de la medianoche.
    expect(rangoDeDias(dia - 60, dia + 60)).toBe('20 sept 2026 – 21 sept 2026');
  });

  it('tamaños y duraciones', () => {
    expect([0, 999, 1500, 999_960, 2_500_000_000].map(tamano).map((x) => x.replace(/\s/g, ' '))).toEqual([
      '0 bytes', '999 bytes', '1,5 kB', '1 MB', '2,5 GB',
    ]);
    expect([5, 65, 3661].map(duracion)).toEqual(['0:05', '1:05', '1:01:01']);
  });

  it.each([
    ['https://ejemplo.test/a?b=1', 'https://ejemplo.test/a?b=1'],
    ['ejemplo.test', 'https://ejemplo.test/'],
    ['ejemplo.test:8080/x', 'https://ejemplo.test:8080/x'],
    ['mailto:a@ejemplo.test', 'mailto:a@ejemplo.test'],
    ['javascript:alert(1)', null],
    [' JavaScript:alert(1)', null],
    ['java\nscript:alert(1)', null],
    ['data:text/html,x', null],
    ['file:///c:/x', null],
    ['tg://resolve?domain=x', null],
    ['', null],
  ])('enlace %j → %j', (original, esperado) => expect(enlaceSeguro(original)).toBe(esperado));
});

describe('pegatinas animadas', () => {
  const comprimir = async (texto: string) =>
    new Response(new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'))).blob();

  it('descarta imágenes, tipos de letra y archivos que no lo son', async () => {
    const datos = await leerPegatina(
      await comprimir(JSON.stringify({ layers: [], assets: [{ id: 'x', layers: [] }, { u: 'https://a.test/', p: 'x.png' }], fonts: {} })),
    );
    expect(datos).toEqual({ layers: [], assets: [{ id: 'x', layers: [] }] });
    expect(await leerPegatina(new Blob(['no es gzip']))).toBeNull();
    expect(await leerPegatina(await comprimir('null'))).toBeNull();
  });

  it('se detiene si al descomprimir crece demasiado', async () => {
    expect(await leerPegatina(await comprimir(`{"layers":[],"x":"${'a'.repeat(9 * 1024 * 1024)}"}`))).toBeNull();
  });
});
