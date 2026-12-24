import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** Ventana modal nativa: el navegador retiene el foco dentro y lo devuelve al cerrar. */
export function Dialogo({
  etiqueta,
  clase,
  prueba,
  alCerrar,
  alPulsarTecla,
  children,
}: {
  etiqueta: string;
  clase: string;
  prueba: string;
  alCerrar: () => void;
  alPulsarTecla?: (e: KeyboardEvent) => void;
  children: ComponentChildren;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialogo.current!;
    const antes = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (antes instanceof HTMLElement && antes.isConnected) antes.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialogo}
      class={clase}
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
