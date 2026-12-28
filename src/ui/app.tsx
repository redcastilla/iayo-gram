import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { origenDe } from '../fuentes/entrada.ts';
import { elegirEnDisco, leerElegidos, puedeRecordar, releer, tienePermiso, type Elegido } from '../fuentes/manejadores.ts';
import { plural, t } from '../i18n/indice.ts';
import { codigoDe, comprobarCancelacion, type CodigoError } from '../modelo/errores.ts';
import type { FichaChat, ResultadoAbrir, ResumenChat } from '../modelo/tipos.ts';
import { crearCliente, pedir, type Pedir } from '../worker/cliente.ts';
import type { Progreso } from '../worker/servicio.ts';
import { Archivos } from './componentes/archivos.tsx';
import { BusquedaGlobal, type EstadoBusquedaGlobal } from './componentes/busqueda-global.tsx';
import { BarraProgreso, ZonaCarga } from './componentes/carga.tsx';
import { Avisos, SelectorChats } from './componentes/chats.tsx';
import { useDescargaZip, type PeticionZip } from './componentes/descarga.tsx';
import { Dialogo } from './componentes/dialogo.tsx';
import { PanelImportaciones } from './componentes/importaciones.tsx';
import { Cabecera, Pie } from './componentes/marca.tsx';
import { useImportaciones } from './estado-importaciones.ts';
import { ExportarImportacion, type Eleccion } from './componentes/exportar.tsx';
import { prepararAdjuntos, prepararConversaciones } from './exportar.ts';
import { SESION_INICIAL, type SesionGaleria } from './galeria.ts';
import { Icono, conAyuda } from './iconos.tsx';
import { LECTOR_INICIAL, type SesionLector } from './lector.ts';
import { nombreInicial, recordable, tipoDe, ultimaAbierta, type Importacion } from './importaciones.ts';
import { aplicar, asentar, deDireccion, type Preferencias } from './preferencias.ts';
import { SIN_FILTRO, nombreDeChat, type Filtro } from './selector.ts';

type VistaAbierta =
  | { tipo: 'chats'; importacion: string; abierto: ResultadoAbrir }
  | { tipo: 'ficha'; importacion: string; abierto: ResultadoAbrir; chat: ResumenChat; ficha: FichaChat };
type Vista = { tipo: 'inicio' } | VistaAbierta;

/** Sesión de un chat: cada importación conserva las suyas mientras no se cierre la página. */
const claveDe = (importacion: string, chat: string) => `${importacion}/${chat}`;

