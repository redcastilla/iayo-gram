import { describe, expect, it } from 'vitest';
import { detectarExportaciones } from '../../src/formatos/detectar.ts';
import { normalizarRuta } from '../../src/fuentes/rutas.ts';

describe('normalizarRuta', () => {
  it.each([
    ['photos/a.jpg', 'photos/a.jpg'],
    ['./files//b (1).pdf', 'files/b (1).pdf'],
    ['files\\c.txt', 'files/c.txt'],
    ['files/an\u0303o.txt', 'files/año.txt'],
    ['files/..oculto', 'files/..oculto'],
  ])('acepta %j', (ruta, esperada) => expect(normalizarRuta(ruta)).toBe(esperada));

  it.each([
    '', '.', '/etc/passwd', '../x', 'files/../../x', 'files\\..\\..\\x', 'C:\\Windows\\x', 'c:/x', '\\\\servidor\\x',
    '//servidor/x', 'http://ejemplo.test/x', 'javascript:alert(1)', 'data:text/html,x', 'file:///x', 'a\0b',
  ])('rechaza %j', (ruta) => expect(normalizarRuta(ruta)).toBeNull());
});

describe('detectarExportaciones', () => {
  const resumen = (rutas: string[]) =>
    detectarExportaciones(rutas).map((e) => `${e.formato}:${e.principal}${e.tambienHtml ? '+html' : ''}`);

  it('prefiere el JSON si están los dos formatos', () => {
    expect(resumen(['Chat/messages.html', 'Chat/messages2.html', 'Chat/result.json'])).toEqual(['json:Chat/result.json+html']);
  });

  it('ignora lo que hay dentro de una exportación', () => {
    expect(resumen(['E/result.json', 'E/files/result.json', 'E/chats/chat_001/messages.html'])).toEqual(['json:E/result.json']);
    expect(resumen(['result.json', 'files/otro/result.json'])).toEqual(['json:result.json']);
  });

  it('admite varias exportaciones en una misma carpeta', () => {
    expect(resumen(['T/A/result.json', 'T/AB/result.json', 'T/C/messages.html'])).toEqual([
      'json:T/A/result.json', 'json:T/AB/result.json', 'html:T/C/messages.html+html',
    ]);
  });

  it('usa el índice en una cuenta completa en HTML', () => {
    expect(resumen(['chats/chat_001/messages.html', 'export_results.html'])).toEqual(['html:export_results.html+html']);
  });

  it('acepta un JSON suelto con otro nombre', () => {
    expect(resumen(['result (1).json'])).toEqual(['json:result (1).json']);
    expect(resumen(['a.json', 'b.txt'])).toEqual([]);
  });
});
