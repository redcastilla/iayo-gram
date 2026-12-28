import { afterEach, describe, expect, it } from 'vitest';
import { CODIGOS, IDIOMAS, cambiarA, delNavegador } from '../../src/i18n/idiomas.ts';
import { diaLargo, enFrase, numero, plural, t, tamano } from '../../src/i18n/indice.ts';
import { aDireccion, deDireccion } from '../../src/ui/preferencias.ts';

/** Cada texto con su camino, como `galeria.vistas.todo`. */
function aplanar(valor: unknown, camino = ''): [string, string][] {
  if (typeof valor === 'string') return [[camino, valor]];
  return Object.entries(valor as object).flatMap(([k, v]) => aplanar(v, camino ? `${camino}.${k}` : k));
}
const huecos = (s: string) => [...new Set(s.match(/\{\w+\}/g))].sort();
const originales = new Map(aplanar(IDIOMAS.es.textos));

afterEach(() => cambiarA('es'));

describe.each(CODIGOS.filter((c) => c !== 'es'))('textos en %s', (codigo) => {
  const suyos = aplanar(IDIOMAS[codigo].textos);

  it('tiene los mismos textos que en español, con los mismos huecos', () => {
    expect(suyos.map(([k]) => k).sort()).toEqual([...originales.keys()].sort());
    for (const [k, v] of suyos) {
      expect(v.trim(), k).not.toBe('');
      expect(huecos(v), k).toEqual(huecos(originales.get(k)!));
      // Los espacios de los extremos separan lo que va detrás, como el nombre de la aplicación.
      expect([v.startsWith(' '), v.endsWith(' ')], k).toEqual([originales.get(k)!.startsWith(' '), originales.get(k)!.endsWith(' ')]);
    }
  });

  it('no deja frases sin traducir ni palabras enteras en mayúsculas', () => {
    const SIGLAS = /^(HTML|PDF|TXT|CSV|ZIP|JSON|GIF|GIFs|URL|IP|IPs|MIT|SHA|MD5|IA|ID|MB|IT)$/;
    for (const [k, v] of suyos) {
      if (v.replace(/\{\w+\}/g, '').length > 25) expect(v, k).not.toBe(originales.get(k));
      for (const palabra of v.match(/\p{Lu}{2,}\d*/gu) ?? []) if (!/IAyo|IPv/.test(v)) expect(palabra, `${k}: ${v}`).toMatch(SIGLAS);
      expect(v, k).not.toMatch(/['"]|\.\.\./);
    }
  });
});

describe('idioma y tema elegidos', () => {
  it('toma el primer idioma del navegador que esté traducido y, si no hay ninguno, inglés', () => {
    expect(delNavegador(['es-MX', 'en'])).toBe('es');
    expect(delNavegador(['pt-BR'])).toBe('pt');
    expect(delNavegador(['gl', 'ca-ES', 'es'])).toBe('ca');
    expect(delNavegador(['ja', 'zh-CN'])).toBe('en');
    expect(delNavegador([])).toBe('en');
  });

  it('va y vuelve de la dirección, y descarta lo que no conoce', () => {
    for (const idioma of [null, ...CODIGOS]) for (const tema of [null, 'claro', 'oscuro'] as const) expect(deDireccion(`#${aDireccion({ idioma, tema })}`)).toEqual({ idioma, tema });
    expect(deDireccion('#OSCURO-xx-de')).toEqual({ idioma: 'de', tema: 'oscuro' });
    expect(deDireccion('#constructor-__proto__-<b>')).toEqual({ idioma: null, tema: null });
    expect(deDireccion('')).toEqual({ idioma: null, tema: null });
  });

  it('cambia textos, fechas, números y plurales a la vez', () => {
    const lee = () => [t.cancelar, numero(1234567), plural(t.mensajes, 1), diaLargo(0), tamano(1_500_000)].map((x) => x.replace(/[\u00a0\u202f]/g, ' '));
    expect(lee()).toEqual(['Cancelar', '1.234.567', '1 mensaje', 'jueves, 1 de enero de 1970', '1,5 MB']);
    cambiarA('en');
    expect(lee()).toEqual(['Cancel', '1,234,567', '1 message', 'Thursday, 1 January 1970', '1.5 MB']);
    cambiarA('de');
    expect(lee()).toEqual(['Abbrechen', '1.234.567', '1 Nachricht', 'Donnerstag, 1. Januar 1970', '1,5 MB']);
    cambiarA('fr');
    expect(plural(t.archivos, 0)).toBe('0 fichier');
  });

  it('quita la mayúscula dentro de una frase, salvo en siglas, en «Telegram» y en alemán', () => {
    expect(['Fotos', 'GIF', 'Telegram no pudo', 'Última'].map(enFrase)).toEqual(['fotos', 'GIF', 'Telegram no pudo', 'última']);
    cambiarA('de');
    expect(enFrase('Fotos')).toBe('Fotos');
  });
});
