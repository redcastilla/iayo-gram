import { useEffect, useRef, useState } from 'preact/hooks';
import { duracion, t } from '../../i18n/indice.ts';
import { Icono, conAyuda } from '../iconos.tsx';

/** El volumen elegido vale para el siguiente videomensaje, hasta cerrar la página. */
let ultimo = { volumen: 1, silencio: false };

/** Vídeo redondo con sus controles debajo: los del navegador quedarían recortados por el círculo. */
export function Videomensaje({
  url,
  segundos,
  alFallar,
}: {
  url: string;
  /** Duración según la exportación: algunos vídeos no la indican hasta el final. */
  segundos: number | null;
  alFallar: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const circulo = useRef<HTMLButtonElement>(null);
  const [sonando, setSonando] = useState(false);
  const [tiempo, setTiempo] = useState(0);
  const [total, setTotal] = useState(segundos ?? 0);
  const [{ volumen, silencio }, setSonido] = useState(ultimo);

  const alternar = () => {
    const v = video.current!;
    // Si el vídeo no se puede reproducir, el aviso llega por `onError`.
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  };

  useEffect(() => {
    const v = video.current!;
    v.volume = ultimo.volumen;
    v.muted = ultimo.silencio;
    // Tras pasar de archivo con el ratón, la barra espaciadora debe reproducir, no volver a pulsar «Siguiente».
    const foco = document.activeElement;
    if (foco instanceof HTMLButtonElement && !foco.matches(':focus-visible')) circulo.current!.focus();

    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.ctrlKey || e.altKey || e.metaKey) return;
      // Un botón o una casilla con el foco ya responden a la barra espaciadora.
      if (e.target instanceof Element && e.target.closest('button, a, input[type="checkbox"]')) return;
      e.preventDefault();
      if (!e.repeat) alternar();
    };
    addEventListener('keydown', alPulsar);
    return () => removeEventListener('keydown', alPulsar);
  }, []);

  const irA = (segundo: number) => {
    const destino = Math.min(Math.max(segundo, 0), total);
    video.current!.currentTime = destino;
    setTiempo(destino);
  };
  const sonar = (nuevo: typeof ultimo) => {
    ultimo = nuevo;
    setSonido(nuevo);
    video.current!.volume = nuevo.volumen;
    video.current!.muted = nuevo.silencio;
  };
  const callado = silencio || volumen === 0;
  const accion = sonando ? t.visor.pausar : t.visor.reproducir;

  return (
    <div class="videomensaje" data-prueba="videomensaje">
      <div class="videomensaje-hueco">
        <button ref={circulo} type="button" class="circulo" aria-label={accion} onClick={alternar}>
          <video
            ref={video}
            src={url}
            playsInline
            preload="auto"
            onPlay={() => setSonando(true)}
            onPause={() => setSonando(false)}
            onTimeUpdate={(e) => setTiempo(e.currentTarget.currentTime)}
            onDurationChange={({ currentTarget: { duration } }) => Number.isFinite(duration) && setTotal(duration)}
            onError={alFallar}
          />
          {!sonando && (
            <span class="circulo-icono">
              <Icono nombre="reproducir" />
            </span>
          )}
        </button>
      </div>
      <div class="mandos" role="group" aria-label={t.visor.controles}>
        <button type="button" class="redondo mando-principal" {...conAyuda(accion)} onClick={alternar}>
          <Icono nombre={sonando ? 'pausa' : 'reproducir'} />
        </button>
        <div class="mandos-progreso">
          <span data-prueba="tiempo">{duracion(Math.floor(tiempo))}</span>
          <input
            type="range"
            aria-label={t.visor.progreso}
            aria-valuetext={`${duracion(Math.floor(tiempo))} / ${duracion(total)}`}
            min={0}
            max={total || 1}
            step="any"
            disabled={!total}
            value={tiempo}
            onInput={(e) => irA(e.currentTarget.valueAsNumber)}
            onKeyDown={(e) => {
              const salto = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
              if (salto === undefined) return;
              e.preventDefault();
              irA(tiempo + salto);
            }}
          />
          <span>{duracion(total)}</span>
        </div>
        <div class="mandos-volumen">
          <button
            type="button"
            class="redondo"
            {...conAyuda(callado ? t.visor.activarSonido : t.visor.silenciar)}
            onClick={(e) => {
              sonar(callado ? { volumen: volumen || 1, silencio: false } : { volumen, silencio: true });
              if (e.detail) circulo.current!.focus();
            }}
          >
            <Icono nombre={callado ? 'silencio' : 'volumen'} />
          </button>
          <input
            type="range"
            aria-label={t.visor.volumen}
            min={0}
            max={1}
            step={0.05}
            value={callado ? 0 : volumen}
            onInput={(e) => sonar({ volumen: e.currentTarget.valueAsNumber, silencio: false })}
          />
        </div>
      </div>
    </div>
  );
}
