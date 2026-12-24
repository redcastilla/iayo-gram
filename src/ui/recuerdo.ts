/**
 * Lo único que la aplicación guarda en el navegador: la lista de importaciones, y solo con la casilla activada.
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
  /** Acceso a la carpeta o al ZIP. No contiene los archivos, y leerlos exige permiso. */
  manejador: FileSystemHandle;
}

const BASE = 'iayo-gram';
const ALMACEN = 'importaciones';

/** Copia campo a campo, para que nunca se guarde algo añadido después por descuido. */
const soloLoPrevisto = ({ id, nombre, orden, fijada, fecha, periodo, manejador }: Recordada): Recordada => ({
  id,
  nombre,
  orden,
  fijada,
  fecha,
  periodo,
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
    const peticion = indexedDB.open(BASE, 1);
    let ausente = false;
    peticion.onupgradeneeded = () => {
      if (crear) peticion.result.createObjectStore(ALMACEN, { keyPath: 'id' });
      else {
        ausente = true;
        peticion.transaction!.abort();
      }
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
async function escribir(tarea: (almacen: IDBObjectStore) => void, crear = false): Promise<boolean> {
  const base = await abrirBase(crear);
  if (!base) return false;
  try {
    await new Promise<void>((resolver, rechazar) => {
      const transaccion = base.transaction(ALMACEN, 'readwrite');
      transaccion.oncomplete = () => resolver();
      transaccion.onabort = () => rechazar(transaccion.error);
      tarea(transaccion.objectStore(ALMACEN));
    });
    return true;
  } finally {
    base.close();
  }
}

/** `null` si la casilla está desactivada. */
export const leerRecordadas = (): Promise<Recordada[] | null> =>
  enOrden(async () => {
    if (!(await existe())) return null;
    const base = await abrirBase(false);
    if (!base) return null;
    try {
      return await new Promise<Recordada[]>((resolver, rechazar) => {
        const peticion = base.transaction(ALMACEN).objectStore(ALMACEN).getAll();
        peticion.onsuccess = () => resolver(peticion.result as Recordada[]);
        peticion.onerror = () => rechazar(peticion.error);
      });
    } finally {
      base.close();
    }
  });

export const activarRecuerdo = (lista: Recordada[]): Promise<boolean> =>
  enOrden(() => escribir((almacen) => lista.forEach((r) => almacen.put(soloLoPrevisto(r))), true));

export const recordar = (r: Recordada): Promise<boolean> =>
  enOrden(() => escribir((almacen) => almacen.put(soloLoPrevisto(r))));

/** Solo cambia las que siguen guardadas: no recupera una que se haya quitado en otra pestaña. */
export const actualizarRecordadas = (cambiadas: Recordada[]): Promise<boolean> =>
  enOrden(() =>
    escribir((almacen) => {
      for (const r of cambiadas) {
        const previa = almacen.getKey(r.id);
        previa.onsuccess = () => {
          if (previa.result !== undefined) almacen.put(soloLoPrevisto(r));
        };
      }
    }),
  );

export const olvidar = (id: string): Promise<boolean> => enOrden(() => escribir((almacen) => almacen.delete(id)));

/** Vacía la lista y elimina la base entera. */
export const olvidarTodo = (): Promise<void> =>
  enOrden(async () => {
    await escribir((almacen) => almacen.clear());
    await new Promise<void>((resolver, rechazar) => {
      const peticion = indexedDB.deleteDatabase(BASE);
      peticion.onsuccess = () => resolver();
      peticion.onerror = () => rechazar(peticion.error);
    });
  });
