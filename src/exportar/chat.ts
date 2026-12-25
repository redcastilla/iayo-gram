import { IDIOMA, t } from '../i18n/indice.ts';
import { comprobarCancelacion } from '../modelo/errores.ts';
import { localDe } from '../modelo/mensajes.ts';
import type { FichaChat, Mensaje, Situado } from '../modelo/tipos.ts';
import { nombreSeguro } from '../ui/nombres.ts';
import { cabeceraDe, entradaDe, type Contexto, type Escritor } from './entrada.ts';
import { escritorHtml } from './html.ts';
import { escritorPdf } from './pdf-chat.ts';
import type { Dibujar, Foto } from './pdf.ts';
import { escritorCsv, escritorTxt } from './texto.ts';
import type { Formato, PedidoChat } from './tipos.ts';

/** Lo que se necesita de un chat abierto. */
export interface ChatAbierto {
  ficha: FichaChat;
  mensajes(desde: number, hasta: number): Promise<Mensaje[]>;
  porId(ids: number[]): Promise<Situado[]>;
}

export interface Medios {
  dibujar: Dibujar;
  /** La foto ya reducida, o `null` si no se puede leer. */
  foto: (ruta: string) => Promise<Foto | null>;
}

/** Un HTML o un PDF mayor es difícil de abrir: a partir de aquí se dividen en partes. */
export const POR_PARTE = 5000;
export const FOTOS_POR_PARTE = 30_000_000;
const BLOQUE = 250;

export interface Documento {
  nombre: string;
  extension: Formato;
  blob: Blob;
}

/**
 * Escribe los mensajes de unos tramos `[desde, hasta)` en todos los formatos a la vez, leyéndolos por bloques.
 * Cada documento se entrega en cuanto está listo.
 */
export async function exportarChat(
  chat: ChatAbierto,
  { chat: resumen, titulo, alcance, ocultas }: PedidoChat,
  tramos: [desde: number, hasta: number][],
  { formatos, fotos, medios, alEntregar, senal, alAvanzar }: {
    formatos: Formato[];
    fotos: boolean;
    medios: Medios;
    alEntregar: (d: Documento) => Promise<void>;
    senal?: AbortSignal | undefined;
    alAvanzar?: ((mensajes: number) => void) | undefined;
  },
): Promise<{ fallidas: number }> {
  const total = tramos.reduce((n, [a, b]) => n + b - a, 0);
  const cabecera = cabeceraDe(titulo, resumen, chat.ficha, alcance, total, await periodoDe(chat, tramos));
  const base = nombreSeguro(titulo);
  const nombreParte = (n: number) => t.documento.archivoParte.replace('{detalle}', () => base).replace('{n}', String(n));
  const contexto: Contexto = { chat: resumen, fotos: fotos && formatos.some((f) => f === 'html' || f === 'pdf'), ocultas: new Set(ocultas) };

  const enteros = new Map<Formato, Escritor>();
  if (formatos.includes('txt')) enteros.set('txt', escritorTxt(cabecera));
  if (formatos.includes('csv')) enteros.set('csv', escritorCsv());
  const crearPartidos = () => {
    const nuevos = new Map<Formato, Escritor>();
    if (formatos.includes('html')) nuevos.set('html', escritorHtml(cabecera, IDIOMA, (n) => `${nombreParte(n)}.html`));
    if (formatos.includes('pdf')) nuevos.set('pdf', escritorPdf(cabecera, IDIOMA, medios.dibujar));
    return nuevos;
  };
  let partidos = crearPartidos();
  let parte = { numero: 1, desde: 1, mensajes: 0, bytes: 0 };
  const cerrarParte = async (hayMas: boolean) => {
    const { numero, desde, mensajes } = parte;
    for (const [extension, escritor] of partidos) {
      const blob = await escritor.cerrar({ numero, desde, hasta: desde + mensajes - 1, hayMas });
      await alEntregar({ nombre: numero === 1 && !hayMas ? base : nombreParte(numero), extension, blob });
    }
    parte = { numero: numero + 1, desde: desde + mensajes, mensajes: 0, bytes: 0 };
  };

  const fallidas = new Set<string>();
  let hechos = 0;
  for (const [desde, hasta] of agrupar(tramos)) {
    comprobarCancelacion(senal);
    const mensajes = await chat.mensajes(desde, hasta);
    const ids = mensajes.flatMap(({ respuestaA: r }) => (r && r.id !== null && r.chat === null ? [r.id] : []));
    const originales = new Map((await chat.porId(ids)).map((s) => [s.mensaje.id, s] as const));
    for (const m of mensajes) {
      const entrada = entradaDe(m, originales.get(m.respuestaA?.id ?? NaN), contexto);
      const suyas = new Map<string, Foto | null>();
      for (const { foto } of entrada.adjuntos) {
        if (foto === null) continue;
        comprobarCancelacion(senal);
        const lista = await medios.foto(foto);
        suyas.set(foto, lista);
        if (lista) parte.bytes += lista.jpeg.length;
        else fallidas.add(foto);
      }
      if (partidos.size && (parte.mensajes >= POR_PARTE || (parte.mensajes > 0 && parte.bytes > FOTOS_POR_PARTE))) {
        const bytes = [...suyas.values()].reduce((n, f) => n + (f?.jpeg.length ?? 0), 0);
        await cerrarParte(true);
        partidos = crearPartidos();
        parte.bytes = bytes;
      }
      for (const escritor of [...enteros.values(), ...partidos.values()]) await escritor.anadir(entrada, suyas);
      parte.mensajes++;
    }
    hechos += mensajes.length;
    alAvanzar?.(hechos);
    // Deja pasar los mensajes del hilo principal, como el de cancelar.
    await new Promise((seguir) => setTimeout(seguir));
  }
  comprobarCancelacion(senal);
  if (partidos.size) await cerrarParte(false);
  for (const [extension, escritor] of enteros) {
    await alEntregar({ nombre: base, extension, blob: await escritor.cerrar({ numero: 1, desde: 1, hasta: total, hayMas: false }) });
  }
  return { fallidas: fallidas.size };
}

/** Parte los tramos largos. */
function* agrupar(tramos: [number, number][]): Generator<[number, number]> {
  for (const [desde, hasta] of tramos) for (let a = desde; a < hasta; a += BLOQUE) yield [a, Math.min(hasta, a + BLOQUE)];
}

async function periodoDe(chat: ChatAbierto, tramos: [number, number][]): Promise<[number, number] | null> {
  if (!tramos.length) return null;
  const { primera, ultima, mensajes } = chat.ficha;
  if (tramos.length === 1 && tramos[0]![1] - tramos[0]![0] === mensajes) return primera === null || ultima === null ? null : [primera, ultima];
  const [a] = await chat.mensajes(tramos[0]![0], tramos[0]![0] + 1);
  const fin = tramos.at(-1)![1];
  const [b] = await chat.mensajes(fin - 1, fin);
  const [x, y] = [a && localDe(a), b && localDe(b)];
  return x == null || y == null ? null : [Math.min(x, y), Math.max(x, y)];
}
