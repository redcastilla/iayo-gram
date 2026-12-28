const TRAZOS = {
  carpeta: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h4.2l2 2.2h8.8A1.5 1.5 0 0 1 21 9.7v8.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z',
  archivo: 'M6 3.5h8l4.5 4.5v12.5H6ZM14 3.5V8h4.5',
  escudo: 'M12 3l7.5 2.8v5.4c0 4.6-3.1 8-7.5 9.8-4.4-1.8-7.5-5.2-7.5-9.8V5.8ZM8.7 12l2.3 2.3 4.3-4.6',
  subir: 'M12 15.5V4M7.5 8.5 12 4l4.5 4.5M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15',
  volver: 'M14.5 5.5 8 12l6.5 6.5',
  aviso: 'M12 4 2.8 19.5h18.4ZM12 10v4.5M12 17v.1',
  informacion: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v5M12 7.7v.1',
  cerrar: 'M6 6l12 12M18 6 6 18',
  siguiente: 'M9.5 5.5 16 12l-6.5 6.5',
  descargar: 'M12 4v11.5M7.5 11 12 15.5 16.5 11M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15',
  papelera: 'M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v5M14 11v5',
  restaurar: 'M4 9h10.5a5.5 5.5 0 0 1 0 11H8M8 5 4 9l4 4',
  marca: 'M5 12.5l4.5 4.5L19 7.5',
  foto: 'M4 5h16v14H4ZM4 16l4.5-4.5 3.5 3.5 3-3 5 5M15.5 9v.1',
  video: 'M3.5 6h12v12h-12ZM15.5 10.5l5-3v9l-5-3',
  voz: 'M12 3.5a2.7 2.7 0 0 0-2.7 2.7v5a2.7 2.7 0 0 0 5.4 0v-5A2.7 2.7 0 0 0 12 3.5ZM6 11a6 6 0 0 0 12 0M12 17v3.5',
  reproducir: 'M8 5.500v13l10.500-6.500Z',
  pausa: 'M8.500 5.500v13M15.500 5.500v13',
  volumen: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11',
  silencio: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM16 9.500l5 5M21 9.500l-5 5',
  lista: 'M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.500h.1M4 12h.1M4 17.500h.1',
  puntos: 'M5.500 12h.1M12 12h.1M18.500 12h.1',
  lapiz: 'M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19ZM13.500 7l3.500 3.500',
  fijar: 'M9 4h6l-.8 6 3.300 3.500H6.500L9.800 10ZM12 13.500V20.500',
  arriba: 'M12 19V5M6.500 10.500 12 5l5.500 5.500',
  abajo: 'M12 5v14M6.500 13.500 12 19l5.500-5.500',
  estrella: 'M12 3.8l2.5 5.200 5.700.8-4.100 4 1 5.700L12 16.800l-5.100 2.700 1-5.700-4.100-4 5.700-.8Z',
  conversacion: 'M4 5h16v11H10l-4.500 3.500V16H4ZM8 9h8M8 12.500h5',
  analisis: 'M4 20h16M6.500 16.500v-5M12 16.500v-11M17.500 16.500v-8',
  ocultar: 'M3 12c2.500-4 5.500-6 9-6s6.500 2 9 6c-2.500 4-5.500 6-9 6s-6.500-2-9-6ZM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5ZM4.500 19.500l15-15',
  buscar: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.3 15.3 20 20',
  capas: 'M12 3.5 3.5 8l8.5 4.5L20.5 8ZM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5',
  redondo: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM10 8.5v7l5.5-3.5Z',
  gif: 'M4 5h16v14H4ZM10 9v6l5-3Z',
  pegatina: 'M5.5 4h13A1.5 1.5 0 0 1 20 5.5V14l-6 6H5.5A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4ZM14 20v-4.5a1.5 1.5 0 0 1 1.5-1.5H20M9 9v.1M15 9v.1M8.5 12.5c1 1.5 4 2 5.5.5',
  enlace: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1',
  ficha: 'M4 5h16v14H4ZM9 9a1.800 1.800 0 1 0 0 3.600A1.800 1.800 0 0 0 9 9ZM6.500 16c.5-1.500 4.500-1.500 5 0M14.500 10H17.500M14.500 14H17.500',
  audio: 'M9 17.5V5.5l10-2v12M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
} as const;

export type NombreIcono = keyof typeof TRAZOS;

/** Para los botones que son solo icono: el mismo texto como etiqueta accesible y como ayuda al pasar el ratón. */
export const conAyuda = (texto: string) => ({ 'aria-label': texto, title: texto });

export function Icono({ nombre }: { nombre: NombreIcono }) {
  return (
    <svg class="icono" viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}
