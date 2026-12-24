import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * Añade la CSP al HTML final. El código y los estilos incrustados se autorizan por su hash, así que no hace
 * falta `'unsafe-inline'`: un `<script>` que llegara a colarse en la página no se ejecutaría.
 */
export function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_opciones, paquete) {
        const archivos = Object.values(paquete);
        const html = archivos.find((a) => a.fileName === 'index.html');
        if (!html || html.type !== 'asset') throw new Error('CSP: falta index.html');
        if (archivos.length !== 1) {
          throw new Error(`CSP: sobran archivos sin incrustar: ${archivos.map((a) => a.fileName).join(', ')}`);
        }
        html.source = conCsp(String(html.source));
      },
    },
  };
}

export function conCsp(original: string): string {
  // El navegador calcula el hash con los saltos de línea ya normalizados.
  const html = original.replace(/\r\n?/g, '\n');
  const hashes = (etiqueta: string) =>
    [...html.matchAll(new RegExp(`<${etiqueta}\\b[^>]*>([\\s\\S]*?)</${etiqueta}>`, 'g'))].map(
      ([, contenido]) => `'sha256-${createHash('sha256').update(contenido!).digest('base64')}'`,
    );
  const politica = [
    "default-src 'none'",
    "connect-src 'none'",
    `script-src ${hashes('script').join(' ')}`,
    `style-src ${hashes('style').join(' ')}`,
    'worker-src blob:',
    'img-src blob: data:',
    'media-src blob:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  // Una función como reemplazo: el contenido no debe interpretarse como patrón.
  return html.replace(
    '<meta charset="utf-8" />',
    (meta) => `${meta}\n    <meta http-equiv="Content-Security-Policy" content="${politica}" />`,
  );
}
