import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { diaHora, duracion, hora, numero, plural, t, tamano } from '../../i18n/indice.ts';
import { enlaceDe, enlaceSeguro } from '../../modelo/enlaces.ts';
import { localDe } from '../../modelo/mensajes.ts';
import { tramosDe } from '../../modelo/texto.ts';
import type { Adjunto, Elemento, Fragmento, Mensaje, Situado } from '../../modelo/tipos.ts';
import { Icono, conAyuda } from '../iconos.tsx';
import { colorDe, extractoDe, fraseDeServicio, iniciales, nombrePersona } from '../lector.ts';
import { IconoDe, Previa, Reproductor, formatoDe } from './medios.tsx';

/** Texto con lo buscado marcado. */
export function Resaltado({ texto, palabras }: { texto: string; palabras: string[] }) {
  const tramos = tramosDe(texto, palabras);
  if (!tramos.length) return <>{texto}</>;
  const partes: ComponentChildren[] = [];
  let fin = 0;
  for (const [a, b] of tramos) {
    partes.push(texto.slice(fin, a), <mark key={a}>{texto.slice(a, b)}</mark>);
    fin = b;
  }
  partes.push(texto.slice(fin));
  return <>{partes}</>;
}

const servidorDe = (enlace: string): string => {
  const { protocol, host, pathname } = new URL(enlace);
  return protocol === 'mailto:' ? pathname : host.replace(/^www\./, '');
};

function Enlace({ href, children, oculto }: { href: string; children: ComponentChildren; oculto?: string | null }) {
  return (
    <>
      <a href={href} target="_blank" rel="noopener noreferrer" title={href}>
        {children}
      </a>
      {oculto && <span class="tenue"> ({t.chat.destino.replace('{detalle}', () => oculto)})</span>}
    </>
  );
}

function Oculto({ children, texto }: { children: ComponentChildren; texto: string }) {
  const [visto, setVisto] = useState(false);
  if (visto) return <span class="spoiler visto">{children}</span>;
  // El texto real no está en la página hasta mostrarlo: así tampoco lo lee en alto un lector de pantalla.
  return (
    <button type="button" class="spoiler" aria-label={t.chat.mostrarOculto} onClick={() => setVisto(true)}>
      {'▒'.repeat(Math.min(24, Math.max(3, texto.length)))}
    </button>
  );
}

function Trozo({ f, palabras }: { f: Fragmento; palabras: string[] }) {
  const texto = <Resaltado texto={f.texto} palabras={palabras} />;
  switch (f.tipo) {
    case 'link':
    case 'text_link': {
      const href = enlaceDe(f);
      if (href === null) return texto;
      // «banco.es» puede llevar a otro sitio: se dice a cuál.
      const aparente = f.tipo === 'text_link' && /^\S+\.\S+$/.test(f.texto.trim()) ? enlaceSeguro(f.texto) : null;
      const destino = servidorDe(href);
      return (
        <Enlace href={href} oculto={aparente && servidorDe(aparente) !== destino ? destino : null}>
          {texto}
        </Enlace>
      );
    }
    case 'email': {
      const href = enlaceSeguro(`mailto:${f.texto}`);
      return href ? <Enlace href={href}>{texto}</Enlace> : texto;
    }
    case 'bold':
      return <strong>{texto}</strong>;
    case 'italic':
      return <em>{texto}</em>;
    case 'underline':
      return <u>{texto}</u>;
    case 'strikethrough':
      return <s>{texto}</s>;
    case 'code':
      return <code>{texto}</code>;
    case 'pre':
      return <pre tabIndex={0}>{texto}</pre>;
    case 'blockquote':
      return <blockquote>{texto}</blockquote>;
    case 'spoiler':
      return <Oculto texto={f.texto}>{texto}</Oculto>;
    case 'mention':
    case 'mention_name':
    case 'hashtag':
    case 'cashtag':
    case 'bot_command':
    case 'phone':
      return <span class="mencion">{texto}</span>;
    default:
      return texto;
  }
}

/** Solo ocupa memoria con los archivos cercanos a lo que se ve. El hueco no cambia, para no mover lo demás. */
function Cercano({ clase, estilo, conservar = false, children }: { clase: string; estilo?: Record<string, string>; conservar?: boolean; children: () => ComponentChildren }) {
  const caja = useRef<HTMLDivElement>(null);
  const [cerca, setCerca] = useState(false);
  useEffect(() => {
    const observador = new IntersectionObserver(
      ([e]) => {
        if (e!.isIntersecting || !conservar) setCerca(e!.isIntersecting);
      },
      { root: caja.current!.closest('.conversacion'), rootMargin: '600px 0px' },
    );
    observador.observe(caja.current!);
    return () => observador.disconnect();
  }, []);
  return (
    <div ref={caja} class={clase} style={estilo}>
      {cerca && children()}
    </div>
  );
}

