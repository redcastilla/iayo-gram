import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cambio, porcentaje, textoReaccion } from '../../analisis/csv.ts';
import type { Ajustes, Analisis, Condiciones, Cuenta, Destacado, DePersona, Lista, Rango, Seccion, Unidad } from '../../analisis/tipos.ts';
import { numero, plural, porIdioma, rangoDeDias, t } from '../../i18n/indice.ts';
import { codigoDe, type CodigoError } from '../../modelo/errores.ts';
import { clavePersona } from '../../modelo/mensajes.ts';
import type { ClaseAdjunto, FichaChat, ResumenChat, Situado } from '../../modelo/tipos.ts';
import { pedir } from '../../worker/cliente.ts';
import type { Progreso } from '../../worker/servicio.ts';
import { nombreDeDia, nombreDePeriodo, type Clasificable, type ListaAbierta, type SesionAnalisis } from '../analisis.ts';
import { descargar } from '../descargas.ts';
import { DIA, aDia, enIso, extremosDe } from '../fechas.ts';
import { Icono, conAyuda } from '../iconos.tsx';
import { extractoDe, nombrePersona } from '../lector.ts';
import { nombreDeZip } from '../nombres.ts';
import { nombreDeChat } from '../selector.ts';
import { BarraProgreso } from './carga.tsx';
import { Barras, Dato, MapaDeCalor, franjaDe } from './graficos.tsx';
import { Hallazgo } from './lector.tsx';

const con = (plantilla: string, detalle: string) => plantilla.replace('{detalle}', () => detalle);
const MAX_PERSONAS = 1000;
/** Elementos de cada clasificación antes de pulsar «Ver más», y cuántos añade. */
const POCOS = 5;
const POR_AMPLIACION = 20;
/** Clasificaciones de mensajes, que enseñan su texto. */
const CON_TEXTO = ['reaccionados', 'respondidos'] as const;

