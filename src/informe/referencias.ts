import { esDominio } from '../analisis/palabras.ts';
import type { Mensaje } from '../modelo/tipos.ts';

export const TIPOS_REFERENCIA = ['url', 'dominio', 'ipv4', 'ipv6', 'md5', 'sha1', 'sha256', 'sha512'] as const;
export type TipoReferencia = (typeof TIPOS_REFERENCIA)[number];

export interface Hallazgo {
  tipo: TipoReferencia;
  valor: string;
  /** Texto que la rodea en el mensaje o, si está tras un enlace, el que se ve en su lugar. */
  contexto: string;
  /** La dirección no se lee en el texto: está tras un enlace o un botón. */
  oculta: boolean;
}

const URL_ESCRITA = /(?:[a-z][a-z\d+.-]*:\/\/|www\.)[^\s<>"«»“”]+/giu;
const IPV4 = /(?<![\p{L}\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\p{L}\d]|\.\d)/gu;
const IPV6 = /(?<![\p{L}\d:.])[\da-f]{0,4}(?::[\da-f]{0,4}){2,7}(?:(?<=:)\d{1,3}(?:\.\d{1,3}){3})?(?![\p{L}\d:]|\.\d)/giu;
const HEXADECIMAL = /(?<![\p{L}\d])[\da-f]{32,128}(?![\p{L}\d])/giu;
const TROZO = /[^\s<>()[\]{}"'`´«»“”‘’,;|!¡¿?*…]+/gu;
const POR_LONGITUD: Record<number, TipoReferencia> = { 32: 'md5', 40: 'sha1', 64: 'sha256', 128: 'sha512' };
/** También son dominios de países. Telegram marca los enlaces de verdad: en el resto del texto se toman por archivos. */
const DE_ARCHIVO = /\.(?:py|md|rs|sh|pl|ps|cc|so|ai|zip|mov|name|app|bio|cab|ink)$/i;

const CERCA = 40;

/** Los signos del final suelen ser de la frase, no de la dirección. */
function sinCola(url: string): string {
  for (;;) {
    const ultimo = url.at(-1)!;
    const abre = { ')': '(', ']': '[', '}': '{' }[ultimo];
    const sobra = abre ? url.split(abre).length < url.split(ultimo).length : /[.,;:!?'’*…]/.test(ultimo);
    if (!sobra || url.length < 2) return url;
    url = url.slice(0, -1);
  }
}

function comoIpv4(texto: string): string | null {
  const partes = texto.split('.');
  // Un cero a la izquierda es más propio de una fecha o de un número de serie.
  return partes.length === 4 && partes.every((p) => /^(?:0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255) ? texto : null;
}

function comoIpv6(texto: string): string | null {
  if ((texto.match(/[\da-f]+/gi) ?? []).length < 2 && !/^::1$/.test(texto)) return null;
  return URL.canParse(`http://[${texto}]/`) ? texto.toLowerCase() : null;
}

function servidor(url: string): Omit<Hallazgo, 'contexto' | 'oculta'> | null {
  const completa = /^www\./i.test(url) ? `http://${url}` : url;
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(completa) || !URL.canParse(completa)) return null;
  // Como está escrito: el navegador traduce los dominios con acentos.
  const escrito = /^[^:]+:\/\/(?:[^/?#@]*@)?(\[[^\]]*\]|[^/?#:]*)/.exec(completa)?.[1]?.toLowerCase() ?? '';
  const seis = /^\[(.*)\]$/.exec(escrito);
  if (seis) return { tipo: 'ipv6', valor: seis[1]! };
  if (comoIpv4(escrito)) return { tipo: 'ipv4', valor: escrito };
  return escrito.includes('.') ? { tipo: 'dominio', valor: escrito.replace(/\.$/, '') } : null;
}

function entorno(texto: string, desde: number, hasta: number): string {
  const antes = [...texto.slice(0, desde)];
  const despues = [...texto.slice(hasta)];
  const previo = antes.length > CERCA ? `…${antes.slice(-CERCA).join('')}` : antes.join('');
  const resto = despues.length > CERCA ? `${despues.slice(0, CERCA).join('')}…` : despues.join('');
  return `${previo}${texto.slice(desde, hasta)}${resto}`.replace(/\s+/g, ' ').trim();
}

/** Direcciones, dominios, IP y posibles hashes de un mensaje, sin repetir. */
export function referenciasDe(m: Mensaje): Hallazgo[] {
  const salida = new Map<string, Hallazgo>();
  const poner = (h: Hallazgo) => {
    const clave = `${h.tipo}|${h.valor}`;
    if (!salida.has(clave)) salida.set(clave, h);
  };
  const conServidor = (url: string, contexto: string, oculta: boolean) => {
    poner({ tipo: 'url', valor: url, contexto, oculta });
    const suyo = servidor(url);
    if (suyo) poner({ ...suyo, contexto, oculta });
  };

  const buscar = (texto: string, enlazados: ReadonlySet<string>) => {
    // Lo encontrado se tapa sin mover el resto, para no contarlo dos veces y saber dónde estaba lo demás.
    let queda = texto;
    const tapar = (i: number, largo: number) => (queda = queda.slice(0, i) + ' '.repeat(largo) + queda.slice(i + largo));
    for (const x of texto.matchAll(HEXADECIMAL)) {
      const tipo = POR_LONGITUD[x[0].length];
      // Solo con cifras, lo más probable es que sea otra clase de número.
      if (tipo && /[a-f]/i.test(x[0]) && /\d/.test(x[0])) poner({ tipo, valor: x[0].toLowerCase(), contexto: entorno(texto, x.index, x.index + x[0].length), oculta: false });
    }
    for (const x of texto.matchAll(URL_ESCRITA)) {
      const url = sinCola(x[0]);
      if (/(?::\/\/|^www\.)$/i.test(url)) continue;
      conServidor(url, entorno(texto, x.index, x.index + url.length), false);
      tapar(x.index, url.length);
    }
    for (const [patron, tipo, leer] of [[IPV6, 'ipv6', comoIpv6], [IPV4, 'ipv4', comoIpv4]] as const) {
      for (const x of queda.matchAll(patron)) {
        const valor = leer(x[0]);
        if (valor === null) continue;
        poner({ tipo, valor, contexto: entorno(texto, x.index, x.index + x[0].length), oculta: false });
        tapar(x.index, x[0].length);
      }
    }
    for (const x of queda.matchAll(TROZO)) {
      const limpio = sinCola(x[0]);
      // De un correo, solo el dominio.
      const tras = limpio.slice(limpio.lastIndexOf('@') + 1);
      const suyo = tras.split(/[/?#:]/, 1)[0]!;
      if (!esDominio(tras) || (tras === limpio && suyo === tras && DE_ARCHIVO.test(suyo) && !enlazados.has(limpio))) continue;
      poner({ tipo: 'dominio', valor: suyo.toLowerCase(), contexto: entorno(texto, x.index, x.index + limpio.length), oculta: false });
      if (tras === limpio && suyo !== tras) poner({ tipo: 'url', valor: tras, contexto: entorno(texto, x.index, x.index + limpio.length), oculta: false });
    }
  };

  const enlazados = new Set(m.texto.filter((f) => f.tipo === 'link').map((f) => f.texto));
  buscar(m.texto.map((f) => f.texto).join(''), enlazados);
  for (const f of m.texto) if (f.tipo === 'text_link' && f.enlace) conServidor(f.enlace, f.texto, f.enlace !== f.texto);
  for (const b of m.botones.flat()) if (b.tipo === 'url' && b.dato) conServidor(b.dato, b.texto, true);
  const otros = [m.encuesta?.pregunta, ...(m.encuesta?.respuestas ?? []).map((r) => r.texto), m.tareas?.titulo, ...(m.tareas?.tareas ?? []).map((x) => x.texto)];
  for (const texto of otros) if (texto) buscar(texto, enlazados);
  return [...salida.values()];
}
