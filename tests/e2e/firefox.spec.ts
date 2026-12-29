import { BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js/lib/zip-core.js';
import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { ADJUNTOS_CONVERSACION, CONVERSACION } from '../sinteticos/conversacion.ts';
import { aJson, chat, mensaje } from '../sinteticos/generador.ts';
import { archivosDeInforme } from '../sinteticos/informe.ts';
import { png, tgs, videomensaje } from '../sinteticos/medios.ts';
import { APP, ATAQUE, CHAT, CHAT_HTML, CUENTA, CUENTA_HTML, crearCarpeta, crearZip } from './apoyo.ts';

/**
 * Prueba el Firefox instalado con su protocolo estándar (WebDriver BiDi), en un perfil temporal. El Firefox
 * que descarga Playwright no arranca en todos los equipos con Windows. BiDi no permite elegir carpetas.
 */
const RUTA =
  process.env['FIREFOX'] ??
  ['C:/Program Files/Mozilla Firefox/firefox.exe', '/usr/bin/firefox', '/Applications/Firefox.app/Contents/MacOS/firefox'].find(
    existsSync,
  );

// Dos Firefox arrancando a la vez, junto a los demás navegadores, pueden agotar el tiempo.
test.describe.configure({ mode: 'serial', timeout: 180_000 });

type Objeto = Record<string, unknown>;

/**
 * Lo que Firefox apunta en la consola al cancelar una lectura, aunque el código recoja la cancelación. La aplicación las
 * cancela al salir de una vista: con el equipo cargado, aún puede haber miniaturas a medias.
 */
const CANCELADA = /ReadableStream.*"AbortError: The operation was aborted\. "/;

class Firefox {
  private siguiente = 0;
  private readonly pendientes = new Map<number, { ok: (v: Objeto) => void; mal: (e: Error) => void }>();
  readonly eventos: string[] = [];
  contexto = '';
  private readonly proceso: ChildProcess;
  private readonly socket: WebSocket;

  private constructor(proceso: ChildProcess, socket: WebSocket) {
    this.proceso = proceso;
    this.socket = socket;
    socket.addEventListener('message', ({ data }) => {
      const m = JSON.parse(String(data)) as { id?: number; type: string; result: Objeto; error?: string; message?: string; method?: string; params: Objeto };
      if (m.id === undefined) {
        const url = (m.params['request'] as Objeto | undefined)?.['url'];
        if (m.method === 'log.entryAdded' && !CANCELADA.test(String(m.params['text']))) this.eventos.push(`${m.params['level']}: ${m.params['text']}`);
        else if (typeof url === 'string' && !/^(file|blob|data):/.test(url)) this.eventos.push(`red: ${url}`);
        return;
      }
      const p = this.pendientes.get(m.id);
      this.pendientes.delete(m.id);
      if (m.type === 'error') p?.mal(new Error(`${m.error}: ${m.message}`));
      else p?.ok(m.result);
    });
  }

  static async abrir(perfil: string): Promise<Firefox> {
    mkdirSync(perfil, { recursive: true });
    // Los tests comprueban los textos en español.
    writeFileSync(join(perfil, 'user.js'), 'user_pref("intl.accept_languages", "es-ES,es");\n');
    const proceso = spawn(RUTA!, ['-no-remote', '-headless', '-profile', perfil, '--remote-debugging-port', '0']);
    const url = await new Promise<string>((ok, mal) => {
      proceso.stderr!.on('data', (d) => {
        const hallada = /WebDriver BiDi listening on (ws:\S+)/.exec(String(d));
        if (hallada) ok(hallada[1]!);
      });
      proceso.on('error', mal);
      proceso.on('exit', () => mal(new Error('Firefox se ha cerrado')));
    });
    const socket = new WebSocket(`${url}/session`);
    await new Promise((ok, mal) => {
      socket.addEventListener('open', ok);
      socket.addEventListener('error', mal);
    });
    const f = new Firefox(proceso, socket);
    await f.orden('session.new', { capabilities: {} });
    await f.orden('session.subscribe', { events: ['log.entryAdded', 'network.beforeRequestSent'] });
    f.contexto = ((await f.orden('browsingContext.getTree'))['contexts'] as { context: string }[])[0]!.context;
    f.eventos.length = 0;
    return f;
  }

  orden(method: string, params: Objeto = {}): Promise<Objeto> {
    const id = ++this.siguiente;
    return new Promise((ok, mal) => {
      this.pendientes.set(id, { ok, mal });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async ir(url: string): Promise<void> {
    await this.orden('browsingContext.navigate', { context: this.contexto, url, wait: 'complete' });
    // La aplicación lee antes las preferencias: pinta un instante después de cargar.
    await expect.poll(() => this.evaluar(`!document.querySelector('#app')?.childElementCount`)).toBe(false);
  }

  async evaluar(expression: string): Promise<unknown> {
    const r = await this.orden('script.evaluate', { expression, target: { context: this.contexto }, awaitPromise: true });
    return (r['result'] as Objeto | undefined)?.['value'];
  }

  async elegir(selector: string, archivo: string): Promise<void> {
    const { nodes } = await this.orden('browsingContext.locateNodes', {
      context: this.contexto,
      locator: { type: 'css', value: selector },
    });
    const { sharedId } = (nodes as { sharedId: string }[])[0]!;
    await this.orden('input.setFiles', { context: this.contexto, element: { sharedId }, files: [archivo] });
  }

  /** Ratón y teclado de verdad: así cuentan como gesto de quien usa la página. */
  async pulsar(selector: string): Promise<void> {
    const centro = await this.evaluar(
      `(() => { const e = document.querySelector('${selector}'); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2].map(Math.round).join() })()`,
    );
    const [x, y] = String(centro).split(',').map(Number);
    const actions = [
      { type: 'pointerMove', x, y },
      { type: 'pointerDown', button: 0 },
      { type: 'pointerUp', button: 0 },
    ];
    await this.orden('input.performActions', { context: this.contexto, actions: [{ type: 'pointer', id: 'raton', actions }] });
  }

  async tecla(value: string): Promise<void> {
    const actions = [{ type: 'keyDown', value }, { type: 'keyUp', value }];
    await this.orden('input.performActions', { context: this.contexto, actions: [{ type: 'key', id: 'teclado', actions }] });
  }

  texto(prueba: string): Promise<unknown> {
    return this.evaluar(`document.querySelector('[data-prueba="${prueba}"]')?.textContent ?? null`);
  }

  async cerrar(): Promise<void> {
    const fin = new Promise((ok) => this.proceso.on('exit', ok));
    void this.orden('browser.close').catch(() => this.proceso.kill());
    // A veces se cierra sin llegar a responder.
    await Promise.race([fin, new Promise((ok) => setTimeout(ok, 5000))]);
    if (this.proceso.exitCode === null) this.proceso.kill();
  }
}

test('Firefox abre ZIP, JSON y HTML sin usar la red', async ({}, info) => {
  test.skip(!RUTA, 'Firefox no está instalado');
  const f = await Firefox.abrir(info.outputPath('perfil'));
  try {
    await f.ir(APP);
    await f.elegir('[data-prueba="archivo"]', await crearZip(info.outputPath('chat.zip'), CHAT));
    await expect.poll(() => f.texto('titulo')).toBe(ATAQUE);
    await expect.poll(() => f.texto('categorias')).toContain('Ficha');
    await f.evaluar(`document.querySelector('.categorias-tira button:last-child').click()`);
    await expect.poll(() => f.texto('tabla-adjuntos')).toContain('Documentos21');
    expect(await f.texto('mensajes')).toBe('5');
    expect(await f.texto('tabla-adjuntos')).toContain('Documentos21');
    expect(await f.evaluar('document.title')).toBe('IAyo Gram');

    await f.ir(APP);
    crearCarpeta(info.outputPath('cuenta'), CUENTA);
    await f.elegir('[data-prueba="archivo"]', info.outputPath('cuenta/result.json'));
    await expect.poll(() => f.texto('chats')).toContain('Vecinos sintéticos');
    await f.ir(APP);
    await f.elegir('[data-prueba="archivo"]', await crearZip(info.outputPath('html.zip'), CHAT_HTML));
    await expect.poll(() => f.texto('titulo')).toBe(ATAQUE);
    await expect.poll(() => f.texto('categorias')).toContain('Ficha');
    await f.evaluar(`document.querySelector('.categorias-tira button:last-child').click()`);
    await expect.poll(() => f.texto('tabla-adjuntos')).toContain('Documentos21');
    expect(await f.texto('mensajes')).toBe('5');
    expect(await f.texto('tabla-adjuntos')).toContain('Documentos21');
    expect(await f.evaluar('document.title')).toBe('IAyo Gram');

    await f.ir(APP);
    await f.elegir('[data-prueba="archivo"]', await crearZip(info.outputPath('cuenta.zip'), CUENTA_HTML));
    await expect.poll(() => f.texto('chats')).toContain('Canal antiguo');

    // Lector: se desplaza, carga más mensajes y salta a uno.
    await f.ir(APP);
    await f.elegir('[data-prueba="archivo"]', await crearZip(info.outputPath('largo.zip'), { 'result.json': aJson(CONVERSACION), ...ADJUNTOS_CONVERSACION }));
    await expect.poll(() => f.texto('categorias')).toContain('Leer chat');
    await f.evaluar(`document.querySelector('.categorias-tira button:nth-child(2)').click()`);
    await expect.poll(() => f.texto('conversacion')).toContain('Laia Ejemplo creó el grupo «Vecinos sintéticos»');
    await f.evaluar(`(() => { const c = document.querySelector('.conversacion'); c.scrollTop = c.scrollHeight })()`);
    await expect.poll(() => f.evaluar(`document.querySelectorAll('[data-posicion]').length`)).toBeGreaterThan(100);
    await f.evaluar(`document.querySelector('[aria-label="Ir al final"]').click()`);
    await expect.poll(() => f.texto('conversacion')).toContain('El último responde al segundo');
    await f.evaluar(`document.querySelector('[data-posicion="1000"] .cita').click()`);
    await expect.poll(() => f.evaluar(`document.activeElement?.dataset?.posicion ?? ''`)).toBe('1');

    // Galería: miniatura visible, pegatina dibujada y ZIP creado.
    await f.ir(APP);
    const medios = {
      'result.json': aJson(chat([mensaje(1, { photo: 'photos/a.png' }), mensaje(2, { file: 'stickers/b.tgs', media_type: 'sticker' })])),
      'photos/a.png': png(0, 77, 152),
      'stickers/b.tgs': tgs(),
    };
    await f.elegir('[data-prueba="archivo"]', await crearZip(info.outputPath('medios.zip'), medios));
    await expect.poll(() => f.evaluar(`document.querySelector('.tarjeta img')?.naturalWidth ?? 0`)).toBe(64);
    await expect.poll(() => f.evaluar(`document.querySelectorAll('.tarjeta .lottie svg path').length`)).toBeGreaterThan(0);
    await f.evaluar(`HTMLAnchorElement.prototype.click = function () { window.descarga = this.download }`);
    await f.evaluar(`document.querySelector('[data-prueba="descargar-categoria"]').click()`);
    await expect.poll(() => f.evaluar('window.descarga ?? ""')).toMatch(/^iayo-gram-todo-.*\.zip$/);
    // Sin acceso duradero a las carpetas no hay casilla, pero sí lista mientras no se cierre la página.
    expect(await f.evaluar(`document.querySelector('[data-prueba="recordar"]') === null`)).toBe(true);
    expect(await f.texto('sin-recuerdo')).toContain('Este navegador no permite recordar las importaciones');
    await f.evaluar(`[...document.querySelectorAll('.encabezado button')].find((b) => b.textContent.includes('Abrir otra')).click()`);
    await expect.poll(() => f.texto('recuerdo')).toContain('no permite recordar');
    await f.elegir('[data-prueba="archivo"]', info.outputPath('chat.zip'));
    await expect.poll(() => f.texto('titulo')).toBe(ATAQUE);
    await expect.poll(() => f.evaluar(`document.querySelectorAll('.importacion').length`)).toBe(2);
    await f.evaluar(`document.querySelectorAll('.importacion-abrir')[1].click()`);
    await expect.poll(() => f.evaluar(`document.querySelector('.tarjeta img')?.naturalWidth ?? 0`)).toBe(64);
    // El logotipo lleva al inicio, y el botón devuelve a lo que seguía abierto.
    await f.evaluar(`document.querySelector('.marca').click()`);
    await expect.poll(() => f.evaluar(`document.querySelectorAll('[data-prueba="zona"], [data-prueba="funciones"] li').length`)).toBe(5);
    expect(await f.evaluar('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0);
    await f.evaluar(`document.querySelector('[data-prueba="regresar"]').click()`);
    await expect.poll(() => f.evaluar(`document.querySelector('.tarjeta img')?.naturalWidth ?? 0`)).toBe(64);
    expect(await f.evaluar(`indexedDB.databases().then((b) => b.length + localStorage.length + sessionStorage.length)`)).toBe(0);
    // Firefox pide datos propios al arrancar; solo cuentan las peticiones de la página.
    expect(f.eventos.filter((e) => !/^red: (about|resource|chrome|moz-extension):/.test(e))).toEqual([]);
  } finally {
    await f.cerrar();
  }
});

test('Firefox: videomensaje con controles propios y categorías en una fila', async ({}, info) => {
  test.skip(!RUTA, 'Firefox no está instalado');
  const f = await Firefox.abrir(info.outputPath('perfil'));
  const video = (dato: string) => f.evaluar(`document.querySelector('.circulo video')?.${dato}`);
  try {
    const datos = {
      'result.json': aJson(chat([mensaje(1, { file: 'r.mp4', media_type: 'video_message' }), mensaje(2, { photo: 'a.png' })])),
      'r.mp4': videomensaje(),
      'a.png': png(1, 2, 3),
    };
    const zip = await crearZip(info.outputPath('v.zip'), datos);
    for (const [width, height] of [[1280, 900], [500, 740]]) {
      await f.ir(APP);
      await f.orden('browsingContext.setViewport', { context: f.contexto, viewport: { width, height } });
      await f.elegir('[data-prueba="archivo"]', zip);
      await expect.poll(() => f.evaluar(`document.querySelectorAll('.tarjeta').length`)).toBe(2);
      await expect.poll(() => f.evaluar(`new Set([...document.querySelectorAll('.categorias-tira button')].map((b) => b.getBoundingClientRect().top)).size`)).toBe(1);
      // Las flechas y los controles se colocan un instante después de aparecer.
      await expect.poll(() =>
        f.evaluar(`(() => { const t = document.querySelector('.categorias-tira'); return (t.scrollWidth > t.clientWidth + 1 ? 2 : 0) === document.querySelectorAll('.flecha').length })()`),
      ).toBe(true);

      await f.pulsar('.tarjeta-vista');
      await expect.poll(() => f.evaluar(`!!document.querySelector('.circulo video')`)).toBe(true);
      // Con el equipo cargado, Firefox tarda en leer el vídeo y en empezar a moverlo.
      await expect.poll(async () => Math.round(Number(await video('duration'))), { timeout: 20_000 }).toBe(4);
      await expect.poll(() => f.evaluar(`document.querySelector('.mandos').getBoundingClientRect().top >= document.querySelector('.circulo').getBoundingClientRect().bottom`)).toBe(true);
      await expect.poll(() => f.evaluar(`document.querySelector('.mandos').getBoundingClientRect().bottom <= innerHeight`)).toBe(true);
      await f.tecla(' ');
      await expect.poll(() => video('paused')).toBe(false);
      await expect.poll(async () => Number(await video('currentTime')), { timeout: 20_000 }).toBeGreaterThan(0.2);
      await f.tecla(' ');
      await expect.poll(() => video('paused')).toBe(true);
      await f.pulsar('.circulo');
      await expect.poll(() => video('paused')).toBe(false);
      await f.pulsar('.mando-principal');
      await expect.poll(() => video('paused')).toBe(true);
      await f.pulsar('.mandos-progreso input');
      await expect.poll(async () => Math.abs(Number(await video('currentTime')) - 2)).toBeLessThan(0.4);
      await f.pulsar('.mandos-volumen button');
      await expect.poll(() => video('muted')).toBe(true);
    }
  } finally {
    await f.cerrar();
  }
});

test('Firefox: exporta el chat en los cuatro formatos', async ({}, info) => {
  test.skip(!RUTA, 'Firefox no está instalado');
  const f = await Firefox.abrir(info.outputPath('perfil'));
  try {
    const datos = {
      'result.json': aJson(chat([mensaje(1, { text: 'Ñandú, 25 € 👩‍👩‍👧 Привет שלום', photo: 'photos/a.png' }), mensaje(2)], { name: 'En Firefox' })),
      'photos/a.png': png(0, 77, 152),
    };
    await f.ir(APP);
    await f.elegir('[data-prueba="archivo"]', await crearZip(info.outputPath('v.zip'), datos));
    await expect.poll(() => f.texto('categorias')).toContain('Leer chat');
    await f.evaluar(`document.querySelector('.categorias-tira button:nth-child(2)').click()`);
    // BiDi no guarda las descargas: se lee el archivo antes de que el navegador lo reciba.
    await f.evaluar(`HTMLAnchorElement.prototype.click = function () { window.descarga = this.download }`);
    await f.evaluar(`(() => { const crear = URL.createObjectURL; URL.createObjectURL = (b) => { window.creado = b; return crear.call(URL, b) } })()`);
    await expect.poll(() => f.evaluar(`!!document.querySelector('[data-prueba="exportar"]')`)).toBe(true);
    await f.pulsar('[data-prueba="exportar"]');
    await expect.poll(() => f.texto('cantidad-fechas')).toBe('2 mensajes');
    for (const formato of ['pdf', 'txt', 'csv']) await f.evaluar(`document.querySelector('[aria-labelledby="nombre-${formato}"]').click()`);
    await f.evaluar(`document.querySelector('.exportar [type="submit"]').click()`);
    await expect.poll(() => f.evaluar('window.descarga ?? ""')).toMatch(/^iayo-gram-en-firefox-.*\.zip$/);
    const base64 = String(await f.evaluar(`new Promise((ok) => { const l = new FileReader(); l.onload = () => ok(l.result.split(',')[1]); l.readAsDataURL(window.creado) })`));
    const zip = new Map<string, Uint8Array>();
    for (const e of await new ZipReader(new BlobReader(new Blob([Buffer.from(base64, 'base64')]))).getEntries()) {
      if (!e.directory) zip.set(e.filename, await e.getData(new Uint8ArrayWriter(), { checkSignature: true }));
    }
    expect([...zip.keys()].sort()).toEqual(['csv', 'html', 'pdf', 'txt'].map((x) => `En Firefox.${x}`));
    expect([...zip.get('En Firefox.csv')!.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(Buffer.from(zip.get('En Firefox.html')!).toString('utf8')).toContain(' src="data:image/jpeg;base64,');
    const pdf = await getDocument({ data: new Uint8Array(zip.get('En Firefox.pdf')!), verbosity: 0 }).promise;
    const texto = (await (await pdf.getPage(1)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join('');
    expect(texto).toContain('Ñandú, 25 € 👩‍👩‍👧');
    expect(texto).toContain('שלום');
    await pdf.loadingTask.destroy();
    expect(f.eventos.filter((e) => !/^red: (about|resource|chrome|moz-extension):/.test(e))).toEqual([]);
  } finally {
    await f.cerrar();
  }
});

test('Firefox: analiza un chat, abre los mensajes de una cifra y vuelve', async ({}, info) => {
  const f = await Firefox.abrir(info.outputPath('perfil'));
  try {
    const datos = chat([mensaje(1, { text: '', text_entities: [{ type: 'plain', text: 'Paella 👩‍👩‍👧 en ' }, { type: 'link', text: 'https://a.example/b' }] }), mensaje(2, { text: 'Paella, col·legi', reply_to_message_id: 1 })], { name: 'En Firefox' });
    await f.ir(APP);
    await f.elegir('[data-prueba="archivo"]', await crearZip(info.outputPath('a.zip'), { 'result.json': aJson(datos) }));
    await expect.poll(() => f.texto('categorias')).toContain('Análisis');
    await f.evaluar(`document.querySelector('.categorias-tira button:nth-child(3)').click()`);
    await expect.poll(() => f.texto('lista-palabras')).toMatch(/paella\s*2 veces/);
    expect(await f.texto('lista-palabras')).toContain('col·legi');
    expect(await f.texto('lista-emojis')).toContain('👩‍👩‍👧');
    expect(await f.texto('lista-dominios')).toContain('a.example');
    expect(await f.evaluar('document.documentElement.scrollWidth - innerWidth')).toBeLessThanOrEqual(0);
    await f.evaluar(`document.querySelector('[data-prueba="lista-palabras"] .dato-abrir').click()`);
    await expect.poll(() => f.evaluar(`document.querySelectorAll('[data-prueba="lista-mensajes"] .hallazgo').length`)).toBe(2);
    await f.evaluar(`document.querySelector('[data-prueba="lista-mensajes"] > button').click()`);
    await expect.poll(() => f.evaluar(`document.activeElement?.dataset.dato ?? ''`)).toBe('palabras-paella');
    expect(f.eventos.filter((e) => !/^red: (about|resource|chrome|moz-extension):/.test(e))).toEqual([]);
  } finally {
    await f.cerrar();
  }
});

test('Firefox: informe técnico con sus huellas', async ({}, info) => {
  test.skip(!RUTA, 'Firefox no está instalado');
  const f = await Firefox.abrir(info.outputPath('perfil'));
  try {
    const archivos = archivosDeInforme();
    const origen = await crearZip(info.outputPath('v.zip'), archivos);
    await f.ir(APP);
    await f.elegir('[data-prueba="archivo"]', origen);
    await expect.poll(() => f.texto('categorias')).toContain('Ficha');
    await f.evaluar(`document.querySelector('.categorias-tira button:last-child').click()`);
    await f.evaluar(`HTMLAnchorElement.prototype.click = function () { window.descarga = this.download }`);
    await f.evaluar(`(() => { const crear = URL.createObjectURL; URL.createObjectURL = (b) => { window.creado = b; return crear.call(URL, b) } })()`);
    await expect.poll(() => f.evaluar(`!!document.querySelector('[data-prueba="informe"]')`)).toBe(true);
    await f.pulsar('[data-prueba="informe"]');
    await expect.poll(() => f.texto('crear-informe')).toContain('peritaje informático');
    await f.pulsar('.exportar [type="submit"]');
    await expect.poll(() => f.texto('huella')).toMatch(/^[0-9a-f]{64}$/);
    expect(await f.evaluar('window.descarga')).toMatch(/^iayo-gram-informe-técnico-piso-de-ejemplo-.*\.zip$/);
    const base64 = String(await f.evaluar(`new Promise((ok) => { const l = new FileReader(); l.onload = () => ok(l.result.split(',')[1]); l.readAsDataURL(window.creado) })`));
    const zip = new Map<string, Uint8Array>();
    for (const e of await new ZipReader(new BlobReader(new Blob([Buffer.from(base64, 'base64')]))).getEntries()) {
      if (!e.directory) zip.set(e.filename, await e.getData(new Uint8ArrayWriter(), { checkSignature: true }));
    }
    const huellaDe = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
    const manifest = JSON.parse(Buffer.from(zip.get('manifest.json')!).toString('utf8'));
    expect(await f.texto('huella')).toBe(huellaDe(zip.get('manifest.json')!));
    expect(manifest.origen.sha256).toBe(huellaDe(readFileSync(origen)));
    expect(manifest.pdf[0].sha256).toBe(huellaDe(zip.get(manifest.pdf[0].nombre)!));
    for (const a of manifest.archivos) expect(a.sha256, a.ruta).toBe(huellaDe(archivos[a.ruta.replace('ChatExport/', '')]!));
    const pdf = await getDocument({ data: new Uint8Array(zip.get(manifest.pdf[0].nombre)!), verbosity: 0 }).promise;
    let texto = '';
    for (let i = 1; i <= pdf.numPages; i++) texto += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join('');
    expect(texto).toContain('Zona horaria de los mensajes');
    expect(texto).toContain('Инна Выдуманная');
    await pdf.loadingTask.destroy();
    // Sin tocar el portapapeles de verdad de quien pasa los tests.
    await f.evaluar(`navigator.clipboard.writeText = async (x) => { window.copiado = x }`);
    await f.pulsar('[data-prueba="informe-listo"] .boton:not(.principal)');
    await expect.poll(() => f.texto('copia')).toBe('Huella copiada.');
    expect(await f.evaluar('window.copiado')).toBe(await f.texto('huella'));
    expect(f.eventos.filter((e) => !/^red: (about|resource|chrome|moz-extension):/.test(e))).toEqual([]);
  } finally {
    await f.cerrar();
  }
});
