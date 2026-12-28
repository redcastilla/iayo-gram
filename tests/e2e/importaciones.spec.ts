import { chromium, expect, type Page } from '@playwright/test';
import { readFileSync, renameSync } from 'node:fs';
import { aJson, chat, chatGrande, mensaje } from '../sinteticos/generador.ts';
import { APP, CUENTA, crearCarpeta, crearZip } from './apoyo.ts';
import { dato, soltar, test } from './base.ts';

const exportacion = (name: string, archivos: Record<string, string>) => ({
  'result.json': aJson(chat(Object.keys(archivos).map((photo, i) => mensaje(i + 1, { photo })), { name })),
  ...archivos,
});
const PLAYA = exportacion('Playa sintética', { 'photos/a.jpg': 'uno', 'photos/b.jpg': 'dos' });
const MONTE = exportacion('Monte sintético', { 'photos/c.jpg': 'tres' });

const nombres = (app: Page) => dato(app, 'importaciones').locator('.importacion-abrir .cortado');
const casilla = (app: Page) => dato(app, 'recordar');
/** La marca cambia cuando se ha guardado o borrado de verdad, no al pulsar. */
const marcar = async (app: Page, activar: boolean) => {
  await casilla(app).click();
  await expect(casilla(app)).toBeChecked({ checked: activar });
};
const abrirDe = (app: Page, nombre: string) => app.locator('.importacion-abrir', { hasText: nombre }).click();
const opcion = async (app: Page, nombre: string, accion: string) => {
  const boton = app.getByRole('button', { name: `Opciones de ${nombre}` });
  if ((await boton.getAttribute('aria-expanded')) !== 'true') await boton.click();
  await dato(app, 'opciones').getByRole('button', { name: accion }).click();
};
const otra = (app: Page) => app.getByRole('button', { name: 'Abrir otra exportación' }).click();

/** Marca el primer mensaje y enseña la lista de marcadores. */
const marcarPrimero = async (app: Page) => {
  await dato(app, 'categorias').getByRole('button', { name: 'Leer chat' }).click();
  await app.locator('[data-posicion="0"] .estrella').click();
  await app.locator('.pestanas button').last().click();
  await expect(dato(app, 'marcadores').locator('.hallazgo')).toHaveCount(1);
};

/** Todo lo que un HTML abierto desde el disco puede dejar guardado. */
const guardado = (page: Page) =>
  page.evaluate(async () => {
    const bases = (await indexedDB.databases()).map((b) => b.name);
    const registros: Record<string, unknown>[] = [];
    if (bases.includes('iayo-gram')) {
      const base = await new Promise<IDBDatabase>((ok) => {
        const p = indexedDB.open('iayo-gram');
        p.onsuccess = () => ok(p.result);
      });
      const todos = await new Promise<Record<string, unknown>[]>((ok) => {
        const p = base.transaction('importaciones').objectStore('importaciones').getAll();
        p.onsuccess = () => ok(p.result);
      });
      registros.push(...todos.map((r) => ({ ...r, manejador: (r['manejador'] as FileSystemHandle).name })));
      base.close();
    }
    return { bases, registros, otros: localStorage.length + sessionStorage.length + document.cookie.length };
  });
const NADA = { bases: [], registros: [], otros: 0 };

