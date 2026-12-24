import { useState } from 'preact/hooks';
import { plural, t, tamano } from '../../i18n/indice.ts';
import { codigoDe, type CodigoError } from '../../modelo/errores.ts';
import { pedir, type Cliente } from '../../worker/cliente.ts';
import type { EntradaZip } from '../../worker/comprimir.ts';
import type { Progreso } from '../../worker/servicio.ts';
import { EXTENSION_GRANDE, ZIP_GRANDE, descargarZip, guardarComo, puedeGuardarComo } from '../descargas.ts';
import { nombreDeZip } from '../nombres.ts';
import { BarraProgreso } from './carga.tsx';
import { Dialogo } from './dialogo.tsx';

export interface PeticionZip {
  entradas: EntradaZip[];
  bytes: number;
  /** Parte central del nombre: la categoría o «seleccion». */
  contenido: string;
  /** Worker propio de esta descarga, que se cierra al acabar. Sin él, se usa el de lo que se está viendo. */
  cliente?: Cliente;
}
export type Resultado = { texto: string } | { error: CodigoError };

interface EnMarcha {
  progreso: Progreso;
  control: AbortController;
}

/** Descargas de ZIP: pregunta antes si es muy grande, y enseña el progreso. */
export function useDescargaZip(ocupados: ReadonlySet<string>, alTerminar: (r: Resultado) => void) {
  const [pregunta, setPregunta] = useState<PeticionZip | null>(null);
  const [marcha, setMarcha] = useState<EnMarcha | null>(null);

  async function empezar({ entradas, contenido, cliente }: PeticionZip, enDisco: boolean) {
    const nombre = nombreDeZip(contenido, new Date(), ocupados, enDisco ? EXTENSION_GRANDE : '.zip');
    const control = new AbortController();
    try {
      // Primero el diálogo: el navegador solo lo permite justo después de pulsar un botón.
      const destino = enDisco ? await guardarComo(nombre) : nombre;
      setPregunta(null);
      if (destino === null) return;
      const alProgresar = (progreso: Progreso) => setMarcha({ progreso, control });
      alProgresar({ fase: 'comprimiendo', hechos: 0, total: 0 });
      const { fallidos } = await descargarZip(cliente?.pedir ?? pedir, entradas, destino, { senal: control.signal, alProgresar });
      const lista = fallidos.slice(0, 5).join(', ') + (fallidos.length > 5 ? '…' : '');
      alTerminar({ texto: fallidos.length ? plural(t.zip.fallidos, fallidos.length, lista) : t.zip.guardado });
    } catch (error) {
      setPregunta(null);
      const codigo = codigoDe(error);
      if (codigo === 'cancelado') alTerminar({ texto: enDisco ? t.zip.canceladoGrande : t.zip.cancelado });
      else alTerminar({ error: codigo });
    } finally {
      cliente?.cerrar();
      setMarcha(null);
    }
  }

  const pedirZip = (peticion: PeticionZip) => {
    if (marcha || !peticion.entradas.length) return peticion.cliente?.cerrar();
    if (peticion.bytes > ZIP_GRANDE) setPregunta(peticion);
    else void empezar(peticion, false);
  };

  const descartar = () => {
    pregunta?.cliente?.cerrar();
    setPregunta(null);
  };

  const enDisco = puedeGuardarComo();
  const dialogo = marcha ? (
    <Dialogo etiqueta={t.zip.titulo} clase="dialogo" prueba="descargando" alCerrar={() => marcha.control.abort()}>
      <BarraProgreso progreso={marcha.progreso} alCancelar={() => marcha.control.abort()} />
    </Dialogo>
  ) : pregunta ? (
    <Dialogo etiqueta={t.zip.titulo} clase="dialogo panel" prueba="zip-grande" alCerrar={descartar}>
      <h2>{t.zip.titulo}</h2>
      <p>{(enDisco ? t.zip.grande : t.zip.memoria).replace('{detalle}', () => tamano(pregunta.bytes))}</p>
      {enDisco && <p class="cuidado">{t.zip.cuidado}</p>}
      <div class="acciones">
        <button type="button" class="boton" onClick={descartar}>
          {t.cancelar}
        </button>
        <button type="button" class="boton principal" onClick={() => empezar(pregunta, enDisco)}>
          {enDisco ? t.zip.elegir : t.zip.igualmente}
        </button>
      </div>
    </Dialogo>
  ) : null;
  return { pedirZip, dialogo };
}
