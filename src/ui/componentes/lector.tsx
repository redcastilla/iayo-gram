import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { diaDe, diaLargo, numero, plural, t } from '../../i18n/indice.ts';
import { codigoDe, type CodigoError } from '../../modelo/errores.ts';
import { clavePersona, localDe } from '../../modelo/mensajes.ts';
import { palabrasDe } from '../../modelo/texto.ts';
import type { FichaChat, Mensaje, ResumenChat, Situado } from '../../modelo/tipos.ts';
import { pedir } from '../../worker/cliente.ts';
import { Icono } from '../iconos.tsx';
import { esPropio, extractoDe, mismoDia, nombrePersona, sigueA, type SesionLector } from '../lector.ts';
import { Resaltado, VistaMensaje, type AccionesArchivo } from './mensaje.tsx';

/** Mensajes que se piden de una vez, y los que se mantienen en la página: el resto se suelta. */
const BLOQUE = 40;
const MAXIMO = 160;
/** Distancia al borde, en píxeles, a la que se piden más. */
const CERCA = 900;
/** Dónde queda, desde arriba, el mensaje al que se salta. Lo que asoma por encima no cuenta como a la vista. */
const MARGEN = 52;

/** Mensaje que no debe moverse aunque cambie lo que tiene encima. */
interface Ancla {
  posicion: number;
  arriba: number;
}
interface Tramo {
  desde: number;
  mensajes: Mensaje[];
  /** Los mensajes a los que responden, por identificador. */
  originales: ReadonlyMap<number, Situado>;
  /** Al saltar, sustituye a la del desplazamiento. */
  ancla?: Ancla;
}