/** Da permiso de lectura como si se aceptara el aviso, que un navegador sin ventana no puede enseñar. */
async function permitir(app: Page, ruta: string) {
  await app.evaluate(() => {
    const parar = (e: DragEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    addEventListener('dragover', parar, { capture: true, once: true });
    const w = window as unknown as { permiso: Promise<unknown> };
    w.permiso = new Promise((ok) =>
      addEventListener(
        'drop',
        (e) => {
          parar(e);
          ok((e.dataTransfer!.items[0] as unknown as { getAsFileSystemHandle(): Promise<unknown> }).getAsFileSystemHandle());
        },
        { capture: true, once: true },
      ),
    );
  });
  await soltar(app, ruta);
  await app.evaluate(async () => void (await (window as unknown as { permiso: Promise<unknown> }).permiso));
}

/** Desde la próxima carga, el navegador contesta esto al consultar o pedir permiso, en vez de lo que diría él. */
const responder = (app: Page, consulta: PermissionState, peticion?: PermissionState) =>
  app.addInitScript(
    ([consulta, peticion]) => {
      const p = FileSystemHandle.prototype as unknown as Record<string, unknown>;
      p['queryPermission'] = async () => consulta;
      Object.assign(window, { original: p['requestPermission'] });
      if (peticion) p['requestPermission'] = async () => peticion;
    },
    [consulta, peticion] as const,
  );

/**
 * El permiso suele aguantar una recarga, pero el navegador puede retirarlo si termina de cerrar la página
 * anterior antes de tiempo. Con otra pestaña que también lo usa, lo mantiene siempre.
 */
async function mantenerPermiso(app: Page, titulo: string) {
  const otraPestana = await app.context().newPage();
  await otraPestana.goto(APP);
  await expect(dato(otraPestana, 'titulo')).toHaveText(titulo);
}

test('con la casilla desactivada no se guarda nada', async ({ app }, info) => {
  // Además de mirar el resultado, comprueba que ni siquiera lo intenta.
  await app.addInitScript(() => {
    const intentos: string[] = [];
    Object.assign(window, { intentos });
    for (const metodo of ['open', 'deleteDatabase'] as const) {
      const original = IDBFactory.prototype[metodo];
      IDBFactory.prototype[metodo] = function (this: IDBFactory, ...datos: [string]) {
        intentos.push(metodo);
        return original.apply(this, datos);
      };
    }
    const poner = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...datos) {
      intentos.push('setItem');
      poner.apply(this, datos);
    };
  });
  await app.reload();
  await expect(casilla(app)).toBeEnabled();
  await expect(casilla(app)).not.toBeChecked();
  await expect(dato(app, 'recuerdo')).toContainText('La aplicación no recuerda tus importaciones');

  await soltar(app, crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await app.locator('.tarjeta .a-papelera').first().click();
  // Un marcador también se queda solo en memoria.
  await marcarPrimero(app);
  await expect(dato(app, 'marcadores')).toContainText('Los marcadores se pierden al cerrar o recargar');
  await otra(app);
  await dato(app, 'archivo').setInputFiles(await crearZip(info.outputPath('monte.zip'), MONTE));
  await expect(nombres(app)).toHaveText(['Monte sintético', 'Playa sintética']);
  await opcion(app, 'Playa sintética', 'Cambiar nombre');
  await dato(app, 'nombre-importacion').fill('Vacaciones');
  await app.keyboard.press('Enter');
  await opcion(app, 'Vacaciones', 'Fijar arriba');
  await expect(nombres(app)).toHaveText(['Vacaciones', 'Monte sintético']);
  const descarga = app.waitForEvent('download');
  await opcion(app, 'Vacaciones', 'Exportar adjuntos');
  await descarga;
  await opcion(app, 'Monte sintético', 'Quitar de la lista');

  expect(await app.evaluate(() => (window as unknown as { intentos: string[] }).intentos)).toEqual([]);
  expect(await guardado(app)).toEqual(NADA);
  await app.reload();
  await expect(casilla(app)).toBeEnabled();
  await expect(nombres(app)).toHaveCount(0);
  await expect(dato(app, 'zona')).toBeVisible();
  await expect(dato(app, 'continuar')).toHaveCount(0);
  await expect(dato(app, 'importaciones')).toContainText('Aquí aparecerán');
});

test('cambia entre importaciones conservando lo hecho en cada una', async ({ app }, info) => {
  await soltar(app, crearCarpeta(info.outputPath('playa'), PLAYA));
  await app.locator('.tarjeta .a-papelera').first().click();
  await expect(app.locator('.tarjeta')).toHaveCount(1);
  await otra(app);
  await soltar(app, crearCarpeta(info.outputPath('monte'), MONTE));
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  await abrirDe(app, 'Playa');
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await expect(app.locator('.importacion.activa')).toContainText('Playa sintética');
  await expect(app.locator('.tarjeta')).toHaveCount(1);
  await expect(dato(app, 'categorias').getByRole('button', { name: 'Papelera 1' })).toBeVisible();
  // Lo mismo abierto otra vez no se repite en la lista.
  await otra(app);
  await soltar(app, info.outputPath('playa'));
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await expect(nombres(app)).toHaveCount(2);
  // Al quitar la que se está viendo, se vuelve al inicio.
  await opcion(app, 'Playa sintética', 'Quitar de la lista');
  await expect(dato(app, 'nota-general')).toContainText('Tu exportación no se ha tocado');
  await expect(dato(app, 'zona')).toBeVisible();
  await expect(app.locator('.importacion-abrir')).toBeFocused();
  expect(readFileSync(info.outputPath('playa/photos/a.jpg'), 'utf8')).toBe('uno');
});

test('con la casilla activada recuerda la lista, y al desactivarla lo borra todo', async ({ app }, info) => {
  const playa = crearCarpeta(info.outputPath('playa'), PLAYA);
  await expect(app.getByRole('checkbox', { name: 'Recordar mis importaciones' })).toHaveAccessibleDescription(
    /identificador numérico de los mensajes que marques, con la posición de su chat, nunca su texto, su autor ni sus adjuntos; otro HTML abierto desde el disco en este mismo navegador podría ver los nombres/,
  );
  await soltar(app, playa);
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  // También guarda lo abierto antes de activarla.
  await marcar(app, true);
  await expect(dato(app, 'nota-general')).toContainText('recuerda tus importaciones');
  await otra(app);
  await expect(dato(app, 'recuerdo')).toContainText('Este navegador recuerda tu lista');
  await soltar(app, await crearZip(info.outputPath('monte.zip'), MONTE));
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  await opcion(app, 'Playa sintética', 'Cambiar nombre');
  await dato(app, 'nombre-importacion').fill('  Vacaciones  ');
  await app.getByRole('button', { name: 'Guardar' }).click();
  await opcion(app, 'Vacaciones', 'Subir');
  await expect(nombres(app)).toHaveText(['Vacaciones', 'Monte sintético']);

  // Exactamente estos campos: nada de mensajes, participantes ni adjuntos.
  const { bases, registros, otros } = await guardado(app);
  expect({ bases, otros }).toEqual({ bases: ['iayo-gram'], otros: 0 });
  expect(registros.map((r) => Object.keys(r).sort())).toEqual(Array(2).fill(['fecha', 'fijada', 'id', 'manejador', 'marcadores', 'nombre', 'orden', 'periodo', 'ultima']));
  expect(registros.map((r) => `${r['nombre']}: ${r['manejador']}`).sort()).toEqual(['Monte sintético: monte.zip', 'Vacaciones: playa']);

  await responder(app, 'prompt');
  await app.reload();
  await expect(casilla(app)).toBeChecked();
  await expect(nombres(app)).toHaveText(['Vacaciones', 'Monte sintético']);
  await expect(app.locator('.importacion').first()).toContainText(/Importada el \d+ \S+ \d{4}Mensajes: 1 sept 2026/);
  await permitir(app, playa);
  await abrirDe(app, 'Vacaciones');
  await expect(app.locator('.tarjeta')).toHaveCount(2);
  await expect(nombres(app)).toHaveCount(2);

  await opcion(app, 'Monte sintético', 'Quitar de la lista');
  await expect.poll(async () => (await guardado(app)).registros.map((r) => r['nombre'])).toEqual(['Vacaciones']);

  await marcar(app, false);
  await expect(dato(app, 'nota-general')).toContainText('Se ha borrado todo lo guardado');
  expect(await guardado(app)).toEqual(NADA);
  // Lo que se haga después tampoco se guarda.
  await opcion(app, 'Vacaciones', 'Fijar arriba');
  expect(await guardado(app)).toEqual(NADA);
  await app.reload();
  await expect(casilla(app)).not.toBeChecked();
  await expect(nombres(app)).toHaveCount(0);
});

test('de los marcadores solo guarda el identificador, y se borran al quitar la importación o desactivar la casilla', async ({ app }, info) => {
  const secreto = 'palabra-que-no-debe-guardarse';
  const datos = chat(
    [mensaje(7), mensaje(41, { text: secreto, from: 'Autora Inventada', from_id: 'user777' }), mensaje(52)],
    { name: 'Con marcadores', id: 987654 },
  );
  await soltar(app, crearCarpeta(info.outputPath('uno'), { 'result.json': aJson(datos) }));
  // Marcado antes de activar la casilla: al activarla, también se guarda.
  await marcarPrimero(app);
  expect(await guardado(app)).toEqual(NADA);
  await marcar(app, true);
  await expect(dato(app, 'marcadores')).toContainText('solo guarda el identificador');
  await app.locator('[data-posicion="1"] .estrella').click();
  const marcadores = async () => (await guardado(app)).registros.map((r) => r['marcadores']);
  await expect.poll(marcadores).toEqual([{ '0-0': [7, 41] }]);
  const todo = JSON.stringify(await guardado(app));
  for (const dato of [secreto, 'Autora', 'user777', '987654', 'Ejemplo', 'user100']) expect(todo).not.toContain(dato);

  // Siguen al recargar, y cambiar el nombre no los pierde.
  await mantenerPermiso(app, 'Con marcadores');
  await app.reload();
  await expect(dato(app, 'titulo')).toHaveText('Con marcadores');
  await opcion(app, 'Con marcadores', 'Fijar arriba');
  await app.locator('.pestanas button').last().click();
  await expect(dato(app, 'marcadores').locator('.hallazgo')).toHaveCount(2);
  await dato(app, 'marcadores').locator('.estrella').first().click();
  await expect.poll(marcadores).toEqual([{ '0-0': [41] }]);
  await expect(dato(app, 'marcadores').locator('.hallazgo')).toContainText([secreto]);

  // Al desactivarla se borra todo; lo de esta visita sigue en pantalla.
  await marcar(app, false);
  await expect(dato(app, 'nota-general')).toContainText('Se ha borrado todo lo guardado');
  expect(await guardado(app)).toEqual(NADA);
  await expect(dato(app, 'marcadores').locator('.hallazgo')).toHaveCount(1);
  await app.locator('[data-posicion="2"] .estrella').click();
  await expect(dato(app, 'marcadores').locator('.hallazgo')).toHaveCount(2);
  expect(await guardado(app)).toEqual(NADA);

  await marcar(app, true);
  await expect.poll(marcadores).toEqual([{ '0-0': [41, 52] }]);
  await opcion(app, 'Con marcadores', 'Quitar de la lista');
  await expect.poll(async () => (await guardado(app)).registros).toEqual([]);
});

test('dos pestañas marcan mensajes sin pisarse', async ({ app, context }, info) => {
  await marcar(app, true);
  await soltar(app, crearCarpeta(info.outputPath('uno'), { 'result.json': aJson(chat([mensaje(1), mensaje(2), mensaje(3)], { name: 'Compartida' })) }));
  await marcarPrimero(app);
  const pestana = await context.newPage();
  await pestana.goto(APP);
  await expect(dato(pestana, 'titulo')).toHaveText('Compartida');
  await pestana.locator('[data-posicion="1"] .estrella').click();
  await app.locator('[data-posicion="2"] .estrella').click();
  await expect.poll(async () => (await guardado(app)).registros.map((r) => r['marcadores'])).toEqual([{ '0-0': [1, 2, 3] }]);
});

test('explica la falta de permiso y las carpetas movidas, y deja elegirlas otra vez', async ({ app }, info) => {
  const playa = crearCarpeta(info.outputPath('playa'), PLAYA);
  await marcar(app, true);
  await soltar(app, playa);
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await responder(app, 'denied', 'denied');
  await app.reload();
  await dato(app, 'continuar').getByRole('button').click();
  await expect(dato(app, 'error')).toContainText('no tiene permiso para leer');
  await expect(dato(app, 'continuar')).toBeVisible();
  await app.evaluate(() => {
    const p = FileSystemHandle.prototype as unknown as { requestPermission: unknown };
    p.requestPermission = (window as unknown as { original: unknown }).original;
  });

  await permitir(app, playa);
  const nueva = info.outputPath('playa-movida');
  renameSync(playa, nueva);
  await abrirDe(app, 'Playa');
  await expect(dato(app, 'error')).toContainText('No se encuentra la carpeta o el ZIP');
  // El selector del sistema no se puede manejar aquí: devuelve la carpeta que se acaba de arrastrar.
  await permitir(app, nueva);
  await app.evaluate(() => Object.assign(window, { showDirectoryPicker: () => (window as unknown as { permiso: unknown }).permiso }));
  await opcion(app, 'Playa sintética', 'Volver a elegir');
  await expect(app.locator('.tarjeta')).toHaveCount(2);
  expect((await guardado(app)).registros.map((r) => r['manejador'])).toEqual(['playa-movida']);
});

test('al recargar abre sola la última que se abrió', async ({ app, context }, info) => {
  await marcar(app, true);
  await soltar(app, crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await otra(app);
  await soltar(app, await crearZip(info.outputPath('monte.zip'), MONTE));
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  await mantenerPermiso(app, 'Monte sintético');
  await app.reload();
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  await expect(app.locator('.tarjeta')).toHaveCount(1);

  // Cuenta la última abierta, no la última importada, y solo hay una.
  await abrirDe(app, 'Playa');
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await opcion(app, 'Monte sintético', 'Fijar arriba');
  const ultimas = async () => (await guardado(app)).registros.filter((r) => r['ultima']).map((r) => r['nombre']);
  await expect.poll(ultimas).toEqual(['Playa sintética']);
  await app.reload();
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await expect(app.locator('.importacion.activa')).toContainText('Playa sintética');
  await expect(app.locator('.tarjeta')).toHaveCount(2);

  // Lo que se cambie aquí no altera cuál fue la última en otra pestaña.
  const pestana = await context.newPage();
  await pestana.goto(APP);
  await expect(dato(pestana, 'titulo')).toHaveText('Playa sintética');
  await abrirDe(pestana, 'Monte');
  await expect(dato(pestana, 'titulo')).toHaveText('Monte sintético');
  await opcion(app, 'Playa sintética', 'Fijar arriba');
  await expect.poll(async () => (await guardado(app)).registros.every((r) => r['fijada'])).toBe(true);
  expect(await ultimas()).toEqual(['Monte sintético']);
  await pestana.close();

  // Sin la última, queda la importada más tarde.
  await opcion(app, 'Monte sintético', 'Quitar de la lista');
  await expect.poll(async () => (await guardado(app)).registros.length).toBe(1);
  await app.reload();
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
});

test('sin permiso, al recargar ofrece continuar con la última', async ({ app }, info) => {
  const nombre = 'Playa sintética con un nombre muy largo que no cabe en un teléfono';
  const playa = crearCarpeta(info.outputPath('playa'), exportacion(nombre, { 'photos/a.jpg': 'uno' }));
  await marcar(app, true);
  await soltar(app, playa);
  await expect(dato(app, 'titulo')).toHaveText(nombre);
  await responder(app, 'prompt');
  await app.setViewportSize({ width: 360, height: 740 });
  await app.reload();
  const continuar = app.getByRole('button', { name: `Continuar con «${nombre}»` });
  await expect(continuar).toBeVisible();
  await expect(continuar).toHaveAccessibleDescription(/puede pedirte permiso/);
  await expect(dato(app, 'zona')).toBeVisible();
  expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await permitir(app, playa);
  await continuar.click();
  await expect(dato(app, 'titulo')).toHaveText(nombre);
  // Ya abierta en esta visita, el botón sobra.
  await otra(app);
  await expect(dato(app, 'zona')).toBeVisible();
  await expect(continuar).toHaveCount(0);
});

test('si la última se ha movido, lo explica y deja la página lista', async ({ app }, info) => {
  const playa = crearCarpeta(info.outputPath('playa'), {
    'result.json': aJson(chat([mensaje(1, { file: 'files/a.txt' })], { name: 'Playa sintética' })),
    'files/a.txt': 'uno',
  });
  await marcar(app, true);
  await soltar(app, playa);
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await mantenerPermiso(app, 'Playa sintética');
  renameSync(playa, info.outputPath('playa-movida'));
  await app.reload();
  await expect(dato(app, 'error')).toContainText('No se encuentra la carpeta o el ZIP');
  await expect(dato(app, 'zona')).toBeVisible();
  await expect(casilla(app)).toBeChecked();
});

test('exporta los adjuntos sin entrar ni cambiar lo que se está viendo', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await otra(app);
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('monte'), MONTE));
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  const espera = app.waitForEvent('download');
  await opcion(app, 'Playa sintética', 'Exportar adjuntos');
  const descarga = await espera;
  expect(descarga.suggestedFilename()).toMatch(/^iayo-gram-playa-sintética-\d{8}-\d{6}\.zip$/);
  const zip = readFileSync(await descarga.path());
  for (const texto of ['Fotos/a.jpg', 'Fotos/b.jpg', 'uno', 'dos']) expect(zip.includes(texto)).toBe(true);
  await expect(dato(app, 'nota-general')).toContainText('ZIP guardado');
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  await expect(app.locator('.tarjeta')).toHaveCount(1);

  await otra(app);
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('cuenta'), CUENTA));
  await opcion(app, 'cuenta', 'Exportar adjuntos');
  await expect(dato(app, 'nota-general')).toContainText('no tiene adjuntos que exportar');
});

