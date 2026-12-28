import type { Entrada } from '../exportar/entrada.ts';
import { Pdf, type Dibujar, type Trozo } from '../exportar/pdf.ts';
import { dia, diaHora, numero, rangoDeDias, t, tamano } from '../i18n/indice.ts';
import type { Fragmento } from '../modelo/tipos.ts';
import { nombrePersona } from '../ui/lector.ts';
import { VERSION, WEB } from '../version.ts';
import { idMensaje, limitesDe, zonaDe } from './comun.ts';
import type { AdjuntoInforme, ArchivoInforme, DatosInforme } from './tipos.ts';

const TENUE = '#5b6178';
const AZUL = '#004d98';
const GRANATE = '#a50044';
const DORADO = '#d9b779';
/** Mensajes que se citan en una celda; los demás están en `manifest.json`. */
const CITAS = 12;

const tenue = (texto: string): Trozo => ({ texto, color: TENUE });
const mono = (texto: string): Trozo => ({ texto, fuente: 'mono' });
const fallo = (texto: string): Trozo => ({ texto, color: GRANATE });
const con = (texto: string, detalle: string): string => texto.replace('{detalle}', () => detalle);

function citas(mensajes: number[]): string {
  const primeras = mensajes.slice(0, CITAS).map(idMensaje).join(', ');
  return mensajes.length > CITAS ? `${primeras} ${con(t.informe.yMas, numero(mensajes.length - CITAS))}` : primeras;
}

/** Sin enlaces que se puedan pulsar: un informe puede citar direcciones peligrosas. */
function fragmento(f: Fragmento): Trozo[] {
  const { texto } = f;
  if (f.tipo === 'text_link' && f.enlace && f.enlace !== texto) return [{ texto }, tenue(` (${con(t.informe.llevaA, f.enlace)})`)];
  if (f.tipo === 'spoiler') return [tenue(`[${t.documento.oculto}: `), { texto }, tenue(']')];
  if (f.tipo === 'code' || f.tipo === 'pre') return [mono(texto)];
  return [{ texto, fuente: f.tipo === 'bold' ? 'negrita' : f.tipo === 'italic' ? 'cursiva' : undefined }];
}

export class PdfInforme {
  private readonly pdf: Pdf;
  private readonly d: DatosInforme;
  private readonly parte: { numero: number; total: number };
  private fila: ((celdas: Trozo[][]) => void) | null = null;
  private apartado = 0;

  constructor(datos: DatosInforme, dibujar: Dibujar, parte: { numero: number; total: number }) {
    this.pdf = new Pdf(dibujar, { apaisado: true });
    this.d = datos;
    this.parte = parte;
    // En las partes siguientes, la numeración continúa donde quedó: origen y participantes van en la primera.
    if (parte.numero > 1) this.apartado = 2;
    const { pdf } = this;
    pdf.parrafo([{ texto: t.informe.titulo, fuente: 'negrita', color: AZUL }], { tam: 20 });
    pdf.parrafo([{ texto: datos.titulo, fuente: 'negrita' }], { tam: 12 });
    const cual = parte.total > 1 ? ` · ${t.informe.parte.replace('{a}', numero(parte.numero)).replace('{b}', numero(parte.total))}` : '';
    pdf.parrafo(
      [
        tenue(con(t.informe.creado, this.fechaDelEquipo())),
        { texto: 'IA', fuente: 'negrita', color: AZUL },
        { texto: 'yo', fuente: 'negrita', color: GRANATE },
        tenue(` Gram ${VERSION} (${WEB.replace(/^https:\/\//, '')})${cual}`),
      ],
      { tam: 9 },
    );
    pdf.espacio(4);
    pdf.raya(DORADO);
  }

  /** La hora del equipo, con su zona: es la única que se conoce. */
  private fechaDelEquipo(): string {
    const { generado } = this.d;
    const desfase = -generado.getTimezoneOffset();
    return `${diaHora(Math.floor(generado.getTime() / 1000) + desfase * 60)} (${zonaDe(desfase)})`;
  }

  private titulo(texto: string, nota?: string): void {
    this.pdf.parrafo([{ texto: `${++this.apartado}. ${texto}`, fuente: 'negrita', color: AZUL }], { tam: 13, antes: 16, mantener: 60 });
    if (nota) this.pdf.parrafo([tenue(nota)], { tam: 8.5, mantener: 30 });
    this.pdf.espacio(4);
  }

