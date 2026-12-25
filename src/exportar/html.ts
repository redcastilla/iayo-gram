import { diaHora, diaLargo, hora, t } from '../i18n/indice.ts';
import { destinoOculto, enlaceDe, enlaceSeguro } from '../modelo/enlaces.ts';
import type { Fragmento } from '../modelo/tipos.ts';
import { WEB } from '../version.ts';
import { crearSeparador, nombreDeParte, type Cabecera, type Entrada, type Escritor, type Parte } from './entrada.ts';
import type { Foto } from './pdf.ts';
import { crearAcumulador } from './texto.ts';

const SUSTITUTOS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Todo lo que viene del chat pasa por aquí antes de entrar en el documento. */
export const escapar = (texto: string): string => texto.replace(/[&<>"']/g, (c) => SUSTITUTOS[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '\ufffd');

/** Los mismos colores que el lector. */
export const COLORES_PERSONA = ['#004d98', '#a50044', '#7a5200', '#1b6e3c', '#6b3fa0', '#00687a', '#a33c00', '#4a5a00'];

const ESTILO = `:root{color-scheme:light}
body{max-width:52rem;margin:0 auto;padding:1.5rem 1rem;background:#f1f1f1;color:#34394c;font:1rem/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
a{color:#004d98}
body>header{padding:1.25rem;border-radius:1rem;background:#fff;border-top:4px solid #d9b779}
h1{margin:0 0 .5rem;font-size:1.6rem}
header p,nav p{margin:.15rem 0;color:#5b6178}
.ia{color:#004d98;font-weight:700}.yo{color:#a50044;font-weight:700}
h2{margin:1.75rem 0 .75rem;font-size:.95rem;text-align:center;color:#5b6178}
article{width:fit-content;max-width:42rem;margin:.5rem 0;padding:.6rem .9rem;border-radius:.9rem;background:#fff;border:1px solid #dcdfe6}
article:target{outline:3px solid #d9b779}
article.propio{margin-left:auto;background:#e8f0f8}
article.servicio{margin:.75rem auto;background:none;border:0;color:#5b6178;text-align:center;font-size:.92rem}
article>p,article>div{margin:.2rem 0}
time,.nota{color:#5b6178;font-size:.85rem}
.texto{white-space:pre-wrap}
.cita{display:block;padding:.3rem .7rem;border-left:3px solid #004d98;border-radius:.3rem;background:#f1f1f1;color:inherit;text-decoration:none;font-size:.92rem}
.especial{padding:.5rem .8rem;border-radius:.6rem;background:#fbf5e9;white-space:pre-wrap}
figure{margin:.4rem 0}figcaption{color:#5b6178;font-size:.85rem}
img{display:block;max-width:100%;max-height:32rem;width:auto;height:auto;border-radius:.6rem}
pre{overflow-x:auto;padding:.6rem;border-radius:.5rem;background:#f1f1f1}blockquote{margin:.3rem 0;padding-left:.8rem;border-left:3px solid #d9b779}
details{display:inline-block;vertical-align:top;max-width:100%}summary{cursor:pointer;padding:0 .5rem;border-radius:.4rem;background:#dcdfe6}
nav{display:flex;flex-wrap:wrap;gap:1rem;margin:1.5rem 0}
${COLORES_PERSONA.map((c, i) => `.p${i}{color:${c}}`).join('')}
@media print{body{background:#fff;max-width:none}article{break-inside:avoid}}`;

let politica: Promise<string> | null = null;
/** Ni scripts ni conexiones: solo el estilo de arriba, por su hash, y las imágenes incrustadas. */
const obtenerPolitica = () =>
  (politica ??= crypto.subtle.digest('SHA-256', new TextEncoder().encode(ESTILO)).then((hash) => {
    const firma = btoa(String.fromCharCode(...new Uint8Array(hash)));
    return `default-src 'none'; img-src data:; style-src 'sha256-${firma}'; base-uri 'none'; form-action 'none'`;
  }));

const enlace = (href: string, texto: string) => `<a href="${escapar(href)}" target="_blank" rel="noopener noreferrer">${texto}</a>`;

function fragmento(f: Fragmento): string {
  const texto = escapar(f.texto);
  switch (f.tipo) {
    case 'link':
    case 'text_link': {
      const href = enlaceDe(f);
      const destino = destinoOculto(f);
      if (href === null) return texto;
      return enlace(href, texto) + (destino ? ` <span class="nota">(${escapar(t.chat.destino.replace('{detalle}', () => destino))})</span>` : '');
    }
    case 'email': {
      const href = enlaceSeguro(`mailto:${f.texto}`);
      return href ? enlace(href, texto) : texto;
    }
    case 'bold':
      return `<strong>${texto}</strong>`;
    case 'italic':
      return `<em>${texto}</em>`;
    case 'underline':
      return `<u>${texto}</u>`;
    case 'strikethrough':
      return `<s>${texto}</s>`;
    case 'code':
      return `<code>${texto}</code>`;
    case 'pre':
      return `<pre>${texto}</pre>`;
    case 'blockquote':
      return `<blockquote>${texto}</blockquote>`;
    case 'spoiler':
      return `<details><summary>${t.documento.textoOculto}</summary>${texto}</details>`;
    default:
      return texto;
  }
}

function enBase64(bytes: Uint8Array): string {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

/** @param nombreDe Nombre del archivo de cada parte, para enlazarlas. */
export function escritorHtml({ titulo, lineas, creado, version }: Cabecera, idioma: string, nombreDe: (parte: number) => string): Escritor {
  const cuerpo = crearAcumulador('text/html');
  /** Solo se enlaza a mensajes que ya están en este archivo. */
  const escritos = new Set<number>();
  const separar = crearSeparador((local) => (local === null ? t.chat.sinFecha : diaLargo(local)));

  const adjunto = (a: Entrada['adjuntos'][number], fotos: ReadonlyMap<string, Foto | null>): string => {
    const nota = a.detalle ? ` <span class="nota">· ${escapar(a.detalle)}</span>` : '';
    const foto = a.foto === null ? undefined : fotos.get(a.foto);
    if (!foto) {
      const ilegible = foto === null ? ` <span class="nota">· ${escapar(t.documento.fotoIlegible)}</span>` : '';
      return `<p>${escapar(a.etiqueta)}${nota}${ilegible}</p>`;
    }
    const figura = `<figure><img alt="${escapar(a.etiqueta)}" width="${foto.ancho}" height="${foto.alto}" loading="lazy" src="data:image/jpeg;base64,${enBase64(foto.jpeg)}"><figcaption>${escapar(a.etiqueta)}${nota}</figcaption></figure>`;
    return a.oculto ? `<details><summary>${t.documento.fotoOculta}</summary>${figura}</details>` : figura;
  };

  return {
    anadir(e, fotos) {
      const { m, local } = e;
      const dia = separar(local);
      if (dia) cuerpo.anadir(`<h2>${escapar(dia)}</h2>\n`);
      const cuando = local !== null && !m.soloDia ? `<time datetime="${new Date(m.fecha! * 1000).toISOString()}" title="${escapar(diaHora(local))}">${hora(local)}</time>` : '';
      const partes: string[] = [];
      if (e.frase !== null) {
        partes.push(`<p${m.servicio?.texto ? ' lang="en"' : ''}>${escapar(e.frase)}${cuando && ` · ${cuando}`}</p>`);
      } else {
        const notas = [...e.notas.map((n) => `<span class="nota">${escapar(n)}</span>`), cuando].filter(Boolean);
        partes.push(`<p><strong class="p${e.color}">${escapar(e.autor)}</strong>${notas.map((n) => ` · ${n}`).join('')}</p>`);
      }
      if (e.reenvio) partes.push(`<p class="nota">${escapar(e.reenvio)}</p>`);
      if (e.respuesta) {
        const { id, autor, texto } = e.respuesta;
        const dentro = `${autor === null ? '' : `<strong>${escapar(autor)}</strong><br>`}${escapar(texto)}`;
        partes.push(id !== null && escritos.has(id) ? `<a class="cita" href="#m${id}">${dentro}</a>` : `<p class="cita">${dentro}</p>`);
      }
      for (const a of e.adjuntos) partes.push(adjunto(a, fotos));
      if (m.texto.length && e.frase === null) partes.push(`<div class="texto" dir="auto">${m.texto.map(fragmento).join('')}</div>`);
      for (const { titulo: suyo, lineas: suyas } of e.especiales) {
        partes.push(`<div class="especial">${suyo ? `<span class="nota">${escapar(suyo)}</span>\n` : ''}${escapar(suyas.join('\n'))}</div>`);
      }
      if (e.reacciones) partes.push(`<p class="nota">${escapar(t.chat.reacciones)}: ${escapar(e.reacciones)}</p>`);
      const clase = e.frase !== null ? ' class="servicio"' : e.propio ? ' class="propio"' : '';
      cuerpo.anadir(`<article id="m${m.id}"${clase}>${partes.join('\n')}</article>\n`);
      escritos.add(m.id);
    },
    async cerrar(parte: Parte) {
      const suya = nombreDeParte(parte);
      const ir = (numero: number, texto: string) => `<a href="${escapar(encodeURIComponent(nombreDe(numero)))}">${escapar(texto)}</a>`;
      const enlaces = [parte.numero > 1 && ir(parte.numero - 1, t.documento.anterior), parte.hayMas && ir(parte.numero + 1, t.documento.siguiente)].filter(Boolean);
      const nav = suya === null ? '' : `<nav><p>${escapar(suya)}</p>${enlaces.join('')}</nav>\n`;
      const principio = `<!DOCTYPE html>
<html lang="${idioma}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${await obtenerPolitica()}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapar(titulo)}</title>
<style>${ESTILO}</style>
</head>
<body>
<header>
<h1>${escapar(titulo)}</h1>
${lineas.map((l) => `<p>${escapar(l)}</p>`).join('\n')}
<p>${escapar(creado)}<a href="${WEB}" rel="noopener noreferrer"><span class="ia">IA</span><span class="yo">yo</span></a> ${escapar(version)}</p>
</header>
${nav}<main>
`;
      return new Blob([principio, cuerpo.cerrar(), `</main>\n${nav}</body>\n</html>\n`], { type: 'text/html;charset=utf-8' });
    },
  };
}