export interface AccionesArchivo {
  alVer: (ruta: string) => void;
  alDescargar: (elemento: Elemento) => void;
  /** Si está en la papelera de la galería. */
  oculto: (ruta: string) => boolean;
  alRestaurar: (ruta: string) => void;
}

function Archivo({ a, m, posicion, palabras, alVer, alDescargar, oculto, alRestaurar }: { a: Adjunto; m: Mensaje; posicion: number; palabras: string[] } & AccionesArchivo) {
  const [mostrado, setMostrado] = useState(!a.spoiler);
  const { ruta, clase } = a;
  const nombre = a.nombre ?? t.chat.clase[clase];
  const etiqueta = [t.chat.clase[clase], a.nombre].filter(Boolean).join(': ');
  if (a.estado !== 'disponible' || ruta === null) {
    const estado = a.estado === 'disponible' ? 'no_encontrado' : a.estado;
    return (
      <p class="archivo falta">
        <IconoDe clase={clase} />
        <span>
          <Resaltado texto={etiqueta} palabras={palabras} />
          <span class="tenue">{t.chat.noDisponible.replace('{detalle}', t.faltan.motivos[estado].toLowerCase())}</span>
        </span>
      </p>
    );
  }
  if (oculto(ruta)) {
    return (
      <p class="archivo falta" data-prueba="en-papelera">
        <Icono nombre="papelera" />
        <span>
          {etiqueta}
          <span class="tenue">{t.chat.enPapelera}</span>
        </span>
        <button type="button" class="boton" aria-label={t.papelera.restaurarNombre.replace('{detalle}', () => nombre)} onClick={() => alRestaurar(ruta)}>
          {t.papelera.restaurar}
        </button>
      </p>
    );
  }
  const elemento: Elemento = {
    ruta,
    clase,
    nombre,
    tamano: a.tamano ?? 0,
    mensajes: 1,
    duracion: a.duracion,
    miniatura: a.miniatura?.estado === 'disponible' ? a.miniatura.ruta : null,
    spoiler: a.spoiler,
    posicion,
    fecha: m.fecha,
    desfase: m.desfase,
  };
  const formato = formatoDe(elemento);
  if (formato === 'otro' || formato === 'audio') {
    const titulo = [a.interprete, a.titulo].filter(Boolean).join(' – ') || (clase === 'voz' ? t.chat.clase.voz : nombre);
    return (
      <div class="archivo">
        <IconoDe clase={clase} />
        <span>
          <span class="archivo-nombre">
            <Resaltado texto={titulo} palabras={palabras} />
          </span>
          <span class="tenue">{[a.tamano !== null && tamano(a.tamano), a.duracion !== null && duracion(a.duracion)].filter(Boolean).join(' · ')}</span>
        </span>
        <button type="button" class="redondo" {...conAyuda(t.galeria.descargar.replace('{detalle}', () => nombre))} onClick={() => alDescargar(elemento)}>
          <Icono nombre="descargar" />
        </button>
        {formato === 'audio' && (
          <Cercano clase="archivo-audio" conservar>
            {() => <Reproductor elemento={elemento} />}
          </Cercano>
        )}
      </div>
    );
  }
  const conMedidas = a.ancho && a.alto ? Math.min(2.2, Math.max(0.6, a.ancho / a.alto)) : 4 / 3;
  const proporcion = clase === 'pegatina' || clase === 'videomensaje' ? 1 : conMedidas;
  return (
    <button
      type="button"
      class={`imagen ${clase}`}
      style={{ aspectRatio: String(proporcion) }}
      aria-label={mostrado ? t.galeria.ver.replace('{detalle}', () => etiqueta) : t.chat.mostrarArchivo}
      onClick={() => (mostrado ? alVer(ruta) : setMostrado(true))}
    >
      {mostrado ? (
        <Cercano clase="imagen-previa">{() => <Previa elemento={elemento} />}</Cercano>
      ) : (
        <span class="tenue">{t.galeria.spoiler}</span>
      )}
      {mostrado && (clase === 'video' || clase === 'videomensaje' || clase === 'gif') && (
        <span class="imagen-icono">
          <Icono nombre="reproducir" />
        </span>
      )}
      {a.duracion !== null && a.duracion > 0 && <span class="tarjeta-duracion">{duracion(a.duracion)}</span>}
    </button>
  );
}

