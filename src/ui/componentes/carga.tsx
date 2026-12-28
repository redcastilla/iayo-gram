import type { RefObject } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { archivosDeSelector, archivosSoltados } from '../../fuentes/entrada.ts';
import { puedeRecordar, type Elegido } from '../../fuentes/manejadores.ts';
import { t } from '../../i18n/indice.ts';
import type { Progreso } from '../../worker/servicio.ts';
import type { EstadoRecuerdo } from '../estado-importaciones.ts';
import { Icono } from '../iconos.tsx';
import type { Importacion } from '../importaciones.ts';

/** Atributo sin tipo en Preact: hace que el selector elija una carpeta. */
const CARPETA = { webkitdirectory: true };

export function ZonaCarga({
  titulo,
  recuerda,
  conImportaciones,
  pendiente,
  alContinuar,
  abierta,
  alRegresar,
  alAbrir,
  alElegir,
}: {
  titulo: RefObject<HTMLHeadingElement | null>;
  recuerda: EstadoRecuerdo;
  /** Quien ya ha importado algo no necesita la guía a la vista. */
  conImportaciones: boolean;
  /** La última importación, si hace falta una pulsación para volver a leerla. */
  pendiente: Importacion | undefined;
  alContinuar: (i: Importacion) => void;
  /** Nombre de lo que sigue abierto tras venir al inicio. */
  abierta: string | null;
  alRegresar: () => void;
  alAbrir: (obtener: () => Promise<Elegido>) => void;
  /** Usa el selector que da acceso duradero, necesario para recordar lo elegido. */
  alElegir: (tipo: 'carpeta' | 'archivo') => void;
}) {
  const carpeta = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);

  const alCambiar = (e: Event) => {
    const campo = e.currentTarget as HTMLInputElement;
    const elegidos = campo.files ? archivosDeSelector(campo.files) : [];
    campo.value = '';
    if (elegidos.length) alAbrir(() => Promise.resolve({ archivos: elegidos, manejador: null }));
  };
  const elegir = (tipo: 'carpeta' | 'archivo') => {
    if (recuerda === true) alElegir(tipo);
    else (tipo === 'carpeta' ? carpeta : archivo).current?.click();
  };

  return (
    <section class="inicio" aria-labelledby="titulo-inicio">
      <div class="intro">
        <h1 id="titulo-inicio" ref={titulo} tabIndex={-1}>{t.inicio.titulo}</h1>
        <p>{t.inicio.texto}</p>
      </div>
      {abierta !== null && (
        <div class="regresar">
          <button type="button" class="boton" data-prueba="regresar" title={abierta} onClick={alRegresar}>
            <Icono nombre="volver" />
            <span class="cortado">{t.inicio.regresar.replace('{detalle}', () => abierta)}</span>
          </button>
        </div>
      )}
      {pendiente && (
        <div class="panel continuar" data-prueba="continuar">
          <button type="button" class="boton principal" aria-describedby="ayuda-continuar" title={pendiente.nombre} onClick={() => alContinuar(pendiente)}>
            <Icono nombre="carpeta" />
            <span class="cortado">{t.inicio.continuar.replace('{detalle}', () => pendiente.nombre)}</span>
          </button>
          <p id="ayuda-continuar" class="tenue">
            {pendiente.archivos ? t.inicio.yaLeida : t.inicio.ayudaContinuar}
          </p>
        </div>
      )}
      <div
        class={encima ? 'zona encima' : 'zona'}
        data-prueba="zona"
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEncima(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setEncima(false);
          if (!e.dataTransfer) return;
          // Hay que pedirlos ahora: al terminar este evento, el navegador los retira.
          const soltados = archivosSoltados(e.dataTransfer);
          alAbrir(() => soltados);
        }}
      >
        <span class="zona-icono">
          <Icono nombre="mensajes" />
        </span>
        <h2>{encima ? t.inicio.suelta : t.inicio.arrastra}</h2>
        <div class="acciones">
          <button type="button" class="boton principal" onClick={() => elegir('carpeta')}>
            {t.inicio.carpeta}
          </button>
          <button type="button" class="boton" onClick={() => elegir('archivo')}>
            {t.inicio.archivo}
          </button>
        </div>
        <p class="tenue">{t.inicio.ayuda}</p>
        <input ref={carpeta} data-prueba="carpeta" type="file" hidden {...CARPETA} onChange={alCambiar} />
        <input
          ref={archivo}
          data-prueba="archivo"
          type="file"
          hidden
          multiple
          accept=".zip,.json,.html"
          onChange={alCambiar}
        />
      </div>
      <h2 class="solo-lectores">{t.funciones.titulo}</h2>
      <ul class="funciones" data-prueba="funciones">
        {t.funciones.lista.map(({ icono, nombre, texto }) => (
          <li key={nombre}>
            <Icono nombre={icono} />
            <h3>{nombre}</h3>
            <p>{texto}</p>
          </li>
        ))}
      </ul>
      <details class="guia" open={!conImportaciones} data-prueba="guia">
        <summary>
          <h2>{t.guia.titulo}</h2>
          <Icono nombre="siguiente" />
        </summary>
        <ol>
          {t.guia.pasos.map(({ nombre, frases }) => (
            <li key={nombre}>
              <h3>{nombre}</h3>
              {frases.map((frase) => (
                <p key={frase}>{frase}</p>
              ))}
            </li>
          ))}
        </ol>
      </details>
      <p class="no-recuerda" data-prueba="recuerdo">
        <Icono nombre="informacion" />
        {t.recuerdo[recuerda === 'no-disponible' ? 'noDisponible' : recuerda ? 'activado' : 'desactivado']}
      </p>
      <TodoEnLocal />
    </section>
  );
}

export function TodoEnLocal() {
  return (
    <div class="local">
      <Icono nombre="escudo" />
      <div>
        <h2>{t.local.titulo}</h2>
        <p>
          {t.local.texto}
          {puedeRecordar() && ` ${t.local.recuerdo}`}
        </p>
      </div>
    </div>
  );
}

export function BarraProgreso({ progreso, alCancelar }: { progreso: Progreso; alCancelar: () => void }) {
  const { fase, hechos, total } = progreso;
  const medible = total > 0;
  const porcentaje = medible ? Math.floor((hechos / total) * 100) : 0;
  return (
    <section class="panel progreso" data-prueba="progreso">
      <div class="progreso-texto">
        <span id="fase" role="status">
          {t.fases[fase]}
        </span>
        {medible && <span>{porcentaje} %</span>}
      </div>
      <progress aria-labelledby="fase" {...(medible ? { max: total, value: hechos } : {})} />
      <button type="button" class="boton" onClick={alCancelar}>
        {t.cancelar}
      </button>
    </section>
  );
}
