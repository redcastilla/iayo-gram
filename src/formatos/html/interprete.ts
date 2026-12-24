import { ErrorApp } from '../../modelo/errores.ts';
import { leerIndice, type EntradaIndice } from './indice.ts';
import { leerPagina, type PaginaHtml } from './pagina.ts';

/**
 * Convierte el HTML de la exportación en datos. `DOMParser` no existe en los Workers, así que el del
 * navegador trabaja en el hilo principal, archivo a archivo.
 */
export interface Interprete {
  /** `null` si el archivo no es una página de chat de Telegram Desktop. */
  pagina(archivo: Blob): Promise<PaginaHtml | null>;
  /** `null` si el archivo no es una lista de chats. */
  indice(archivo: Blob): Promise<EntradaIndice[] | null>;
}
export type TareaHtml = keyof Interprete;

/** Una página tiene 1.000 mensajes: ni con los textos más largos se acerca a este tamaño. */
const MAXIMO = 128 * 1024 * 1024;

/** `analizar` crea un documento inerte: no ejecuta scripts, no carga recursos y nunca se añade a la página. */
export function crearInterprete(analizar: (html: string) => Document): Interprete {
  const documento = async (archivo: Blob) => {
    if (archivo.size > MAXIMO) throw new ErrorApp('html_no_valido');
    return analizar(await archivo.text());
  };
  return {
    pagina: async (archivo) => leerPagina(await documento(archivo)),
    indice: async (archivo) => leerIndice(await documento(archivo)),
  };
}
