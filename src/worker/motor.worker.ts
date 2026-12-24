import { codigoDe } from '../modelo/errores.ts';
import type { Peticion, Respuesta } from './protocolo.ts';
import { Servicio, type Opciones } from './servicio.ts';

const servicio = new Servicio();
const enCurso = new Map<number, AbortController>();
const enviar = (r: Respuesta) => self.postMessage(r);

function ejecutar(p: Exclude<Peticion, { cancelar: number }>, opciones: Opciones): Promise<unknown> {
  switch (p.operacion) {
    case 'abrir':
      return servicio.abrir(p.datos.origen, opciones);
    case 'abrirChat':
      return servicio.abrirChat(p.datos.clave, opciones);
    case 'mensajes':
      return servicio.mensajes(p.datos.clave, p.datos.desde, p.datos.hasta);
    case 'archivo':
      return servicio.archivo(p.datos.ruta);
  }
}

self.addEventListener('message', async ({ data }: MessageEvent<Peticion>) => {
  if ('cancelar' in data) {
    enCurso.get(data.cancelar)?.abort();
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
