import { useEffect, useState } from 'preact/hooks';
import { diaDe, duracion, numero, plural, t, tamano } from '../../i18n/indice.ts';
import { descargar } from '../descargas.ts';
import type { Tarjeta } from '../galeria.ts';
import { Icono } from '../iconos.tsx';
import { nombreSeguro } from '../nombres.ts';
import { Dialogo } from './dialogo.tsx';
import { IconoDe, Pegatina, formatoDe, useArchivo, type Archivo } from './medios.tsx';
import { Videomensaje } from './videomensaje.tsx';

export function detalles(e: Tarjeta): string {
  return [
    tamano(e.tamano),
    e.duracion !== null && duracion(e.duracion),
    diaDe(e),
    e.mensajes > 1 && plural(t.galeria.enMensajes, e.mensajes),
    e.copias > 1 && plural(t.galeria.copias, e.copias),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function Visor({
  tarjetas,
  indice,
  seleccionada,
  alMover,
  alSeleccionar,
  alIrAlChat,
  alQuitar,
  alCerrar,
}: {
  tarjetas: Tarjeta[];
  indice: number;
  seleccionada: boolean;
  alMover: (indice: number) => void;
  alSeleccionar: (marcar: boolean) => void;
  alIrAlChat: () => void;
  alQuitar: () => void;
  alCerrar: () => void;
}) {
  const tarjeta = tarjetas[indice]!;
  const archivo = useArchivo(tarjeta.ruta);
  const ir = (i: number) => i >= 0 && i < tarjetas.length && alMover(i);
  return (
    <Dialogo
      etiqueta={t.visor.titulo}
      clase="visor"
      prueba="visor"
      enfocarVentana
      alCerrar={alCerrar}
      alPulsarTecla={(e) => {
        // En un vídeo, un audio o una barra deslizante, las flechas son suyas.
        const propias = e.target instanceof HTMLMediaElement || (e.target instanceof HTMLInputElement && e.target.type === 'range');
        if (propias || e.ctrlKey || e.altKey || e.metaKey) return;
        const destino = { ArrowLeft: indice - 1, ArrowRight: indice + 1, Home: 0, End: tarjetas.length - 1 }[e.key];
        if (destino === undefined) return;
        e.preventDefault();
        ir(destino);
      }}
    >
      <header>
        <div>
          <h2 data-prueba="visor-nombre">{tarjeta.nombre}</h2>
          <p class="tenue">{detalles(tarjeta)}</p>
        </div>
        <button type="button" class="redondo al-chat" aria-label={t.chat.verEnChat} title={t.chat.verEnChat} onClick={alIrAlChat}>
          <Icono nombre="conversacion" />
        </button>
        <button type="button" class="redondo" aria-label={t.visor.cerrar} onClick={alCerrar}>
          <Icono nombre="cerrar" />
        </button>
      </header>
      <div class="visor-escena">
        <button
          type="button"
          class="redondo"
          aria-label={t.visor.anterior}
          disabled={indice === 0}
          onClick={() => ir(indice - 1)}
        >
          <Icono nombre="volver" />
        </button>
        <div class="visor-contenido">
          <Contenido key={tarjeta.ruta} tarjeta={tarjeta} archivo={archivo} />
        </div>
        <button
          type="button"
          class="redondo"
          aria-label={t.visor.siguiente}
          disabled={indice === tarjetas.length - 1}
          onClick={() => ir(indice + 1)}
        >
          <Icono nombre="siguiente" />
        </button>
      </div>
      <footer>
        <span class="tenue" role="status">
          {t.visor.posicion.replace('{a}', numero(indice + 1)).replace('{b}', numero(tarjetas.length))}
        </span>
        <div class="acciones">
          <label class="marcar">
            <input type="checkbox" checked={seleccionada} onChange={(e) => alSeleccionar(e.currentTarget.checked)} />
            {t.visor.seleccionar}
          </label>
          <button type="button" class="boton peligro" onClick={alQuitar}>
            <Icono nombre="papelera" />
            {t.visor.papelera}
          </button>
          <button
            type="button"
            class="boton principal"
            disabled={archivo === null || archivo === 'error'}
            onClick={() => archivo && archivo !== 'error' && descargar(archivo.blob, nombreSeguro(tarjeta.nombre))}
          >
            <Icono nombre="descargar" />
            {t.visor.descargar}
          </button>
        </div>
      </footer>
    </Dialogo>
  );
}

function Contenido({ tarjeta, archivo }: { tarjeta: Tarjeta; archivo: Archivo | 'error' | null }) {
  const [fallo, setFallo] = useState(false);
  useEffect(() => setFallo(false), [archivo]);
  const formato = formatoDe(tarjeta);
  if (archivo === null) return <p role="status">{t.visor.cargando}</p>;
  if (archivo === 'error' || fallo || formato === 'otro') {
    return (
      <div class="visor-sin-vista">
        <IconoDe clase={tarjeta.clase} />
        <p>{archivo === 'error' ? t.errores.lectura_fallida : t.visor.sinVista}</p>
      </div>
    );
  }
  const alFallar = () => setFallo(true);
  if (formato === 'imagen') return <img src={archivo.url} alt={tarjeta.nombre} onError={alFallar} />;
  if (formato === 'audio') return <audio src={archivo.url} controls onError={alFallar} />;
  if (formato === 'tgs') return <Pegatina blob={archivo.blob} animada />;
  if (tarjeta.clase === 'videomensaje') {
    return <Videomensaje url={archivo.url} segundos={tarjeta.duracion} alFallar={alFallar} />;
  }
  const enBucle = tarjeta.clase === 'gif' || tarjeta.clase === 'pegatina';
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <video
      src={archivo.url}
      controls
      playsInline
      loop={enBucle}
      muted={enBucle}
      autoPlay={enBucle && !quieto}
      onError={alFallar}
    />
  );
}
