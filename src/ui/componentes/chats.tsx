import { dia, numero, plural, t } from '../../i18n/indice.ts';
import type { Aviso, EstadoArchivo, FichaChat, ResumenChat } from '../../modelo/tipos.ts';
import { Icono } from '../iconos.tsx';

export function nombreDeChat(chat: ResumenChat): string {
  if (chat.nombre) return chat.nombre;
  const propios = ['saved_messages', 'replies', 'verification_codes', 'desconocido'];
  return propios.includes(chat.tipo) ? t.tipos[chat.tipo] : t.sinNombre;
}

export function Avisos({ avisos }: { avisos: Aviso[] }) {
  if (!avisos.length) return null;
  return (
    <ul class="avisos" aria-label={t.ficha.avisos} data-prueba="avisos">
      {avisos.map((a) => (
        <li key={a.codigo}>
          <Icono nombre="aviso" />
          <span>{plural(t.avisos[a.codigo], a.cantidad, a.detalle?.join(', '))}</span>
        </li>
      ))}
    </ul>
  );
}

export function ListaChats({ chats, alAbrir }: { chats: ResumenChat[]; alAbrir: (chat: ResumenChat) => void }) {
  return (
    <ul class="lista-chats" data-prueba="chats">
      {chats.map((chat) => (
        <li key={chat.clave}>
          <button type="button" onClick={() => alAbrir(chat)}>
            <span class="chat-nombre">{nombreDeChat(chat)}</span>
            <span class="tenue">
              {t.tipos[chat.tipo]}
              {chat.abandonado && ` · ${t.abandonado}`}
            </span>
            <span class="chat-cantidad">{plural(t.mensajes, chat.mensajes)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const MAX_PARTICIPANTES = 50;

export function Ficha({ ficha }: { ficha: FichaChat }) {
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
              : `${dia(ficha.primera)} – ${dia(ficha.ultima)}`}
          </dd>
        </div>
      </dl>
      <Avisos avisos={ficha.avisos} />
      <div class="columnas">
        <section class="panel" aria-labelledby="titulo-participantes">
          <h2 id="titulo-participantes">{t.ficha.participantes}</h2>
          {visibles.length ? (
            <ul class="filas">
              {visibles.map((p) => (
                <li key={p.id ?? `n:${p.nombre}`}>
                  <span class="nombre">{p.nombre ?? t.sinNombre}</span>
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
