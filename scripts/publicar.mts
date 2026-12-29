/**
 * Prepara en `dist/` lo que se adjunta a una versión: la copia del HTML con el nombre que verá quien la descargue y las
 * notas, con su huella. No sube nada. Se ejecuta con `npm run publicar`, que antes compila.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { VERSION } from '../src/version.ts';

const html = readFileSync('dist/index.html');
writeFileSync('dist/IAyo-Gram.html', html);
const huella = createHash('sha256').update(html).digest('hex');

const cambios = readFileSync('CHANGELOG.md', 'utf8').split(/^## /m).find((x) => x.startsWith(`${VERSION}\n`));
if (!cambios) throw new Error(`Falta la versión ${VERSION} en CHANGELOG.md`);

// Cada párrafo en una línea: en las notas de una versión, GitHub muestra los saltos de línea tal cual.
writeFileSync(
  `dist/notas-${VERSION}.md`,
  `# IAyo Gram ${VERSION}

Gestor de conversaciones exportadas de Telegram. Descarga \`IAyo-Gram.html\` y ábrelo con doble clic en Edge, Chrome o Firefox: no hay que instalar nada y todo se procesa en tu equipo.

_Download \`IAyo-Gram.html\` and open it with a double click in Edge, Chrome or Firefox. Nothing to install; everything stays on your computer._

## Qué incluye

${cambios.slice(VERSION.length).trim().replace(/\n +/g, ' ')}

## Comprobar la descarga

SHA-256 de \`IAyo-Gram.html\`:

\`\`\`
${huella}
\`\`\`

- Windows, en PowerShell: \`Get-FileHash IAyo-Gram.html\`
- macOS: \`shasum -a 256 IAyo-Gram.html\`
- Linux: \`sha256sum IAyo-Gram.html\`

## Antes de usarla

- Las traducciones no las ha revisado una persona nativa.
- Si avisas de un error, no adjuntes nunca una exportación real.
- No está afiliado a Telegram.

Un proyecto del hub [IAyo](https://iayo.es) desarrollado por [Eladio Llamas](https://eladiollamas.com) en colaboración con [Claude](https://claude.com)
`,
);
console.log(`IAyo-Gram.html ${html.length} bytes\nSHA-256 ${huella}`);
