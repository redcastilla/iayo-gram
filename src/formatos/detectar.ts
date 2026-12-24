import { carpetaDe, estaDentro, nombreDe } from '../fuentes/rutas.ts';

export interface Exportacion {
  base: string;
  formato: 'json' | 'html';
  /** Archivo principal: `result.json`, `messages.html` o `export_results.html`. */
  principal: string;
  /** La carpeta trae los dos formatos y se usa el JSON. */
  tambienHtml: boolean;
}

const HTML = ['export_results.html', 'messages.html'];

/**
 * Localiza las exportaciones entre las rutas cargadas. Puede haber varias si se abre la carpeta donde
 * Telegram Desktop las guarda todas. Lo que está dentro de una exportación se ignora: alguien pudo enviar
 * un documento llamado `result.json`.
 */
export function detectarExportaciones(rutas: string[]): Exportacion[] {
  const json = new Map<string, string>();
  const html = new Map<string, string>();
  for (const ruta of rutas) {
    const nombre = nombreDe(ruta).toLowerCase();
    if (nombre === 'result.json') json.set(carpetaDe(ruta), ruta);
    else if (HTML.includes(nombre)) {
      const base = carpetaDe(ruta);
      if (!html.has(base) || nombre === HTML[0]) html.set(base, ruta);
    }
  }
  // Un único archivo suelto puede llamarse de otra forma: «result (1).json».
  if (json.size === 0 && html.size === 0 && rutas.length === 1 && /\.json$/i.test(rutas[0]!)) {
    json.set(carpetaDe(rutas[0]!), rutas[0]!);
  }

  const profundidad = (base: string) => (base === '' ? 0 : base.split('/').length);
  const bases = [...new Set([...json.keys(), ...html.keys()])].sort(
    (a, b) => profundidad(a) - profundidad(b) || a.localeCompare(b),
  );
  const salida: Exportacion[] = [];
  for (const base of bases) {
    if (salida.some((e) => e.base !== base && estaDentro(base, e.base))) continue;
    const principalJson = json.get(base);
    salida.push(
      principalJson !== undefined
        ? { base, formato: 'json', principal: principalJson, tambienHtml: html.has(base) }
        : { base, formato: 'html', principal: html.get(base)!, tambienHtml: true },
    );
  }
  return salida;
}
