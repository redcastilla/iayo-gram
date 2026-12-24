import { useRef, useState } from 'preact/hooks';
import { archivosDeSelector, archivosSoltados } from '../../fuentes/entrada.ts';
import type { ArchivoSuelto } from '../../fuentes/coleccion.ts';
import { t } from '../../i18n/indice.ts';
import type { Progreso } from '../../worker/servicio.ts';
import { Icono } from '../iconos.tsx';

/** Atributo sin tipo en Preact: hace que el selector elija una carpeta. */
const CARPETA = { webkitdirectory: true };

export function ZonaCarga({ alElegir }: { alElegir: (archivos: Promise<ArchivoSuelto[]>) => void }) {
  const carpeta = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);

  const alCambiar = (e: Event) => {
    const campo = e.currentTarget as HTMLInputElement;
    const elegidos = campo.files ? archivosDeSelector(campo.files) : [];
    campo.value = '';
    if (elegidos.length) alElegir(Promise.resolve(elegidos));
  };

  return (
    <section aria-labelledby="titulo-inicio">
      <div class="intro">
        <h1 id="titulo-inicio">{t.inicio.titulo}</h1>
        <p>{t.inicio.texto}</p>
      </div>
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
          if (e.dataTransfer) alElegir(archivosSoltados(e.dataTransfer));
        }}
      >
        <span class="zona-icono">
          <Icono nombre="subir" />
        </span>
        <h2>{encima ? t.inicio.suelta : t.inicio.arrastra}</h2>
        <div class="acciones">
          <button type="button" class="boton principal" onClick={() => carpeta.current?.click()}>
            <Icono nombre="carpeta" />
            {t.inicio.carpeta}
          </button>
          <button type="button" class="boton" onClick={() => archivo.current?.click()}>
            <Icono nombre="archivo" />
            {t.inicio.archivo}
          </button>
        </div>
        <p class="tenue">{t.inicio.ayuda}</p>
        <p class="no-recuerda" data-prueba="no-recuerda">
          <Icono nombre="informacion" />
          {t.noRecuerda}
        </p>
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
      <TodoEnLocal />
    </section>
  );
}

export function TodoEnLocal() {
  return (
    <div class="panel local">
      <Icono nombre="escudo" />
      <div>
        <h2>{t.local.titulo}</h2>
        <p>{t.local.texto}</p>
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
