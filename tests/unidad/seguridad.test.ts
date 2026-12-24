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
      expect(codigo, f).not.toMatch(/removeEntry|\.move\(|requestPermission|showDirectoryPicker|showOpenFilePicker|readwrite/);
      // Tampoco deja rastro de los chats en el navegador.
      expect(codigo, f).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|caches\./);
      expect(codigo.match(/\w+\.remove\(\)/g) ?? [], f).toEqual(f.endsWith('descargas.ts') ? ['enlace.remove()'] : []);
      if (!f.endsWith('descargas.ts')) expect(codigo, f).not.toMatch(/createWritable|showSaveFilePicker/);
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
