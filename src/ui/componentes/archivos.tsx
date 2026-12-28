import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { diaDe, duracion, plural, t, tamano } from '../../i18n/indice.ts';
import { codigoDe, type CodigoError } from '../../modelo/errores.ts';
import type { Aviso, Elemento, EnlaceChat, Faltante, FichaChat, Galeria, ResumenChat } from '../../modelo/tipos.ts';
import { pedir } from '../../worker/cliente.ts';
import { descargar } from '../descargas.ts';
import { pesoDe } from '../exportar.ts';
import {
  CATEGORIAS,
  aPapelera,
  anotarRepetidos,
  buscar,
  categoriaDe,
  ocultasDe,
  ordenar,
  principales,
  restaurar,
  seleccionar,
  tarjetasDe,
  type OrdenGaleria,
  type SesionGaleria,
  type Tarjeta,
  type VistaGaleria,
} from '../galeria.ts';
import { Icono, conAyuda, type NombreIcono } from '../iconos.tsx';
import type { SesionAnalisis } from '../analisis.ts';
import type { SesionLector } from '../lector.ts';
import { nombreSeguro, rutasDeZip } from '../nombres.ts';
import { nombreDeChat } from '../selector.ts';
import { TodoEnLocal } from './carga.tsx';
import { VistaAnalisis } from './analisis.tsx';
import { BarraCategorias } from './categorias.tsx';
import { Ficha, informa } from './chats.tsx';
import { useDescargaZip, type Resultado } from './descarga.tsx';
import { ExportarChat } from './exportar.tsx';
import { CrearInforme } from './informe.tsx';
import { Lector } from './lector.tsx';
import { ICONOS, IconoDe, Previa, Reproductor, formatoDe } from './medios.tsx';
import { Ventana } from './ventana.tsx';
import { Visor, detalles } from './visor.tsx';

const sumar = (lista: Tarjeta[]) => lista.reduce((n, e) => n + e.tamano, 0);
const alPulsarConTeclado = (e: MouseEvent) => e.detail === 0;

