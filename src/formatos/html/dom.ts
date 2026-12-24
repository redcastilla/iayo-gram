/** Primer hijo directo con todas esas clases. */
export function hijo(padre: Element | null | undefined, ...clases: string[]): Element | null {
  for (const e of padre?.children ?? []) if (clases.every((c) => e.classList.contains(c))) return e;
  return null;
}

export function hijos(padre: Element | null | undefined, clase: string): Element[] {
  return Array.from(padre?.children ?? []).filter((e) => e.classList.contains(clase));
}

/**
 * El exportador escribe los saltos del mensaje como `<br>`. Los saltos reales y su sangría son formato del
 * archivo, no contenido.
 */
export const sinFormato = (texto: string): string => texto.replace(/\n *$/, '').replaceAll('\n', '');

/** Texto de un elemento, con los `<br>` como saltos de línea. */
export function textoDe(nodo: Node | null | undefined): string {
  if (!nodo) return '';
  if (nodo.nodeType === 3) return sinFormato(nodo.nodeValue ?? '');
  if (nodo.nodeName === 'BR') return '\n';
  let salida = '';
  for (const h of nodo.childNodes) salida += textoDe(h);
  return salida;
}

export const recortado = (nodo: Node | null | undefined): string => textoDe(nodo).trim();
