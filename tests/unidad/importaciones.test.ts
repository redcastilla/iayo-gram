import { describe, expect, it } from 'vitest';
import type { ResultadoAbrir } from '../../src/modelo/tipos.ts';
import { SESION_INICIAL, type SesionGaleria } from '../../src/ui/galeria.ts';
import { prepararExportacion } from '../../src/ui/exportar.ts';
import { huella, mover, nombreInicial, ordenadas, primerOrden, tipoDe, type Importacion } from '../../src/ui/importaciones.ts';
import type { Pedir } from '../../src/worker/cliente.ts';
import { Servicio } from '../../src/worker/servicio.ts';
import { aJson, chat, cuenta, mensaje } from '../sinteticos/generador.ts';

const una = (id: string, orden: number, fijada = false): Importacion => ({
  id, orden, fijada, nombre: id, fecha: 0, manejador: null, archivos: null,
});
const suelto = (ruta: string, contenido = 'x') => ({ ruta, archivo: new File([contenido], ruta.split('/').at(-1)!, { lastModified: 1 }) });
const nombres = (lista: Importacion[]) => ordenadas(lista).map((i) => i.id).join('');

describe('orden de la lista', () => {
  const lista = [una('a', 0), una('b', 1), una('c', 2), una('d', 3, true)];
  const aplicar = (id: string, sentido: -1 | 1) => {
    const cambios = mover(lista, id, sentido);
    return nombres(lista.map((i) => cambios.find((c) => c.id === i.id) ?? i));
  };

  it('pone las fijadas primero y las nuevas arriba', () => {
    expect(nombres(lista)).toBe('dabc');
    expect(nombres([...lista, una('n', primerOrden(lista))])).toBe('dnabc');
  });
  it('sube y baja sin salir de su grupo', () => {
    expect(aplicar('b', -1)).toBe('dbac');
    expect(aplicar('b', 1)).toBe('dacb');
    expect(mover(lista, 'a', -1)).toEqual([]);
    expect(mover(lista, 'c', 1)).toEqual([]);
    expect(mover(lista, 'd', 1)).toEqual([]);
  });
});

describe('datos de una importación', () => {
  const abierto = (chats: Partial<ResultadoAbrir['chats'][number]>[]) => ({ chats, archivos: 1, avisos: [] }) as unknown as ResultadoAbrir;

  it('toma el nombre del único chat, o el de la carpeta o el ZIP', () => {
    expect(nombreInicial(abierto([{ nombre: 'Vecinos', tipo: 'private_group' }]), [suelto('Export/result.json')])).toBe('Vecinos');
    expect(nombreInicial(abierto([{}, {}]), [suelto('Export/result.json')])).toBe('Export');
    expect(nombreInicial(abierto([{}, {}]), [suelto('Copia.v2.zip')])).toBe('Copia.v2');
    expect(nombreInicial(abierto([{ nombre: '😀'.repeat(100), tipo: 'private_group' }]), [suelto('a')])).toBe('😀'.repeat(80));
  });
  it('sabe qué selector hace falta para volver a elegirla', () => {
    expect(tipoDe({ ...una('a', 0), archivos: [suelto('chat.zip')] })).toBe('archivo');
    expect(tipoDe({ ...una('a', 0), archivos: [suelto('Export/result.json')] })).toBe('carpeta');
    expect(tipoDe({ ...una('a', 0), manejador: { kind: 'file' } as FileSystemHandle })).toBe('archivo');
  });
  it('reconoce lo mismo elegido otra vez', () => {
    const datos = [suelto('E/result.json', 'uno'), suelto('E/a.jpg', 'dos')];
    expect(huella(datos.toReversed())).toBe(huella(datos));
    expect(huella([...datos, suelto('E/b.jpg')])).not.toBe(huella(datos));
  });
});

describe('exportar sin entrar', () => {
  const directo = (): Pedir => {
    const s = new Servicio({ pagina: async () => null, indice: async () => null });
    return (async (operacion: string, datos: never, opciones: never) => {
      const d = datos as { origen: never; clave: string; rutas: string[] };
      if (operacion === 'abrir') return s.abrir(d.origen, opciones);
      if (operacion === 'galeria') return s.galeria(d.clave, opciones);
      return s.repetidos(d.rutas, opciones);
    }) as unknown as Pedir;
  };
  const opciones = () => ({ senal: new AbortController().signal, alProgresar: () => undefined });
  const foto = (n: number, ruta: string) => mensaje(n, { photo: ruta });

  it('separa por tipo, junta los idénticos y respeta la papelera', async () => {
    const archivos = [
      suelto('E/result.json', aJson(chat([foto(1, 'photos/a.jpg'), foto(2, 'photos/b.jpg'), foto(3, 'photos/c.jpg')]))),
      suelto('E/photos/a.jpg', 'igual'), suelto('E/photos/b.jpg', 'igual'), suelto('E/photos/c.jpg', 'otra'),
    ];
    const preparar = (sesion?: SesionGaleria) => prepararExportacion(directo(), { tipo: 'archivos', archivos }, () => sesion, opciones());
    const todo = await preparar();
    expect(todo.entradas.map((e) => e.destino)).toEqual(['Fotos/a.jpg', 'Fotos/c.jpg']);
    expect(todo.bytes).toBe(9);
    const sinUna = await preparar({ ...SESION_INICIAL, papelera: new Map([[todo.entradas[1]!.ruta, false]]) });
    expect(sinUna.entradas.map((e) => e.destino)).toEqual(['Fotos/a.jpg']);
  });

  it('con varios chats, da a cada uno su carpeta aunque se llamen igual', async () => {
    const datos = cuenta([chat([foto(1, 'photos/a.jpg')], { name: 'Mismo' }), chat([foto(1, 'photos/b.jpg')], { name: 'mismo' })]);
    const archivos = [suelto('E/result.json', aJson(datos)), suelto('E/photos/a.jpg', 'uno'), suelto('E/photos/b.jpg', 'dos')];
    const { entradas } = await prepararExportacion(directo(), { tipo: 'archivos', archivos }, () => undefined, opciones());
    expect(entradas.map((e) => e.destino)).toEqual(['Mismo/Fotos/a.jpg', 'mismo (2)/Fotos/b.jpg']);
  });
});
