import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { aJson, chat, mensaje } from '../sinteticos/generador.ts';
import { png, tgs } from '../sinteticos/medios.ts';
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

type Objeto = Record<string, unknown>;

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
        if (m.method === 'log.entryAdded') this.eventos.push(`${m.params['level']}: ${m.params['text']}`);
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

  ir(url: string) {
    return this.orden('browsingContext.navigate', { context: this.contexto, url, wait: 'complete' });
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

  texto(prueba: string): Promise<unknown> {
    return this.evaluar(`document.querySelector('[data-prueba="${prueba}"]')?.textContent ?? null`);
  }

  async cerrar(): Promise<void> {
    const fin = new Promise((ok) => this.proceso.on('exit', ok));
    await this.orden('browser.close').catch(() => this.proceso.kill());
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
    await f.evaluar(`document.querySelector('[data-prueba="categorias"] button:last-child').click()`);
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
    await f.evaluar(`document.querySelector('[data-prueba="categorias"] button:last-child').click()`);
    await expect.poll(() => f.texto('tabla-adjuntos')).toContain('Documentos21');
    expect(await f.texto('mensajes')).toBe('5');
    expect(await f.texto('tabla-adjuntos')).toContain('Documentos21');
    expect(await f.evaluar('document.title')).toBe('IAyo Gram');

    await f.ir(APP);
    await f.elegir('[data-prueba="archivo"]', await crearZip(info.outputPath('cuenta.zip'), CUENTA_HTML));
    await expect.poll(() => f.texto('chats')).toContain('Canal antiguo');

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
    expect(await f.evaluar(`indexedDB.databases().then((b) => b.length + localStorage.length + sessionStorage.length)`)).toBe(0);
    // Firefox pide datos propios al arrancar; solo cuentan las peticiones de la página.
    expect(f.eventos.filter((e) => !/^red: (about|resource|chrome|moz-extension):/.test(e))).toEqual([]);
  } finally {
    await f.cerrar();
  }
});
