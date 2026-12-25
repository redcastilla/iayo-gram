import { useEffect, useMemo, useState } from 'preact/hooks';
import { numero, plural, t } from '../../i18n/indice.ts';
import { FORMATOS, type Alcance, type PedidoExportacion } from '../../exportar/tipos.ts';
import { codigoDe, type CodigoError } from '../../modelo/errores.ts';
import type { FichaChat, ResumenChat } from '../../modelo/tipos.ts';
import { pedir } from '../../worker/cliente.ts';
import type { SesionLector } from '../lector.ts';
import { nombreDeChat } from '../selector.ts';
import { Icono } from '../iconos.tsx';
import { Dialogo } from './dialogo.tsx';

export type Eleccion = Pick<PedidoExportacion, 'formatos' | 'fotos'>;
const INICIAL: Eleccion = { formatos: ['html'], fotos: true };
const textos = t.documento;

/** Formatos y fotos, lo común a exportar un chat o una importación entera. */
function Opciones({ eleccion: { formatos, fotos }, alCambiar }: { eleccion: Eleccion; alCambiar: (e: Eleccion) => void }) {
  const conFotos = formatos.includes('html') || formatos.includes('pdf');
  return (
    <>
      <fieldset>
        <legend>{textos.formato}</legend>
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
                <strong id={`nombre-${f}`}>{textos.formatos[f]}</strong>
                <span class="tenue" id={`formato-${f}`}>
                  {textos.ayudaFormatos[f]}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label class="opcion">
        <input type="checkbox" data-prueba="con-fotos" disabled={!conFotos} checked={fotos && conFotos} onChange={(e) => alCambiar({ formatos, fotos: e.currentTarget.checked })} />
        <span>{textos.fotos}</span>
      </label>
      {conFotos && <p class="tenue pequeno">{textos.partes}</p>}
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
        {textos.exportar}
      </button>
    </div>
  );
}

const DIA = 86_400;
const enIso = (dia: number): string => new Date(dia * DIA * 1000).toISOString().slice(0, 10);
/** Mientras se escribe, el campo puede estar vacío o tener un año a medias. */
const aDia = (iso: string): number | null => (/^[1-9]\d{3}-\d\d-\d\d$/.test(iso) ? Date.parse(`${iso}T00:00Z`) / 1000 / DIA : null);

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
  const { clave, mensajes, primera, ultima } = ficha;
  const extremos = primera === null || ultima === null ? null : ([Math.floor(primera / DIA), Math.floor(ultima / DIA)] as const);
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
    resultados: !conBusqueda && textos.sinBusqueda,
    marcadores: !marcadores.size && textos.sinMarcadores,
    fechas: !extremos && textos.sinFechas,
  };

  return (
    <Dialogo etiqueta={textos.boton} clase="dialogo panel exportar" prueba="exportar-chat" alCerrar={alCerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (elegido && cantidad && eleccion.formatos.length) alExportar(eleccion, elegido, cantidad);
        }}
      >
        <h2>{textos.titulo.replace('{detalle}', () => nombreDeChat(chat))}</h2>
        <fieldset>
          <legend>{textos.que}</legend>
          {(Object.keys(alcances) as Alcance['tipo'][]).map((x) => (
            <div key={x}>
              <label class="opcion">
                <input type="radio" name="alcance" value={x} disabled={!!ayuda[x]} checked={tipo === x} aria-labelledby={`nombre-${x}`} aria-describedby={`alcance-${x}`} onChange={() => setTipo(x)} />
                <span>
                  <span id={`nombre-${x}`}>{textos.alcances[x]}</span>
                  <span class="tenue" id={`alcance-${x}`} data-prueba={`cantidad-${x}`}>
                    {ayuda[x] || (x === 'fechas' && alReves ? textos.alReves : cantidades[x] == null ? textos.contando : plural(t.mensajes, cantidades[x]))}
                  </span>
                </span>
              </label>
              {x === 'fechas' && tipo === 'fechas' && extremos && (
                <div class="intervalo">
                  {(['desde', 'hasta'] as const).map((cual) => (
                    <label key={cual} class="campo">
                      <span>{textos[cual]}</span>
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
          {cantidad === null ? '' : `${textos.alcances[tipo]}: ${numero(cantidad)}`}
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
    <Dialogo etiqueta={textos.conversaciones} clase="dialogo panel exportar" prueba="exportar-importacion" alCerrar={alCerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (eleccion.formatos.length) alExportar(eleccion);
        }}
      >
        <h2>{textos.titulo.replace('{detalle}', () => nombre)}</h2>
        <p class="tenue">{textos.todosLosChats}</p>
        <Opciones eleccion={eleccion} alCambiar={setEleccion} />
        <Botones listo={eleccion.formatos.length > 0} alCerrar={alCerrar} />
      </form>
    </Dialogo>
  );
}
