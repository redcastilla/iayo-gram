import type { Fragmento } from './tipos.ts';

/** Dirección que se puede enlazar, o `null` si no es `http`, `https` ni `mailto`. */
export function enlaceSeguro(direccion: string): string | null {
  const limpia = direccion.trim();
  const permitida = /^(https?:\/\/|mailto:)/i.test(limpia);
  // «ejemplo.com:8080» no tiene esquema; «javascript:…», sí.
  if (!permitida && /^[a-z][a-z\d+.-]*:(?!\d)/i.test(limpia)) return null;
  try {
    return new URL(permitida ? limpia : `https://${limpia}`).href;
  } catch {
    return null;
  }
}

/** Dirección web de un fragmento de texto, si la tiene. */
export function enlaceDe(f: Fragmento): string | null {
  if (f.tipo === 'link') return enlaceSeguro(f.texto);
  return f.tipo === 'text_link' && f.enlace ? enlaceSeguro(f.enlace) : null;
}
