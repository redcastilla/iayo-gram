import { expect, it } from 'vitest';
import { coleccionDeArchivos } from '../../src/fuentes/coleccion.ts';
import { coleccionDeZip } from '../../src/fuentes/zip.ts';
import { crearZip } from '../../src/worker/comprimir.ts';

// Son unos 20 s en un equipo libre: el tiempo crece en proporción al número de archivos.
it('admite más archivos de los que caben en un ZIP clásico', async () => {
  const coleccion = coleccionDeArchivos([{ ruta: 'a', archivo: new File(['x'], 'a') }]);
  const entradas = Array.from({ length: 66_000 }, (_, i) => ({ ruta: 'a', destino: `${i}.txt`, fecha: null }));
  const { zip } = await crearZip(coleccion, entradas);
  expect((await coleccionDeZip(zip!)).cantidad).toBe(66_000);
}, 180_000);
