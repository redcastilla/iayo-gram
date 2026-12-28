import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { numero, t } from '../../i18n/indice.ts';
import type { VistaGaleria } from '../galeria.ts';
import { Icono, type NombreIcono } from '../iconos.tsx';

const MARGEN = 3;

/**
 * Barra de categorías en una sola fila. Si no caben, se desliza con las flechas, el dedo o el teclado. La activa
 * se queda pegada al borde al deslizar (`position: sticky`), así que siempre está a la vista. Si
 * taparía más de la mitad de otra, en una ventana muy estrecha y con nombres largos, se desliza como las demás.
 */
export function BarraCategorias({
  vistas,
  activa,
  iconos,
  cantidades,
  alElegir,
}: {
  vistas: VistaGaleria[];
  activa: VistaGaleria;
  iconos: Record<VistaGaleria, NombreIcono>;
  cantidades: ReadonlyMap<VistaGaleria, number>;
  alElegir: (vista: VistaGaleria) => void;
}) {
  const tira = useRef<HTMLDivElement>(null);
  const [mas, setMas] = useState({ antes: false, despues: false, desborda: false });

  const activo = () => tira.current!.querySelector<HTMLElement>('[aria-pressed="true"]')!;

  const medir = () => {
    // Un desplazamiento suave puede terminar después de cerrar el chat.
    if (!tira.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = tira.current;
    // Un píxel de margen: con zoom, las medidas no son enteras.
    const [antes, despues] = [scrollLeft > 1, scrollLeft + clientWidth < scrollWidth - 1];
    // Se compara con el sitio que habría sin flechas: si no, se quedarían puestas al ensanchar la ventana.
    const barra = tira.current.parentElement!;
    const { paddingLeft, paddingRight } = getComputedStyle(barra);
    const desborda = scrollWidth > barra.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) + 1;
    setMas((m) => (m.antes === antes && m.despues === despues && m.desborda === desborda ? m : { antes, despues, desborda }));

    const otras = [...tira.current.children].filter((b) => b !== activo()) as HTMLElement[];
    const suelta = activo().offsetWidth + MARGEN + Math.max(...otras.map((b) => b.offsetWidth)) / 2 > clientWidth;
    if (suelta === tira.current.classList.contains('suelta')) return;
    tira.current.classList.toggle('suelta', suelta);
    mostrar(activo(), false);
  };

  /**
   * Hasta dónde deslizar para que cada botón quede al principio o al final del hueco libre, el que no tapa la
   * categoría activa cuando está pegada a un borde.
   */
  const posiciones = () => {
    const caja = tira.current!;
    const botones = [...caja.children] as HTMLElement[];
    const elegido = botones.indexOf(activo());
    const suelta = caja.classList.contains('suelta');
    const tapado = suelta ? 0 : activo().offsetWidth + MARGEN;
    return botones.map((boton, n) => {
      // Pegada, la activa está fuera de su sitio, que empieza donde acaba la anterior.
      const previa = n === elegido && !suelta ? botones[n - 1] : undefined;
      const izquierda = previa ? previa.offsetLeft + previa.offsetWidth : boton.offsetLeft;
      return {
        boton,
        alPrincipio: izquierda - (elegido < n ? tapado : 0) - MARGEN,
        alFinal: izquierda + boton.offsetWidth + (elegido > n ? tapado : 0) + MARGEN - caja.clientWidth,
      };
    });
  };
  const irA = (left: number, suave = true) => {
    const quieto = !suave || matchMedia('(prefers-reduced-motion: reduce)').matches;
    tira.current!.scrollTo({ left, behavior: quieto ? 'instant' : 'smooth' });
  };

  /** Lo justo para que un botón se vea entero. */
  const mostrar = (boton: HTMLElement, suave = true) => {
    const { alPrincipio, alFinal } = posiciones().find((p) => p.boton === boton)!;
    irA(Math.min(alPrincipio, Math.max(alFinal, tira.current!.scrollLeft)), suave);
  };

  /** Avanza hasta la primera categoría que no se ve entera, sin saltarse ninguna. */
  const deslizar = (sentido: -1 | 1) => {
    const ahora = tira.current!.scrollLeft;
    const destino =
      sentido > 0
        ? posiciones().find((p) => p.alFinal > ahora + MARGEN + 1 && p.alPrincipio > ahora + 1)?.alPrincipio
        : posiciones().findLast((p) => p.alPrincipio < ahora - MARGEN - 1 && p.alFinal < ahora - 1)?.alFinal;
    irA(destino ?? (sentido > 0 ? tira.current!.scrollWidth : 0));
  };

  useEffect(() => {
    const observador = new ResizeObserver(medir);
    observador.observe(tira.current!);
    return () => observador.disconnect();
  }, []);
  // Las cantidades y las categorías presentes también cambian el ancho.
  useLayoutEffect(medir);
  useLayoutEffect(() => mostrar(activo(), false), [activa]);

  // Con el teclado basta el tabulador, que ya desliza la tira: las flechas son para el ratón y el dedo.
  const flecha = (sentido: -1 | 1, posible: boolean) => (
    <button
      type="button"
      class="redondo flecha"
      tabIndex={-1}
      aria-hidden="true"
      title={sentido < 0 ? t.galeria.masAntes : t.galeria.masDespues}
      disabled={!posible}
      onClick={() => deslizar(sentido)}
    >
      <Icono nombre={sentido < 0 ? 'volver' : 'siguiente'} />
    </button>
  );

  return (
    <div class="categorias" role="group" aria-label={t.galeria.categorias} data-prueba="categorias">
      {mas.desborda && flecha(-1, mas.antes)}
      <div class="categorias-tira" ref={tira} onScroll={medir}>
        {vistas.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={activa === v}
            onClick={() => alElegir(v)}
            onFocus={(e) => e.currentTarget.matches(':focus-visible') && mostrar(e.currentTarget)}
          >
            <Icono nombre={iconos[v]} />
            {t.galeria.vistas[v]}
            {v !== 'ficha' && v !== 'analisis' && <span class="cantidad"> {numero(cantidades.get(v) ?? 0)}</span>}
          </button>
        ))}
      </div>
      {mas.desborda && flecha(1, mas.despues)}
    </div>
  );
}
