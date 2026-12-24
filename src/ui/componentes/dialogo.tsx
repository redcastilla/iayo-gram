import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** Ventana modal nativa: el navegador retiene el foco dentro y lo devuelve al cerrar. */
export function Dialogo({
  etiqueta,
  clase,
  prueba,
  enfocarVentana = false,
  alCerrar,
  alPulsarTecla,
  children,
}: {
  etiqueta: string;
  clase: string;
  prueba: string;
  /** El foco empieza en la ventana y no en su primer botón, para que una tecla no lo pulse sin querer. */
  enfocarVentana?: boolean;
  alCerrar: () => void;
  alPulsarTecla?: (e: KeyboardEvent) => void;
  children: ComponentChildren;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialogo.current!;
    const antes = document.activeElement;
    d.showModal();
    if (enfocarVentana) d.focus();
    return () => {
      d.close();
      if (antes instanceof HTMLElement && antes.isConnected) antes.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialogo}
      class={clase}
      tabIndex={enfocarVentana ? -1 : undefined}
      aria-label={etiqueta}
      data-prueba={prueba}
      onCancel={(e) => {
        e.preventDefault();
        alCerrar();
      }}
      onKeyDown={alPulsarTecla}
    >
      {children}
    </dialog>
  );
}
