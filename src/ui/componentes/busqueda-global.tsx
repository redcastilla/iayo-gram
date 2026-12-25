import { useEffect, useRef, useState } from 'preact/hooks';
import { plural, t } from '../../i18n/indice.ts';
import { codigoDe, type CodigoError } from '../../modelo/errores.ts';
import { palabrasDe } from '../../modelo/texto.ts';
import type { HallazgosChat, ResumenChat } from '../../modelo/tipos.ts';
import { pedir } from '../../worker/cliente.ts';
import type { Progreso } from '../../worker/servicio.ts';
import { Icono } from '../iconos.tsx';
import { nombreDeChat } from '../selector.ts';
import { BarraProgreso } from './carga.tsx';
import { Hallazgo } from './lector.tsx';

/** Solo en memoria: se conserva al entrar en un chat y volver. */
export interface EstadoBusquedaGlobal {
  buscado: string;
  hallazgos: HallazgosChat[];
}

/** Busca en los mensajes de todos los chats de una cuenta completa. */
export function BusquedaGlobal({
  chats,
  estado,
  alCambiar,
  alIr,
  alVerTodos,
  alFallar,
}: {
  chats: ResumenChat[];
  estado: EstadoBusquedaGlobal | null;
  alCambiar: (estado: EstadoBusquedaGlobal | null) => void;
  alIr: (chat: ResumenChat, posicion: number, busqueda: string) => void;
  alVerTodos: (chat: ResumenChat, busqueda: string) => void;
  alFallar: (codigo: CodigoError) => void;
}) {
  const [texto, setTexto] = useState(estado?.buscado ?? '');
  const [progreso, setProgreso] = useState<Progreso | null>(null);
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);

  const buscar = async () => {
    if (!palabrasDe(texto).length) return;
    control.current?.abort();
    const mio = new AbortController();
    control.current = mio;
    alCambiar(null);
    setProgreso({ fase: 'buscando', hechos: 0, total: 0 });
    try {
      const hallazgos = await pedir(
        'buscarEnTodo',
        { busqueda: texto },
        { senal: mio.signal, alProgresar: (p) => !mio.signal.aborted && setProgreso(p) },
      );
      if (!mio.signal.aborted) alCambiar({ buscado: texto, hallazgos });
    } catch (e) {
      if (!mio.signal.aborted) alFallar(codigoDe(e));
    } finally {
      if (control.current === mio) setProgreso(null);
    }
  };

  const palabras = estado ? palabrasDe(estado.buscado) : [];
  const total = estado?.hallazgos.reduce((n, h) => n + h.total, 0) ?? 0;
  return (
    <section class="panel global" aria-label={t.selector.enMensajes} data-prueba="busqueda-global">
      <form
        class="filtros"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void buscar();
        }}
      >
        <label class="busqueda">
          <Icono nombre="buscar" />
          <input
            type="search"
            aria-label={t.selector.enMensajes}
            placeholder={t.selector.enMensajes}
            data-prueba="buscar-en-todo"
            value={texto}
            onInput={(e) => setTexto(e.currentTarget.value)}
          />
        </label>
        <button type="submit" class="boton principal">
          {t.selector.buscarAhora}
        </button>
      </form>
      {progreso && <BarraProgreso progreso={progreso} alCancelar={() => control.current?.abort()} />}
      {estado && (
        <>
          <div class="barra-resultados">
            <p role="status" data-prueba="encontrados">
              {total
                ? plural(t.selector.encontrados, total, plural(t.chats, estado.hallazgos.length))
                : t.selector.nadaEnMensajes.replace('{detalle}', () => estado.buscado)}
            </p>
            <button type="button" class="enlace" onClick={() => alCambiar(null)}>
              {t.selector.cerrarResultados}
            </button>
          </div>
          <ul class="global-chats">
            {estado.hallazgos.map((h) => {
              const chat = chats.find((c) => c.clave === h.clave)!;
              return (
                <li key={h.clave}>
                  <h3>{nombreDeChat(chat)}</h3>
                  <ul class="hallazgos">
                    {h.primeros.map((s) => (
                      <Hallazgo key={s.posicion} s={s} palabras={palabras} actual={null} alIr={(p) => alIr(chat, p, estado.buscado)} />
                    ))}
                  </ul>
                  {h.total > h.primeros.length && (
                    <button type="button" class="enlace" onClick={() => alVerTodos(chat, estado.buscado)}>
                      {plural(t.selector.verEnChat, h.total)}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
