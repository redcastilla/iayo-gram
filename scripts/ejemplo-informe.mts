/**
 * Crea en `ejemplo-informe/` el informe técnico de una conversación inventada, dentro de Edge y desde `file://`,
 * como lo hará la aplicación. Se ejecuta con `node scripts/ejemplo-informe.mts`.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { crearZip } from '../tests/e2e/apoyo.ts';
import { archivosDeInforme } from '../tests/sinteticos/informe.ts';

const DESTINO = resolve('ejemplo-informe');
const ORIGEN = 'exportación inventada.zip';
mkdirSync(DESTINO, { recursive: true });
await crearZip(join(DESTINO, ORIGEN), archivosDeInforme());

const paquete = await build({
  configFile: false,
  logLevel: 'error',
  build: { write: false, minify: false, lib: { entry: resolve('scripts/ejemplo-entrada.ts'), formats: ['iife'], name: 'Gram' } },
});
const [{ output }] = paquete as { output: { code: string }[] }[] as [{ output: { code: string }[] }];

const navegador = await chromium.launch({ channel: 'msedge' });
try {
  const pagina = await navegador.newPage();
  await pagina.goto(pathToFileURL(resolve('dist/index.html')).href);
  const { documentos, manifest } = await pagina.evaluate(
    async ({ codigo, zip, nombre }) => {
      const { Servicio, cambiarA } = new Function(`${codigo}; return Gram;`)() as typeof import('./ejemplo-entrada.ts');
      cambiarA('es');
      const servicio = new Servicio({} as never);
      const bytes = Uint8Array.from(atob(zip), (c) => c.charCodeAt(0));
      const { chats } = await servicio.abrir({ tipo: 'zip', zip: new File([bytes], nombre) });
      const informe = await servicio.informe(chats[0]!.clave, chats[0]!.nombre!, { conTexto: true });
      const aBase64 = async (b: Blob) => {
        let s = '';
        for (const x of new Uint8Array(await b.arrayBuffer())) s += String.fromCharCode(x);
        return btoa(s);
      };
      const documentos = [];
      for (const d of [...informe.pdf, informe.manifest]) documentos.push({ nombre: d.nombre, datos: await aBase64(d.blob) });
      return { documentos, manifest: informe.manifest.sha256 };
    },
    { codigo: output[0]!.code, zip: readFileSync(join(DESTINO, ORIGEN)).toString('base64'), nombre: ORIGEN },
  );
  for (const d of documentos) writeFileSync(join(DESTINO, d.nombre), Buffer.from(d.datos, 'base64'));
  console.log(`SHA-256 de manifest.json: ${manifest}`);
} finally {
  await navegador.close();
}
