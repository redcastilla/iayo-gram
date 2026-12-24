import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

/** Filas que se preparan por encima y por debajo de lo visible: también permiten avanzar con el tabulador. */
const MARGEN = 2;

/**
 * Rejilla que solo crea los elementos visibles, para que 100.000 archivos cuesten lo mismo que 50. Las medidas
 * van en `rem`: así respeta el tamaño de letra elegido en el navegador.
 */
export function Ventana({
  total,
  anchoMinimo,
  alto,
  separacion = 0.85,
  etiqueta,
  prueba,
  clave,
  children,
}: {
  total: number;
  /** Sin él, una sola columna. */
  anchoMinimo?: number;
  alto: number;
  separacion?: number;
  etiqueta: string;
  prueba: string;
  clave: (indice: number) => string | number;
  children: (indice: number) => ComponentChildren;
}) {
  const lista = useRef<HTMLUListElement>(null);
  const [medida, setMedida] = useState({ ancho: 0, rem: 16, desde: 0, hasta: 0 });

  useLayoutEffect(() => {
    const ul = lista.current!;
    let pendiente = 0;
    const medir = () => {
      pendiente = 0;
      const { top, width } = ul.getBoundingClientRect();
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const fila = (alto + separacion) * rem;
      const desde = Math.max(0, Math.floor(-top / fila) - MARGEN);
      const hasta = Math.max(0, Math.ceil((innerHeight - top) / fila) + MARGEN);
      setMedida((m) =>
        m.ancho === width && m.rem === rem && m.desde === desde && m.hasta === hasta ? m : { ancho: width, rem, desde, hasta },
      );
    };
    const pedir = () => {
      pendiente ||= requestAnimationFrame(medir);
    };
    medir();
    const observador = new ResizeObserver(pedir);
    observador.observe(ul);
    // Lo que cambie encima de la lista también la desplaza.
    observador.observe(document.body);
    addEventListener('scroll', pedir, { passive: true });
    addEventListener('resize', pedir);
    return () => {
      cancelAnimationFrame(pendiente);
      observador.disconnect();
      removeEventListener('scroll', pedir);
      removeEventListener('resize', pedir);
    };
  }, [alto, separacion]);

  const { ancho, rem, desde, hasta } = medida;
  const hueco = separacion * rem;
  const columnas = anchoMinimo ? Math.max(1, Math.floor((ancho + hueco) / (anchoMinimo * rem + hueco))) : 1;
  const anchoCelda = (ancho - hueco * (columnas - 1)) / columnas;
  const fila = alto * rem + hueco;
  const filas = Math.ceil(total / columnas);
  const primero = Math.min(desde, filas) * columnas;
  const ultimo = ancho ? Math.min(total, hasta * columnas) : 0;
  const indices = Array.from({ length: Math.max(0, ultimo - primero) }, (_, i) => primero + i);
  return (
    <ul
      ref={lista}
      class="ventana"
      aria-label={etiqueta}
      data-prueba={prueba}
      style={{ height: `${Math.max(0, filas * fila - hueco)}px` }}
    >
      {indices.map((i) => (
        <li
          key={clave(i)}
          aria-setsize={total}
          aria-posinset={i + 1}
          style={{
            top: `${Math.floor(i / columnas) * fila}px`,
            left: `${(i % columnas) * (anchoCelda + hueco)}px`,
            width: `${anchoCelda}px`,
            height: `${alto * rem}px`,
          }}
        >
          {children(i)}
        </li>
      ))}
    </ul>
  );
}
