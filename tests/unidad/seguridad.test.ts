import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { conCsp } from '../../scripts/csp.ts';

const raiz = join(import.meta.dirname, '../..');
const fuentes = readdirSync(join(raiz, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));

describe('código fuente', () => {
  it('no inserta HTML ni usa la red', () => {
    expect(fuentes.length).toBeGreaterThan(10);
    const prohibido =
      /innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|\beval\(|new Function|\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/;
    for (const f of fuentes) expect(readFileSync(join(raiz, 'src', f), 'utf8'), f).not.toMatch(prohibido);
  });

  it('no puede borrar, mover ni modificar archivos: solo crear el ZIP elegido en «Guardar como»', () => {
    for (const f of fuentes) {
      const codigo = readFileSync(join(raiz, 'src', f), 'utf8');
      expect(codigo, f).not.toMatch(/removeEntry|\.move\(/);
      // El acceso a carpetas y archivos se pide siempre de solo lectura.
      if (f.endsWith('manejadores.ts')) {
        expect(codigo.match(/requestPermission\)?\(.*|showDirectoryPicker\(.*/g)).toHaveLength(4);
        for (const uso of codigo.match(/requestPermission\)?\(.*|showDirectoryPicker\(.*/g)!) expect(uso).toContain("mode: 'read' }");
      } else expect(codigo, f).not.toMatch(/requestPermission|showDirectoryPicker|showOpenFilePicker/);
      // Este modo de IndexedDB se llama igual que el permiso de escritura en el disco.
      if (!f.endsWith('recuerdo.ts')) expect(codigo, f).not.toMatch(/readwrite/);
      expect(codigo.match(/\w+\.remove\(\)/g) ?? [], f).toEqual(f.endsWith('descargas.ts') ? ['enlace.remove()'] : []);
      if (!f.endsWith('descargas.ts')) expect(codigo, f).not.toMatch(/createWritable|showSaveFilePicker/);
    }
  });
});

describe('lo que se guarda en el navegador', () => {
  const leer = (f: string) => readFileSync(join(raiz, 'src', f), 'utf8');

  it('solo un archivo puede guardar algo, y solo en su base de datos', () => {
    for (const f of fuentes) {
      expect(leer(f), f).not.toMatch(/localStorage|sessionStorage|document\.cookie|caches\.|navigator\.storage|serviceWorker/);
      // `manejadores.ts` solo pregunta si el navegador puede.
      if (!f.endsWith('recuerdo.ts')) expect(leer(f).replace("'databases' in indexedDB", ''), f).not.toContain('indexedDB');
    }
  });
});

describe('avisos de terceros', () => {
  it('incluye todas las dependencias que van en el HTML', () => {
    const { dependencies } = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const avisos = readFileSync(join(raiz, 'THIRD_PARTY_NOTICES.txt'), 'utf8');
    for (const [nombre, version] of Object.entries(dependencies)) {
      expect(avisos).toContain(`${nombre} ${version.replace(/^\D+/, '')}`);
    }
  });
});

describe('CSP', () => {
  it('autoriza los scripts por hash, con los saltos de línea normalizados', () => {
    const html = conCsp('<head><meta charset="utf-8" />\r\n<style>a{}</style><script type="module">let a = 1;\r\nlet b = "$&";</script></head>');
    const hash = createHash('sha256').update('let a = 1;\nlet b = "$&";').digest('base64');
    expect(html).toContain(`script-src 'sha256-${hash}'`);
    expect(html).toContain("default-src 'none'; connect-src 'none'");
    expect(html).not.toContain('unsafe');
    expect(html).toContain('let b = "$&"');
  });
});
