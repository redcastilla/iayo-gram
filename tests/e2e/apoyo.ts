import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js/lib/zip-core.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { aJson, chat, cuenta, mensaje } from '../sinteticos/generador.ts';

export const APP = pathToFileURL(join(import.meta.dirname, '../../dist/index.html')).href;

export const ATAQUE = '<img src=x onerror="document.title=1"><script>document.title=2</script>';

export const CHAT: Record<string, string> = {
  'result.json': aJson(
    chat(
      [
        mensaje(1, { photo: 'photos/a.jpg' }),
        mensaje(2, { from: ATAQUE, from_id: 'user9', text: ATAQUE }),
        mensaje(3, { file: 'files/año (1).pdf' }),
        mensaje(4, {
          file: '(File exceeds maximum size. Change data exporting settings to download.)',
          media_type: 'video_file',
        }),
        mensaje(5, { file: '../../fuera.txt' }),
      ],
      { name: ATAQUE },
    ),
  ),
  'photos/a.jpg': 'foto',
  'files/año (1).pdf': 'pdf',
  // Una página HTML adjunta no debe confundirse con la exportación ni abrirse.
  'files/messages.html': '<script>1</script>',
};

export const CUENTA: Record<string, string> = {
  'result.json': aJson(
    cuenta(
      [
        chat([mensaje(1), mensaje(2)], { name: undefined, type: 'saved_messages' }),
        chat([mensaje(1), mensaje(2), mensaje(3)], { name: 'Vecinos sintéticos' }),
      ],
      [chat([mensaje(1)], { name: 'Canal antiguo', type: 'public_channel' })],
    ),
  ),
};

export function crearCarpeta(base: string, archivos: Record<string, string>): string {
  for (const [ruta, contenido] of Object.entries(archivos)) {
    const destino = join(base, ruta);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, contenido);
  }
  return base;
}

export async function crearZip(destino: string, archivos: Record<string, string>): Promise<string> {
  const escritor = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
  for (const [ruta, contenido] of Object.entries(archivos)) {
    await escritor.add(`ChatExport/${ruta}`, new TextReader(contenido));
  }
  mkdirSync(dirname(destino), { recursive: true });
  writeFileSync(destino, new Uint8Array(await (await escritor.close()).arrayBuffer()));
  return destino;
}
