const TRAZOS = {
  carpeta: 'M3 7.5A1.5 1.5 0 0 1 4.5 6h4.2l2 2.2h8.8A1.5 1.5 0 0 1 21 9.7v8.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z',
  archivo: 'M6 3.5h8l4.5 4.5v12.5H6ZM14 3.5V8h4.5',
  escudo: 'M12 3l7.5 2.8v5.4c0 4.6-3.1 8-7.5 9.8-4.4-1.8-7.5-5.2-7.5-9.8V5.8ZM8.7 12l2.3 2.3 4.3-4.6',
  subir: 'M12 15.5V4M7.5 8.5 12 4l4.5 4.5M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15',
  volver: 'M14.5 5.5 8 12l6.5 6.5',
  aviso: 'M12 4 2.8 19.5h18.4ZM12 10v4.5M12 17v.1',
  cerrar: 'M6 6l12 12M18 6 6 18',
} as const;

export function Icono({ nombre }: { nombre: keyof typeof TRAZOS }) {
  return (
    <svg class="icono" viewBox="0 0 24 24" aria-hidden="true">
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}
