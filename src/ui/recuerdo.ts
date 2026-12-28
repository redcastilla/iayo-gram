/**
 * Lo único que la aplicación guarda en el navegador: la lista de importaciones y los ajustes elegidos a mano, y solo
 * con la casilla activada.
 *
 * No hay un ajuste aparte: la casilla está activada si existe esta base de datos. Así, desactivada, no queda
 * nada guardado. Con `file://` la base es común a todos los HTML abiertos desde el disco en el mismo navegador;
 * por eso aquí nunca entra contenido de los chats.
 */
export interface Recordada {
  id: string;
  nombre: string;
  /** Posición en la lista: primero las más bajas. */
  orden: number;
  fijada: boolean;
  /** Cuándo se importó, en milisegundos. */
  fecha: number;
  /** Primer y último mensaje, si es de un solo chat, como en `FichaChat`. Falta en las guardadas antes de añadirlo. */
  periodo?: [primera: number, ultima: number] | undefined;
  /** Si es la última que se abrió, para volver a ella al recargar. No se guarda cuándo. */
  ultima?: boolean | undefined;
  /**
   * Mensajes marcados: solo su identificador, por la posición del chat en la exportación. Nunca el texto, el
   * autor ni el nombre o el identificador del chat.
   */
  marcadores?: Record<string, number[]> | undefined;
  /** Acceso a la carpeta o al ZIP. No contiene los archivos, y leerlos exige permiso. */
  manejador: FileSystemHandle;
}

const BASE = 'iayo-gram';
const ALMACEN = 'importaciones';
const AJUSTES = 'ajustes';
type Almacen = typeof ALMACEN | typeof AJUSTES;

const soloNumeros = (marcadores: Recordada['marcadores']): Record<string, number[]> =>
  Object.fromEntries(
    Object.entries(marcadores ?? {})
      .map(([chat, ids]) => [chat, ids.filter(Number.isSafeInteger)] as const)
      .filter(([, ids]) => ids.length),
  );

/** Copia campo a campo, para que nunca se guarde algo añadido después por descuido. */
const soloLoPrevisto = ({ id, nombre, orden, fijada, fecha, periodo, ultima, marcadores, manejador }: Recordada): Recordada => ({
  id,
  nombre,
  orden,
  fijada,
  fecha,
  periodo,
  ultima: ultima === true,
  marcadores: soloNumeros(marcadores),
  manejador,
});

// Una operación detrás de otra: un guardado pendiente no puede adelantarse a un borrado.
let cola: Promise<unknown> = Promise.resolve();
function enOrden<T>(tarea: () => Promise<T>): Promise<T> {
  const resultado = cola.then(tarea);
  cola = resultado.catch(() => undefined);
  return resultado;
}

const existe = async (): Promise<boolean> => (await indexedDB.databases()).some((b) => b.name === BASE);

/** `null` si la base no existe y no se pide crearla: otra pestaña ha podido desactivar la casilla. */
function abrirBase(crear: boolean): Promise<IDBDatabase | null> {
  return new Promise((resolver, rechazar) => {
    const peticion = indexedDB.open(BASE, 2);
    let ausente = false;
    peticion.onupgradeneeded = ({ oldVersion }) => {
      if (!oldVersion && !crear) {
        ausente = true;
        peticion.transaction!.abort();
        return;
      }
      // La versión 1 no tenía ajustes.
      if (!oldVersion) peticion.result.createObjectStore(ALMACEN, { keyPath: 'id' });
      peticion.result.createObjectStore(AJUSTES);
    };
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = (e) => {
      e.preventDefault();
      if (ausente) resolver(null);
      else rechazar(peticion.error);
    };
  });
}

/** `false` si la casilla ya no está activada. */
async function escribir(tarea: (almacen: IDBObjectStore) => void, crear = false, nombre: Almacen = ALMACEN): Promise<boolean> {
  const base = await abrirBase(crear);
  if (!base) return false;
  try {
    await new Promise<void>((resolver, rechazar) => {
      const transaccion = base.transaction(nombre, 'readwrite');
      transaccion.oncomplete = () => resolver();
      transaccion.onabort = () => rechazar(transaccion.error);
      tarea(transaccion.objectStore(nombre));
    });
    return true;
  } finally {
    base.close();
  }
}

