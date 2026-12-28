import { useEffect, useRef, useState } from 'preact/hooks';
import type { ArchivoSuelto } from '../fuentes/coleccion.ts';
import { puedeRecordar, type Elegido } from '../fuentes/manejadores.ts';
import type { CodigoError } from '../modelo/errores.ts';
import type { FichaChat } from '../modelo/tipos.ts';
import { huella, primerOrden, recordable, type Importacion } from './importaciones.ts';
import { activarRecuerdo, actualizarRecordadas, leerRecordadas, olvidar, olvidarTodo, recordar, type Recordada } from './recuerdo.ts';

/** `null` mientras se comprueba; `no-disponible` si el navegador no puede recordar. */
export type EstadoRecuerdo = boolean | null | 'no-disponible';

const CAMBIABLES = ['nombre', 'orden', 'fijada', 'periodo'] as const;

/** Lista de importaciones: siempre en memoria y, solo con la casilla activada, también guardada. */
export function useImportaciones(alFallar: (codigo: CodigoError) => void) {
  const [lista, setLista] = useState<Importacion[]>([]);
  const [recuerda, setRecuerda] = useState<EstadoRecuerdo>(() => (puedeRecordar() ? null : 'no-disponible'));
  // Las tareas largas necesitan el valor del momento, no el de cuando empezaron.
  const actual = useRef(lista);
  const activada = useRef(false);

  const poner = (nueva: Importacion[]) => setLista((actual.current = nueva));
  const marcar = (valor: boolean) => {
    activada.current = valor;
    setRecuerda(valor);
  };

  useEffect(() => {
    if (!puedeRecordar()) return;
    leerRecordadas().then(
      (guardadas) => {
        poner([...actual.current, ...(guardadas ?? []).map((r) => ({ ...r, archivos: null }))]);
        marcar(guardadas !== null);
      },
      () => {
        marcar(false);
        alFallar('recuerdo_fallido');
      },
    );
  }, []);

  async function guardar(tarea: () => Promise<boolean>) {
    if (!activada.current) return;
    try {
      if (!(await tarea())) marcar(false);
    } catch {
      alFallar('recuerdo_fallido');
    }
  }

  /** Aplica cambios de nombre, orden, fijado o periodo. */
  function cambiar(cambiadas: Importacion[]) {
    const nuevas = new Map(cambiadas.map((i) => [i.id, i]));
    const cambios = actual.current.flatMap((antes) => {
      const ahora = nuevas.get(antes.id);
      const campos = CAMBIABLES.filter((c) => ahora && ahora[c] !== antes[c]);
      return ahora && campos.length
        ? [{ id: ahora.id, cambio: () => Object.fromEntries(campos.map((c) => [c, ahora[c]])) as Partial<Recordada> }]
        : [];
    });
    poner(actual.current.map((i) => nuevas.get(i.id) ?? i));
    void guardar(() => actualizarRecordadas(cambios));
  }

  /** Anota lo que se acaba de abrir. Si ya estaba en la lista, conserva su nombre y su sitio. */
  async function registrar(
    { archivos, manejador }: Elegido,
    nombre: string,
    id?: string,
  ): Promise<{ id: string; otroContenido: boolean }> {
    const suya = huella(archivos);
    let previa = actual.current.find((i) => i.id === id);
    for (const i of previa ? [] : actual.current) {
      const misma = manejador && i.manejador ? await manejador.isSameEntry(i.manejador) : i.archivos && huella(i.archivos) === suya;
      if (misma) previa = i;
    }
    const nueva: Importacion = {
      id: previa?.id ?? crypto.randomUUID(),
      nombre: previa?.nombre ?? nombre,
      orden: previa?.orden ?? primerOrden(actual.current),
      fijada: previa?.fijada ?? false,
      fecha: previa?.fecha ?? Date.now(),
      periodo: previa?.periodo,
      ultima: true,
      marcadores: previa?.marcadores,
      manejador: manejador ?? previa?.manejador ?? null,
      archivos,
    };
    const otras = actual.current.map((i) => (i.id === nueva.id ? nueva : { ...i, ultima: false }));
    poner(previa ? otras : [nueva, ...otras]);
    if (recordable(nueva)) void guardar(() => recordar(nueva));
    return { id: nueva.id, otroContenido: !!previa?.archivos && huella(previa.archivos) !== suya };
  }

  /**
   * Conserva en memoria lo que se acaba de leer del disco, aunque después se cancele o solo se exporte: así no
   * se vuelve a pedir permiso hasta que se recargue la página. Devuelve si el contenido ha cambiado.
   */
  function conservar(id: string, archivos: ArchivoSuelto[]): boolean {
    const antes = actual.current.find((i) => i.id === id)?.archivos;
    poner(actual.current.map((i) => (i.id === id ? { ...i, archivos } : i)));
    return !!antes && huella(antes) !== huella(archivos);
  }

  /** Fechas del primer y el último mensaje: solo se conocen después de leer el chat. */
  function anotarPeriodo(id: string, { primera, ultima }: FichaChat) {
    const i = actual.current.find((una) => una.id === id);
    if (!i || primera === null || ultima === null) return;
    if (i.periodo?.[0] !== primera || i.periodo[1] !== ultima) cambiar([{ ...i, periodo: [primera, ultima] }]);
  }

  /** Marca o desmarca un mensaje. Solo se guarda su identificador, y solo con la casilla activada. */
  function marcarMensaje(id: string, chat: string, mensaje: number, si: boolean) {
    const cambio = ({ marcadores = {} }: Pick<Recordada, 'marcadores'>) => {
      const otros = (marcadores[chat] ?? []).filter((m) => m !== mensaje);
      return { marcadores: { ...marcadores, [chat]: si ? [...otros, mensaje] : otros } };
    };
    poner(actual.current.map((i) => (i.id === id ? { ...i, ...cambio(i) } : i)));
    void guardar(() => actualizarRecordadas([{ id, cambio }]));
  }

  function quitar(id: string) {
    poner(actual.current.filter((i) => i.id !== id));
    void guardar(() => olvidar(id));
  }

  async function activar(): Promise<boolean> {
    try {
      await activarRecuerdo(actual.current.filter(recordable));
      marcar(true);
      return true;
    } catch {
      alFallar('recuerdo_fallido');
      return false;
    }
  }

  /** La lista sigue en memoria, pero no queda nada guardado. */
  async function desactivar(): Promise<boolean> {
    marcar(false);
    try {
      await olvidarTodo();
      return true;
    } catch {
      marcar(true);
      alFallar('olvido_fallido');
      return false;
    }
  }

  return { lista, recuerda, cambiar, registrar, conservar, anotarPeriodo, marcarMensaje, quitar, activar, desactivar };
}
