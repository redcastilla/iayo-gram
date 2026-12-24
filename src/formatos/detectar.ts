import { carpetaDe, estaDentro, nombreDe } from '../fuentes/rutas.ts';

export interface Exportacion {
  base: string;
  formato: 'json' | 'html';
  /** Archivo principal: `result.json`, `messages.html` o `export_results.html`. */
  principal: string;
  /** La carpeta trae los dos formatos y se usa el JSON. */
  tambienHtml: boolean;
}

const INDICE = 'export_results.html';
/** Si falta la primera página, vale la más baja que haya. */
const PAGINA = /^messages(\d*)\.html$/;
const orden = (ruta: string): number => {
  const nombre = nombreDe(ruta).toLowerCase();
  return nombre === INDICE ? 0 : Number(PAGINA.exec(nombre)?.[1] || 1);
};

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
    else if (nombre === INDICE || PAGINA.test(nombre)) {
      const base = carpetaDe(ruta);
      const anterior = html.get(base);
      if (anterior === undefined || orden(ruta) < orden(anterior)) html.set(base, ruta);
    }
  }
  // Un único archivo suelto puede llamarse de otra forma: «result (1).json».
  const [unica] = rutas;
  if (json.size === 0 && html.size === 0 && rutas.length === 1 && unica) {
    if (/\.json$/i.test(unica)) json.set(carpetaDe(unica), unica);
    else if (/\.html?$/i.test(unica)) html.set(carpetaDe(unica), unica);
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