/** Un chat abierto: sus archivos por categorías y su ficha. */
export function Archivos({
  chat,
  ficha,
  avisos,
  inicial,
  ocupados,
  marcadores,
  seRecuerdan,
  encabezado,
  alMarcar,
  alCambiar,
  alFallar,
}: {
  chat: ResumenChat;
  ficha: FichaChat;
  avisos: Aviso[];
  inicial: SesionGaleria;
  /** Nombres de los ZIP abiertos: ninguna descarga debe llamarse igual. */
  ocupados: ReadonlySet<string>;
  /** Identificadores de los mensajes marcados. */
  marcadores: number[] | undefined;
  seRecuerdan: boolean;
  /** Título del chat, con una fila para sus botones. */
  encabezado: (accion?: ComponentChildren) => ComponentChildren;
  alMarcar: (id: number, si: boolean) => void;
  /** Guarda la sesión, para encontrarla igual al volver a este chat. */
  alCambiar: (sesion: SesionGaleria) => void;
  alFallar: (codigo: CodigoError) => void;
}) {
  const { clave } = ficha;
  const [sesion, setSesion] = useState(inicial);
  const [galeria, setGaleria] = useState<Galeria | null>(null);
  const [abierta, setAbierta] = useState<number | null>(null);
  /** Cambia con cada salto al lector desde fuera de él. */
  const [salto, setSalto] = useState(0);
  const [nota, setNota] = useState<{ texto: string; deshacer?: string[] } | null>(null);
  const [exportando, setExportando] = useState(false);
  const [informando, setInformando] = useState(false);
  const zona = useRef<HTMLElement>(null);

  useEffect(() => alCambiar(sesion), [sesion]);

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const g = await pedir('galeria', { clave }, { senal: control.signal });
        if (control.signal.aborted) return;
        setGaleria(g);
        if (inicial.repetidos) return;
        const repetidos = await pedir('repetidos', { rutas: g.elementos.map((e) => e.ruta) }, { senal: control.signal });
        if (!control.signal.aborted) setSesion((s) => anotarRepetidos(s, repetidos));
      } catch (error) {
        if (!control.signal.aborted) alFallar(codigoDe(error));
      }
    })();
    return () => control.abort();
  }, [clave]);

  // Al reproducir un audio o un vídeo, se detiene el anterior.
  useEffect(() => {
    const alReproducir = ({ target }: Event) => {
      for (const m of document.querySelectorAll('audio, video')) if (m !== target) (m as HTMLMediaElement).pause();
    };
    addEventListener('play', alReproducir, true);
    return () => removeEventListener('play', alReproducir, true);
  }, []);

  const { vista, busqueda, orden, seleccion, papelera, repetidos } = sesion;
  const tarjetas = useMemo(() => (galeria ? tarjetasDe(galeria, repetidos) : []), [galeria, repetidos]);
  const presentes = useMemo(() => tarjetas.filter((e) => !papelera.has(e.ruta)), [tarjetas, papelera]);
  const cantidades = useMemo(() => {
    const n = new Map<VistaGaleria, number>();
    for (const e of presentes) n.set(categoriaDe(e), (n.get(categoriaDe(e)) ?? 0) + 1);
    n.set('todo', presentes.length);
    n.set('chat', ficha.mensajes);
    n.set('papelera', papelera.size);
    n.set('enlaces', galeria?.enlaces.length ?? 0);
    n.set('faltan', galeria?.faltan.length ?? 0);
    return n;
  }, [presentes, papelera, galeria]);
  const deCategoria = useMemo(
    () => (vista === 'todo' ? presentes : presentes.filter((e) => categoriaDe(e) === vista)),
    [presentes, vista],
  );
  const visibles = useMemo(
    () => ordenar(buscar(deCategoria, busqueda, (e) => `${e.nombre} ${e.ruta.slice(e.ruta.lastIndexOf('.'))}`), orden),
    [deCategoria, busqueda, orden],
  );
  const marcados = useMemo(() => new Set(marcadores), [marcadores]);
  const principal = useMemo(() => principales(repetidos), [repetidos]);
  const oculto = useCallback((ruta: string) => papelera.has(principal.get(ruta) ?? ruta), [papelera, principal]);
  // Desde el chat, el visor recorre todos los archivos en su orden.
  const enVisor = vista === 'chat' ? presentes : visibles;
  const elegidas = useMemo(() => presentes.filter((e) => seleccion.has(e.ruta)), [presentes, seleccion]);

  const alTerminar = (r: Resultado) => ('error' in r ? alFallar(r.error) : setNota(r));
  const { pedirZip, dialogo } = useDescargaZip(ocupados, alTerminar);

  if (!galeria) {
    return (
      <>
        {encabezado()}
        <p class="panel" role="status">
          {t.galeria.cargando}
        </p>
      </>
    );
  }

  const comprimir = (lista: Tarjeta[], nombre: string, porCarpetas: boolean) => {
    const destinos = rutasDeZip(lista, porCarpetas ? (e) => t.galeria.vistas[categoriaDe(e)] : null);
    pedirZip({
      contenido: { entradas: lista.map(({ ruta, fecha }, i) => ({ ruta, fecha, destino: destinos[i]! })) },
      bytes: sumar(lista),
      nombre,
    });
  };

  const quitar = (rutas: string[]) => {
    setSesion((s) => aPapelera(s, rutas));
    setNota({ texto: plural(t.papelera.enviados, rutas.length), deshacer: rutas });
  };

  /** Con el teclado, el foco pasa a la tarjeta que ocupa el hueco. */
  const enfocar = (indice: number, clase: string) =>
    requestAnimationFrame(() => {
      const botones = zona.current?.querySelectorAll<HTMLElement>(`[data-indice] ${clase}`) ?? [];
      const cercano = [...botones].findLast((b) => Number(b.closest<HTMLElement>('[data-indice]')!.dataset['indice']) <= indice);
      (cercano ?? botones[0] ?? zona.current?.querySelector<HTMLElement>('[aria-pressed="true"]'))?.focus();
    });

  const descargarUna = async (e: Elemento) => {
    try {
      descargar(await pedir('archivo', { ruta: e.ruta }), nombreSeguro(e.nombre));
    } catch (error) {
      alFallar(codigoDe(error));
    }
  };

  const verEnChat = (posicion: number) => {
    setAbierta(null);
    setSesion((s) => ({ ...s, vista: 'chat', busqueda: '', lector: { ...s.lector, posicion, destacado: posicion } }));
    setSalto((n) => n + 1);
  };
  const cambiarLector = (cambio: Partial<SesionLector>) => setSesion((s) => ({ ...s, lector: { ...s.lector, ...cambio } }));
  const cambiarAnalisis = (cambio: Partial<SesionAnalisis>) => setSesion((s) => ({ ...s, analisis: { ...s.analisis, ...cambio } }));

  const esDeArchivos = vista === 'todo' || CATEGORIAS.some((c) => c === vista);
  const marcadas = visibles.reduce((n, e) => n + Number(seleccion.has(e.ruta)), 0);
  const vistas: VistaGaleria[] = [
    'todo',
    'chat',
    'analisis',
    ...CATEGORIAS.filter((c) => tarjetas.some((e) => categoriaDe(e) === c)),
    ...(galeria.enlaces.length ? (['enlaces'] as const) : []),
    ...(galeria.faltan.length ? (['faltan'] as const) : []),
    'papelera',
    'ficha',
  ];

  // Un solo botón destacado: el de los archivos a la vista o, si no los hay, el de exportar.
  const botones = (
    <>
      <button type="button" class={esDeArchivos ? 'boton' : 'boton principal'} data-prueba="exportar" disabled={!ficha.mensajes} onClick={() => setExportando(true)}>
        <Icono nombre="mensajes" />
        {t.documento.boton}
      </button>
      <button type="button" class="boton" data-prueba="informe" disabled={!ficha.mensajes} onClick={() => setInformando(true)}>
        <Icono nombre="escudo" />
        {t.informe.titulo}
      </button>
      {esDeArchivos && (
        <button
          type="button"
          class="boton principal"
          data-prueba="descargar-categoria"
          disabled={!deCategoria.length}
          onClick={() => comprimir(deCategoria, vista === 'todo' ? t.zip.todo : t.galeria.vistas[vista], vista === 'todo')}
        >
          <Icono nombre="descargar" />
          {t.galeria.descargarCategoria.replace('{detalle}', t.galeria.vistas[vista].toLowerCase().replace('gif', 'GIF'))}
        </button>
      )}
    </>
  );

  return (
    <>
      {encabezado(botones)}
      <section class="galeria" ref={zona} aria-label={t.galeria.archivosDelChat} data-prueba="galeria">
        <BarraCategorias
          vistas={vistas}
          activa={vista}
          iconos={ICONO_DE_VISTA}
          cantidades={cantidades}
          alElegir={(v) => {
            setSesion({ ...sesion, vista: v, busqueda: '' });
            setAbierta(null);
          }}
        />

        {avisos.length > 0 && vista !== 'ficha' && (
          <p class={avisos.every(informa) ? 'hay-avisos informacion' : 'hay-avisos'} data-prueba="hay-avisos">
            <Icono nombre={avisos.every(informa) ? 'informacion' : 'aviso'} />
            {plural(t.galeria.hayAvisos, avisos.length)}
            <button type="button" class="enlace" onClick={() => setSesion({ ...sesion, vista: 'ficha', busqueda: '' })}>
              {t.galeria.verAvisos}
            </button>
          </p>
        )}

        {vista === 'chat' && (
          <Lector
            key={salto}
            ficha={ficha}
            chat={chat}
            sesion={sesion.lector}
            alCambiar={cambiarLector}
            marcadores={marcados}
            seRecuerdan={seRecuerdan}
            alMarcar={alMarcar}
            alFallar={alFallar}
            oculto={oculto}
            alVer={(ruta) => {
              const indice = presentes.findIndex((e) => e.ruta === (principal.get(ruta) ?? ruta));
              if (indice >= 0) setAbierta(indice);
            }}
            alDescargar={(e) => void descargarUna(e)}
            alRestaurar={(ruta) => {
              setSesion((s) => restaurar(s, [principal.get(ruta) ?? ruta]));
              setNota(null);
            }}
          />
        )}

        {vista === 'analisis' && (
          <VistaAnalisis
            ficha={ficha}
            chat={chat}
            sesion={sesion.analisis}
            alCambiar={cambiarAnalisis}
            alIr={verEnChat}
            ocupados={ocupados}
            alAvisar={(texto) => setNota({ texto })}
            alFallar={alFallar}
          />
        )}

        {vista === 'ficha' && <Ficha ficha={ficha} avisos={avisos} />}

        {esDeArchivos && (
          <>
            <div class="filtros">
              <Busqueda etiqueta={t.galeria.buscar} valor={busqueda} alEscribir={(b) => setSesion({ ...sesion, busqueda: b })} />
              <label class="orden">
                <span>{t.galeria.orden}</span>
                <select
                  data-prueba="orden-archivos"
                  value={orden}
                  onChange={(e) => setSesion({ ...sesion, orden: e.currentTarget.value as OrdenGaleria })}
                >
                  {(Object.entries(t.galeria.ordenes) as [OrdenGaleria, string][]).map(([valor, texto]) => (
                    <option key={valor} value={valor}>
                      {texto}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div class={elegidas.length ? 'barra con-seleccion' : 'barra'}>
              <div class="barra-resultados">
                <label class="marcar">
                  <input
                    type="checkbox"
                    disabled={!visibles.length}
                    checked={visibles.length > 0 && marcadas === visibles.length}
                    indeterminate={marcadas > 0 && marcadas < visibles.length}
                    onChange={() =>
                      setSesion(seleccionar(sesion, visibles.map((e) => e.ruta), marcadas < visibles.length))
                    }
                  />
                  {t.galeria.seleccionarResultados}
                </label>
                <p class="tenue" role="status" data-prueba="resumen">
                  {plural(t.galeria.archivos, visibles.length)}
                  {visibles.length > 0 && ` · ${tamano(sumar(visibles))}`}
                  {repetidos === null && ` · ${t.galeria.buscandoRepetidos}`}
                </p>
              </div>
              {elegidas.length > 0 && (
                <div class="acciones" data-prueba="seleccion">
                  <p role="status">
                    {plural(t.galeria.seleccionados, elegidas.length)} · {tamano(sumar(elegidas))}
                  </p>
                  <button type="button" class="boton" onClick={() => setSesion({ ...sesion, seleccion: new Set() })}>
                    {t.galeria.quitarSeleccion}
                  </button>
                  <button type="button" class="boton peligro" onClick={() => quitar(elegidas.map((e) => e.ruta))}>
                    <Icono nombre="papelera" />
                    {t.galeria.seleccionAPapelera}
                  </button>
                  <button type="button" class="boton principal" onClick={() => comprimir(elegidas, t.zip.seleccion, true)}>
                    <Icono nombre="descargar" />
                    {t.galeria.descargarSeleccion}
                  </button>
                </div>
              )}
            </div>
            {visibles.length ? (
              <Ventana
                key={`${vista}-${orden}-${busqueda}`}
                total={visibles.length}
                anchoMinimo={13}
                alto={20.75}
                etiqueta={t.galeria.vistas[vista]}
                prueba="tarjetas"
                clave={(i) => visibles[i]!.ruta}
              >
                {(i) => {
                  const e = visibles[i]!;
                  return (
                    <TarjetaArchivo
                      tarjeta={e}
                      indice={i}
                      marcada={seleccion.has(e.ruta)}
                      alVer={() => setAbierta(i)}
                      alMarcar={(marcar) => setSesion(seleccionar(sesion, [e.ruta], marcar))}
                      alDescargar={() => void descargarUna(e)}
                      alIrAlChat={() => verEnChat(e.posicion)}
                      alQuitar={(conTeclado) => {
                        quitar([e.ruta]);
                        if (conTeclado) enfocar(i, '.a-papelera');
                      }}
                    />
                  );
                }}
              </Ventana>
            ) : (
              <p class="panel">{deCategoria.length ? t.galeria.sinResultados : t.galeria.vacia}</p>
            )}
          </>
        )}

        {vista === 'enlaces' && (
          <Lista
            datos={galeria.enlaces}
            busqueda={busqueda}
            alBuscar={(b) => setSesion({ ...sesion, busqueda: b })}
            etiquetaBusqueda={t.galeria.buscarEnlace}
            texto={(e: EnlaceChat) => e.url}
            prueba="enlaces"
            etiqueta={t.galeria.vistas.enlaces}
          >
            {(e) => (
              <>
                <a class="cortado" href={e.url} target="_blank" rel="noopener noreferrer" title={e.url}>
                  {e.url}
                </a>
                <span class="tenue">{[diaDe(e), plural(t.galeria.enMensajes, e.mensajes)].filter(Boolean).join(' · ')}</span>
                <BotonAlChat alIr={() => verEnChat(e.posicion)} />
              </>
            )}
          </Lista>
        )}

        {vista === 'faltan' && (
          <>
            <p class="panel">{t.faltan.explicacion}</p>
            <Lista
              datos={galeria.faltan}
              busqueda={busqueda}
              alBuscar={(b) => setSesion({ ...sesion, busqueda: b })}
              etiquetaBusqueda={t.galeria.buscar}
              texto={(f: Faltante) => f.nombre ?? ''}
              prueba="faltan"
              etiqueta={t.galeria.vistas.faltan}
            >
              {(f) => (
                <>
                  <span class="cortado" title={f.nombre ?? ''}>
                    <IconoDe clase={f.clase} /> <strong>{f.nombre ?? t.faltan.sinNombre}</strong>
                  </span>
                  <span class="tenue cortado">
                    {[
                      t.faltan.motivos[f.estado],
                      diaDe(f),
                      f.tamano !== null &&
                        (f.tamanoAproximado ? t.faltan.aproximado.replace('{detalle}', tamano(f.tamano)) : tamano(f.tamano)),
                      f.duracion !== null && duracion(f.duracion),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <BotonAlChat alIr={() => verEnChat(f.posicion)} />
                </>
              )}
            </Lista>
          </>
        )}

        {vista === 'papelera' && (
          <Papelera
            ocultas={tarjetas.filter((e) => papelera.has(e.ruta))}
            alRestaurar={(rutas, indice) => {
              setSesion(restaurar(sesion, rutas));
              setNota(null);
              if (indice !== null) enfocar(indice, '.a-restaurar');
            }}
          />
        )}

        {abierta !== null && enVisor[abierta] && (
          <Visor
            tarjetas={enVisor}
            indice={abierta}
            seleccionada={seleccion.has(enVisor[abierta].ruta)}
            alMover={setAbierta}
            alSeleccionar={(marcar) => setSesion(seleccionar(sesion, [enVisor[abierta]!.ruta], marcar))}
            alIrAlChat={() => verEnChat(enVisor[abierta]!.posicion)}
            alQuitar={() => {
              quitar([enVisor[abierta]!.ruta]);
              setAbierta(enVisor.length === 1 ? null : Math.min(abierta, enVisor.length - 2));
            }}
            alCerrar={() => setAbierta(null)}
          />
        )}
        {informando && (
          <CrearInforme
            chat={chat}
            alCerrar={() => setInformando(false)}
            alCrear={(conTexto) => {
              setInformando(false);
              const titulo = nombreDeChat(chat);
              pedirZip({ contenido: { informe: { clave, titulo, conTexto } }, bytes: 0, nombre: `${t.informe.archivo} ${titulo}` });
            }}
          />
        )}
        {exportando && (
        <ExportarChat
          chat={chat}
          ficha={ficha}
          lector={sesion.lector}
          marcadores={marcados}
          alFallar={(codigo) => {
            setExportando(false);
            alFallar(codigo);
          }}
          alCerrar={() => setExportando(false)}
          alExportar={(eleccion, alcance, cantidad) => {
            setExportando(false);
            const titulo = nombreDeChat(chat);
            const fotos = Math.min(cantidad, ficha.adjuntos.find((a) => a.clase === 'foto')?.disponibles ?? 0);
            pedirZip({
              contenido: { pedido: { ...eleccion, chats: [{ chat, titulo, carpeta: null, alcance, ocultas: ocultasDe(sesion) }] } },
              bytes: pesoDe(eleccion, fotos),
              nombre: titulo,
            });
          }}
        />
      )}
      {dialogo}
        {nota && (
          <div class="nota" role="status" data-prueba="nota">
            <span>{nota.texto}</span>
            {nota.deshacer && (
              <button
                type="button"
                class="enlace"
                onClick={(e) => {
                  setSesion(restaurar(sesion, nota.deshacer!));
                  setNota(null);
                  if (alPulsarConTeclado(e)) enfocar(0, '.a-papelera');
                }}
              >
                {t.papelera.deshacer}
              </button>
            )}
            <button type="button" class="redondo" {...conAyuda(t.cerrarAviso)} onClick={() => setNota(null)}>
              <Icono nombre="cerrar" />
            </button>
          </div>
        )}
      </section>
      <TodoEnLocal />
    </>
  );
}

const ICONO_DE_VISTA: Record<VistaGaleria, NombreIcono> = {
  ...ICONOS,
  todo: 'capas',
  chat: 'conversacion',
  analisis: 'analisis',
  enlaces: 'enlace',
  faltan: 'aviso',
  papelera: 'papelera',
  ficha: 'ficha',
};

function Busqueda({ etiqueta, valor, alEscribir }: { etiqueta: string; valor: string; alEscribir: (v: string) => void }) {
  return (
    <label class="busqueda">
      <Icono nombre="buscar" />
      <input
        type="search"
        aria-label={etiqueta}
        placeholder={etiqueta}
        data-prueba="buscar-archivo"
        value={valor}
        onInput={(e) => alEscribir(e.currentTarget.value)}
      />
    </label>
  );
}

const BotonAlChat = ({ alIr }: { alIr: () => void }) => (
  <button type="button" class="boton" onClick={alIr}>
    <Icono nombre="conversacion" />
    {t.chat.verEnChat}
  </button>
);

function TarjetaArchivo({
  tarjeta,
  indice,
  marcada,
  alVer,
  alMarcar,
  alDescargar,
  alIrAlChat,
  alQuitar,
}: {
  tarjeta: Tarjeta;
  indice: number;
  marcada: boolean;
  alVer: () => void;
  alMarcar: (marcar: boolean) => void;
  alDescargar: () => void;
  alIrAlChat: () => void;
  alQuitar: (conTeclado: boolean) => void;
}) {
  const con = (texto: string) => texto.replace('{detalle}', () => tarjeta.nombre);
  const sonora = formatoDe(tarjeta) === 'audio';
  return (
    <article class={marcada ? 'tarjeta marcada' : 'tarjeta'} data-indice={indice}>
      <div class="tarjeta-previa">
        <button type="button" class="tarjeta-vista" aria-label={con(t.galeria.ver)} onClick={alVer}>
          {tarjeta.spoiler ? <span class="tenue">{t.galeria.spoiler}</span> : <Previa elemento={tarjeta} />}
          {tarjeta.duracion !== null && !sonora && <span class="tarjeta-duracion">{duracion(tarjeta.duracion)}</span>}
        </button>
        {sonora && <Reproductor elemento={tarjeta} />}
      </div>
      <input
        type="checkbox"
        aria-label={con(t.galeria.seleccionar)}
        checked={marcada}
        onChange={(e) => alMarcar(e.currentTarget.checked)}
      />
      <div class="tarjeta-texto">
        <p class="cortado" title={tarjeta.nombre}>
          {tarjeta.nombre}
        </p>
      </div>
      <button type="button" class="boton a-chat" aria-label={con(t.chat.verNombreEnChat)} onClick={alIrAlChat}>
        <Icono nombre="conversacion" />
        {t.chat.verEnChat}
      </button>
      <div class="tarjeta-pie">
        <p class="tenue" title={detalles(tarjeta)}>
          {tamano(tarjeta.tamano)}
          <br />
          {tarjeta.mensajes > 1 ? plural(t.galeria.enMensajes, tarjeta.mensajes) : diaDe(tarjeta)}
        </p>
        <button type="button" class="redondo a-descargar" {...conAyuda(con(t.galeria.descargar))} onClick={alDescargar}>
          <Icono nombre="descargar" />
        </button>
        <button
          type="button"
          class="redondo a-papelera"
          {...conAyuda(con(t.galeria.quitar))}
          onClick={(e) => alQuitar(alPulsarConTeclado(e))}
        >
          <Icono nombre="papelera" />
        </button>
      </div>
    </article>
  );
}

function Lista<T>({
  datos,
  busqueda,
  alBuscar,
  etiquetaBusqueda,
  texto,
  prueba,
  etiqueta,
  children,
}: {
  datos: T[];
  busqueda: string;
  alBuscar: (b: string) => void;
  etiquetaBusqueda: string;
  texto: (e: T) => string;
  prueba: string;
  etiqueta: string;
  children: (e: T) => ComponentChildren;
}) {
  const visibles = useMemo(() => buscar(datos, busqueda, texto), [datos, busqueda]);
  return (
    <>
      <Busqueda etiqueta={etiquetaBusqueda} valor={busqueda} alEscribir={alBuscar} />
      {visibles.length ? (
        <Ventana total={visibles.length} alto={4.25} separacion={0.5} etiqueta={etiqueta} prueba={prueba} clave={(i) => i}>
          {(i) => <div class="renglon con-boton">{children(visibles[i]!)}</div>}
        </Ventana>
      ) : (
        <p class="panel">{t.galeria.sinResultados}</p>
      )}
    </>
  );
}

function Papelera({
  ocultas,
  alRestaurar,
}: {
  ocultas: Tarjeta[];
  /** @param indice Posición desde la que seguir con el teclado, si se ha usado. */
  alRestaurar: (rutas: string[], indice: number | null) => void;
}) {
  return (
    <>
      <div class="panel papelera">
        <p>{t.papelera.explicacion}</p>
        {ocultas.length > 0 && (
          <button
            type="button"
            class="boton"
            onClick={(e) => alRestaurar(ocultas.map((o) => o.ruta), alPulsarConTeclado(e) ? 0 : null)}
          >
            <Icono nombre="restaurar" />
            {t.papelera.restaurarTodo}
          </button>
        )}
      </div>
      {ocultas.length ? (
        <Ventana
          total={ocultas.length}
          alto={4.25}
          separacion={0.5}
          etiqueta={t.galeria.vistas.papelera}
          prueba="papelera"
          clave={(i) => ocultas[i]!.ruta}
        >
          {(i) => {
            const e = ocultas[i]!;
            return (
              <div class="renglon con-boton" data-indice={i}>
                <span class="cortado" title={e.nombre}>
                  <IconoDe clase={e.clase} /> <strong>{e.nombre}</strong>
                </span>
                <span class="tenue cortado">{detalles(e)}</span>
                <button
                  type="button"
                  class="boton a-restaurar"
                  aria-label={t.papelera.restaurarNombre.replace('{detalle}', () => e.nombre)}
                  onClick={(ev) => alRestaurar([e.ruta], alPulsarConTeclado(ev) ? i : null)}
                >
                  {t.papelera.restaurar}
                </button>
              </div>
            );
          }}
        </Ventana>
      ) : (
        <p class="panel" role="status">
          {t.papelera.vacia}
        </p>
      )}
    </>
  );
}
