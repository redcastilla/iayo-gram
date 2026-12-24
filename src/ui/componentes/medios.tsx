import lottie from 'lottie-web/build/player/lottie_light.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ClaseAdjunto, Elemento } from '../../modelo/tipos.ts';
import { pedir } from '../../worker/cliente.ts';
import { categoriaDe, type Categoria } from '../galeria.ts';
import { Icono, type NombreIcono } from '../iconos.tsx';
import { leerPegatina } from '../pegatina.ts';

export interface Archivo {
  blob: Blob;
  url: string;
}

/**
 * Pide un archivo al mostrarse y lo suelta al ocultarse.
 * @param espera Milisegundos antes de pedirlo: al desplazarse deprisa, la mayoría no llega a leerse.
 */
export function useArchivo(ruta: string | null, espera = 0): Archivo | 'error' | null {
  const [leido, setLeido] = useState<{ ruta: string; archivo: Archivo | 'error' } | null>(null);
  useEffect(() => {
    setLeido(null);
    if (ruta === null) return;
    const control = new AbortController();
    let url = '';
    const temporizador = setTimeout(async () => {
      try {
        const blob = await pedir('archivo', { ruta }, { senal: control.signal });
        if (control.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setLeido({ ruta, archivo: { blob, url } });
      } catch {
        if (!control.signal.aborted) setLeido({ ruta, archivo: 'error' });
      }
    }, espera);
    return () => {
      clearTimeout(temporizador);
      control.abort();
      // Un vídeo recién retirado aún puede estar pidiéndola.
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  }, [ruta, espera]);
  // Al cambiar de ruta, lo leído sigue siendo de la anterior hasta el siguiente dibujo.
  return leido?.ruta === ruta ? leido.archivo : null;
}

export type Formato = 'imagen' | 'video' | 'audio' | 'tgs' | 'otro';

/** Cómo se enseña un archivo. Los documentos no se abren nunca: podrían llevar código. */
export function formatoDe({ clase, nombre, ruta }: Elemento): Formato {
  const extension = /\.([a-z\d]+)$/i.exec(ruta)?.[1]?.toLowerCase() ?? /\.([a-z\d]+)$/i.exec(nombre)?.[1]?.toLowerCase();
  switch (clase) {
    case 'foto':
      return 'imagen';
    case 'pegatina':
      return extension === 'tgs' ? 'tgs' : extension === 'webm' || extension === 'mp4' ? 'video' : 'imagen';
    case 'gif':
      return extension === 'gif' ? 'imagen' : 'video';
    case 'video':
    case 'videomensaje':
      return 'video';
    case 'voz':
    case 'audio':
      return 'audio';
    default:
      return 'otro';
  }
}

export const ICONOS: Record<Categoria, NombreIcono> = {
  fotos: 'foto',
  videos: 'video',
  videomensajes: 'redondo',
  voz: 'voz',
  audio: 'audio',
  gif: 'gif',
  pegatinas: 'pegatina',
  documentos: 'archivo',
};
export const IconoDe = ({ clase }: { clase: ClaseAdjunto }) => <Icono nombre={ICONOS[categoriaDe({ clase })]} />;

/** Icono grande de una tarjeta sin imagen; en los documentos, con su extensión. */
function Dibujo({ elemento }: { elemento: Elemento }) {
  const extension = categoriaDe(elemento) === 'documentos' && /\.[a-z\d]{1,5}$/i.exec(elemento.nombre)?.[0].toLowerCase();
  return (
    <span class="dibujo">
      <IconoDe clase={elemento.clase} />
      {extension && <span class="extension">{extension}</span>}
    </span>
  );
}

/** Para no descomprimir archivos enormes solo por enseñar el reproductor en una tarjeta. */
const AUDIO_EN_TARJETA = 50_000_000;

export function Reproductor({ elemento }: { elemento: Elemento }) {
  const archivo = useArchivo(elemento.tamano <= AUDIO_EN_TARJETA ? elemento.ruta : null, 80);
  if (archivo === null || archivo === 'error') return null;
  return <audio src={archivo.url} controls preload="metadata" aria-label={elemento.nombre} />;
}

export function Pegatina({ blob, animada }: { blob: Blob; animada: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let vigente = true;
    let animacion: ReturnType<typeof lottie.loadAnimation> | undefined;
    void leerPegatina(blob).then((animationData) => {
      if (!vigente) return;
      if (!animationData) return setFallo(true);
      try {
        const quieta = !animada || matchMedia('(prefers-reduced-motion: reduce)').matches;
        animacion = lottie.loadAnimation({
          container: caja.current!,
          renderer: 'svg',
          loop: true,
          autoplay: !quieta,
          animationData,
        });
        if (quieta) animacion.goToAndStop(Math.floor(animacion.totalFrames / 2), true);
      } catch {
        setFallo(true);
      }
    });
    return () => {
      vigente = false;
      animacion?.destroy();
    };
  }, [blob, animada]);
  return fallo ? <IconoDe clase="pegatina" /> : <div ref={caja} class="lottie" />;
}

/** Sin miniatura, sacar un fotograma obliga a leer el vídeo: solo con los pequeños. */
const VIDEO_PEQUENO = 25_000_000;

/** Vista previa de una tarjeta. Es decorativa: el nombre lo lleva el botón que la contiene. */
export function Previa({ elemento }: { elemento: Elemento }) {
  const formato = formatoDe(elemento);
  const conMiniatura = elemento.miniatura !== null;
  const propia = formato === 'imagen' || formato === 'tgs' || (formato === 'video' && elemento.tamano <= VIDEO_PEQUENO);
  const archivo = useArchivo(elemento.miniatura ?? (propia ? elemento.ruta : null), 80);
  const [fallo, setFallo] = useState(false);
  if (fallo || archivo === null || archivo === 'error') return <Dibujo elemento={elemento} />;
  if (conMiniatura || formato === 'imagen') {
    return <img src={archivo.url} alt="" decoding="async" onError={() => setFallo(true)} />;
  }
  if (formato === 'tgs') return <Pegatina blob={archivo.blob} animada={false} />;
  return <video src={`${archivo.url}#t=0.1`} preload="metadata" muted tabIndex={-1} onError={() => setFallo(true)} />;
}