test('avisa de las que no se pueden recordar y busca cuando hay muchas', async ({ app }, info) => {
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await marcar(app, true);
  await expect(dato(app, 'nota-general')).toContainText('hay que volver a elegirlas');
  await expect(app.locator('.importacion')).toContainText('No se recordará');
  expect((await guardado(app)).registros).toEqual([]);
  for (let i = 1; i <= 5; i++) {
    await otra(app);
    await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath(`n${i}`), exportacion(`Número ${i}`, { 'photos/a.jpg': `${i}` })));
    await expect(dato(app, 'titulo')).toHaveText(`Número ${i}`);
  }
  await dato(app, 'buscar-importacion').fill('numero 3');
  await expect(nombres(app)).toHaveText(['Número 3']);
});

test('en móvil, el panel se despliega y no desborda', async ({ app }, info) => {
  await app.setViewportSize({ width: 360, height: 740 });
  await expect(casilla(app)).toBeHidden();
  await app.getByRole('button', { name: /^Importaciones/ }).click();
  await expect(casilla(app)).toBeVisible();
  expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await dato(app, 'carpeta').setInputFiles(crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await expect(casilla(app)).toBeHidden();
});

test('la lista sobrevive a cerrar el navegador', async ({}, info) => {
  // Abre dos veces un navegador entero, con su perfil.
  test.setTimeout(90_000);
  const abrir = async () => {
    const contexto = await chromium.launchPersistentContext(info.outputPath('perfil'), { channel: 'msedge', locale: 'es-ES' });
    const page = contexto.pages()[0] ?? (await contexto.newPage());
    await page.goto(APP);
    return { contexto, page };
  };
  const antes = await abrir();
  await marcar(antes.page, true);
  await soltar(antes.page, crearCarpeta(info.outputPath('playa'), PLAYA));
  await expect(dato(antes.page, 'titulo')).toHaveText('Playa sintética');
  await antes.contexto.close();
  const despues = await abrir();
  await expect(casilla(despues.page)).toBeChecked();
  await expect(nombres(despues.page)).toHaveText(['Playa sintética']);
  // Al cerrar el navegador se pierde el permiso: hace falta una pulsación.
  await expect(despues.page.getByRole('button', { name: 'Continuar con «Playa sintética»' })).toBeVisible();
  await despues.contexto.close();
});

test('tras recargar pide permiso una sola vez por importación, aunque se cancele o solo se exporte', async ({ app }, info) => {
  const playa = crearCarpeta(info.outputPath('playa'), PLAYA);
  const monte = crearCarpeta(info.outputPath('monte'), { ...MONTE, 'result.json': aJson(chatGrande(60_000)) });
  await marcar(app, true);
  await soltar(app, playa);
  await expect(dato(app, 'titulo')).toHaveText('Playa sintética');
  await expect(dato(app, 'permiso')).toHaveCount(0);
  await otra(app);
  await soltar(app, monte);
  await expect(dato(app, 'categorias')).toBeVisible({ timeout: 20_000 });
  const grande = (await dato(app, 'titulo').textContent())!;

  // Como si el navegador hubiera retirado el permiso, y contando cada vez que se le pide.
  await responder(app, 'prompt');
  await app.reload();
  await expect(dato(app, 'recuerdo')).toContainText('una vez por importación, la primera vez que la abras o la exportes');
  await expect(dato(app, 'permiso')).toContainText('No vuelve a preguntar hasta que recargues');
  const sinLeer = app.locator('.importacion', { hasText: 'Sin leer desde la última recarga' });
  await expect(sinLeer).toHaveCount(2);
  await permitir(app, playa);
  await permitir(app, monte);
  await app.evaluate(() => {
    const p = FileSystemHandle.prototype as unknown as { requestPermission(o: object): Promise<string> };
    const pedir = p.requestPermission;
    const w = window as unknown as { pedidos: string[] };
    w.pedidos = [];
    p.requestPermission = function (this: FileSystemHandle, o) {
      w.pedidos.push(this.name);
      return pedir.call(this as never, o);
    };
  });
  const pedidos = () => app.evaluate(() => (window as unknown as { pedidos: string[] }).pedidos);

  // Se cancela al abrirla, cuando ya se está leyendo su contenido.
  await abrirDe(app, grande);
  await expect.poll(pedidos).toEqual(['monte']);
  await expect(dato(app, 'progreso')).toContainText(/Buscando|Leyendo/);
  await dato(app, 'progreso').getByRole('button', { name: 'Cancelar' }).click();
  await expect(dato(app, 'error')).toHaveText('Carga cancelada.');
  await expect(sinLeer).toHaveCount(1);
  await expect(dato(app, 'continuar')).toContainText('se abre sin volver a pedir permiso');

  for (let i = 0; i < 2; i++) {
    const descarga = app.waitForEvent('download');
    await opcion(app, 'Playa sintética', 'Exportar adjuntos');
    await descarga;
    await expect(dato(app, 'nota-general')).toContainText('ZIP guardado');
  }
  await expect(sinLeer).toHaveCount(0);
  await expect(dato(app, 'permiso')).toHaveCount(0);
  await abrirDe(app, 'Playa');
  await expect(app.locator('.tarjeta')).toHaveCount(2);
  await abrirDe(app, grande);
  await expect(dato(app, 'titulo')).toHaveText(grande, { timeout: 20_000 });
  expect(await pedidos()).toEqual(['monte', 'playa']);
});

test('si los archivos cambian en el disco, avisa y al repetir los vuelve a leer', async ({ app }, info) => {
  const playa = crearCarpeta(info.outputPath('playa'), PLAYA);
  await marcar(app, true);
  await soltar(app, playa);
  await app.locator('.tarjeta .a-papelera').first().click();
  await expect(app.locator('.tarjeta')).toHaveCount(1);
  await otra(app);
  await soltar(app, crearCarpeta(info.outputPath('monte'), MONTE));
  await expect(dato(app, 'titulo')).toHaveText('Monte sintético');
  crearCarpeta(playa, exportacion('Playa sintética', { 'photos/a.jpg': 'uno', 'photos/b.jpg': 'dos', 'photos/e.jpg': 'cinco' }));
  await abrirDe(app, 'Playa');
  await expect(dato(app, 'error')).toContainText('No se ha podido leer un archivo');
  await abrirDe(app, 'Playa');
  // Es otro contenido: la papelera de antes ya no vale.
  await expect(app.locator('.tarjeta')).toHaveCount(3);
});
