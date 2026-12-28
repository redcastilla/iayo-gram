import { useEffect, useMemo, useState } from 'preact/hooks';
import { numero, plural, t } from '../../i18n/indice.ts';
import { FORMATOS, type Alcance, type PedidoExportacion } from '../../exportar/tipos.ts';
import { codigoDe, type CodigoError } from '../../modelo/errores.ts';
import type { FichaChat, ResumenChat } from '../../modelo/tipos.ts';
import { pedir } from '../../worker/cliente.ts';
import { aDia, enIso, extremosDe } from '../fechas.ts';
import type { SesionLector } from '../lector.ts';
import { nombreDeChat } from '../selector.ts';
import { Icono } from '../iconos.tsx';
import { Dialogo } from './dialogo.tsx';

export type Eleccion = Pick<PedidoExportacion, 'formatos' | 'fotos'>;
const INICIAL: Eleccion = { formatos: ['html'], fotos: true };

/** Formatos y fotos, lo común a exportar un chat o una importación entera. */
function Opciones({ eleccion: { formatos, fotos }, alCambiar }: { eleccion: Eleccion; alCambiar: (e: Eleccion) => void }) {
  const conFotos = formatos.includes('html') || formatos.includes('pdf');
  return (
    <>
      <fieldset>
        <legend>{t.documento.formato}</legend>
        <div class="opciones-formato">
          {FORMATOS.map((f) => (
            <label key={f} class="opcion">
              <input
                type="checkbox"
                aria-labelledby={`nombre-${f}`}
                aria-describedby={`formato-${f}`}
                checked={formatos.includes(f)}
                onChange={(e) => {
                  const si = e.currentTarget.checked;
                  alCambiar({ fotos, formatos: FORMATOS.filter((x) => (x === f ? si : formatos.includes(x))) });
                }}
              />
              <span>
                <strong id={`nombre-${f}`}>{t.documento.formatos[f]}</strong>
                <span class="tenue" id={`formato-${f}`}>
                  {t.documento.ayudaFormatos[f]}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label class="opcion">
        <input type="checkbox" data-prueba="con-fotos" disabled={!conFotos} checked={fotos && conFotos} onChange={(e) => alCambiar({ formatos, fotos: e.currentTarget.checked })} />
        <span>{t.documento.fotos}</span>
      </label>
      {conFotos && <p class="tenue pequeno">{t.documento.partes}</p>}
    </>
  );
}

function Botones({ listo, alCerrar }: { listo: boolean; alCerrar: () => void }) {
  return (
    <div class="acciones">
      <button type="button" class="boton" onClick={alCerrar}>
        {t.cancelar}
      </button>
      <button type="submit" class="boton principal" disabled={!listo}>
        <Icono nombre="descargar" />
        {t.documento.exportar}
      </button>
    </div>
  );
}

/** Elige qué parte de un chat se exporta y en qué formatos. */
export function ExportarChat({
  chat,
  ficha,
  lector: { busqueda, persona },
  marcadores,
  alExportar,
  alFallar,
  alCerrar,
}: {
  chat: ResumenChat;
  ficha: FichaChat;
  lector: SesionLector;
  marcadores: ReadonlySet<number>;
  alExportar: (eleccion: Eleccion, alcance: Alcance, cantidad: number) => void;
  alFallar: (codigo: CodigoError) => void;
  alCerrar: () => void;
}) {
  const { clave, mensajes } = ficha;
  const extremos = extremosDe(ficha);
  const [tipo, setTipo] = useState<Alcance['tipo']>('todo');
  const [fechas, setFechas] = useState(extremos ? { desde: enIso(extremos[0]), hasta: enIso(extremos[1]) } : { desde: '', hasta: '' });
  const [eleccion, setEleccion] = useState(INICIAL);
  const [cantidades, setCantidades] = useState<Partial<Record<Alcance['tipo'], number | null>>>({ todo: mensajes });

  const conBusqueda = busqueda.trim() !== '' || persona !== null;
  const [desde, hasta] = [aDia(fechas.desde), aDia(fechas.hasta)];
  const alReves = desde !== null && hasta !== null && desde > hasta;
  const alcances = useMemo<Record<Alcance['tipo'], Alcance | null>>(
    () => ({
      todo: { tipo: 'todo' },
      resultados: conBusqueda ? { tipo: 'resultados', busqueda, persona } : null,
      marcadores: marcadores.size ? { tipo: 'marcadores', ids: [...marcadores] } : null,
      fechas: desde !== null && hasta !== null && !alReves ? { tipo: 'fechas', desde, hasta } : null,
    }),
    [desde, hasta],
  );

  const contar = (cual: Alcance['tipo']) => {
    const alcance = alcances[cual];
    const control = new AbortController();
    setCantidades((c) => ({ ...c, [cual]: alcance ? null : 0 }));
    if (alcance) {
      pedir('contar', { clave, alcance }, { senal: control.signal }).then(
        (n) => !control.signal.aborted && setCantidades((c) => ({ ...c, [cual]: n })),
        (e) => !control.signal.aborted && alFallar(codigoDe(e)),
      );
    }
    return () => control.abort();
  };
  useEffect(() => contar('resultados'), []);
  useEffect(() => contar('marcadores'), []);
  useEffect(() => contar('fechas'), [desde, hasta]);

  const elegido = alcances[tipo];
  const cantidad = cantidades[tipo] ?? null;
  const ayuda: Partial<Record<Alcance['tipo'], string | false>> = {
    resultados: !conBusqueda && t.documento.sinBusqueda,
    marcadores: !marcadores.size && t.documento.sinMarcadores,
    fechas: !extremos && t.documento.sinFechas,
  };

  return (
    <Dialogo etiqueta={t.documento.boton} clase="dialogo panel exportar" prueba="exportar-chat" alCerrar={alCerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (elegido && cantidad && eleccion.formatos.length) alExportar(eleccion, elegido, cantidad);
        }}
      >
        <h2>{t.documento.titulo.replace('{detalle}', () => nombreDeChat(chat))}</h2>
        <fieldset>
          <legend>{t.documento.que}</legend>
          {(Object.keys(alcances) as Alcance['tipo'][]).map((x) => (
            <div key={x}>
              <label class="opcion">
                <input type="radio" name="alcance" value={x} disabled={!!ayuda[x]} checked={tipo === x} aria-labelledby={`nombre-${x}`} aria-describedby={`alcance-${x}`} onChange={() => setTipo(x)} />
                <span>
                  <span id={`nombre-${x}`}>{t.documento.alcances[x]}</span>
                  <span class="tenue" id={`alcance-${x}`} data-prueba={`cantidad-${x}`}>
                    {ayuda[x] || (x === 'fechas' && alReves ? t.documento.alReves : cantidades[x] == null ? t.documento.contando : plural(t.mensajes, cantidades[x]))}
                  </span>
                </span>
              </label>
              {x === 'fechas' && tipo === 'fechas' && extremos && (
                <div class="intervalo">
                  {(['desde', 'hasta'] as const).map((cual) => (
                    <label key={cual} class="campo">
                      <span>{t.documento[cual]}</span>
                      <input
                        type="date"
                        required
                        min={enIso(extremos[0])}
                        max={enIso(extremos[1])}
                        value={fechas[cual]}
                        aria-invalid={alReves}
                        onInput={({ currentTarget: { value } }) => setFechas((f) => ({ ...f, [cual]: value }))}
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </fieldset>
        <Opciones eleccion={eleccion} alCambiar={setEleccion} />
        <p class="solo-lectores" role="status">
          {cantidad === null ? '' : `${t.documento.alcances[tipo]}: ${numero(cantidad)}`}
        </p>
        <Botones listo={!!elegido && !!cantidad && eleccion.formatos.length > 0} alCerrar={alCerrar} />
      </form>
    </Dialogo>
  );
}

/** Lo mismo para todos los chats de una importación. */
export function ExportarImportacion({ nombre, alExportar, alCerrar }: { nombre: string; alExportar: (eleccion: Eleccion) => void; alCerrar: () => void }) {
  const [eleccion, setEleccion] = useState(INICIAL);
  return (
    <Dialogo etiqueta={t.documento.conversaciones} clase="dialogo panel exportar" prueba="exportar-importacion" alCerrar={alCerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (eleccion.formatos.length) alExportar(eleccion);
        }}
      >
        <h2>{t.documento.titulo.replace('{detalle}', () => nombre)}</h2>
        <p class="tenue">{t.documento.todosLosChats}</p>
        <Opciones eleccion={eleccion} alCambiar={setEleccion} />
        <Botones listo={eleccion.formatos.length > 0} alCerrar={alCerrar} />
      </form>
    </Dialogo>
  );
}