export function Lector({
  ficha,
  chat,
  sesion,
  alCambiar,
  marcadores,
  seRecuerdan,
  alMarcar,
  alFallar,
  ...archivos
}: AccionesArchivo & {
  ficha: FichaChat;
  chat: ResumenChat;
  sesion: SesionLector;
  alCambiar: (cambio: Partial<SesionLector>) => void;
  marcadores: ReadonlySet<number>;
  /** Si los marcadores se guardan en el navegador. */
  seRecuerdan: boolean;
  alMarcar: (id: number, si: boolean) => void;
  alFallar: (codigo: CodigoError) => void;
}) {
  const { clave, mensajes: total } = ficha;
  const caja = useRef<HTMLDivElement>(null);
  const [tramo, setTramo] = useState<Tramo | null>(null);
  const actual = useRef<Tramo | null>(null);
  const ancla = useRef<Ancla | null>(null);
  /** El último salto deja sin efecto lo que se estuviera cargando. */
  const turno = useRef(0);
  const cargando = useRef(false);
  const [destacado, setDestacado] = useState<{ posicion: number; vez: number } | null>(null);
  const [aLaVista, setALaVista] = useState(sesion.posicion);
  const [desplegado, setDesplegado] = useState(sesion.busqueda !== '' && sesion.destacado === null);
  const palabras = useMemo(() => palabrasDe(sesion.busqueda), [sesion.busqueda]);

  const originalesDe = async (nuevos: Mensaje[], conocidos: ReadonlyMap<number, Situado>) => {
    const ids = nuevos.flatMap(({ respuestaA: r }) => (r && r.id !== null && r.chat === null && !conocidos.has(r.id) ? [r.id] : []));
    if (!ids.length) return conocidos;
    return new Map([...conocidos, ...(await pedir('porId', { clave, ids })).map((s) => [s.mensaje.id, s] as const)]);
  };

  const poner = (nuevo: Tramo) => setTramo((actual.current = nuevo));

  async function saltar(posicion: number, resaltar: boolean) {
    const destino = Math.min(Math.max(0, posicion), total - 1);
    const mio = ++turno.current;
    if (resaltar) setDestacado((d) => ({ posicion: destino, vez: (d?.vez ?? 0) + 1 }));
    const previo = actual.current;
    const nueva = { posicion: destino, arriba: MARGEN };
    if (previo && destino >= previo.desde && destino < previo.desde + previo.mensajes.length) {
      cargando.current = false;
      poner({ ...previo, ancla: nueva });
      return;
    }
    cargando.current = true;
    try {
      const desde = Math.max(0, destino - BLOQUE / 2);
      const mensajes = await pedir('mensajes', { clave, desde, hasta: desde + 2 * BLOQUE });
      const originales = await originalesDe(mensajes, new Map());
      if (mio === turno.current) poner({ desde, mensajes, originales, ancla: nueva });
    } catch (e) {
      if (mio === turno.current) alFallar(codigoDe(e));
    } finally {
      if (mio === turno.current) cargando.current = false;
    }
  }

  async function ampliar(sentido: -1 | 1) {
    const previo = actual.current;
    if (!previo || cargando.current) return;
    const fin = previo.desde + previo.mensajes.length;
    const [desde, hasta] = sentido < 0 ? [Math.max(0, previo.desde - BLOQUE), previo.desde] : [fin, Math.min(total, fin + BLOQUE)];
    if (desde >= hasta) return;
    const mio = turno.current;
    cargando.current = true;
    try {
      const nuevos = await pedir('mensajes', { clave, desde, hasta });
      const originales = await originalesDe(nuevos, previo.originales);
      if (mio !== turno.current) return;
      const todos = sentido < 0 ? [...nuevos, ...previo.mensajes] : [...previo.mensajes, ...nuevos];
      const sobran = Math.max(0, todos.length - MAXIMO);
      poner(
        sentido < 0
          ? { desde, mensajes: todos.slice(0, todos.length - sobran), originales }
          : { desde: previo.desde + sobran, mensajes: todos.slice(sobran), originales },
      );
    } catch (e) {
      if (mio === turno.current) alFallar(codigoDe(e));
    } finally {
      if (mio === turno.current) cargando.current = false;
    }
  }

  const elementos = () => [...caja.current!.querySelectorAll<HTMLElement>('[data-posicion]')];
  const arribaDe = (e: HTMLElement) => e.getBoundingClientRect().top - caja.current!.getBoundingClientRect().top;

  const reanclar = () => {
    const a = ancla.current;
    const e = a && caja.current?.querySelector<HTMLElement>(`[data-posicion="${a.posicion}"]`);
    if (!e) return;
    const diferencia = arribaDe(e) - a.arriba;
    if (Math.abs(diferencia) >= 1) caja.current!.scrollTop += diferencia;
  };

  const mirarBordes = () => {
    const c = caja.current;
    if (!c || !actual.current) return;
    if (c.scrollTop < CERCA && actual.current.desde > 0) void ampliar(-1);
    else if (c.scrollHeight - c.scrollTop - c.clientHeight < CERCA) void ampliar(1);
  };

  const alDesplazar = () => {
    // Un desplazamiento puede avisar después de cerrar el lector.
    if (!caja.current) return;
    const lista = elementos();
    // El primero a la vista, por búsqueda binaria.
    let [a, b] = [0, lista.length - 1];
    while (a < b) {
      const medio = (a + b) >> 1;
      const e = lista[medio]!;
      if (arribaDe(e) + e.offsetHeight > MARGEN + 1) b = medio;
      else a = medio + 1;
    }
    const primero = lista[a];
    if (!primero) return;
    const posicion = Number(primero.dataset['posicion']);
    ancla.current = { posicion, arriba: arribaDe(primero) };
    setALaVista(posicion);
    mirarBordes();
  };

  useEffect(() => {
    if (total) void saltar(sesion.destacado ?? sesion.posicion, sesion.destacado !== null);
    if (sesion.destacado !== null) alCambiar({ destacado: null });
    const observador = new ResizeObserver(reanclar);
    observador.observe(caja.current!.firstElementChild!);
    return () => {
      turno.current++;
      observador.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    if (!tramo) return;
    if (tramo.ancla) {
      ancla.current = tramo.ancla;
      // El salto se hace una sola vez.
      delete tramo.ancla;
    }
    reanclar();
    const cuadro = requestAnimationFrame(alDesplazar);
    return () => cancelAnimationFrame(cuadro);
  }, [tramo]);

  // Tras un salto, el teclado y el lector de pantalla siguen desde ese mensaje.
  useLayoutEffect(() => {
    if (destacado && tramo) caja.current!.querySelector<HTMLElement>(`[data-posicion="${destacado.posicion}"]`)?.focus({ preventScroll: true });
  }, [destacado, tramo?.desde]);

  // Se anota al parar, para no redibujar la página en cada paso.
  useEffect(() => {
    const temporizador = setTimeout(() => alCambiar({ posicion: aLaVista }), 300);
    return () => clearTimeout(temporizador);
  }, [aLaVista]);

  const ir = (posicion: number) => {
    setDesplegado(false);
    void saltar(posicion, true);
  };
  const irA = async (id: number) => {
    const [s] = await pedir('porId', { clave, ids: [id] });
    if (s) ir(s.posicion);
  };

  const conversacion = useMemo(
    () =>
      tramo?.mensajes.map((m, i) => {
        const posicion = tramo.desde + i;
        const anterior = tramo.mensajes[i - 1];
        const local = localDe(m);
        return (
          <div key={posicion} role="presentation">
            {(!anterior || !mismoDia(m, anterior)) && <h3 class="dia">{local === null ? t.chat.sinFecha : diaLargo(local)}</h3>}
            <VistaMensaje
              // Al saltar otra vez al mismo, el resalte vuelve a empezar.
              key={destacado?.posicion === posicion ? `d${destacado.vez}` : 'm'}
              m={m}
              posicion={posicion}
              total={total}
              seguido={sigueA(m, anterior)}
              propio={esPropio(m, chat)}
              destacado={destacado?.posicion === posicion}
              marcado={marcadores.has(m.id)}
              palabras={palabras}
              original={m.respuestaA?.id != null ? tramo.originales.get(m.respuestaA.id) : undefined}
              alIr={ir}
              alIrA={(id) => void irA(id)}
              alMarcar={alMarcar}
              {...archivos}
            />
          </div>
        );
      }),
    [tramo, destacado, marcadores, palabras, archivos.oculto],
  );

  const enIso = (local: number | null) => (local === null ? undefined : new Date(local * 1000).toISOString().slice(0, 10));
  const visible = tramo?.mensajes[aLaVista - tramo.desde];

  return (
    <div class={desplegado ? 'lector desplegado' : 'lector'} data-prueba="lector">
      <section class="lector-chat" aria-label={t.chat.conversacion}>
        <div class="lector-barra">
          <p class="tenue" data-prueba="posicion">
            {total > 0 && [visible && diaDe(visible), t.visor.posicion.replace('{a}', numero(aLaVista + 1)).replace('{b}', numero(total))].filter(Boolean).join(' · ')}
          </p>
          <label title={t.chat.fecha}>
            <span class="solo-lectores">{t.chat.fecha}</span>
            <input
              type="date"
              data-prueba="fecha"
              min={enIso(ficha.primera)}
              max={enIso(ficha.ultima)}
              disabled={ficha.primera === null}
              onChange={async ({ currentTarget: campo }) => {
                // Mientras se escribe el año pasa por valores como 0002.
                if (!campo.value || !campo.validity.valid) return;
                const posicion = await pedir('posicionDeDia', { clave, dia: Date.parse(`${campo.value}T00:00Z`) / 86_400_000 });
                if (posicion !== null) void saltar(posicion, true);
              }}
            />
          </label>
          <button type="button" class="redondo" aria-label={t.chat.principio} title={t.chat.principio} disabled={!total} onClick={() => void saltar(0, true)}>
            <Icono nombre="arriba" />
          </button>
          <button type="button" class="redondo" aria-label={t.chat.final} title={t.chat.final} disabled={!total} onClick={() => void saltar(total - 1, true)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" class="redondo abre-lateral" aria-label={t.chat.panel} title={t.chat.panel} aria-expanded={desplegado} onClick={() => setDesplegado(!desplegado)}>
            <Icono nombre={desplegado ? 'cerrar' : 'buscar'} />
          </button>
        </div>
        <div ref={caja} class="conversacion" tabIndex={0} role="feed" aria-label={t.chat.conversacion} data-prueba="conversacion" onScroll={alDesplazar}>
          <div>
            {conversacion}
            {!tramo && <p class="tenue centro">{total ? t.chat.cargando : t.chat.vacio}</p>}
          </div>
        </div>
      </section>
      <aside class="lateral" aria-label={t.chat.panel}>
        <div class="pestanas" role="group" aria-label={t.chat.panel}>
          {(['buscar', 'marcadores'] as const).map((p) => (
            <button key={p} type="button" aria-pressed={sesion.panel === p} onClick={() => alCambiar({ panel: p })}>
              <Icono nombre={p === 'buscar' ? 'buscar' : 'estrella'} />
              {t.chat.pestanas[p]}
              {p === 'marcadores' && <span class="cantidad">{numero(marcadores.size)}</span>}
            </button>
          ))}
        </div>
        {sesion.panel === 'buscar' ? (
          <Buscador ficha={ficha} sesion={sesion} alCambiar={alCambiar} palabras={palabras} actual={destacado?.posicion ?? null} alIr={ir} alFallar={alFallar} />
        ) : (
          <Marcadores clave={clave} marcadores={marcadores} seRecuerdan={seRecuerdan} actual={destacado?.posicion ?? null} alIr={ir} alMarcar={alMarcar} alFallar={alFallar} />
        )}
      </aside>
    </div>
  );
}

export function Hallazgo({ s, palabras, actual, alIr, children }: { s: Situado; palabras: string[]; actual: number | null; alIr: (posicion: number) => void; children?: ComponentChildren }) {
  const { mensaje, posicion } = s;
  return (
    <li class={posicion === actual ? 'hallazgo activo' : 'hallazgo'}>
      <button type="button" aria-current={posicion === actual ? 'true' : undefined} title={t.chat.irAlMensaje} onClick={() => alIr(posicion)}>
        <span class="hallazgo-quien">
          <strong class="cortado">{mensaje.remitente || mensaje.clase === 'mensaje' ? nombrePersona(mensaje.remitente) : ''}</strong>
          <span class="tenue">{diaDe(mensaje)}</span>
        </span>
        <span class="hallazgo-texto">
          <Resaltado texto={extractoDe(mensaje, palabras)} palabras={palabras} />
        </span>
      </button>
      {children}
    </li>
  );
}

const POR_TANDA = 50;
const MAX_PERSONAS = 1000;

function Buscador({
  ficha: { clave, participantes },
  sesion: { busqueda, persona },
  alCambiar,
  palabras,
  actual,
  alIr,
  alFallar,
}: {
  ficha: FichaChat;
  sesion: SesionLector;
  alCambiar: (cambio: Partial<SesionLector>) => void;
  palabras: string[];
  actual: number | null;
  alIr: (posicion: number) => void;
  alFallar: (codigo: CodigoError) => void;
}) {
  const [escrito, setEscrito] = useState(busqueda);
  const [avance, setAvance] = useState<number | null>(null);
  const [posiciones, setPosiciones] = useState<number[] | null>(null);
  const [vistos, setVistos] = useState<Situado[]>([]);
  const vigente = useRef(0);

  useEffect(() => {
    if (escrito === busqueda) return;
    const temporizador = setTimeout(() => alCambiar({ busqueda: escrito }), 250);
    return () => clearTimeout(temporizador);
  }, [escrito]);

  const masVistos = async (todas: number[], previos: Situado[], mia: number) => {
    const nuevos = await pedir('en', { clave, posiciones: todas.slice(previos.length, previos.length + POR_TANDA) });
    if (mia === vigente.current) setVistos([...previos, ...nuevos]);
  };

  useEffect(() => {
    const mia = ++vigente.current;
    if (!palabras.length && persona === null) {
      setPosiciones(null);
      setVistos([]);
      setAvance(null);
      return;
    }
    const control = new AbortController();
    void (async () => {
      try {
        const todas = await pedir(
          'buscar',
          { clave, busqueda, persona },
          { senal: control.signal, alProgresar: ({ hechos, total }) => !control.signal.aborted && setAvance(Math.floor((hechos / total) * 100)) },
        );
        if (control.signal.aborted) return;
        await masVistos(todas, [], mia);
        if (control.signal.aborted) return;
        setPosiciones(todas);
        setAvance(null);
      } catch (e) {
        if (control.signal.aborted) return;
        setAvance(null);
        alFallar(codigoDe(e));
      }
    })();
    return () => control.abort();
  }, [busqueda, persona]);

  return (
    <div class="lateral-contenido" data-prueba="buscador">
      <label class="busqueda">
        <Icono nombre="buscar" />
        <input type="search" aria-label={t.chat.buscar} aria-describedby="ayuda-buscar" placeholder={t.chat.buscar} data-prueba="buscar-mensaje" value={escrito} onInput={(e) => setEscrito(e.currentTarget.value)} />
      </label>
      {participantes.length > 1 && (
        <label class="campo">
          <span>{t.chat.persona}</span>
          <select data-prueba="persona" value={persona ?? ''} onChange={(e) => alCambiar({ persona: e.currentTarget.value || null })}>
            <option value="">{t.chat.todas}</option>
            {participantes.slice(0, MAX_PERSONAS).map((p) => (
              <option key={clavePersona(p)} value={clavePersona(p)}>
                {nombrePersona(p)} ({numero(p.mensajes)})
              </option>
            ))}
          </select>
        </label>
      )}
      <p class="tenue" id="ayuda-buscar" role="status" data-prueba="hallados">
        {avance !== null && avance < 100
          ? t.chat.buscando.replace('{detalle}', String(avance))
          : posiciones
            ? posiciones.length
              ? plural(t.chat.resultados, posiciones.length)
              : t.galeria.sinResultados
            : t.chat.ayudaBuscar}
      </p>
      {posiciones && (
        <ul class="hallazgos" data-prueba="resultados">
          {vistos.map((s) => (
            <Hallazgo key={s.posicion} s={s} palabras={palabras} actual={actual} alIr={alIr} />
          ))}
          {vistos.length < posiciones.length && (
            <li>
              <button type="button" class="boton" onClick={() => void masVistos(posiciones, vistos, vigente.current).catch((e) => alFallar(codigoDe(e)))}>
                {t.chat.masResultados}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function Marcadores({
  clave,
  marcadores,
  seRecuerdan,
  actual,
  alIr,
  alMarcar,
  alFallar,
}: {
  clave: string;
  marcadores: ReadonlySet<number>;
  seRecuerdan: boolean;
  actual: number | null;
  alIr: (posicion: number) => void;
  alMarcar: (id: number, si: boolean) => void;
  alFallar: (codigo: CodigoError) => void;
}) {
  const [leidos, setLeidos] = useState<Situado[] | null>(null);
  useEffect(() => {
    let vigente = true;
    pedir('porId', { clave, ids: [...marcadores] }).then(
      (s) => vigente && setLeidos(s),
      (e) => vigente && alFallar(codigoDe(e)),
    );
    return () => void (vigente = false);
  }, [marcadores]);
  const visibles = leidos?.filter((s) => marcadores.has(s.mensaje.id)) ?? [];
  const perdidos = leidos ? [...marcadores].filter((id) => !leidos.some((s) => s.mensaje.id === id)).length : 0;
  return (
    <div class="lateral-contenido" data-prueba="marcadores">
      <p class="tenue">
        {marcadores.size ? '' : `${t.chat.sinMarcadores} `}
        {seRecuerdan ? t.chat.marcadoresGuardados : t.chat.marcadoresTemporales}
      </p>
      {perdidos > 0 && leidos!.length + perdidos === marcadores.size && <p class="tenue">{plural(t.chat.marcadoresPerdidos, perdidos)}</p>}
      <ul class="hallazgos">
        {visibles.map((s) => (
          <Hallazgo key={s.posicion} s={s} palabras={[]} actual={actual} alIr={alIr}>
            <button type="button" class="redondo estrella" aria-pressed="true" aria-label={t.chat.desmarcar} onClick={() => alMarcar(s.mensaje.id, false)}>
              <Icono nombre="estrella" />
            </button>
          </Hallazgo>
        ))}
      </ul>
    </div>
  );
}