  portada(): void {
    const { d, pdf } = this;
    const { origen: o } = d;
    const textos = t.informe;
    pdf.parrafo([{ texto: textos.aviso }], { tam: 9.5, antes: 4 });

    this.titulo(textos.origen);
    const fila = pdf.tabla([{ titulo: '', ancho: 1.3 }, { titulo: '', ancho: 5 }], { tam: 9, encabezado: false });
    const dato = (nombre: string, ...valor: Trozo[]) => fila([[{ texto: nombre, fuente: 'negrita', color: TENUE }], valor]);
    if (o.tipo === 'zip') {
      dato(textos.zip, { texto: o.nombre ?? '' });
      dato(textos.tamanoZip, { texto: this.peso(o.tamano!) });
      dato(textos.huellaZip, mono(o.sha256!));
    } else dato(textos.abierto, { texto: textos.sinHuella });
    const datos = d.archivos.filter((a) => a.uso === 'datos');
    if (datos.length === 1) {
      const [a] = datos as [ArchivoInforme];
      dato(textos.datos, { texto: `${a.ruta} (${this.peso(a.tamano)})` });
      dato(textos.huellaDatos, a.sha256 === null ? fallo(textos.ilegible) : mono(a.sha256));
    } else dato(textos.datos, { texto: con(textos.paginas, numero(datos.length)) });
    dato(textos.formato, { texto: textos.formatos[o.formato] });
    dato(textos.zona, { texto: o.zonas.join(', ') || textos.sinZona });
    dato(textos.chat, { texto: [t.tipos[d.tipo], d.idChat === null ? textos.sinIdentificador : con(textos.identificador, d.idChat)].join(' · ') });
    dato(textos.mensajes, { texto: `${numero(d.mensajes)} (${con(textos.deServicio, numero(d.servicio))})` });
    if (d.primera !== null && d.ultima !== null) dato(textos.fechas, { texto: rangoDeDias(d.primera, d.ultima) });
    for (const aviso of d.avisos) dato(textos.avisoFila, { texto: aviso });

    this.titulo(textos.participantes, o.formato === 'html' ? textos.participantesHtml : textos.notaParticipantes);
    const personas = pdf.tabla([
      { titulo: textos.columnas.nombre, ancho: 4 },
      { titulo: textos.columnas.identificador, ancho: 2.5 },
      { titulo: textos.columnas.mensajes, ancho: 1.2 },
      { titulo: textos.columnas.primero, ancho: 1.5 },
    ]);
    for (const p of d.participantes) personas([[{ texto: nombrePersona(p) }], [p.id === null ? tenue(textos.noConsta) : mono(p.id)], [{ texto: numero(p.mensajes) }], [{ texto: p.primero ? idMensaje(p.primero) : '–' }]]);
    if (!d.participantes.length) pdf.parrafo([tenue(t.analisis.ninguno)], { tam: 9 });
  }

  private readonly peso = (bytes: number): string => `${numero(bytes)} bytes${bytes >= 1000 ? `, ${tamano(bytes)}` : ''}`;

  empezarCronologia(desde: number, hasta: number): void {
    const textos = t.informe;
    const cuales = this.parte.total > 1 ? ` ${textos.tramo.replace('{a}', idMensaje(desde)).replace('{b}', idMensaje(hasta))}` : '';
    this.titulo(textos.cronologia, `${this.d.conTexto ? textos.notaCronologia : `${textos.notaCronologia} ${textos.limites.sinTexto}`}${cuales}`);
    this.fila = this.pdf.tabla([
      { titulo: textos.columnas.mensaje, ancho: 1.05 },
      { titulo: textos.columnas.fecha, ancho: 1.5 },
      { titulo: textos.columnas.autor, ancho: 1.7 },
      { titulo: textos.columnas.contenido, ancho: 5.6 },
      { titulo: textos.columnas.adjuntos, ancho: 2.6 },
    ]);
  }

  mensaje(cual: number, e: Entrada, adjuntos: AdjuntoInforme[], respondeA: number | null): void {
    const { m, local } = e;
    const textos = t.informe;
    const { conTexto } = this.d;
    const bloques: Trozo[][] = [];
    if (m.clase === 'servicio') bloques.push([tenue(`${textos.servicio}: `), { texto: conTexto ? e.frase! : m.servicio?.accion.replaceAll('_', ' ') || textos.sinTexto, fuente: 'cursiva' }]);
    else if (m.clase === 'no_admitido') bloques.push([{ texto: e.frase!, fuente: 'cursiva' }]);
    if (e.reenvio) bloques.push([tenue(e.reenvio)]);
    if (m.respuestaA) {
      const { id, chat } = m.respuestaA;
      const donde = respondeA !== null ? idMensaje(respondeA) : id === null || chat !== null ? t.chat.otroChat : con(textos.respuestaPerdida, String(id));
      bloques.push([tenue(con(textos.respondeA, donde))]);
    }
    if (conTexto) {
      if (m.texto.length && e.frase === null) bloques.push(m.texto.flatMap(fragmento));
      for (const { titulo, lineas } of e.especiales) bloques.push([{ texto: titulo && `${titulo}\n`, fuente: 'negrita', color: TENUE }, { texto: lineas.join('\n') }]);
    } else if (m.texto.length && e.frase === null) bloques.push([tenue(textos.sinTexto)]);
    if (e.notas.length) bloques.push([tenue(e.notas.join(' · '))]);
    if (e.reacciones) bloques.push([tenue(`${t.chat.reacciones}: ${e.reacciones}`)]);
    const fecha = local === null ? [tenue(t.chat.sinFecha)] : [{ texto: m.soloDia ? dia(local) : diaHora(local) }];
    this.fila!([
      [{ texto: idMensaje(cual), fuente: 'negrita' }, tenue(`\n${con(textos.id, String(m.id))}`)],
      fecha,
      [{ texto: m.clase === 'mensaje' ? e.autor : m.remitente ? nombrePersona(m.remitente) : '–' }],
      bloques.flatMap((b, i) => (i ? [{ texto: '\n' }, ...b] : b)),
      adjuntos.flatMap((a, i) => [{ texto: `${i ? '\n' : ''}${t.chat.clase[a.clase]}: ` }, a.archivo === null ? fallo(textos.falta) : { texto: a.archivo, fuente: 'negrita' as const }]),
    ]);
  }

