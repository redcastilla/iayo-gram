import type { Coleccion } from '../../fuentes/coleccion.ts';
import { carpetaDe, estaDentro, nombreDe, normalizarRuta, unirRuta } from '../../fuentes/rutas.ts';
import { ErrorApp } from '../../modelo/errores.ts';
import type { Mensaje, RefArchivo } from '../../modelo/tipos.ts';
import type { FuentePaginas } from '../../worker/almacen.ts';
import type { Interprete } from './interprete.ts';

const PAGINA = /^messages(\d*)\.html$/i;

/**
 * Resuelve un enlace de una página. En una cuenta completa, los enlaces suben hasta la raíz de la
 * exportación («../../chats/chat_001/photos/a.jpg»). Nunca se acepta uno que salga de ella.
 */
export function resolverEnlace(enlace: string, carpeta: string, base: string): string | null {
  const niveles = /^(?:\.\.\/)*/.exec(enlace)![0].length / 3;
  const resto = normalizarRuta(enlace.slice(niveles * 3));
  if (resto === null) return null;
  const partes = carpeta ? carpeta.split('/') : [];
  if (niveles <= partes.length) {
    const ruta = [...partes.slice(0, partes.length - niveles), resto].join('/');
    if (estaDentro(ruta, base)) return ruta;
  }
  // Se ha abierto solo la carpeta de un chat: sus propios archivos siguen estando al lado.
  const propia = niveles === 2 ? /^chats\/[^/]+\/(.+)$/.exec(resto) : null;
  return propia ? unirRuta(carpeta, propia[1]!) : null;
}

/** Páginas de cada carpeta, en orden. */
export function paginasPorCarpeta(rutas: string[]): Map<string, string[]> {
  const numero = (ruta: string) => Number(PAGINA.exec(nombreDe(ruta))![1] || 1);
  const salida = new Map<string, string[]>();
  for (const ruta of rutas) {
    if (!PAGINA.test(nombreDe(ruta))) continue;
    const carpeta = carpetaDe(ruta);
    const paginas = salida.get(carpeta);
    if (paginas) paginas.push(ruta);
    else salida.set(carpeta, [ruta]);
  }
  for (const paginas of salida.values()) paginas.sort((a, b) => numero(a) - numero(b));
  return salida;
}

/** Relaciona los enlaces de los mensajes con los archivos cargados. */
function enlazar(mensajes: Mensaje[], carpeta: string, base: string, coleccion: Coleccion): void {
  const resolver = (ref: RefArchivo | null | undefined): void => {
    if (!ref || ref.ruta === null) return;
    const ruta = resolverEnlace(ref.ruta, carpeta, base);
    const entrada = ruta === null ? null : coleccion.buscar(ruta);
    ref.ruta = entrada?.ruta ?? ruta;
    ref.estado = entrada ? 'disponible' : ruta === null ? 'ruta_rechazada' : 'no_encontrado';
  };
  for (const m of mensajes) {
    for (const f of m.texto) resolver(f.emoji);
    for (const r of m.reacciones) if (r.documento) r.documento = resolverEnlace(r.documento, carpeta, base);
    for (const a of m.adjuntos) {
      resolver(a);
      resolver(a.miniatura);
      if (a.ruta === null) continue;
      a.nombre ??= nombreDe(a.ruta);
      const entrada = a.estado === 'disponible' ? coleccion.buscar(a.ruta) : null;
      if (entrada) {
        a.tamano = entrada.tamano;
        a.tamanoAproximado = false;
        // Las pegatinas animadas y los documentos tienen miniatura, pero el HTML no la cita.
        const vecina = a.miniatura ? null : coleccion.buscar(`${entrada.ruta}_thumb.jpg`);
        if (vecina) a.miniatura = { ruta: vecina.ruta, estado: 'disponible' };
      }
    }
  }
}

export function paginasDeHtml(
  paginas: string[],
  base: string,
  coleccion: Coleccion,
  interprete: Interprete,
): FuentePaginas {
  return {
    paginas: paginas.length,
    async leer(n) {
      const ruta = paginas[n]!;
      const carpeta = carpetaDe(ruta);
      const pagina = await interprete.pagina(await coleccion.obtener(ruta).obtener());
      if (!pagina) throw new ErrorApp('html_no_valido');
      const siguiente = pagina.siguiente === null ? null : normalizarRuta(pagina.siguiente);
      enlazar(pagina.mensajes, carpeta, base, coleccion);
      return {
        mensajes: pagina.mensajes,
        danados: pagina.danados,
        camposDesconocidos: [],
        faltaSiguiente: siguiente !== null && !coleccion.buscar(unirRuta(carpeta, siguiente)),
      };
    },
  };
}
