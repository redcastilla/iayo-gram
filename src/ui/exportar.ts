import { t } from '../i18n/indice.ts';
import type { PedidoExportacion } from '../exportar/tipos.ts';
import type { EntradaZip } from '../worker/comprimir.ts';
import type { Pedir } from '../worker/cliente.ts';
import type { Origen, Progreso } from '../worker/servicio.ts';
import { SESION_INICIAL, anotarRepetidos, categoriaDe, ocultasDe, tarjetasDe, type SesionGaleria } from './galeria.ts';
import { rutasDeZip } from './nombres.ts';
import { nombreDeChat } from './selector.ts';

/**
 * Prepara el ZIP con los adjuntos de una importación sin abrirla en pantalla. Con varios chats, cada uno va en
 * su carpeta. Lo enviado a la papelera en esta sesión queda fuera, igual que en las demás descargas.
 */
export async function prepararAdjuntos(
  pedir: Pedir,
  origen: Origen,
  sesionDe: (clave: string) => SesionGaleria | undefined,
  { senal, alProgresar }: { senal: AbortSignal; alProgresar: (p: Progreso) => void },
): Promise<{ entradas: EntradaZip[]; bytes: number }> {
  const { chats } = await pedir('abrir', { origen }, { senal, alProgresar });
  const varios = chats.length > 1;
  const carpetas = varios ? rutasDeZip(chats.map((c) => ({ nombre: nombreDeChat(c) })), null) : [];
  const entradas: EntradaZip[] = [];
  let bytes = 0;
  for (const [n, { clave }] of chats.entries()) {
    if (varios) alProgresar({ fase: 'leyendo', hechos: n, total: chats.length });
    const opciones = varios ? { senal } : { senal, alProgresar };
    const galeria = await pedir('galeria', { clave }, opciones);
    const sesion = sesionDe(clave) ?? SESION_INICIAL;
    const repetidos =
      sesion.repetidos ?? (await pedir('repetidos', { rutas: galeria.elementos.map((e) => e.ruta) }, opciones));
    const { papelera } = anotarRepetidos(sesion, repetidos);
    const tarjetas = tarjetasDe(galeria, repetidos).filter((e) => !papelera.has(e.ruta));
    const destinos = rutasDeZip(tarjetas, (e) =>
      [...(varios ? [carpetas[n]!] : []), t.galeria.vistas[categoriaDe(e)]].join('/'),
    );
    tarjetas.forEach(({ ruta, fecha, tamano }, i) => {
      entradas.push({ ruta, fecha, destino: destinos[i]! });
      bytes += tamano;
    });
  }
  return { entradas, bytes };
}

/** Una foto a 1.280 píxeles; en HTML ocupa un tercio más. */
const POR_FOTO = 300_000;
export const pesoDe = ({ formatos, fotos }: Pick<PedidoExportacion, 'formatos' | 'fotos'>, cantidad: number): number =>
  fotos ? cantidad * POR_FOTO * ((formatos.includes('html') ? 4 / 3 : 0) + (formatos.includes('pdf') ? 1 : 0)) : 0;

/** Prepara los documentos de todos los chats de una importación, sin abrirla en pantalla. */
export async function prepararConversaciones(
  pedir: Pedir,
  origen: Origen,
  sesionDe: (clave: string) => SesionGaleria | undefined,
  eleccion: Pick<PedidoExportacion, 'formatos' | 'fotos'>,
  opciones: { senal: AbortSignal; alProgresar: (p: Progreso) => void },
): Promise<{ pedido: PedidoExportacion; bytes: number }> {
  const { chats } = await pedir('abrir', { origen }, opciones);
  const carpetas = chats.length > 1 ? rutasDeZip(chats.map((c) => ({ nombre: nombreDeChat(c) })), null) : [];
  return {
    pedido: {
      ...eleccion,
      chats: chats.map((chat, i) => ({
        chat,
        titulo: nombreDeChat(chat),
        carpeta: carpetas[i] ?? null,
        alcance: { tipo: 'todo' },
        ocultas: ocultasDe(sesionDe(chat.clave) ?? SESION_INICIAL),
      })),
    },
    bytes: pesoDe(eleccion, await pedir('fotos', {})),
  };
}
