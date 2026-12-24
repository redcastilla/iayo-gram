import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ArchivoSuelto } from '../fuentes/coleccion.ts';
import { origenDe } from '../fuentes/entrada.ts';
import { plural, t } from '../i18n/indice.ts';
import { codigoDe, type CodigoError } from '../modelo/errores.ts';
import type { FichaChat, ResultadoAbrir, ResumenChat } from '../modelo/tipos.ts';
import { pedir } from '../worker/cliente.ts';
import type { Progreso } from '../worker/servicio.ts';
import { Archivos } from './componentes/archivos.tsx';
import { BarraProgreso, ZonaCarga } from './componentes/carga.tsx';
import { Avisos, SelectorChats } from './componentes/chats.tsx';
import { Cabecera, Pie } from './componentes/marca.tsx';
import { SESION_INICIAL, type SesionGaleria } from './galeria.ts';
import { Icono } from './iconos.tsx';
import { SIN_FILTRO, nombreDeChat, type Filtro } from './selector.ts';

type Vista =
  | { tipo: 'inicio' }
  | { tipo: 'chats'; abierto: ResultadoAbrir }
  | { tipo: 'ficha'; abierto: ResultadoAbrir; chat: ResumenChat; ficha: FichaChat };

export function App() {
  const [vista, setVista] = useState<Vista>({ tipo: 'inicio' });
  const [progreso, setProgreso] = useState<Progreso | null>(null);
  // Se conserva al entrar en un chat y volver.
  const [filtro, setFiltro] = useState<Filtro>(SIN_FILTRO);
  const [error, setError] = useState<CodigoError | null>(null);
  /** Selección y papelera de cada chat, mientras siga abierta la exportación. */
  const sesiones = useRef(new Map<string, SesionGaleria>());
  const zips = useRef<ReadonlySet<string>>(new Set());
  const control = useRef<AbortController | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  // Al cambiar de vista, el foco pasa al título para que el teclado y el lector de pantalla no se pierdan.
  useEffect(() => titulo.current?.focus(), [vista]);

  // Soltar un archivo fuera de la zona haría que el navegador saliera de la aplicación.
  useEffect(() => {
    const evitar = (e: DragEvent) => e.preventDefault();
    addEventListener('dragover', evitar);
    addEventListener('drop', evitar);
    return () => {
      removeEventListener('dragover', evitar);
      removeEventListener('drop', evitar);
    };
  }, []);

  async function trabajar(tarea: (senal: AbortSignal) => Promise<Vista>) {
    if (control.current) return;
    const actual = new AbortController();
    control.current = actual;
    setError(null);
    setProgreso({ fase: 'abriendo', hechos: 0, total: 0 });
    try {
      const siguiente = await tarea(actual.signal);
      setVista(siguiente);
    } catch (e) {
      setError(actual.signal.aborted ? 'cancelado' : codigoDe(e));
    } finally {
      control.current = null;
      setProgreso(null);
    }
  }

  const verChat = async (abierto: ResultadoAbrir, chat: ResumenChat, senal: AbortSignal): Promise<Vista> => {
    const ficha = await pedir('abrirChat', { clave: chat.clave }, { senal, alProgresar: setProgreso });
    return { tipo: 'ficha', abierto, chat, ficha };
  };

  const abrir = (archivos: Promise<ArchivoSuelto[]>) =>
    trabajar(async (senal) => {
      const elegidos = await archivos;
      const origen = origenDe(elegidos);
      const abierto = await pedir('abrir', { origen }, { senal, alProgresar: setProgreso });
      setFiltro(SIN_FILTRO);
      sesiones.current.clear();
      zips.current = new Set(elegidos.map((a) => a.archivo.name.toLowerCase()).filter((n) => n.endsWith('.zip')));
      return abierto.chats.length === 1
        ? verChat(abierto, abierto.chats[0]!, senal)
        : { tipo: 'chats', abierto };
    });

  const encabezado = (nombre: string, detalle: string, accion?: ComponentChildren) =>
    vista.tipo !== 'inicio' && (
      <div class="encabezado">
        <div>
          {vista.tipo === 'ficha' && vista.abierto.chats.length > 1 && (
            <button type="button" class="enlace" onClick={() => setVista({ tipo: 'chats', abierto: vista.abierto })}>
              <Icono nombre="volver" />
              {t.volver}
            </button>
          )}
          <h1 ref={titulo} tabIndex={-1} data-prueba="titulo">
            {nombre}
          </h1>
          <p class="tenue">
            {detalle} · {plural(t.archivos, vista.abierto.archivos)}
          </p>
        </div>
        <div class="acciones">
          <button type="button" class="boton" onClick={() => setVista({ tipo: 'inicio' })}>
            <Icono nombre="carpeta" />
            {t.abrirOtra}
          </button>
          {accion}
        </div>
      </div>
    );

  return (
    <>
      <Cabecera />
      <main>
        {error && (
          <div class="error" role="alert" data-prueba="error">
            <Icono nombre="aviso" />
            <p>{t.errores[error]}</p>
            <button type="button" aria-label={t.cerrarAviso} onClick={() => setError(null)}>
              <Icono nombre="cerrar" />
            </button>
          </div>
        )}
        {progreso ? (
          <BarraProgreso progreso={progreso} alCancelar={() => control.current?.abort()} />
        ) : vista.tipo === 'inicio' ? (
          <ZonaCarga alElegir={abrir} />
        ) : vista.tipo === 'chats' ? (
          <>
            {encabezado(t.exportacion, plural(t.chats, vista.abierto.chats.length))}
            <Avisos avisos={vista.abierto.avisos} />
            <SelectorChats
              chats={vista.abierto.chats}
              filtro={filtro}
              alFiltrar={setFiltro}
              alAbrir={(chat) => trabajar((senal) => verChat(vista.abierto, chat, senal))}
            />
          </>
        ) : (
          <Archivos
            key={vista.chat.clave}
            ficha={vista.ficha}
            avisos={[...vista.abierto.avisos, ...vista.ficha.avisos]}
            inicial={
              sesiones.current.get(vista.chat.clave) ?? {
                ...SESION_INICIAL,
                // Sin archivos que ver, lo útil es la ficha.
                vista: vista.ficha.estados.disponible ? 'todo' : 'ficha',
              }
            }
            ocupados={zips.current}
            encabezado={(accion) => encabezado(nombreDeChat(vista.chat), t.tipos[vista.chat.tipo], accion)}
            alCambiar={(sesion) => sesiones.current.set(vista.chat.clave, sesion)}
            alFallar={setError}
          />
        )}
      </main>
      <Pie />
    </>
  );
}
