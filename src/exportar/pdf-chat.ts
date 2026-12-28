import { diaLargo, enFrase, hora, numero, t } from '../i18n/indice.ts';
import { destinoOculto, enlaceDe, enlaceSeguro } from '../modelo/enlaces.ts';
import type { Fragmento } from '../modelo/tipos.ts';
import { WEB } from '../version.ts';
import { crearSeparador, nombreDeParte, type Cabecera, type Entrada, type Escritor } from './entrada.ts';
import { COLORES_PERSONA } from './html.ts';
import { Pdf, type Dibujar, type Foto, type Trozo } from './pdf.ts';

const TENUE = '#5b6178';
const AZUL = '#004d98';
const GRANATE = '#a50044';
const DORADO = '#d9b779';
const NOTA = { tam: 8.5, sangria: 10 };

function trozo(f: Fragmento): Trozo[] {
  const { texto } = f;
  switch (f.tipo) {
    case 'link':
    case 'text_link': {
      const enlace = enlaceDe(f);
      const destino = destinoOculto(f);
      return [
        { texto, enlace, color: enlace ? AZUL : undefined },
        ...(destino ? [{ texto: ` (${t.chat.destino.replace('{detalle}', () => destino)})`, color: TENUE }] : []),
      ];
    }
    case 'email': {
      const enlace = enlaceSeguro(`mailto:${texto}`);
      return [{ texto, enlace, color: enlace ? AZUL : undefined }];
    }
    case 'bold':
      return [{ texto, fuente: 'negrita' }];
    case 'italic':
    case 'blockquote':
      return [{ texto, fuente: 'cursiva' }];
    case 'code':
    case 'pre':
      return [{ texto, fuente: 'mono' }];
    case 'spoiler':
      return [{ texto: `[${t.documento.oculto}: `, color: TENUE }, { texto }, { texto: ']', color: TENUE }];
    default:
      return [{ texto }];
  }
}

export function escritorPdf({ titulo, lineas, creado, version }: Cabecera, idioma: string, dibujar: Dibujar): Escritor {
  const pdf = new Pdf(dibujar);
  pdf.parrafo([{ texto: titulo, fuente: 'negrita', color: AZUL }], { tam: 18 });
  for (const texto of lineas) pdf.parrafo([{ texto, color: TENUE }], { tam: 9.5 });
  pdf.parrafo(
    [
      { texto: creado, color: TENUE },
      { texto: 'IA', fuente: 'negrita', color: AZUL, enlace: WEB },
      { texto: 'yo', fuente: 'negrita', color: GRANATE, enlace: WEB },
      { texto: ` ${version}`, color: TENUE },
    ],
    { tam: 9.5 },
  );
  // Hasta el final no se sabe si hay más partes.
  const ponerParte = pdf.hueco(9.5);
  pdf.espacio(4);
  pdf.raya(DORADO);
  const separar = crearSeparador((local) => (local === null ? t.chat.sinFecha : diaLargo(local)));

  const adjunto = (a: Entrada['adjuntos'][number], fotos: ReadonlyMap<string, Foto | null>) => {
    const foto = a.foto === null ? undefined : fotos.get(a.foto);
    if (foto) pdf.foto(a.foto!, foto, { sangria: 10 });
    const notas = [a.detalle, foto === null && t.documento.fotoIlegible, a.oculto && enFrase(t.documento.oculto)].filter(Boolean).join(' · ');
    pdf.parrafo([{ texto: a.etiqueta }, { texto: notas && ` (${notas})`, color: TENUE }], NOTA);
  };

  return {
    async anadir(e, fotos) {
      const { m, local } = e;
      const dia = separar(local);
      if (dia) pdf.parrafo([{ texto: dia, fuente: 'negrita', color: TENUE }], { tam: 9.5, antes: 12, centrado: true, mantener: 45 });
      const cuando = local !== null && !m.soloDia ? hora(local) : '';
      if (e.frase !== null) pdf.parrafo([{ texto: [e.frase, cuando].filter(Boolean).join(' · '), color: TENUE }], { tam: 9, antes: 8, centrado: true });
      else {
        const notas = [cuando, ...e.notas].filter(Boolean).join(' · ');
        pdf.parrafo(
          [
            { texto: e.autor, fuente: 'negrita', color: COLORES_PERSONA[e.color] },
            { texto: `  ${notas}`, color: TENUE },
          ],
          { tam: 9.5, antes: 9, mantener: 16 },
        );
      }
      if (e.reenvio) pdf.parrafo([{ texto: e.reenvio, fuente: 'cursiva', color: TENUE }], NOTA);
      if (e.respuesta) {
        const { autor, texto } = e.respuesta;
        const antes = autor === null ? '' : `${t.documento.enRespuesta.replace('{detalle}', () => autor)}: `;
        pdf.parrafo([{ texto: antes, fuente: 'negrita', color: TENUE }, { texto, color: TENUE }], NOTA);
      }
      for (const a of e.adjuntos) adjunto(a, fotos);
      if (m.texto.length && e.frase === null) pdf.parrafo(m.texto.flatMap(trozo), { sangria: 10 });
      for (const { titulo: suyo, lineas: suyas } of e.especiales) {
        if (suyo) pdf.parrafo([{ texto: suyo, fuente: 'negrita', color: TENUE }], { ...NOTA, mantener: 14 });
        if (suyas.length) pdf.parrafo([{ texto: suyas.join('\n') }], { tam: 9.5, sangria: 10 });
      }
      if (e.reacciones) pdf.parrafo([{ texto: `${t.chat.reacciones}: ${e.reacciones}`, color: TENUE }], NOTA);
      await pdf.vaciar();
    },
    cerrar(parte) {
      const suya = nombreDeParte(parte);
      const corto = [...titulo].length > 60 ? `${[...titulo].slice(0, 60).join('')}…` : titulo;
      const pie = suya === null ? corto : `${corto} · ${t.documento.parte.replace('{n}', numero(parte.numero))}`;
      return pdf.cerrar(
        titulo,
        idioma,
        new Date(),
        (pagina, total) => [
          [{ texto: pie, color: TENUE }],
          [{ texto: t.documento.pagina.replace('{a}', numero(pagina)).replace('{b}', numero(total)), color: TENUE }],
        ],
        () => suya !== null && ponerParte([{ texto: suya, fuente: 'negrita', color: TENUE }]),
      );
    },
  };
}
