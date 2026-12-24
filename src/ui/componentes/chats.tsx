import { numero, plural, rangoDeDias, t } from '../../i18n/indice.ts';
import type { Aviso, CodigoAviso, EstadoArchivo, FichaChat, ResumenChat } from '../../modelo/tipos.ts';
import { Icono } from '../iconos.tsx';
import { GRUPOS, SIN_FILTRO, filtrarChats, grupoDe, nombreDeChat, type Filtro, type Grupo, type Orden } from '../selector.ts';

/** No faltan datos ni hay nada que resolver: solo explica qué se ha hecho. */
const INFORMATIVOS: ReadonlySet<CodigoAviso> = new Set<CodigoAviso>(['tambien_html']);
export const informa = (a: Aviso): boolean => INFORMATIVOS.has(a.codigo);

export function Avisos({ avisos }: { avisos: Aviso[] }) {
  if (!avisos.length) return null;
  return (
    <ul class="avisos" aria-label={t.ficha.avisos} data-prueba="avisos">
      {[...avisos.filter((a) => !informa(a)), ...avisos.filter(informa)].map((a) => (
        <li key={a.codigo} class={informa(a) ? 'informacion' : 'advertencia'}>
          <Icono nombre={informa(a) ? 'informacion' : 'aviso'} />
          <span>{plural(t.avisos[a.codigo], a.cantidad, a.detalle?.join(', '))}</span>
        </li>
      ))}
    </ul>
  );
}

