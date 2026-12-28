import { useEffect, useRef, useState } from 'preact/hooks';
import { diaLocal, numero, rangoDeDias, t } from '../../i18n/indice.ts';
import type { EstadoRecuerdo } from '../estado-importaciones.ts';
import { buscar } from '../galeria.ts';
import { Icono, conAyuda, type NombreIcono } from '../iconos.tsx';
import { LARGO_NOMBRE, mover, ordenadas, recordable, recortarNombre, type Importacion } from '../importaciones.ts';

/** Con menos, se ven todas de un vistazo. */
const MINIMO_PARA_BUSCAR = 6;

interface Acciones {
  alAbrir: (i: Importacion) => void;
  alCambiar: (cambiadas: Importacion[]) => void;
  /** Los adjuntos, en un ZIP. */
  alExportar: (i: Importacion) => void;
  /** Las conversaciones, en documentos. */
  alExportarChats: (i: Importacion) => void;
  /** Solo si el navegador da acceso duradero a lo elegido. */
  alReelegir: ((i: Importacion) => void) | null;
  alQuitar: (i: Importacion) => void;
}

/** Panel lateral con lo que se ha ido abriendo. */
export function PanelImportaciones({
  lista,
  recuerda,
  activa,
  ocupado,
  alRecordar,
  ...acciones
}: Acciones & {
  lista: Importacion[];
  recuerda: EstadoRecuerdo;
  activa: string | null;
  ocupado: boolean;
  alRecordar: (activar: boolean) => void;
}) {
  const [desplegado, setDesplegado] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [abierta, setAbierta] = useState<string | null>(null);
  const conBusqueda = lista.length >= MINIMO_PARA_BUSCAR;
  const visibles = conBusqueda ? buscar(ordenadas(lista), busqueda, (i) => i.nombre) : ordenadas(lista);
  const textos = t.importaciones;

  // En móvil, al cambiar de importación se recoge para dejar sitio a los archivos.
  useEffect(() => setDesplegado(false), [activa]);

  return (
    <aside class={desplegado ? 'importaciones desplegado' : 'importaciones'} aria-label={textos.titulo} data-prueba="importaciones">
      <h2>
        <button type="button" aria-expanded={desplegado} onClick={() => setDesplegado(!desplegado)}>
          <Icono nombre="lista" />
          {textos.titulo}
          <span class="cantidad">{numero(lista.length)}</span>
        </button>
        <span class="solo-escritorio">{textos.titulo}</span>
      </h2>
      <div class="importaciones-contenido">
        {conBusqueda && (
          <label class="busqueda">
            <Icono nombre="buscar" />
            <input
              type="search"
              aria-label={textos.buscar}
              placeholder={textos.buscar}
              data-prueba="buscar-importacion"
              value={busqueda}
              onInput={(e) => setBusqueda(e.currentTarget.value)}
            />
          </label>
        )}
        {visibles.length ? (
          <ul>
            {visibles.map((i) => (
              <Fila
                key={i.id}
                importacion={i}
                lista={lista}
                activa={i.id === activa}
                sinRecordar={recuerda === true && !recordable(i)}
                ocupado={ocupado}
                desplegada={abierta === i.id}
                alDesplegar={(si) => setAbierta(si ? i.id : null)}
                {...acciones}
              />
            ))}
          </ul>
        ) : (
          <p class="tenue">{lista.length ? textos.sinResultados : textos.vacia}</p>
        )}
        {lista.some((i) => !i.archivos) && (
          <p class="tenue pequeno" data-prueba="permiso">
            {textos.pediran}
          </p>
        )}
        <Casilla recuerda={recuerda} alRecordar={alRecordar} />
      </div>
    </aside>
  );
}

function Casilla({ recuerda, alRecordar }: { recuerda: EstadoRecuerdo; alRecordar: (activar: boolean) => void }) {
  if (recuerda === 'no-disponible') {
    return (
      <p class="recordar tenue" data-prueba="sin-recuerdo">
        {t.importaciones.noDisponible}
      </p>
    );
  }
  return (
    <div class="recordar">
      <label>
        <input
          type="checkbox"
          data-prueba="recordar"
          aria-describedby="que-se-guarda"
          disabled={recuerda === null}
          checked={recuerda === true}
          onChange={(e) => {
            const activar = e.currentTarget.checked;
            // La marca solo cambia cuando se ha guardado o borrado de verdad.
            e.currentTarget.checked = recuerda === true;
            alRecordar(activar);
          }}
        />
        {t.importaciones.recordar}
      </label>
      <p id="que-se-guarda" class="tenue">
        {t.importaciones.queSeGuarda}
      </p>
    </div>
  );
}

