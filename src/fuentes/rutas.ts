/**
 * Las rutas vienen de contenido que no es de confianza (el JSON, el HTML o los nombres dentro de un ZIP).
 * Solo se aceptan rutas relativas que no salgan de la carpeta de la exportación.
 */
export function normalizarRuta(ruta: string): string | null {
  if (!ruta || ruta.length > 4096 || ruta.includes('\0')) return null;
  const conBarras = ruta.replace(/\\/g, '/');
  // Absolutas (/x, //servidor/x), con unidad (C:/x) o con esquema (http:, javascript:, data:).
  if (conBarras.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(conBarras)) return null;
  const partes: string[] = [];
  for (const parte of conBarras.split('/')) {
    if (parte === '' || parte === '.') continue;
    if (parte === '..') return null;
    partes.push(parte);
  }
  return partes.length ? partes.join('/').normalize('NFC') : null;
}

export function carpetaDe(ruta: string): string {
  const corte = ruta.lastIndexOf('/');
  return corte < 0 ? '' : ruta.slice(0, corte);
}

export function nombreDe(ruta: string): string {
  return ruta.slice(ruta.lastIndexOf('/') + 1);
}

export function unirRuta(base: string, ruta: string): string {
  return base ? `${base}/${ruta}` : ruta;
}

export function estaDentro(ruta: string, base: string): boolean {
  return base === '' || ruta.startsWith(`${base}/`);
}