  vaciar(): Promise<void> {
    return this.pdf.vaciar();
  }

  /** Lo que va después de la cronología, en la última parte. */
  anexos(): void {
    const { d, pdf } = this;
    const textos = t.informe;
    const { columnas } = textos;
    const nada = () => pdf.parrafo([tenue(t.analisis.ninguno)], { tam: 9 });
    const porId = new Map(d.archivos.map((a) => [a.id, a]));

    this.titulo(textos.adjuntos, textos.notaAdjuntos);
    if (d.adjuntos.length) {
      const fila = pdf.tabla([
        { titulo: columnas.mensaje, ancho: 1 },
        { titulo: columnas.tipo, ancho: 1.3 },
        { titulo: columnas.nombre, ancho: 4 },
        { titulo: columnas.estado, ancho: 3.6 },
        { titulo: columnas.archivo, ancho: 1 },
      ]);
      for (const a of d.adjuntos) {
        const ruta = a.archivo === null ? a.ruta : porId.get(a.archivo)!.ruta;
        fila([
          [{ texto: idMensaje(a.mensaje) }],
          [{ texto: t.chat.clase[a.clase] }],
          a.nombre || ruta ? [{ texto: a.nombre || ruta! }] : [tenue(t.faltan.sinNombre)],
          a.estado === 'disponible' ? [{ texto: textos.disponible }] : [fallo(`${textos.falta}. `), { texto: t.faltan.motivos[a.estado] }],
          [{ texto: a.archivo ?? '–' }],
        ]);
      }
    } else nada();

    this.titulo(textos.inventario, [textos.notaInventario, d.origen.ajenos ? con(textos.ajenos, numero(d.origen.ajenos)) : ''].filter(Boolean).join(' '));
    const fila = pdf.tabla([
      { titulo: columnas.archivo, ancho: 0.75 },
      { titulo: columnas.ruta, ancho: 2.6 },
      { titulo: columnas.tamano, ancho: 1 },
      { titulo: columnas.sha256, ancho: 4.55 },
      { titulo: columnas.citas, ancho: 2.1 },
    ], { tam: 7.5 });
    for (const a of d.archivos) {
      const uso = a.uso === 'adjunto' ? '' : textos.usos[a.uso];
      fila([
        [{ texto: a.id, fuente: 'negrita' }],
        [{ texto: a.ruta }],
        [{ texto: numero(a.tamano) }],
        [a.sha256 === null ? fallo(textos.ilegible) : mono(a.sha256)],
        [{ texto: citas(a.mensajes) }, ...(uso ? [tenue(`${a.mensajes.length ? '\n' : ''}${uso}`)] : [])],
      ]);
    }

    this.titulo(textos.referencias, textos.notaReferencias);
    if (d.referencias.length) {
      const suya = pdf.tabla([
        { titulo: columnas.tipo, ancho: 1.3 },
        // Lo justo para un SHA-256 en una línea.
        { titulo: columnas.valor, ancho: 4.6 },
        { titulo: columnas.mensajes, ancho: 1.5 },
        ...(d.conTexto ? [{ titulo: columnas.contexto, ancho: 3.6 }] : []),
      ]);
      for (const r of d.referencias) {
        const valor = [mono(r.valor), ...(r.oculta ? [tenue(`\n${textos.oculta}`)] : [])];
        suya([[{ texto: textos.tipos[r.tipo] }], valor, [{ texto: citas(r.mensajes) }], ...(d.conTexto ? [[{ texto: r.contexto ?? '' }]] : [])]);
      }
    } else nada();

    this.titulo(textos.tituloLimites);
    for (const limite of limitesDe(d)) pdf.parrafo([{ texto: '•  ', color: DORADO, fuente: 'negrita' }, { texto: limite }], { tam: 9.5, antes: 3 });
  }

  cerrar(idioma: string): Promise<Blob> {
    const { titulo, generado } = this.d;
    const corto = [...titulo].length > 60 ? `${[...titulo].slice(0, 60).join('')}…` : titulo;
    const { numero: suya, total } = this.parte;
    const pie = [t.informe.titulo, corto, total > 1 && t.documento.parte.replace('{n}', numero(suya))].filter(Boolean).join(' · ');
    return this.pdf.cerrar(`${t.informe.titulo}: ${titulo}`, idioma, generado, (pagina, paginas) => [
      [tenue(pie)],
      [tenue(t.documento.pagina.replace('{a}', numero(pagina)).replace('{b}', numero(paginas)))],
    ]);
  }
}