function Cita({ respuesta, original, alIr }: { respuesta: NonNullable<Mensaje['respuestaA']>; original: Situado | undefined; alIr: (posicion: number) => void }) {
  if (respuesta.id === null || respuesta.chat !== null) return <p class="cita tenue">{t.chat.otroChat}</p>;
  if (!original) return <p class="cita tenue">{t.chat.respuestaPerdida}</p>;
  const { mensaje, posicion } = original;
  return (
    <button type="button" class={`cita${mensaje.remitente ? ` persona-${colorDe(mensaje.remitente)}` : ''}`} title={t.chat.respondeA} onClick={() => alIr(posicion)}>
      <span class="cita-nombre cortado">{nombrePersona(mensaje.remitente)}</span>
      <span class="cortado">{extractoDe(mensaje, []).replaceAll('\n', ' ')}</span>
    </button>
  );
}

function Encuesta({ e, palabras }: { e: NonNullable<Mensaje['encuesta']>; palabras: string[] }) {
  const votos = e.respuestas.reduce((n, r) => n + r.votos, 0);
  return (
    <div class="especial">
      <p class="tenue">{[t.chat.encuesta, e.cerrada && t.chat.cerrada].filter(Boolean).join(' · ')}</p>
      <p>
        <strong>
          <Resaltado texto={e.pregunta} palabras={palabras} />
        </strong>
      </p>
      <ul class="encuesta">
        {e.respuestas.map((r, i) => (
          <li key={i}>
            <span>
              <Resaltado texto={r.texto} palabras={palabras} />
              {r.elegida && <span class="tenue"> ({t.chat.tuVoto})</span>}
            </span>
            <span class="tenue">{plural(t.chat.votos, r.votos)}</span>
            <span class="encuesta-barra" style={{ width: `${votos ? (r.votos / votos) * 100 : 0}%` }} />
          </li>
        ))}
      </ul>
      <p class="tenue">{plural(t.chat.votantes, e.votantes)}</p>
    </div>
  );
}

const objeto = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const texto = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** Sorteos, facturas y juegos: lo que se entiende sin conocer todos sus campos. */
function Extra({ extra }: { extra: Record<string, unknown> }) {
  const factura = objeto(extra['invoice_information']);
  const lineas: [titulo: string, detalle: string][] = [];
  if (factura) lineas.push([t.chat.factura, [factura['title'], factura['description'], factura['amount'], factura['currency']].map(texto).filter(Boolean).join(' · ')]);
  if (extra['game_title'] !== undefined) lineas.push([t.chat.juego, [extra['game_title'], extra['game_description']].map(texto).filter(Boolean).join(' · ')]);
  if (extra['giveaway_information'] !== undefined || extra['giveaway_results'] !== undefined || extra['giveaway'] !== undefined) lineas.push([t.chat.sorteo, texto(extra['giveaway'])]);
  if (texto(extra['media'])) lineas.push(['', texto(extra['media'])]);
  return (
    <>
      {lineas.map(([titulo, detalle]) => (
        <div class="especial" key={titulo}>
          {titulo && <p class="tenue">{titulo}</p>}
          {detalle && <p class="texto">{detalle}</p>}
        </div>
      ))}
      {extra['rich_message'] !== undefined && <p class="tenue pequeno">{t.chat.enriquecido}</p>}
    </>
  );
}

