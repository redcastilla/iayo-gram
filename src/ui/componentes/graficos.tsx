import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Grupo, Unidad } from '../../analisis/tipos.ts';
import { numero, plural, t } from '../../i18n/indice.ts';
import { alMover, nivelDe, nombreCorto, nombreDePeriodo } from '../analisis.ts';

/**
 * Botones en cuadrícula con una sola parada del tabulador: dentro se mueve con las flechas. La cifra que se está
 * mirando se escribe debajo, sin volver a pintar los cientos de botones.
 */
function useCuadricula(total: number, columnas: number, inicial: number, texto: (i: number) => string) {
  const [parada, setParada] = useState(inicial);
  const caja = useRef<HTMLDivElement>(null);
  const lectura = useRef<HTMLParagraphElement>(null);
  const actual = Math.min(parada, total - 1);
  const mirar = (i: number | null) => {
    lectura.current!.textContent = i === null ? t.analisis.pasaPorEncima : texto(i);
  };
  // Con otros filtros, lo que se leía ya no vale.
  useEffect(() => {
    setParada(inicial);
    mirar(null);
  }, [total, inicial]);
  const boton = (i: number, vacio: boolean, dato: string, alPulsar: () => void) => ({
    type: 'button' as const,
    'data-i': i,
    'data-dato': dato,
    tabIndex: i === actual ? 0 : -1,
    'aria-label': texto(i),
    'aria-disabled': vacio,
    onFocus: () => {
      setParada(i);
      mirar(i);
    },
    onMouseEnter: () => mirar(i),
    onClick: () => !vacio && alPulsar(),
  });
  const grupo = {
    ref: caja,
    role: 'group' as const,
    onMouseLeave: () => mirar(null),
    onKeyDown: (e: KeyboardEvent) => {
      const destino = alMover(e.key, actual, total, columnas);
      if (destino === null) return;
      e.preventDefault();
      caja.current!.querySelector<HTMLElement>(`[data-i="${destino}"]`)?.focus();
    },
  };
  // Los botones ya llevan su texto: repetirlo aquí cansaría en un lector de pantalla.
  const pie = (
    <p ref={lectura} class="lectura tenue" aria-hidden="true">
      {t.analisis.pasaPorEncima}
    </p>
  );
  return { grupo, boton, pie };
}

const ROTULOS = 6;

/** Mensajes de cada periodo, con todos los periodos seguidos. */
export function Barras({ grupos, unidad, alPulsar }: { grupos: Grupo[]; unidad: Unidad; alPulsar: (g: Grupo) => void }) {
  const maximo = grupos.reduce((n, g) => Math.max(n, g.mensajes), 0);
  const texto = (i: number) => `${nombreDePeriodo(grupos[i]!, unidad)}: ${plural(t.mensajes, grupos[i]!.mensajes)}`;
  const { grupo, boton, pie } = useCuadricula(grupos.length, grupos.length, 0, texto);
  const cada = Math.max(1, Math.ceil(grupos.length / ROTULOS));
  return (
    <div class="grafico">
      <p class="grafico-maximo tenue pequeno">{numero(maximo)}</p>
      <div class="deslizable">
        <div class="barras" {...grupo} aria-label={t.analisis.secciones.evolucion} style={{ minWidth: `${grupos.length * 8}px` }} data-prueba="barras">
          {grupos.map((g, i) => (
            <button key={g.inicio} {...boton(i, !g.mensajes, `evolucion-${g.inicio}`, () => alPulsar(g))}>
              <span style={{ height: g.mensajes ? `max(3px, ${(g.mensajes / maximo) * 100}%)` : '0' }} />
              {i % cada === 0 && i + cada / 2 <= grupos.length && (
                // Lo escribe el estilo: como texto, no coincidiría con el nombre del botón que oye un lector de pantalla.
                <small class={i > grupos.length * 0.85 ? 'al-final' : undefined} data-rotulo={nombreCorto(g.inicio, unidad)} />
              )}
            </button>
          ))}
        </div>
      </div>
      {pie}
    </div>
  );
}

const HORAS = Array.from({ length: 24 }, (_, i) => i);

/** Día de la semana por hora. El color va del claro al oscuro y cada casilla lleva su cifra en texto. */
export function MapaDeCalor({ calor, alPulsar }: { calor: number[]; alPulsar: (diaSemana: number, hora: number) => void }) {
  const maximo = Math.max(...calor);
  const franja = (i: number) => franjaDe(Math.floor(i / 24), i % 24);
  const { grupo, boton, pie } = useCuadricula(168, 24, Math.max(0, calor.indexOf(maximo)), (i) => `${franja(i)}: ${plural(t.mensajes, calor[i]!)}`);
  return (
    <div class="grafico">
      <div class="deslizable">
        <div class="calor" {...grupo} aria-label={t.analisis.secciones.calor} data-prueba="calor">
          {t.analisis.diasCortos.map((d, diaSemana) => (
            <div key={d} class="calor-fila">
              <span aria-hidden="true">{d}</span>
              {HORAS.map((h) => {
                const i = diaSemana * 24 + h;
                return <button key={h} {...boton(i, !calor[i], `calor-${i}`, () => alPulsar(diaSemana, h))} data-nivel={nivelDe(calor[i]!, maximo)} />;
              })}
            </div>
          ))}
          <div class="calor-fila horas" aria-hidden="true">
            <span />
            {HORAS.map((h) => (
              <small key={h}>{h % 3 ? '' : h}</small>
            ))}
          </div>
        </div>
      </div>
      <p class="leyenda pequeno tenue" aria-hidden="true">
        {t.analisis.menos}
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <span key={n} data-nivel={n} />
        ))}
        {t.analisis.mas}
      </p>
      {pie}
    </div>
  );
}

/** «Lunes, de 10:00 a 10:59». */
export const franjaDe = (diaSemana: number, hora: number): string => {
  const nombre = t.analisis.diasSemana[diaSemana]!;
  return t.analisis.franja.replace('{detalle}', nombre.charAt(0).toUpperCase() + nombre.slice(1)).replaceAll('{desde}', String(hora));
};

/** Una fila de una clasificación: pulsarla abre sus mensajes. */
export function Dato({
  id,
  nombre,
  valor,
  parte,
  alPulsar,
  children,
}: {
  id: string;
  nombre: string;
  valor: string;
  /** De 0 a 1, para la barra. */
  parte: number;
  alPulsar: () => void;
  children?: ComponentChildren;
}) {
  return (
    <li class="dato">
      <button type="button" class="dato-abrir" data-dato={id} title={nombre} onClick={alPulsar}>
        <span class="cortado">{nombre}</span> <span class="dato-valor">{valor}</span>
        <span class="dato-barra" style={{ width: `${Math.max(parte * 100, 0.5)}%` }} />
      </button>
      {children}
    </li>
  );
}