/** `null` si la casilla está desactivada. */
const leer = <T>(nombre: Almacen, pedir: (almacen: IDBObjectStore) => IDBRequest): Promise<T | null> =>
  enOrden(async () => {
    if (!(await existe())) return null;
    const base = await abrirBase(false);
    if (!base) return null;
    try {
      return await new Promise<T>((resolver, rechazar) => {
        const peticion = pedir(base.transaction(nombre).objectStore(nombre));
        peticion.onsuccess = () => resolver(peticion.result as T);
        peticion.onerror = () => rechazar(peticion.error);
      });
    } finally {
      base.close();
    }
  });

export const leerRecordadas = (): Promise<Recordada[] | null> => leer(ALMACEN, (almacen) => almacen.getAll());

/** El idioma y el tema elegidos a mano. */
export type Ajustes = Record<string, string | null>;
export const leerAjustes = async (): Promise<Ajustes | null> => (await leer<Ajustes | undefined>(AJUSTES, (almacen) => almacen.get('elegidos'))) ?? null;
/** `false` si la casilla no está activada: entonces no se guarda nada. */
export const guardarAjustes = ({ idioma = null, tema = null }: Ajustes): Promise<boolean> =>
  enOrden(async () => (await existe()) && escribir((almacen) => almacen.put({ idioma, tema }, 'elegidos'), false, AJUSTES));

export const activarRecuerdo = (lista: Recordada[]): Promise<boolean> =>
  enOrden(() => escribir((almacen) => lista.forEach((r) => almacen.put(soloLoPrevisto(r))), true));

/**
 * Guarda la que se acaba de abrir, que pasa a ser la última. Si ya estaba, vale lo guardado: otra pestaña ha podido
 * cambiarle el nombre o los marcadores.
 */
export const recordar = (r: Recordada): Promise<boolean> =>
  enOrden(() =>
    escribir((almacen) => {
      const guardadas = almacen.getAll();
      guardadas.onsuccess = () => {
        const todas = guardadas.result as Recordada[];
        for (const otra of todas) if (otra.ultima && otra.id !== r.id) almacen.put(soloLoPrevisto({ ...otra, ultima: false }));
        const previa = todas.find((x) => x.id === r.id);
        almacen.put(soloLoPrevisto({ ...r, ...previa, manejador: r.manejador, ultima: true }));
      };
    }),
  );

export interface CambioRecordada {
  id: string;
  /** Solo lo que cambia, a partir de lo que haya guardado. */
  cambio: (guardada: Recordada) => Partial<Recordada>;
}

/** Solo cambia las que siguen guardadas: no recupera una que se haya quitado en otra pestaña. */
export const actualizarRecordadas = (cambios: CambioRecordada[]): Promise<boolean> =>
  enOrden(() =>
    escribir((almacen) => {
      for (const { id, cambio } of cambios) {
        const previa = almacen.get(id);
        previa.onsuccess = () => {
          const guardada = previa.result as Recordada | undefined;
          if (guardada) almacen.put(soloLoPrevisto({ ...guardada, ...cambio(guardada) }));
        };
      }
    }),
  );

export const olvidar = (id: string): Promise<boolean> => enOrden(() => escribir((almacen) => almacen.delete(id)));

/** Vacía la lista y elimina la base entera. */
export const olvidarTodo = (): Promise<void> =>
  enOrden(async () => {
    await escribir((almacen) => almacen.clear());
    await escribir((almacen) => almacen.clear(), false, AJUSTES);
    await new Promise<void>((resolver, rechazar) => {
      const peticion = indexedDB.deleteDatabase(BASE);
      peticion.onsuccess = () => resolver();
      peticion.onerror = () => rechazar(peticion.error);
    });
  });