export function App({ elegidas }: { elegidas: Preferencias }) {
  const [preferencias, setPreferencias] = useState(elegidas);
  const [vista, setVista] = useState<Vista>({ tipo: 'inicio' });
  const [progreso, setProgreso] = useState<Progreso | null>(null);
  /** Lo que se estaba viendo al ir al inicio. El Worker lo mantiene abierto: volver no lee ni pide nada. */
  const [previa, setPrevia] = useState<VistaAbierta | null>(null);
  // Se conserva al entrar en un chat y volver.
  const [filtro, setFiltro] = useState<Filtro>(SIN_FILTRO);
  const [global, setGlobal] = useState<EstadoBusquedaGlobal | null>(null);
  const [error, setError] = useState<CodigoError | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [exportando, setExportando] = useState<{ progreso: Progreso; control: AbortController } | null>(null);
  /** Importación cuyas conversaciones se van a exportar, mientras se eligen los formatos. */
  const [eligiendo, setEligiendo] = useState<Importacion | null>(null);
  const importaciones = useImportaciones(setError);
  /** Selección y papelera de cada chat, de todas las importaciones de la lista. */
  const sesiones = useRef(new Map<string, SesionGaleria>());
  /** Nombres de los ZIP abiertos: ninguna descarga debe llamarse igual. */
  const zips = useRef(new Set<string>());
  const control = useRef<AbortController | null>(null);
  /** Si ya se ha mirado, al cargar la página, si se puede retomar la última importación. */
  const [retomada, setRetomada] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  // Al cambiar de vista, el foco pasa al título para que el teclado y el lector de pantalla no se pierdan.
  // El del inicio solo lo recibe si se ha pedido ir allí.
  const alInicio = useRef(false);
  useEffect(() => {
    if (progreso || (vista.tipo === 'inicio' && !alInicio.current)) return;
    alInicio.current = false;
    titulo.current?.focus();
  }, [vista, progreso === null]);

  const preferir = (cambio: Partial<Preferencias>) => {
    const nuevas = { ...preferencias, ...cambio };
    aplicar(nuevas);
    setPreferencias(nuevas);
    void asentar(nuevas);
  };
  // Un favorito con otra elección no recarga la página: solo cambia el final de la dirección.
  useEffect(() => {
    const alCambiarDireccion = () => {
      const { idioma, tema } = deDireccion(location.hash);
      if (idioma || tema) preferir({ ...(idioma && { idioma }), ...(tema && { tema }) });
    };
    addEventListener('hashchange', alCambiarDireccion);
    return () => removeEventListener('hashchange', alCambiarDireccion);
  }, [preferencias]);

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

  /** Importaciones cuyos archivos han cambiado en el disco: la próxima vez se vuelven a leer. */
  const caducadas = useRef(new Set<string>());
  const anotarFallo = (e: unknown, id: string | undefined) => {
    if (id && codigoDe(e) === 'lectura_fallida') caducadas.current.add(id);
  };

  async function trabajar(tarea: (senal: AbortSignal) => Promise<Vista>, id?: string) {
    if (control.current) return;
    const actual = new AbortController();
    control.current = actual;
    setError(null);
    setProgreso({ fase: 'abriendo', hechos: 0, total: 0 });
    try {
      const siguiente = await tarea(actual.signal);
      comprobarCancelacion(actual.signal);
      setVista(siguiente);
    } catch (e) {
      anotarFallo(e, id);
      setError(actual.signal.aborted ? 'cancelado' : codigoDe(e));
    } finally {
      control.current = null;
      setProgreso(null);
    }
  }

  /** Sin recargar la página ni cerrar lo abierto. Si se está abriendo algo, lo cancela. */
  const irAlInicio = () => {
    control.current?.abort();
    if (vista.tipo !== 'inicio') setPrevia(vista);
    alInicio.current = true;
    setVista({ tipo: 'inicio' });
  };
  const regresar = (a: VistaAbierta) => {
    setError(null);
    setNota(null);
    setVista(a);
  };

  const verChat = async (
    importacion: string,
    abierto: ResultadoAbrir,
    chat: ResumenChat,
    senal: AbortSignal,
  ): Promise<Extract<Vista, { tipo: 'ficha' }>> => {
    const ficha = await pedir('abrirChat', { clave: chat.clave }, { senal, alProgresar: setProgreso });
    return { tipo: 'ficha', importacion, abierto, chat, ficha };
  };

  /** Desde la lista de chats. Con `lector`, por el sitio del chat que se indica. */
  const entrar = ({ importacion, abierto }: Extract<Vista, { tipo: 'chats' }>, chat: ResumenChat, lector?: Partial<SesionLector>) =>
    trabajar(async (senal) => {
      const ficha = await verChat(importacion, abierto, chat, senal);
      if (lector) {
        const clave = claveDe(importacion, chat.clave);
        sesiones.current.set(clave, { ...(sesiones.current.get(clave) ?? SESION_INICIAL), vista: 'chat', lector: { ...LECTOR_INICIAL, ...lector } });
      }
      return ficha;
    });

  const olvidarSesiones = (importacion: string) => {
    for (const clave of sesiones.current.keys()) {
      if (clave.startsWith(claveDe(importacion, ''))) sesiones.current.delete(clave);
    }
  };

  /** Abre algo nuevo o, con `id`, una importación de la lista. */
  const abrir = (obtener: (senal: AbortSignal) => Promise<Elegido>, id?: string) => {
    setNota(null);
    return trabajar(async (senal) => {
      const elegido = await obtener(senal);
      const abierto = await pedir('abrir', { origen: origenDe(elegido.archivos) }, { senal, alProgresar: setProgreso });
      // El Worker ya tiene la nueva: si lo que sigue falla o se cancela, la vista anterior no vale.
      setVista({ tipo: 'inicio' });
      setPrevia(null);
      setFiltro(SIN_FILTRO);
      setGlobal(null);
      anotarZips(elegido);
      const registrada = await importaciones.registrar(elegido, nombreInicial(abierto, elegido.archivos), id);
      if (registrada.otroContenido) olvidarSesiones(registrada.id);
      if (abierto.chats.length > 1) return { tipo: 'chats', importacion: registrada.id, abierto };
      const unico = await verChat(registrada.id, abierto, abierto.chats[0]!, senal);
      importaciones.anotarPeriodo(registrada.id, unico.ficha);
      return unico;
    }, id);
  };

  /** Con el selector que da acceso duradero. Si se cierra sin elegir, no pasa nada. */
  const elegir = async (tipo: 'carpeta' | 'archivo', id?: string) => {
    try {
      const elegidos = await elegirEnDisco(tipo);
      if (elegidos) await abrir((senal) => leerElegidos(elegidos, senal), id);
    } catch (e) {
      setError(codigoDe(e));
    }
  };

  const anotarZips = ({ archivos }: Pick<Elegido, 'archivos'>) => {
    for (const { archivo } of archivos) if (/\.zip$/i.test(archivo.name)) zips.current.add(archivo.name.toLowerCase());
  };

  /** Lo ya leído en esta sesión o, si solo se recuerda dónde está, lo que haya ahora en el disco. */
  const leer = async ({ id, archivos, manejador }: Importacion, senal: AbortSignal): Promise<Elegido> => {
    if (archivos && !(manejador && caducadas.current.has(id))) return { archivos, manejador };
    const leidos = await releer(manejador!, senal);
    caducadas.current.delete(id);
    if (importaciones.conservar(id, leidos)) olvidarSesiones(id);
    return { archivos: leidos, manejador };
  };

  const reabrir = (i: Importacion) => {
    if (vista.tipo === 'inicio' && previa?.importacion === i.id && !control.current) regresar(previa);
    else return abrir((senal) => leer(i, senal), i.id);
  };

  // Al cargar la página, abre sola la última importación si el navegador aún deja leerla.
  const { recuerda, lista } = importaciones;
  useEffect(() => {
    if (recuerda === null || retomada) return;
    const retomar = async () => {
      const ultima = recuerda === true ? ultimaAbierta(lista) : undefined;
      // Mientras se comprueba, se ha podido empezar a abrir otra cosa.
      if (ultima?.manejador && (await tienePermiso(ultima.manejador)) && !control.current) await reabrir(ultima);
      setRetomada(true);
    };
    void retomar();
  }, [recuerda]);
  const pendiente = retomada && recuerda === true ? ultimaAbierta(lista) : undefined;

  const quitar = (i: Importacion) => {
    importaciones.quitar(i.id);
    olvidarSesiones(i.id);
    if ((vista.tipo === 'inicio' ? previa?.importacion : activa) === i.id) {
      setVista({ tipo: 'inicio' });
      setPrevia(null);
      void pedir('cerrar', {});
    }
    setNota(t.importaciones.quitada.replace('{detalle}', () => i.nombre));
  };

  const { pedirZip, dialogo } = useDescargaZip(zips.current, (r) => ('error' in r ? setError(r.error) : setNota(r.texto)));

  type Preparar = (pedir: Pedir, elegido: Elegido, opciones: { senal: AbortSignal; alProgresar: (p: Progreso) => void }) => Promise<Pick<PeticionZip, 'contenido' | 'bytes'>>;
  /** Descarga algo de una importación sin abrirla ni tocar la que se está viendo. */
  async function exportar(i: Importacion, preparar: Preparar) {
    const control = new AbortController();
    const { signal: senal } = control;
    const alProgresar = (progreso: Progreso) => setExportando({ progreso, control });
    setError(null);
    setNota(null);
    alProgresar({ fase: 'abriendo', hechos: 0, total: 0 });
    const cliente = crearCliente();
    try {
      const elegido = await leer(i, senal);
      anotarZips(elegido);
      const peticion = await preparar(cliente.pedir, elegido, { senal, alProgresar });
      if ('entradas' in peticion.contenido && !peticion.contenido.entradas.length) setNota(t.importaciones.sinAdjuntos.replace('{detalle}', () => i.nombre));
      // Desde aquí, la descarga se encarga de cerrar su Worker.
      pedirZip({ ...peticion, nombre: i.nombre, cliente });
    } catch (e) {
      cliente.cerrar();
      anotarFallo(e, i.id);
      if (senal.aborted) setNota(t.zip.cancelado);
      else setError(codigoDe(e));
    } finally {
      setExportando(null);
    }
  }

  const sesionesDe = (i: Importacion) => (chat: string) => sesiones.current.get(claveDe(i.id, chat));
  const exportarAdjuntos = (i: Importacion) =>
    exportar(i, async (pedir, { archivos }, opciones) => {
      const { entradas, bytes } = await prepararAdjuntos(pedir, origenDe(archivos), sesionesDe(i), opciones);
      return { contenido: { entradas }, bytes };
    });
  const exportarChats = (i: Importacion, eleccion: Eleccion) =>
    exportar(i, async (pedir, { archivos }, opciones) => {
      const { pedido, bytes } = await prepararConversaciones(pedir, origenDe(archivos), sesionesDe(i), eleccion, opciones);
      return { contenido: { pedido }, bytes };
    });

  const alRecordar = async (activar: boolean) => {
    if (activar) {
      if (await importaciones.activar()) {
        void asentar(preferencias);
        setNota(importaciones.lista.every(recordable) ? t.importaciones.activada : t.importaciones.activadaEnParte);
      }
    } else if (await importaciones.desactivar()) {
      void asentar(preferencias);
      setNota(t.importaciones.borrado);
    }
  };

  const activa = vista.tipo === 'inicio' ? null : vista.importacion;
  const importacion = lista.find((i) => i.id === activa);

  const nombreAbierto = (a: VistaAbierta) =>
    a.tipo === 'ficha' ? nombreDeChat(a.chat) : (lista.find((i) => i.id === a.importacion)?.nombre ?? t.exportacion);

  const encabezado = (nombre: string, detalle: string, accion?: ComponentChildren) =>
    vista.tipo !== 'inicio' && (
      <div class="encabezado">
        <div>
          {vista.tipo === 'ficha' && vista.abierto.chats.length > 1 && (
            <button type="button" class="enlace" onClick={() => setVista({ tipo: 'chats', importacion: vista.importacion, abierto: vista.abierto })}>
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
          <button type="button" class="boton" onClick={irAlInicio}>
            <Icono nombre="carpeta" />
            {t.abrirOtra}
          </button>
        </div>
        {accion && <div class="acciones del-chat">{accion}</div>}
      </div>
    );

  return (
    <>
      <Cabecera alInicio={irAlInicio} preferencias={preferencias} alPreferir={preferir} alSaltar={() => titulo.current?.focus()} />
      <div class="disposicion">
        <PanelImportaciones
          lista={importaciones.lista}
          recuerda={importaciones.recuerda}
          activa={activa}
          ocupado={progreso !== null}
          alRecordar={alRecordar}
          alAbrir={reabrir}
          alCambiar={importaciones.cambiar}
          alExportar={exportarAdjuntos}
          alExportarChats={setEligiendo}
          alReelegir={puedeRecordar() ? (i) => elegir(tipoDe(i), i.id) : null}
          alQuitar={quitar}
        />
        <main>
          {error && (
            <div class="error" role="alert" data-prueba="error">
              <Icono nombre="aviso" />
              <p>{t.errores[error]}</p>
              <button type="button" {...conAyuda(t.cerrarAviso)} onClick={() => setError(null)}>
                <Icono nombre="cerrar" />
              </button>
            </div>
          )}
          {progreso ? (
            <BarraProgreso progreso={progreso} alCancelar={() => control.current?.abort()} />
          ) : vista.tipo === 'inicio' ? (
            <ZonaCarga
              recuerda={recuerda}
              conImportaciones={lista.length > 0}
              titulo={titulo}
              // Con algo abierto en esta visita, lo útil es volver a ello.
              pendiente={previa ? undefined : pendiente}
              alContinuar={reabrir}
              abierta={previa && nombreAbierto(previa)}
              alRegresar={() => previa && regresar(previa)}
              alAbrir={abrir}
              alElegir={elegir}
            />
          ) : vista.tipo === 'chats' ? (
            <>
              {encabezado(t.exportacion, plural(t.chats, vista.abierto.chats.length))}
              <Avisos avisos={vista.abierto.avisos} />
              <BusquedaGlobal
                chats={vista.abierto.chats}
                estado={global}
                alCambiar={setGlobal}
                alIr={(chat, posicion, busqueda) => entrar(vista, chat, { posicion, destacado: posicion, busqueda })}
                alVerTodos={(chat, busqueda) => entrar(vista, chat, { busqueda })}
                alFallar={setError}
              />
              <SelectorChats
                chats={vista.abierto.chats}
                filtro={filtro}
                alFiltrar={setFiltro}
                alAbrir={(chat) => entrar(vista, chat)}
              />
            </>
          ) : (
            <Archivos
              key={claveDe(vista.importacion, vista.chat.clave)}
              chat={vista.chat}
              ficha={vista.ficha}
              avisos={[...vista.abierto.avisos, ...vista.ficha.avisos]}
              inicial={
                sesiones.current.get(claveDe(vista.importacion, vista.chat.clave)) ?? {
                  ...SESION_INICIAL,
                  // Sin archivos que ver, lo útil es la conversación.
                  vista: vista.ficha.estados.disponible ? 'todo' : 'chat',
                }
              }
              ocupados={zips.current}
              marcadores={importacion?.marcadores?.[vista.chat.clave]}
              seRecuerdan={recuerda === true && !!importacion && recordable(importacion)}
              alMarcar={(id, si) => importaciones.marcarMensaje(vista.importacion, vista.chat.clave, id, si)}
              encabezado={(accion) => encabezado(nombreDeChat(vista.chat), t.tipos[vista.chat.tipo], accion)}
              alCambiar={(sesion) => sesiones.current.set(claveDe(vista.importacion, vista.chat.clave), sesion)}
              alFallar={setError}
            />
          )}
        </main>
      </div>
      {eligiendo && (
        <ExportarImportacion
          nombre={eligiendo.nombre}
          alCerrar={() => setEligiendo(null)}
          alExportar={(eleccion) => {
            setEligiendo(null);
            void exportarChats(eligiendo, eleccion);
          }}
        />
      )}
      {exportando ? (
        <Dialogo
          etiqueta={t.documento.exportar}
          clase="dialogo"
          prueba="exportando"
          alCerrar={() => exportando.control.abort()}
        >
          <BarraProgreso progreso={exportando.progreso} alCancelar={() => exportando.control.abort()} />
        </Dialogo>
      ) : (
        dialogo
      )}
      {nota && (
        <div class="nota general" role="status" data-prueba="nota-general">
          <span>{nota}</span>
          <button type="button" class="redondo" {...conAyuda(t.cerrarAviso)} onClick={() => setNota(null)}>
            <Icono nombre="cerrar" />
          </button>
        </div>
      )}
      <Pie />
    </>
  );
}
