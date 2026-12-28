import { diaLargo, hora, t } from '../i18n/indice.ts';
import { enlaceDe } from '../modelo/enlaces.ts';
import type { Fragmento } from '../modelo/tipos.ts';
import { crearSeparador, type Cabecera, type Entrada, type Escritor } from './entrada.ts';
import { WEB } from '../version.ts';

/** Texto sin formato: los enlaces llevan detrás su dirección, y lo oculto va marcado. */
export const textoPlano = (texto: Fragmento[]): string =>
  texto
    .map((f) => {
      if (f.tipo === 'spoiler') return `[${t.documento.oculto}: ${f.texto}]`;
      const href = f.tipo === 'text_link' ? enlaceDe(f) : null;
      return href ? `${f.texto} (${href})` : f.texto;
    })
    .join('');

export const adjuntoPlano = ({ etiqueta, detalle, oculto }: Entrada['adjuntos'][number]): string =>
  `${etiqueta}${detalle ? ` (${detalle})` : ''}${oculto ? ` [${t.documento.oculto}]` : ''}`;

export const especialPlano = ({ titulo, lineas }: Entrada['especiales'][number]): string => [titulo && `${titulo}:`, ...lineas].filter(Boolean).join('\n');

/** Junta los trozos en bloques: una cadena por mensaje sería lenta con muchos miles. */
export function crearAcumulador(tipo: string) {
  const partes: Blob[] = [];
  let actual: string[] = [];
  let ocupa = 0;
  const pasar = () => {
    partes.push(new Blob([actual.join('')]));
    actual = [];
    ocupa = 0;
  };
  return {
    anadir(texto: string) {
      actual.push(texto);
      if ((ocupa += texto.length) > 1_000_000) pasar();
    },
    cerrar(): Blob {
      pasar();
      return new Blob(partes, { type: tipo });
    },
  };
}

const FIN = '\r\n';
const conFinales = (texto: string): string => texto.replace(/\r\n?|\n/g, FIN);

export function escritorTxt({ titulo, lineas, creado, version }: Cabecera): Escritor {
  const salida = crearAcumulador('text/plain;charset=utf-8');
  salida.anadir(conFinales([titulo, '='.repeat(Math.min(72, [...titulo].length)), ...lineas, `${creado}IAyo ${version} (${WEB})`, ''].join('\n')));
  const separar = crearSeparador((local) => (local === null ? t.chat.sinFecha : diaLargo(local)));
  return {
    anadir(e) {
      const { m, local } = e;
      const dia = separar(local);
      if (dia) salida.anadir(`${FIN}--- ${dia} ---${FIN}`);
      const cuando = local !== null && !m.soloDia ? `[${hora(local)}] ` : '';
      const bloque = [e.frase === null ? `${cuando}${e.autor}${e.notas.length ? ` (${e.notas.join(', ')})` : ''}:` : `${cuando}* ${e.frase}`];
      if (e.reenvio) bloque.push(`[${e.reenvio}]`);
      if (e.respuesta) bloque.push(`[${e.respuesta.autor === null ? e.respuesta.texto : `${t.documento.enRespuesta.replace('{detalle}', () => e.respuesta!.autor!)}: ${e.respuesta.texto}`}]`);
      bloque.push(...e.adjuntos.map((a) => `[${adjuntoPlano(a)}]`));
      if (m.texto.length && e.frase === null) bloque.push(textoPlano(m.texto));
      bloque.push(...e.especiales.map(especialPlano));
      if (e.reacciones) bloque.push(`[${t.chat.reacciones}: ${e.reacciones}]`);
      salida.anadir(conFinales(`\n${bloque.join('\n')}\n`));
    },
    cerrar: () => salida.cerrar(),
  };
}

/** Sin esta marca al principio, Excel no reconoce UTF-8 y estropea acentos, eñes y el euro. */
const BOM = '\ufeff';
/** Lo que una hoja de cálculo podría ejecutar como fórmula. */
const FORMULA = /^[\s\u0000-\u001f]*[=+\-@\uff1d\uff0b\uff0d\uff20]|^[\t\r\n]/;

/** Una celda. Con un apóstrofo delante, Excel la trata como texto. */
export function celda(valor: string | number | null): string {
  if (valor === null || valor === '') return '';
  // Con punto, Excel en español tomaría «12.5» por una fecha.
  if (typeof valor === 'number') return String(valor).replace('.', ',');
  const seguro = FORMULA.test(valor) ? `'${valor}` : valor;
  return /[";\r\n']/.test(seguro) || seguro !== seguro.trim() ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

const zona = (desfase: number): string => {
  const minutos = Math.abs(desfase);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `UTC${desfase < 0 ? '-' : '+'}${dos(Math.floor(minutos / 60))}:${dos(minutos % 60)}`;
};
const enIso = (local: number): string => new Date(local * 1000).toISOString();

/** Filas separadas por punto y coma, como espera Excel en español. */
export function crearCsv() {
  const salida = crearAcumulador('text/csv;charset=utf-8');
  salida.anadir(BOM);
  return {
    fila: (valores: (string | number | null)[]) => salida.anadir(`${valores.map(celda).join(';')}${FIN}`),
    cerrar: () => salida.cerrar(),
  };
}

/** Una fila por mensaje. */
export function escritorCsv(): Escritor {
  const { fila, cerrar } = crearCsv();
  fila(t.documento.columnas);
  return {
    anadir({ m, local, autor, frase, respuesta, reenvio, adjuntos, especiales, reacciones }) {
      fila([
        m.id,
        local === null ? null : enIso(local).slice(0, 10),
        local === null || m.soloDia ? null : enIso(local).slice(11, 19),
        m.desfase === null || local === null ? null : zona(m.desfase),
        t.documento.clases[m.clase],
        autor || (m.remitente?.nombre ?? null),
        m.remitente?.id ?? null,
        frase ?? textoPlano(m.texto),
        m.respuestaA ? (m.respuestaA.id ?? respuesta!.texto) : null,
        reenvio && (m.reenvio!.de.nombre ?? t.sinNombre.cuenta),
        m.editado === null ? null : enIso(m.editado + (m.desfase ?? 0) * 60).slice(0, 19).replace('T', ' '),
        adjuntos.map(adjuntoPlano).join('\n'),
        especiales.map(especialPlano).join('\n'),
        reacciones,
      ]);
    },
    cerrar,
  };
}
