import type { Fragmento } from '../modelo/tipos.ts';

/** Dominios de países y los genéricos más usados. Con ellos, «fin.Vale» no se confunde con una dirección. */
const DOMINIOS = new Set(
  (
    'ac ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw ' +
    'cx cy cz de dj dk dm do dz ec ee eg er es et eu fi fj fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in ' +
    'io iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my ' +
    'mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sk sl sm sn so sr ss st su sv ' +
    'sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug uk us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw ' +
    'com net org info biz edu gov mil int arpa aero coop museum name pro mobi jobs tel travel asia cat gal eus barcelona madrid app dev page web site website online ' +
    'store shop tech blog cloud xyz top club vip live life news media video tv email link click digital agency studio design art music games game play fun space ' +
    'world today social network systems solutions services support software academy education school university bank finance insurance money credit legal law health care clinic ' +
    'dental fitness restaurant cafe bar pub pizza wine beer hotel tours holiday events party photos photography gallery pictures fashion style beauty ' +
    'house homes properties estate land garden construction energy eco green bio farm auto cars bike taxi company business enterprises ventures capital ' +
    'group team center zone city town community foundation ong ngo wiki guide review reviews chat codes computer download host hosting icu ink one ' +
    'local localhost example test invalid onion'
  ).split(' '),
);

/** Direcciones, usuarios y órdenes no son palabras. Lo oculto tampoco se cuenta, para no desvelarlo. */
const EXCLUIDOS = new Set(['link', 'email', 'mention', 'bot_command', 'phone', 'spoiler']);
const SEPARADORES = /[<>()[\]{}"'`´«»“”‘’,;|!¡¿*…]+/;
const ETIQUETA = /^[\p{L}\p{N}_-]+$/u;

/** Un trozo sin espacios que empieza por un dominio, con o sin ruta detrás. */
export function esDominio(trozo: string): boolean {
  const servidor = trozo.split(/[/?#:]/, 1)[0]!.replace(/\.$/, '');
  const partes = servidor.split('.');
  if (partes.length < 2 || !partes.every((p) => ETIQUETA.test(p))) return false;
  const ultima = partes.at(-1)!;
  // Con una ruta detrás no hay duda: «ejemplo.raro/pagina».
  if (trozo.length > servidor.length + 1 && trozo[servidor.length] === '/' && /^\p{L}{2,}$/u.test(ultima)) return true;
  return DOMINIOS.has(ultima.toLowerCase()) && (ultima === ultima.toLowerCase() || servidor === servidor.toUpperCase());
}

/** Quita direcciones web, dominios y correos de una palabra sin espacios. */
function limpiar(palabra: string): string {
  if (!/[.@:]/.test(palabra)) return palabra;
  const esquema = palabra.indexOf('://');
  if (esquema > 0) {
    let inicio = esquema;
    while (inicio > 0 && /[a-z\d+.-]/i.test(palabra[inicio - 1]!)) inicio--;
    return limpiar(palabra.slice(0, inicio));
  }
  return palabra
    .split(SEPARADORES)
    .map((trozo) => {
      if (trozo.includes('@') || /^(?:www\.|mailto:)/i.test(trozo)) return '';
      if (!trozo.includes('.')) return trozo;
      if (esDominio(trozo)) return '';
      return trozo.split('/').filter((x) => !esDominio(x)).join(' ');
    })
    .join(' ');
}

/** Lo que cuenta como escrito por su autor, sin direcciones. */
export function textoContable(texto: Fragmento[]): string {
  const junto = texto
    .map((f) => (EXCLUIDOS.has(f.tipo) || (f.tipo === 'text_link' && /^\S+\.\S+$/.test(f.texto.trim())) ? ' ' : f.texto))
    // Sin espacio en medio: el formato puede empezar a mitad de una palabra.
    .join('');
  return /[.@:]/.test(junto) ? junto.split(/\s+/).map(limpiar).join(' ') : junto;
}

/** El punto volado es parte de la palabra en catalán: «col·legi». */
const PALABRA = /\p{L}[\p{L}\p{M}]*(?:·\p{L}[\p{L}\p{M}]*)*/gu;
/** Más largo no es una palabra, sino un código o una tecla pulsada. */
const LARGO_MAXIMO = 40;
export const normalizarPalabra = (palabra: string): string => palabra.normalize('NFC').toLowerCase();
export const palabrasEn = (texto: string): string[] =>
  (normalizarPalabra(texto).match(PALABRA) ?? []).filter((p) => p.length > 1 && p.length <= LARGO_MAXIMO);

const EMOJI =
  /\p{RI}\p{RI}|[\d#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\p{EMod}|\uFE0F)?(?:[\u{E0020}-\u{E007F}]+)?(?:\u200D\p{Extended_Pictographic}(?:\p{EMod}|\uFE0F)?)*/gu;
const HAY_EMOJI = /\p{Extended_Pictographic}|\p{RI}|\u20E3/u;

/** «❤» y «❤️» son el mismo: se quedan con la forma en color. */
export function normalizarEmoji(emoji: string): string {
  const simple = emoji.replaceAll('\uFE0F', '');
  return /^(?!\p{Emoji_Presentation})\p{Extended_Pictographic}$/u.test(simple) ? `${simple}\uFE0F` : /\u20E3$/.test(simple) ? `${simple[0]}\uFE0F\u20E3` : simple;
}
export const emojisEn = (texto: string): string[] =>
  HAY_EMOJI.test(texto)
    ? // Estos tres son signos de texto salvo que se pida lo contrario.
      (texto.match(EMOJI) ?? []).filter((e) => !/^[©®™]$/.test(e)).map(normalizarEmoji)
    : [];