export function SelectorChats({
  chats,
  filtro,
  alFiltrar,
  alAbrir,
}: {
  chats: ResumenChat[];
  filtro: Filtro;
  alFiltrar: (filtro: Filtro) => void;
  alAbrir: (chat: ResumenChat) => void;
}) {
  const cantidades = new Map<Grupo, number>();
  for (const chat of chats) cantidades.set(grupoDe(chat), (cantidades.get(grupoDe(chat)) ?? 0) + 1);
  const grupos = GRUPOS.filter((g) => cantidades.has(g));
  const visibles = filtrarChats(chats, filtro);
  const filtrado = filtro.busqueda.trim() !== '' || filtro.grupo !== 'todos';
  const opciones: [Filtro['grupo'], string, number][] = [
    ['todos', t.selector.todos, chats.length],
    ...grupos.map((g): [Grupo, string, number] => [g, t.selector.grupos[g], cantidades.get(g)!]),
  ];
  return (
    <section class="selector" aria-label={t.exportacion}>
      <div class="filtros">
        <label class="campo buscar">
          <span>{t.selector.buscar}</span>
          <input
            type="search"
            data-prueba="buscar-chat"
            value={filtro.busqueda}
            onInput={(e) => alFiltrar({ ...filtro, busqueda: e.currentTarget.value })}
          />
        </label>
        <label class="campo">
          <span>{t.selector.orden}</span>
          <select
            data-prueba="orden"
            value={filtro.orden}
            onChange={(e) => alFiltrar({ ...filtro, orden: e.currentTarget.value as Orden })}
          >
            {(Object.entries(t.selector.ordenes) as [Orden, string][]).map(([valor, texto]) => (
              <option key={valor} value={valor}>
                {texto}
              </option>
            ))}
          </select>
        </label>
      </div>
      {grupos.length > 1 && (
        <div class="pastillas" role="group" aria-label={t.selector.tipo} data-prueba="grupos">
          {opciones.map(([grupo, texto, cantidad]) => (
            <button
              key={grupo}
              type="button"
              aria-pressed={filtro.grupo === grupo}
              onClick={() => alFiltrar({ ...filtro, grupo })}
            >
              {texto} <span class="cantidad">{numero(cantidad)}</span>
            </button>
          ))}
        </div>
      )}
      <p class="tenue" role="status" data-prueba="resultado">
        {filtrado ? plural(t.selector.resultado, visibles.length) : ''}
      </p>
      {visibles.length ? (
        <ul class="lista-chats" data-prueba="chats">
          {visibles.map((chat) => (
            <li key={chat.clave}>
              <button type="button" onClick={() => alAbrir(chat)}>
                <span class="chat-nombre">{nombreDeChat(chat)}</span>
                <span class="tenue">
                  {[t.tipos[chat.tipo], chat.abandonado && t.abandonado]
                    .filter((dato) => dato && dato !== nombreDeChat(chat))
                    .join(' · ')}
                </span>
                {chat.mensajes !== null && (
                  <span class="chat-cantidad">{plural(t.mensajes, chat.mensajes)}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div class="panel vacio">
          <p>{t.selector.vacio}</p>
          <button type="button" class="boton" onClick={() => alFiltrar({ ...SIN_FILTRO, orden: filtro.orden })}>
            {t.selector.limpiar}
          </button>
        </div>
      )}
    </section>
  );
}

const MAX_PARTICIPANTES = 50;

export function Ficha({ ficha, avisos }: { ficha: FichaChat; avisos: Aviso[] }) {
  const total = ficha.adjuntos.reduce((n, a) => n + a.total, 0);
  const motivos = (Object.entries(ficha.estados) as [EstadoArchivo, number][]).filter(
    ([estado]) => estado !== 'disponible',
  );
  const visibles = ficha.participantes.slice(0, MAX_PARTICIPANTES);
  const resto = ficha.participantes.length - visibles.length;
  return (
    <div class="ficha" data-prueba="ficha">
      <dl class="cifras">
        <div>
          <dt>{t.ficha.mensajes}</dt>
          <dd data-prueba="mensajes">{numero(ficha.mensajes)}</dd>
          {ficha.servicio > 0 && <dd class="tenue">{plural(t.ficha.servicio, ficha.servicio)}</dd>}
        </div>
        <div>
          <dt>{t.ficha.participantes}</dt>
          <dd data-prueba="participantes">{numero(ficha.participantes.length)}</dd>
        </div>
        <div>
          <dt>{t.ficha.adjuntos}</dt>
          <dd data-prueba="adjuntos">{numero(total)}</dd>
        </div>
        <div>
          <dt>{t.ficha.fechas}</dt>
          <dd class="fechas">
            {ficha.primera === null || ficha.ultima === null
              ? t.ficha.sinFechas
              : rangoDeDias(ficha.primera, ficha.ultima)}
          </dd>
        </div>
      </dl>
      <Avisos avisos={avisos} />
      <div class="columnas">
        <section class="panel" aria-labelledby="titulo-participantes">
          <h2 id="titulo-participantes">{t.ficha.participantes}</h2>
          {visibles.length ? (
            <ul class="filas">
              {visibles.map((p) => (
                <li key={p.id ?? `n:${p.nombre}`}>
                  <span class="nombre">{p.nombre ?? t.sinNombre.cuenta}</span>
                  <span>{numero(p.mensajes)}</span>
                </li>
              ))}
              {resto > 0 && <li class="tenue">{plural(t.ficha.masParticipantes, resto)}</li>}
            </ul>
          ) : (
            <p class="tenue">{t.ficha.sinParticipantes}</p>
          )}
        </section>
        <section class="panel" aria-labelledby="titulo-adjuntos">
          <h2 id="titulo-adjuntos">{t.ficha.adjuntos}</h2>
          {total ? (
            <table data-prueba="tabla-adjuntos">
              <thead>
                <tr>
                  <th scope="col">{t.ficha.clase}</th>
                  <th scope="col">{t.ficha.total}</th>
                  <th scope="col">{t.ficha.disponibles}</th>
                </tr>
              </thead>
              <tbody>
                {ficha.adjuntos.map((a) => (
                  <tr key={a.clase}>
                    <th scope="row">{t.clases[a.clase]}</th>
                    <td>{numero(a.total)}</td>
                    <td>{numero(a.disponibles)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p class="tenue">{t.ficha.sinAdjuntos}</p>
          )}
          {motivos.length > 0 && (
            <>
              <h3>{t.ficha.faltan}</h3>
              <ul class="filas" data-prueba="motivos">
                {motivos.map(([estado, cantidad]) => (
                  <li key={estado}>
                    <span class="nombre">{t.estados[estado]}</span>
                    <span>{numero(cantidad)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
