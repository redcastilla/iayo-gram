import type { Interprete, TareaHtml } from '../formatos/html/interprete.ts';
import { ponerIdioma } from '../i18n/indice.ts';
import { ErrorApp, codigoDe } from '../modelo/errores.ts';
import type { Interpretado, Peticion, Respuesta } from './protocolo.ts';
import { Servicio, type Opciones } from './servicio.ts';

const enviar = (r: Respuesta) => self.postMessage(r);

const interpretando = new Map<number, (r: Interpretado) => void>();
let siguiente = 1;
/** Pide al hilo principal que interprete un archivo HTML. */
function interpretar<T extends TareaHtml>(tarea: T, archivo: Blob): ReturnType<Interprete[T]> {
  const id = siguiente++;
  const respuesta = new Promise<unknown>((resolver, rechazar) => {
    interpretando.set(id, (r) => ('error' in r ? rechazar(new ErrorApp(r.error)) : resolver(r.resultado)));
    enviar({ interpretar: id, tarea, archivo });
  });
  return respuesta as ReturnType<Interprete[T]>;
}

const servicio = new Servicio({
  pagina: (archivo) => interpretar('pagina', archivo),
  indice: (archivo) => interpretar('indice', archivo),
});
const enCurso = new Map<number, AbortController>();

function ejecutar(p: Extract<Peticion, { operacion: string }>, opciones: Opciones): Promise<unknown> {
  switch (p.operacion) {
    case 'abrir':
      return servicio.abrir(p.datos.origen, opciones);
    case 'cerrar':
      return Promise.resolve(servicio.cerrar());
    case 'abrirChat':
      return servicio.abrirChat(p.datos.clave, opciones);
    case 'mensajes':
      return servicio.mensajes(p.datos.clave, p.datos.desde, p.datos.hasta);
    case 'porId':
      return servicio.porId(p.datos.clave, p.datos.ids);
    case 'en':
      return servicio.en(p.datos.clave, p.datos.posiciones);
    case 'posicionDeDia':
      return servicio.posicionDeDia(p.datos.clave, p.datos.dia);
    case 'buscar':
      return servicio.buscar(p.datos.clave, p.datos.busqueda, p.datos.persona, opciones);
    case 'buscarEnTodo':
      return servicio.buscarEnTodo(p.datos.busqueda, opciones);
    case 'analizar':
      return servicio.analizar(p.datos.clave, p.datos.ajustes, opciones);
    case 'posicionesDe':
      return servicio.posicionesDe(p.datos.clave, p.datos.condiciones, opciones);
    case 'cifras':
      return servicio.cifras(p.datos.clave, p.datos.seccion, p.datos.ajustes, opciones);
    case 'archivo':
      return servicio.archivo(p.datos.ruta, opciones);
    case 'galeria':
      return servicio.galeria(p.datos.clave, opciones);
    case 'repetidos':
      return servicio.repetidos(p.datos.rutas, opciones);
    case 'contar':
      return servicio.contar(p.datos.clave, p.datos.alcance, opciones);
    case 'fotos':
      return Promise.resolve(servicio.fotos());
    case 'informe':
      return servicio.informeEnZip(p.datos.clave, p.datos.titulo, { conTexto: p.datos.conTexto }, opciones);
    case 'exportar':
      return servicio.exportar(p.datos.pedido, p.datos.salida, opciones);
    case 'zip':
      return servicio.zip(p.datos.entradas, p.datos.salida, opciones);
  }
}

self.addEventListener('message', async ({ data }: MessageEvent<Peticion>) => {
  if ('cancelar' in data) {
    enCurso.get(data.cancelar)?.abort();
    return;
  }
  if ('idioma' in data) {
    ponerIdioma(data.idioma, data.textos);
    return;
  }
  if ('interpretado' in data) {
    interpretando.get(data.interpretado)?.(data);
    interpretando.delete(data.interpretado);
    return;
  }
  const { id } = data;
  const control = new AbortController();
  enCurso.set(id, control);
  let ultimo = 0;
  try {
    const resultado = await ejecutar(data, {
      senal: control.signal,
      alProgresar(progreso) {
        const ahora = performance.now();
        if (ahora - ultimo < 60 && progreso.hechos !== progreso.total) return;
        ultimo = ahora;
        enviar({ id, progreso });
      },
    });
    enviar({ id, resultado });
  } catch (error) {
    enviar({ id, error: control.signal.aborted ? 'cancelado' : codigoDe(error) });
  } finally {
    enCurso.delete(id);
  }
});