type Leidos = ReadonlyMap<number, Situado>;
const porPosicion = (mensajes: Situado[]): Leidos => new Map(mensajes.map((s) => [s.posicion, s]));
const enTantoPorCiento = porIdioma((idioma) => new Intl.NumberFormat(idioma, { style: 'percent', maximumFractionDigits: 1 }));
const conSigno = porIdioma((idioma) => new Intl.NumberFormat(idioma, { signDisplay: 'exceptZero', useGrouping: 'always' }));
const cambioEnTanto = porIdioma((idioma) => new Intl.NumberFormat(idioma, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero', useGrouping: 'always' }));

interface Propiedades {
  ficha: FichaChat;
  chat: ResumenChat;
  sesion: SesionAnalisis;
  alCambiar: (cambio: Partial<SesionAnalisis>) => void;
  /** Abre el chat por ese mensaje. */
  alIr: (posicion: number) => void;
  ocupados: ReadonlySet<string>;
  alAvisar: (texto: string) => void;
  alFallar: (codigo: CodigoError) => void;
}

export function VistaAnalisis(propiedades: Propiedades) {
  const { ficha, sesion, alCambiar, alFallar } = propiedades;
  const { clave } = ficha;
  const { ajustes, ampliadas, lista, regreso } = sesion;
  const [resultado, setResultado] = useState<{ datos: Analisis; leidos: Leidos } | null>(null);
  const [progreso, setProgreso] = useState<Progreso | null>(null);
  const [parado, setParado] = useState(false);
  const control = useRef<AbortController | null>(null);

  const analizar = () => {
    const mio = new AbortController();
    control.current?.abort();
    control.current = mio;
    setParado(false);
    void (async () => {
      try {
        const datos = await pedir('analizar', { clave, ajustes }, { senal: mio.signal, alProgresar: (p) => !mio.signal.aborted && setProgreso(p) });
        // Con los textos ya leídos, la página tiene su altura definitiva y se puede volver al mismo punto.
        const posiciones = CON_TEXTO.flatMap((cual) => datos[cual].primeros.slice(0, ampliadas[cual] ?? POCOS).map((d) => d.posicion));
        const leidos = await pedir('en', { clave, posiciones });
        if (mio.signal.aborted) return;
        setResultado({ datos, leidos: porPosicion(leidos) });
        setProgreso(null);
      } catch (error) {
        if (mio.signal.aborted) return;
        setProgreso(null);
        setParado(true);
        alFallar(codigoDe(error));
      }
    })();
    return () => mio.abort();
  };
  useEffect(analizar, [clave, ajustes]);

  // Al volver de una lista, al mismo punto y con el foco en lo que se había pulsado.
  useLayoutEffect(() => {
    if (lista || !regreso || !resultado) return;
    scrollTo({ top: regreso.arriba, behavior: 'instant' });
    document.querySelector<HTMLElement>(`[data-dato="${CSS.escape(regreso.dato)}"]`)?.focus({ preventScroll: true });
    alCambiar({ regreso: null });
  }, [lista, regreso, resultado]);

  if (lista) return <ListaMensajes {...propiedades} lista={lista} />;
  if (parado) {
    return (
      <div class="panel vacio">
        <p>{t.analisis.parado}</p>
        <button type="button" class="boton" onClick={analizar}>
          {t.analisis.analizar}
        </button>
      </div>
    );
  }
  if (!resultado) {
    return (
      <BarraProgreso
        progreso={progreso ?? { fase: 'analizando', hechos: 0, total: 0 }}
        alCancelar={() => {
          control.current?.abort();
          setProgreso(null);
          setParado(true);
        }}
      />
    );
  }
  return <Resultado {...propiedades} {...resultado} />;
}

function Resultado({ ficha, chat, sesion, alCambiar, alIr, ocupados, alAvisar, alFallar, datos, leidos }: Propiedades & { datos: Analisis; leidos: Leidos }) {
  const { clave, participantes } = ficha;
  const { ajustes, ampliadas } = sesion;
  const { evolucion, comparacion, palabras, adjuntos } = ajustes;
  const ajustar = (cambio: Partial<Ajustes>) => alCambiar({ ajustes: { ...ajustes, ...cambio } });
  const nombreDe = (persona: string | null) => {
    const suya = persona === null ? undefined : participantes.find((p) => clavePersona(p) === persona);
    return suya ? nombrePersona(suya) : null;
  };
  /** Abre los mensajes de una cifra. Recuerda dónde se estaba, para volver. */
  const abrir = (dato: string, titulo: string, condiciones: Omit<Condiciones, 'rango'>, rango: Rango = ajustes.rango) => {
    const quien = nombreDe(condiciones.persona ?? null);
    const conPersona = quien && !titulo.includes(quien) ? t.analisis.lista.dePersona.replace('{detalle}', () => titulo).replace('{persona}', () => quien) : titulo;
    alCambiar({ lista: { titulo: conPersona, condiciones: { ...condiciones, rango }, vistos: 0, actual: null }, regreso: { arriba: scrollY, dato } });
  };

  const descargarCifras = async (seccion: Seccion) => {
    try {
      const archivo = await pedir('cifras', { clave, seccion, ajustes });
      descargar(archivo, nombreDeZip(`${nombreDeChat(chat)} ${t.analisis.secciones[seccion]}`, new Date(), ocupados, '.csv'));
      alAvisar(con(t.analisis.descargado, t.analisis.secciones[seccion]));
    } catch (error) {
      alFallar(codigoDe(error));
    }
  };

  const apartado = (seccion: Seccion, vacio: boolean, contenido: () => ComponentChildren, controles?: ComponentChildren) => (
    <Apartado key={seccion} seccion={seccion} vacio={vacio} controles={controles} alDescargar={() => void descargarCifras(seccion)}>
      {contenido}
    </Apartado>
  );
  const clasificar = <T,>(id: Clasificable, lista: Lista<T>, fila: (x: T, maximo: number) => ComponentChildren, medida: (x: T) => number, clase = 'datos') => (
    <Clasificacion
      lista={lista}
      mostrados={ampliadas[id] ?? POCOS}
      alAmpliar={(n) => alCambiar({ ampliadas: { ...ampliadas, [id]: n } })}
      clase={clase}
      prueba={`lista-${id}`}
    >
      {(x) => fila(x, lista.primeros.length ? medida(lista.primeros[0]!) : 1)}
    </Clasificacion>
  );
  const dePersonas = (id: Clasificable, lista: Lista<DePersona>, alPulsar: (p: DePersona, dato: string) => void, extra?: (p: DePersona) => ComponentChildren, valor = (p: DePersona) => numero(p.mensajes)) =>
    clasificar(
      id,
      lista,
      (p, maximo) => {
        const dato = `${id}-${p.clave}`;
        return (
          <Dato key={dato} id={dato} nombre={nombrePersona(p)} valor={valor(p)} parte={p.mensajes / maximo} alPulsar={() => alPulsar(p, dato)}>
            {extra?.(p)}
          </Dato>
        );
      },
      (p) => p.mensajes,
    );
  const deTerminos = (
    id: Clasificable,
    lista: Lista<Cuenta>,
    alPulsar: (c: Cuenta, dato: string) => void,
    { nombre = (clave: string) => clave, extra }: { nombre?: (clave: string) => string; extra?: (c: Cuenta) => ComponentChildren } = {},
  ) =>
    clasificar(
      id,
      lista,
      (c, maximo) => {
        const dato = `${id}-${c.clave}`;
        return (
          <Dato key={dato} id={dato} nombre={nombre(c.clave)} valor={plural(t.analisis.veces, c.veces)} parte={c.veces / maximo} alPulsar={() => alPulsar(c, dato)}>
            {extra?.(c)}
          </Dato>
        );
      },
      (c) => c.veces,
    );
  const elegirPersona = (valor: string | null, alElegir: (persona: string | null) => void) => (
    <Opcion etiqueta={t.analisis.persona} valor={valor ?? ''} alElegir={(v) => alElegir(v || null)}>
      <option value="">{t.analisis.todas}</option>
      {participantes.slice(0, MAX_PERSONAS).map((p) => (
        <option key={clavePersona(p)} value={clavePersona(p)}>
          {nombrePersona(p)}
        </option>
      ))}
    </Opcion>
  );
  const unidades = (lista: readonly Unidad[]) =>
    lista.map((u) => (
      <option key={u} value={u}>
        {t.analisis.unidades[u]}
      </option>
    ));

  // Lo elegido manda sobre lo calculado, que puede ir un paso por detrás.
  const elegidos = { a: comparacion.a ?? datos.comparacion?.a.inicio ?? null, b: comparacion.b ?? datos.comparacion?.b.inicio ?? null };
  const mostrarPalabra = (palabra: string) => ajustar({ palabras: { ...palabras, ocultas: palabras.ocultas.filter((p) => p !== palabra) } });
  const dePalabras = palabras.persona === null ? {} : { persona: palabras.persona };

  return (
    <div class="analisis" data-prueba="analisis">
      <Filtro ficha={ficha} sesion={sesion} alCambiar={alCambiar} />
      <dl class="cifras" data-prueba="cifras">
        {(['mensajes', 'participantes', 'diasActivos', 'adjuntos'] as const).map((c) => (
          <div key={c}>
            <dt>{t.analisis.cifras[c]}</dt>
            <dd>{numero(datos[c])}</dd>
          </div>
        ))}
      </dl>
      <Notas datos={datos} ficha={ficha} />
      {!datos.mensajes ? (
        <p class="panel">{ajustes.rango.tipo === 'todo' ? t.analisis.vacioTotal : t.analisis.vacio}</p>
      ) : (
        <>
          {apartado(
            'evolucion',
            !datos.evolucion.grupos.length,
            () => (
              <Barras
                grupos={datos.evolucion.grupos}
                unidad={datos.evolucion.unidad}
                alPulsar={(g) =>
                  abrir(`evolucion-${g.inicio}`, nombreDePeriodo(g, datos.evolucion.unidad), { desde: g.inicio, hasta: g.fin - 1, ...(evolucion.persona === null ? {} : { persona: evolucion.persona }) })
                }
              />
            ),
            <>
              <Opcion etiqueta={t.analisis.agrupar} valor={datos.evolucion.unidad} alElegir={(v) => ajustar({ evolucion: { ...evolucion, unidad: v as Unidad } })}>
                {unidades(datos.evolucion.unidades)}
              </Opcion>
              {elegirPersona(evolucion.persona, (persona) => ajustar({ evolucion: { ...evolucion, persona } }))}
            </>,
          )}
          {apartado('calor', !datos.calor.some(Boolean), () => (
            <MapaDeCalor calor={datos.calor} alPulsar={(diaSemana, hora) => abrir(`calor-${diaSemana * 24 + hora}`, franjaDe(diaSemana, hora), { diaSemana, hora })} />
          ))}
          <div class="columnas">
            {apartado('participacion', !datos.participacion.total, () =>
              dePersonas(
                'participacion',
                datos.participacion,
                (p, dato) => abrir(dato, con(t.analisis.lista.persona, nombrePersona(p)), { persona: p.clave }),
                (p) => (
                  <button
                    type="button"
                    class="redondo"
                    {...conAyuda(con(t.analisis.verEvolucion, nombrePersona(p)))}
                    onClick={() => {
                      ajustar({ evolucion: { ...evolucion, persona: p.clave } });
                      const titulo = document.getElementById('analisis-evolucion');
                      titulo?.scrollIntoView({ block: 'start' });
                      titulo?.focus({ preventScroll: true });
                    }}
                  >
                    <Icono nombre="analisis" />
                  </button>
                ),
                (p) => `${numero(p.mensajes)} · ${enTantoPorCiento().format(porcentaje(p.mensajes, datos.mensajes)! / 100)}`,
              ),
            )}
            {apartado('picos', !datos.picos.total, () =>
              clasificar(
                'picos',
                datos.picos,
                ({ dia, mensajes }, maximo) => (
                  <Dato key={dia} id={`picos-${dia}`} nombre={nombreDeDia(dia)} valor={numero(mensajes)} parte={mensajes / maximo} alPulsar={() => abrir(`picos-${dia}`, nombreDeDia(dia), { desde: dia, hasta: dia })} />
                ),
                (p) => p.mensajes,
              ),
            )}
          </div>
          {apartado(
            'comparacion',
            !datos.comparacion,
            () => <Comparar datos={datos} unidad={comparacion.unidad} abrir={abrir} mostrados={ampliadas.comparacion ?? POCOS} alAmpliar={(n) => alCambiar({ ampliadas: { ...ampliadas, comparacion: n } })} />,
            datos.comparacion && (
              <>
                <Opcion etiqueta={t.analisis.agrupar} valor={comparacion.unidad} alElegir={(v) => ajustar({ comparacion: { unidad: v as Exclude<Unidad, 'dia'>, a: null, b: null } })}>
                  {unidades(['semana', 'mes', 'anyo'])}
                </Opcion>
                {(['a', 'b'] as const).map((cual) => (
                  <Opcion
                    key={cual}
                    etiqueta={cual === 'a' ? t.analisis.primero : t.analisis.segundo}
                    valor={String(elegidos[cual])}
                    alElegir={(v) => ajustar({ comparacion: { ...comparacion, ...elegidos, [cual]: Number(v) } })}
                  >
                    {datos.comparacion!.opciones.toReversed().map((g) => (
                      <option key={g.inicio} value={g.inicio}>
                        {nombreDePeriodo(g, comparacion.unidad)}
                      </option>
                    ))}
                  </Opcion>
                ))}
              </>
            ),
          )}
          {apartado(
            'palabras',
            !datos.palabras.total && !datos.emojis.total && !palabras.ocultas.length,
            () => (
              <>
                {palabras.ocultas.length > 0 && (
                  <div class="ocultas" data-prueba="ocultas">
                    <p>
                      <strong>{plural(t.analisis.ocultas, palabras.ocultas.length)}.</strong> <span class="tenue">{t.analisis.ocultasTemporales}</span>
                    </p>
                    <div class="pastillas">
                      {palabras.ocultas.map((p) => (
                        <button key={p} type="button" aria-label={con(t.analisis.mostrar, p)} onClick={() => mostrarPalabra(p)}>
                          {p} <Icono nombre="restaurar" />
                        </button>
                      ))}
                      {palabras.ocultas.length > 1 && (
                        <button type="button" onClick={() => ajustar({ palabras: { ...palabras, ocultas: [] } })}>
                          {t.analisis.mostrarTodas}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <div class="columnas">
                  <div>
                    <h3>{t.analisis.palabrasTitulo}</h3>
                    {deTerminos('palabras', datos.palabras, (c, dato) => abrir(dato, con(t.analisis.lista.palabra, c.clave), { palabra: c.clave, ...dePalabras }), {
                      extra: (c) => (
                        <button type="button" class="redondo" {...conAyuda(con(t.analisis.ocultar, c.clave))} onClick={() => ajustar({ palabras: { ...palabras, ocultas: [...palabras.ocultas, c.clave] } })}>
                          <Icono nombre="ocultar" />
                        </button>
                      ),
                    })}
                  </div>
                  <div>
                    <h3>{t.analisis.emojisTitulo}</h3>
                    {deTerminos('emojis', datos.emojis, (c, dato) => abrir(dato, con(t.analisis.lista.emoji, c.clave), { emoji: c.clave, ...dePalabras }))}
                  </div>
                </div>
              </>
            ),
            <>
              {elegirPersona(palabras.persona, (persona) => ajustar({ palabras: { ...palabras, persona } }))}
              <label class="opcion">
                <input
                  type="checkbox"
                  aria-labelledby="incluir-comunes"
                  aria-describedby="ayuda-comunes"
                  data-prueba="comunes"
                  checked={palabras.comunes}
                  onChange={(e) => ajustar({ palabras: { ...palabras, comunes: e.currentTarget.checked } })}
                />
                <span>
                  <span id="incluir-comunes">{t.analisis.incluirComunes}</span>
                  <span class="tenue" id="ayuda-comunes">
                    {t.analisis.ayudaComunes}
                  </span>
                </span>
              </label>
            </>,
          )}
          {apartado('adjuntos', !datos.adjuntos, () => (
            <div class="columnas">
              <div>
                <h3>{t.analisis.porTipo}</h3>
                {clasificar(
                  'clases',
                  { total: datos.clases.length, primeros: datos.clases },
                  ({ clase, veces }, maximo) => (
                    <Dato key={clase} id={`clases-${clase}`} nombre={t.clases[clase]} valor={numero(veces)} parte={veces / maximo} alPulsar={() => abrir(`clases-${clase}`, con(t.analisis.lista.clase, t.clases[clase]), { clase })} />
                  ),
                  (c) => c.veces,
                )}
              </div>
              <div>
                <h3>{t.analisis.diasConMas}</h3>
                <Opcion etiqueta={t.analisis.tipo} valor={adjuntos.clase ?? ''} alElegir={(v) => ajustar({ adjuntos: { clase: (v || null) as ClaseAdjunto | null } })}>
                  <option value="">{t.analisis.todosLosTipos}</option>
                  {datos.clases.map(({ clase }) => (
                    <option key={clase} value={clase}>
                      {t.clases[clase]}
                    </option>
                  ))}
                </Opcion>
                {clasificar(
                  'diasAdjuntos',
                  datos.diasAdjuntos,
                  ({ dia, veces }, maximo) => (
                    <Dato
                      key={dia}
                      id={`diasAdjuntos-${dia}`}
                      nombre={nombreDeDia(dia)}
                      valor={numero(veces)}
                      parte={veces / maximo}
                      alPulsar={() => abrir(`diasAdjuntos-${dia}`, `${adjuntos.clase ? t.clases[adjuntos.clase] : t.analisis.cifras.adjuntos}: ${nombreDeDia(dia)}`, { desde: dia, hasta: dia, clase: adjuntos.clase ?? 'todas' })}
                    />
                  ),
                  (d) => d.veces,
                )}
              </div>
            </div>
          ))}
          <div class="columnas">
            {apartado('reacciones', !datos.reacciones.total, () =>
              deTerminos('reacciones', datos.reacciones, (c, dato) => abrir(dato, con(t.analisis.lista.reaccion, textoReaccion(c.clave)), { reaccion: c.clave }), { nombre: textoReaccion }),
            )}
            {apartado('dominios', !datos.dominios.total, () =>
              deTerminos('dominios', datos.dominios, (c, dato) => abrir(dato, con(t.analisis.lista.dominio, c.clave), { dominio: c.clave })),
            )}
            {CON_TEXTO.map((cual) =>
              apartado(cual, !datos[cual].total, () => (
                <Destacados
                  clave={clave}
                  lista={datos[cual]}
                  leidos={leidos}
                  mostrados={ampliadas[cual] ?? POCOS}
                  alAmpliar={(n) => alCambiar({ ampliadas: { ...ampliadas, [cual]: n } })}
                  alIr={alIr}
                  alFallar={alFallar}
                  prueba={`lista-${cual}`}
                >
                  {({ mensaje, posicion }, veces) =>
                    cual === 'reaccionados' ? (
                      <span class="hallazgo-cifra">{plural(t.analisis.reacciones, veces)}</span>
                    ) : (
                      <button
                        type="button"
                        class="enlace hallazgo-cifra"
                        data-dato={`respondidos-${posicion}`}
                        onClick={() => abrir(`respondidos-${posicion}`, con(t.analisis.lista.respuestas, extractoDe(mensaje, [])), { respuestaA: posicion })}
                      >
                        {plural(t.analisis.respuestas, veces)}
                      </button>
                    )
                  }
                </Destacados>
              )),
            )}
          </div>
          {apartado('reenvios', !datos.origenes.total, () => (
            <div class="columnas">
              <div>
                <h3>{t.analisis.origenes}</h3>
                {dePersonas('origenes', datos.origenes, (p, dato) => abrir(dato, con(t.analisis.lista.origen, nombrePersona(p)), { origen: p.clave }))}
              </div>
              <div>
                <h3>{t.analisis.reenviadores}</h3>
                {dePersonas('reenviadores', datos.reenviadores, (p, dato) => abrir(dato, con(t.analisis.lista.reenviados, nombrePersona(p)), { reenviado: true, persona: p.clave }))}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function Opcion({ etiqueta, valor, alElegir, children }: { etiqueta: string; valor: string; alElegir: (valor: string) => void; children: ComponentChildren }) {
  return (
    <label class="campo">
      <span>{etiqueta}</span>
      <select value={valor} onChange={(e) => alElegir(e.currentTarget.value)}>
        {children}
      </select>
    </label>
  );
}

function Apartado({ seccion, vacio, controles, alDescargar, children }: { seccion: Seccion; vacio: boolean; controles?: ComponentChildren; alDescargar: () => void; children: () => ComponentChildren }) {
  const titulo = t.analisis.secciones[seccion];
  const ayudas: Partial<Record<Seccion, string>> = t.analisis.ayudas;
  return (
    <section class="panel apartado" aria-labelledby={`analisis-${seccion}`} data-prueba={`analisis-${seccion}`}>
      <div class="apartado-titulo">
        <h2 id={`analisis-${seccion}`} tabIndex={-1}>
          {titulo}
        </h2>
        {!vacio && (
          <button type="button" class="enlace" aria-label={con(t.analisis.descargarDe, titulo)} onClick={alDescargar}>
            <Icono nombre="descargar" />
            {t.analisis.descargar}
          </button>
        )}
      </div>
      {ayudas[seccion] && <p class="tenue pequeno">{ayudas[seccion]}</p>}
      {!vacio && controles && <div class="filtros">{controles}</div>}
      {vacio ? <p class="tenue">{t.analisis.sinDatos[seccion]}</p> : children()}
    </section>
  );
}

const DIAS_DE = { mes: 30, anyo: 365 } as const;

function Filtro({ ficha, sesion: { ajustes, fechas }, alCambiar }: Pick<Propiedades, 'ficha' | 'sesion' | 'alCambiar'>) {
  const extremos = extremosDe(ficha);
  const { rango } = ajustes;
  const elegido = fechas ? 'fechas' : rango.tipo === 'dias' ? (rango.dias === DIAS_DE.mes ? 'mes' : 'anyo') : 'todo';
  const [desde, hasta] = fechas ? [aDia(fechas.desde), aDia(fechas.hasta)] : [null, null];
  const alReves = desde !== null && hasta !== null && desde > hasta;
  const poner = (nuevas: { desde: string; hasta: string }) => {
    const [a, b] = [aDia(nuevas.desde), aDia(nuevas.hasta)];
    // A medio escribir, siguen valiendo las anteriores.
    alCambiar({ fechas: nuevas, ...(a !== null && b !== null && a <= b ? { ajustes: { ...ajustes, rango: { tipo: 'fechas', desde: a, hasta: b } } } : {}) });
  };
  return (
    <div class="panel analisis-filtro">
      <div class="pastillas" role="group" aria-label={t.analisis.rango} data-prueba="rango">
        {(['todo', 'mes', 'anyo', 'fechas'] as const).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={elegido === r}
            disabled={r !== 'todo' && !extremos}
            onClick={() => {
              if (r === 'fechas') poner(fechas ?? { desde: enIso(extremos![0]), hasta: enIso(extremos![1]) });
              else alCambiar({ fechas: null, ajustes: { ...ajustes, rango: r === 'todo' ? { tipo: 'todo' } : { tipo: 'dias', dias: DIAS_DE[r] } } });
            }}
          >
            {t.analisis.rangos[r]}
          </button>
        ))}
      </div>
      {fechas && extremos && (
        <div class="filtros">
          {(['desde', 'hasta'] as const).map((cual) => (
            <label key={cual} class="campo">
              <span>{t.documento[cual]}</span>
              <input type="date" min={enIso(extremos[0])} max={enIso(extremos[1])} value={fechas[cual]} aria-invalid={alReves} onInput={({ currentTarget: { value } }) => poner({ ...fechas, [cual]: value })} />
            </label>
          ))}
        </div>
      )}
      <p class="tenue pequeno" role="status">
        {alReves ? t.documento.alReves : rango.tipo === 'dias' && extremos ? con(t.analisis.desdeElUltimo, rangoDeDias(extremos[1] * DIA, extremos[1] * DIA)) : ''}
      </p>
    </div>
  );
}

function Notas({ datos: { fuera, sinFecha, participacion }, ficha }: { datos: Analisis; ficha: FichaChat }) {
  const notas = [
    fuera.servicio > 0 && plural(t.analisis.sinServicio, fuera.servicio),
    fuera.noAdmitidos > 0 && plural(t.analisis.sinAdmitir, fuera.noAdmitidos),
    sinFecha > 0 && plural(t.analisis.sinFecha, sinFecha),
    participacion.total > 1 && ficha.participantes.every((p) => p.id === null) && t.analisis.porNombre,
  ].filter(Boolean);
  return notas.length ? (
    <p class="tenue" data-prueba="notas">
      {notas.join(' ')}
    </p>
  ) : null;
}

function Clasificacion<T>({
  lista: { total, primeros },
  mostrados,
  alAmpliar,
  clase,
  prueba,
  children,
}: {
  lista: Lista<T>;
  mostrados: number;
  alAmpliar: (n: number) => void;
  clase: string;
  prueba: string;
  children: (x: T) => ComponentChildren;
}) {
  const quedan = mostrados < primeros.length;
  if (!total) return <p class="tenue">{t.analisis.ninguno}</p>;
  return (
    <>
      <ul class={clase} data-prueba={prueba}>
        {primeros.slice(0, mostrados).map(children)}
      </ul>
      <Ampliar mostrados={mostrados} quedan={quedan} alAmpliar={alAmpliar} />
      {!quedan && total > primeros.length && <p class="tenue pequeno">{con(t.analisis.hayMas, numero(total))}</p>}
    </>
  );
}

function Ampliar({ mostrados, quedan, alAmpliar }: { mostrados: number; quedan: boolean; alAmpliar: (n: number) => void }) {
  if (!quedan && mostrados <= POCOS) return null;
  return (
    <div class="ampliar">
      {/* Sin clave: al acabarse «Ver más», el mismo botón pasa a ser «Ver menos» y no se pierde el foco. */}
      {[quedan && ([t.analisis.verMas, mostrados + POR_AMPLIACION] as const), mostrados > POCOS && ([t.analisis.verMenos, POCOS] as const)]
        .filter((x) => x !== false)
        .map(([texto, n]) => (
          <button type="button" class="enlace" onClick={() => alAmpliar(n)}>
            {texto}
          </button>
        ))}
    </div>
  );
}

function Comparar({
  datos,
  unidad,
  abrir,
  mostrados,
  alAmpliar,
}: {
  datos: Analisis;
  unidad: Unidad;
  abrir: (dato: string, titulo: string, condiciones: Omit<Condiciones, 'rango'>, rango?: Rango) => void;
  mostrados: number;
  alAmpliar: (n: number) => void;
}) {
  const { a, b, incompletos, personas, opciones } = datos.comparacion!;
  if (opciones.length < 2) return <p class="tenue">{t.analisis.unSoloPeriodo}</p>;
  const periodos = { a, b };
  const cifra = (cual: 'a' | 'b', n: number, persona?: { clave: string; nombre: string }) => {
    const g = periodos[cual];
    const nombre = nombreDePeriodo(g, unidad);
    const dato = `comparacion-${cual}-${persona?.clave ?? ''}`;
    return (
      <td>
        {n ? (
          <button
            type="button"
            class="enlace"
            data-dato={dato}
            aria-label={`${persona?.nombre ?? t.analisis.total}, ${nombre}: ${plural(t.mensajes, n)}`}
            onClick={() => abrir(dato, nombre, { desde: g.inicio, hasta: g.fin - 1, ...(persona ? { persona: persona.clave } : {}) }, { tipo: 'todo' })}
          >
            {numero(n)}
          </button>
        ) : (
          numero(0)
        )}
      </td>
    );
  };
  const diferencia = (antes: number, despues: number) => {
    const tanto = cambio(antes, despues);
    return (
      <td>
        {conSigno().format(despues - antes)} <span class="tenue">({tanto === null ? t.analisis.sinReferencia : cambioEnTanto().format(tanto / 100)})</span>
      </td>
    );
  };
  return (
    <>
      {(['a', 'b'] as const).map(
        (cual) =>
          incompletos[cual] && (
            <p key={cual} class="hay-avisos informacion" data-prueba="incompleto">
              <Icono nombre="informacion" />
              {con(t.analisis.incompleto, nombreDePeriodo(periodos[cual], unidad))}
            </p>
          ),
      )}
      <div class="deslizable">
        <table class="comparacion" data-prueba="comparacion">
          <thead>
            <tr>
              <th scope="col">{t.analisis.persona}</th>
              <th scope="col">{nombreDePeriodo(a, unidad)}</th>
              <th scope="col">{nombreDePeriodo(b, unidad)}</th>
              <th scope="col">{t.analisis.cambio}</th>
            </tr>
          </thead>
          <tbody>
            <tr class="total">
              <th scope="row">{t.analisis.total}</th>
              {cifra('a', a.mensajes)}
              {cifra('b', b.mensajes)}
              {diferencia(a.mensajes, b.mensajes)}
            </tr>
            {personas.primeros.slice(0, mostrados).map((p) => {
              const persona = { clave: p.clave, nombre: nombrePersona(p) };
              return (
                <tr key={p.clave}>
                  <th scope="row">{persona.nombre}</th>
                  {cifra('a', p.a, persona)}
                  {cifra('b', p.b, persona)}
                  {diferencia(p.a, p.b)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Ampliar mostrados={mostrados} quedan={mostrados < personas.primeros.length} alAmpliar={alAmpliar} />
    </>
  );
}

/** Mensajes concretos, con su texto: se piden solo los que se ven. */
function Destacados({
  clave,
  lista,
  leidos,
  mostrados,
  alAmpliar,
  alIr,
  alFallar,
  prueba,
  children,
}: {
  clave: string;
  lista: Lista<Destacado>;
  leidos: Leidos;
  mostrados: number;
  alAmpliar: (n: number) => void;
  alIr: (posicion: number) => void;
  alFallar: (codigo: CodigoError) => void;
  prueba: string;
  children: (s: Situado, veces: number) => ComponentChildren;
}) {
  const [otros, setOtros] = useState<Leidos>(new Map());
  useEffect(() => {
    const posiciones = lista.primeros.slice(0, mostrados).map((d) => d.posicion).filter((p) => !leidos.has(p) && !otros.has(p));
    if (!posiciones.length) return;
    let vigente = true;
    pedir('en', { clave, posiciones }).then(
      (nuevos) => vigente && setOtros(new Map([...otros, ...porPosicion(nuevos)])),
      (error) => vigente && alFallar(codigoDe(error)),
    );
    return () => void (vigente = false);
  }, [lista, mostrados]);
  return (
    <Clasificacion lista={lista} mostrados={mostrados} alAmpliar={alAmpliar} clase="hallazgos" prueba={prueba}>
      {({ posicion, veces }) => {
        const s = leidos.get(posicion) ?? otros.get(posicion);
        return (
          s && (
            <Hallazgo key={posicion} s={s} palabras={[]} actual={null} alIr={alIr}>
              {children(s, veces)}
            </Hallazgo>
          )
        );
      }}
    </Clasificacion>
  );
}

const POR_TANDA = 50;

function ListaMensajes({ ficha: { clave }, lista, alCambiar, alIr, alFallar }: Propiedades & { lista: ListaAbierta }) {
  const { condiciones, titulo, actual } = lista;
  const [posiciones, setPosiciones] = useState<number[] | null>(null);
  const [vistos, setVistos] = useState<Situado[]>([]);
  const encabezado = useRef<HTMLHeadingElement>(null);
  const caja = useRef<HTMLUListElement>(null);
  const vigente = useRef(true);

  const leer = async (todas: number[], previos: Situado[], cuantos: number) => {
    const nuevos = await pedir('en', { clave, posiciones: todas.slice(previos.length, previos.length + cuantos) });
    if (vigente.current) setVistos([...previos, ...nuevos]);
  };
  useEffect(() => {
    vigente.current = true;
    encabezado.current!.focus({ preventScroll: true });
    if (actual === null) encabezado.current!.scrollIntoView({ block: 'center' });
    pedir('posicionesDe', { clave, condiciones })
      .then(async (todas) => {
        if (!vigente.current) return;
        setPosiciones(todas);
        await leer(todas, [], Math.max(POR_TANDA, lista.vistos));
        // De vuelta del chat, al mensaje que se había abierto.
        if (vigente.current && actual !== null) requestAnimationFrame(() => caja.current?.querySelector('.activo')?.scrollIntoView({ block: 'center' }));
      })
      .catch((error) => vigente.current && alFallar(codigoDe(error)));
    return () => void (vigente.current = false);
  }, []);

  const verEnChat = (posicion: number) => {
    alCambiar({ lista: { ...lista, vistos: vistos.length, actual: posicion } });
    alIr(posicion);
  };
  return (
    <div class="analisis" data-prueba="lista-mensajes">
      <button type="button" class="enlace" onClick={() => alCambiar({ lista: null })}>
        <Icono nombre="volver" />
        {t.analisis.volver}
      </button>
      <div class="panel apartado">
        <h2 ref={encabezado} tabIndex={-1}>
          {titulo}
        </h2>
        <p class="tenue" role="status">
          {posiciones ? plural(t.mensajes, posiciones.length) : t.fases.buscando}
        </p>
        <ul class="hallazgos" ref={caja}>
          {vistos.map((s) => (
            <Hallazgo key={s.posicion} s={s} palabras={[]} actual={actual} alIr={verEnChat}>
              <button type="button" class="boton" onClick={() => verEnChat(s.posicion)}>
                <Icono nombre="conversacion" />
                {t.chat.verEnChat}
              </button>
            </Hallazgo>
          ))}
        </ul>
        {posiciones && vistos.length > 0 && vistos.length < posiciones.length && (
          <button type="button" class="boton" onClick={() => void leer(posiciones, vistos, POR_TANDA).catch((e) => alFallar(codigoDe(e)))}>
            {t.chat.masResultados}
          </button>
        )}
      </div>
    </div>
  );
}