function Fila({
  importacion,
  lista,
  activa,
  sinRecordar,
  ocupado,
  desplegada,
  alDesplegar,
  alAbrir,
  alCambiar,
  alExportar,
  alExportarChats,
  alReelegir,
  alQuitar,
}: Acciones & {
  importacion: Importacion;
  lista: Importacion[];
  activa: boolean;
  sinRecordar: boolean;
  ocupado: boolean;
  desplegada: boolean;
  alDesplegar: (si: boolean) => void;
}) {
  const [renombrando, setRenombrando] = useState(false);
  const opciones = useRef<HTMLButtonElement>(null);
  const textos = t.importaciones;
  const { id, nombre, fijada, fecha, periodo } = importacion;

  const terminar = (nuevo: string | null) => {
    const limpio = recortarNombre(nuevo ?? '');
    if (limpio && limpio !== nombre) alCambiar([{ ...importacion, nombre: limpio }]);
    setRenombrando(false);
    requestAnimationFrame(() => opciones.current?.focus());
  };

  const accion = (icono: NombreIcono, texto: string, hacer: () => void, extra: { cierra?: boolean; mueve?: boolean; inactiva?: boolean; clase?: string } = {}) => (
    <li>
      <button
        type="button"
        class={extra.clase}
        disabled={ocupado || extra.inactiva}
        onClick={({ currentTarget: boton }) => {
          if (extra.cierra) {
            alDesplegar(false);
            opciones.current?.focus();
          }
          hacer();
          // Al reordenar, el navegador suelta el foco; al llegar a un extremo, el botón se desactiva.
          if (extra.mueve) requestAnimationFrame(() => (boton.disabled ? opciones.current : boton)?.focus());
        }}
      >
        <Icono nombre={icono} />
        {texto}
      </button>
    </li>
  );
  const quitar = () => {
    const panel = opciones.current?.closest('aside');
    alQuitar(importacion);
    requestAnimationFrame(() => panel?.querySelector<HTMLElement>('.importacion-abrir, .recordar input')?.focus());
  };
  const subir = mover(lista, id, -1);
  const bajar = mover(lista, id, 1);

  return (
    <li class={activa ? 'importacion activa' : 'importacion'}>
      {renombrando ? (
        <Renombrar nombre={nombre} alTerminar={terminar} />
      ) : (
        <div class="importacion-fila">
          <button
            type="button"
            class="importacion-abrir"
            aria-current={activa ? 'true' : undefined}
            disabled={ocupado}
            title={nombre}
            onClick={() => alAbrir(importacion)}
          >
            <span class="cortado">
              {fijada && <Icono nombre="fijar" />}
              {nombre}
            </span>
            <span class="tenue">{textos.importada.replace('{detalle}', diaLocal(fecha))}</span>
            {periodo && <span class="tenue">{textos.periodo.replace('{detalle}', rangoDeDias(...periodo))}</span>}
            {!importacion.archivos && <span class="tenue">{textos.porLeer}</span>}
            {sinRecordar && <span class="sin-recordar">{textos.sinRecordar}</span>}
          </button>
          <button
            ref={opciones}
            type="button"
            class="redondo"
            aria-expanded={desplegada}
            {...conAyuda(textos.opciones.replace('{detalle}', () => nombre))}
            onClick={() => alDesplegar(!desplegada)}
          >
            <Icono nombre="puntos" />
          </button>
        </div>
      )}
      {desplegada && !renombrando && (
        <ul class="importacion-acciones" data-prueba="opciones">
          {accion('lapiz', textos.renombrar, () => setRenombrando(true))}
          {accion('conversacion', t.documento.conversaciones, () => alExportarChats(importacion), { cierra: true })}
          {accion('descargar', textos.exportar, () => alExportar(importacion), { cierra: true })}
          {accion('fijar', fijada ? textos.soltar : textos.fijar, () => alCambiar([{ ...importacion, fijada: !fijada }]), { mueve: true })}
          {accion('arriba', textos.subir, () => alCambiar(subir), { mueve: true, inactiva: !subir.length })}
          {accion('abajo', textos.bajar, () => alCambiar(bajar), { mueve: true, inactiva: !bajar.length })}
          {alReelegir && accion('carpeta', textos.reelegir, () => alReelegir(importacion), { cierra: true })}
          {accion('cerrar', textos.quitar, quitar, { clase: 'peligro' })}
        </ul>
      )}
    </li>
  );
}

function Renombrar({ nombre, alTerminar }: { nombre: string; alTerminar: (nuevo: string | null) => void }) {
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => campo.current!.select(), []);
  return (
    <form
      class="renombrar"
      onSubmit={(e) => {
        e.preventDefault();
        alTerminar(campo.current!.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') alTerminar(null);
      }}
    >
      <input
        ref={campo}
        type="text"
        aria-label={t.importaciones.nombre}
        data-prueba="nombre-importacion"
        maxLength={LARGO_NOMBRE}
        defaultValue={nombre}
      />
      <div class="acciones">
        <button type="button" class="boton" onClick={() => alTerminar(null)}>
          {t.cancelar}
        </button>
        <button type="submit" class="boton principal">
          {t.importaciones.guardar}
        </button>
      </div>
    </form>
  );
}
