import { useEffect, useRef, useState } from 'preact/hooks';
import type { ArchivoSuelto } from '../fuentes/coleccion.ts';
import { origenDe } from '../fuentes/entrada.ts';
import { plural, t } from '../i18n/indice.ts';
import { codigoDe, type CodigoError } from '../modelo/errores.ts';
import type { FichaChat, ResultadoAbrir, ResumenChat } from '../modelo/tipos.ts';
import { pedir } from '../worker/cliente.ts';
import type { Progreso } from '../worker/servicio.ts';
import { BarraProgreso, ZonaCarga } from './componentes/carga.tsx';
import { Avisos, Ficha, SelectorChats } from './componentes/chats.tsx';
import { Cabecera, Pie } from './componentes/marca.tsx';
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

  const verChat = async (abierto: ResultadoAbrir, chat: ResumenChat, senal: AbortSignal): Promise<Vista> => ({
    tipo: 'ficha',
    abierto,
    chat,
    ficha: await pedir('abrirChat', { clave: chat.clave }, { senal, alProgresar: setProgreso }),
  });

  const abrir = (archivos: Promise<ArchivoSuelto[]>) =>
    trabajar(async (senal) => {
      const origen = origenDe(await archivos);
      const abierto = await pedir('abrir', { origen }, { senal, alProgresar: setProgreso });
      setFiltro(SIN_FILTRO);
      return abierto.chats.length === 1
        ? verChat(abierto, abierto.chats[0]!, senal)
        : { tipo: 'chats', abierto };
    });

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
        ) : (
          <>
            <div class="encabezado">
              <div>
                {vista.tipo === 'ficha' && vista.abierto.chats.length > 1 && (
                  <button
                    type="button"
                    class="enlace"
                    onClick={() => setVista({ tipo: 'chats', abierto: vista.abierto })}
                  >
                    <Icono nombre="volver" />
                    {t.volver}
                  </button>
                )}
                <h1 ref={titulo} tabIndex={-1} data-prueba="titulo">
                  {vista.tipo === 'ficha' ? nombreDeChat(vista.chat) : t.exportacion}
                </h1>
                <p class="tenue">
                  {vista.tipo === 'ficha' ? t.tipos[vista.chat.tipo] : plural(t.chats, vista.abierto.chats.length)}
                  {' · '}
                  {plural(t.archivos, vista.abierto.archivos)}
                </p>
              </div>
              <button type="button" class="boton" onClick={() => setVista({ tipo: 'inicio' })}>
                <Icono nombre="carpeta" />
                {t.abrirOtra}
              </button>
            </div>
            <Avisos avisos={vista.abierto.avisos} />
            {vista.tipo === 'ficha' ? (
              <Ficha ficha={vista.ficha} />
            ) : (
              <SelectorChats
                chats={vista.abierto.chats}
                filtro={filtro}
                alFiltrar={setFiltro}
                alAbrir={(chat) => trabajar((senal) => verChat(vista.abierto, chat, senal))}
              />
            )}
          </>
        )}
      </main>
      <Pie />
    </>
  );
}