function Botones({ filas }: { filas: Mensaje['botones'] }) {
  return (
    <div class="botones-bot" role="group" aria-label={t.chat.botones}>
      {filas.map((fila, i) => (
        <div key={i}>
          {fila.map((b, n) => {
            const href = b.tipo === 'url' && b.dato ? enlaceSeguro(b.dato) : null;
            return href ? (
              <a key={n} href={href} target="_blank" rel="noopener noreferrer" title={href}>
                {b.texto}
              </a>
            ) : (
              <span key={n}>{b.texto}</span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Reacciones({ lista }: { lista: Mensaje['reacciones'] }) {
  return (
    <ul class="reacciones" aria-label={t.chat.reacciones}>
      {lista.map((r, i) => {
        const quienes = r.recientes.map((x) => nombrePersona(x.persona)).join(', ');
        return (
          <li key={i} title={quienes || undefined}>
            {r.emoji ?? (r.tipo === 'paid' ? '⭐' : <span role="img" aria-label={t.chat.reaccionPropia}><Icono nombre="pegatina" /></span>)} {numero(r.cantidad)}
          </li>
        );
      })}
    </ul>
  );
}

export interface PropsMensaje extends AccionesArchivo {
  m: Mensaje;
  posicion: number;
  total: number;
  seguido: boolean;
  propio: boolean;
  destacado: boolean;
  marcado: boolean;
  palabras: string[];
  original: Situado | undefined;
  alIr: (posicion: number) => void;
  /** Ir a un mensaje por su identificador, como el que se fijó. */
  alIrA: (id: number) => void;
  alMarcar: (id: number, si: boolean) => void;
}

export function VistaMensaje({ m, posicion, total, seguido, propio, destacado, marcado, palabras, original, alIr, alIrA, alMarcar, ...archivos }: PropsMensaje) {
  const local = localDe(m);
  const comunes = { 'data-posicion': posicion, tabIndex: -1, 'aria-posinset': posicion + 1, 'aria-setsize': total };
  const estrella = (
    <button type="button" class="redondo estrella" aria-pressed={marcado} {...conAyuda(marcado ? t.chat.desmarcar : t.chat.marcar)} onClick={() => alMarcar(m.id, !marcado)}>
      <Icono nombre="estrella" />
    </button>
  );
  const adjuntos = m.adjuntos.map((a, i) => <Archivo key={i} a={a} m={m} posicion={posicion} palabras={palabras} {...archivos} />);
  const cuando = local !== null && !m.soloDia && (
    <time dateTime={new Date(m.fecha! * 1000).toISOString()} title={diaHora(local)}>
      {hora(local)}
    </time>
  );

  if (m.clase !== 'mensaje') {
    const fijado = m.servicio?.accion === 'pin_message' && typeof m.extra?.['message_id'] === 'number' ? m.extra['message_id'] : null;
    return (
      <article {...comunes} class={destacado ? 'servicio destacado' : 'servicio'}>
        <p lang={m.servicio?.texto ? 'en' : undefined}>
          {m.clase === 'no_admitido' ? t.chat.noAdmitido : <Resaltado texto={fraseDeServicio(m)} palabras={palabras} />}
          {fijado !== null && (
            <button type="button" class="enlace" onClick={() => alIrA(fijado)}>
              {t.chat.irAlMensaje}
            </button>
          )}
          {cuando && <> · {cuando}</>}
        </p>
        {estrella}
        {adjuntos}
      </article>
    );
  }

  const quien = m.remitente;
  const color = quien ? `persona-${colorDe(quien)}` : '';
  return (
    <article {...comunes} class={['mensaje', color, seguido && 'seguido', propio && 'propio', destacado && 'destacado'].filter(Boolean).join(' ')}>
      {!propio && (
        <span class="avatar" aria-hidden="true">
          {!seguido && iniciales(quien)}
        </span>
      )}
      <div class="globo">
        <header class={seguido ? 'solo-lectores' : ''}>
          <strong class="autor">
            <Resaltado texto={nombrePersona(quien)} palabras={palabras} />
          </strong>
          {m.firma && <span class="tenue">{m.firma}</span>}
          {m.bot && <span class="tenue">{t.chat.via.replace('{detalle}', () => m.bot!)}</span>}
        </header>
        {m.reenvio && (
          <p class="reenvio">
            {t.chat.reenviado.replace('{detalle}', () => nombrePersona(m.reenvio!.de))}
            {m.reenvio.fecha !== null && <span class="tenue"> · {diaHora(m.reenvio.fecha + (m.desfase ?? 0) * 60)}</span>}
          </p>
        )}
        {m.respuestaA && <Cita respuesta={m.respuestaA} original={original} alIr={alIr} />}
        {adjuntos}
        {m.texto.length > 0 && (
          <div class="texto">
            {m.texto.map((f, i) => (
              <Trozo key={i} f={f} palabras={palabras} />
            ))}
          </div>
        )}
        {m.encuesta && <Encuesta e={m.encuesta} palabras={palabras} />}
        {m.tareas && (
          <div class="especial">
            <p class="tenue">{t.chat.tareas}</p>
            <p>
              <strong>{m.tareas.titulo}</strong>
            </p>
            <ul class="tareas">
              {m.tareas.tareas.map((x, i) => (
                <li key={i}>
                  <Resaltado texto={x.texto} palabras={palabras} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {m.contacto && (
          <div class="especial">
            <p class="tenue">{t.chat.contacto}</p>
            <p>
              <Resaltado texto={m.contacto.nombre} palabras={palabras} />
              {m.contacto.telefono && ` · ${m.contacto.telefono}`}
            </p>
          </div>
        )}
        {m.ubicacion && (
          <div class="especial">
            <p class="tenue">{t.chat.ubicacion}</p>
            {m.ubicacion.lugar && <p>{m.ubicacion.lugar}</p>}
            {m.ubicacion.direccion && <p>{m.ubicacion.direccion}</p>}
            <p>{t.chat.coordenadas.replace('{a}', String(m.ubicacion.latitud)).replace('{b}', String(m.ubicacion.longitud))}</p>
          </div>
        )}
        {m.extra && <Extra extra={m.extra} />}
        {m.botones.length > 0 && <Botones filas={m.botones} />}
        <footer>
          {m.reacciones.length > 0 && <Reacciones lista={m.reacciones} />}
          <span class="cuando tenue">
            {m.editado !== null && (
              <span title={t.chat.editadoEl.replace('{detalle}', diaHora(m.editado + (m.desfase ?? 0) * 60))}>{t.chat.editado}</span>
            )}
            {cuando}
          </span>
          {estrella}
        </footer>
      </div>
    </article>
  );
}
