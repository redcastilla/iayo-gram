import { ErrorApp } from '../modelo/errores.ts';
import type { Operacion, Operaciones, Respuesta } from './protocolo.ts';
import type { Progreso } from './servicio.ts';
import Motor from './motor.worker.ts?worker&inline';

interface Pendiente {
  resolver(valor: unknown): void;
  rechazar(error: ErrorApp): void;
  alProgresar?: ((p: Progreso) => void) | undefined;
}

const motor = new Motor();
const pendientes = new Map<number, Pendiente>();
let siguiente = 1;

motor.addEventListener('message', ({ data }: MessageEvent<Respuesta>) => {
  const p = pendientes.get(data.id);
  if (!p) return;
  if ('progreso' in data) {
    p.alProgresar?.(data.progreso);
    return;
  }
  pendientes.delete(data.id);
  if ('error' in data) p.rechazar(new ErrorApp(data.error));
  else p.resolver(data.resultado);
});

motor.addEventListener('error', () => {
  for (const p of pendientes.values()) p.rechazar(new ErrorApp('desconocido'));
  pendientes.clear();
});

export function pedir<O extends Operacion>(
  operacion: O,
  datos: Operaciones[O]['datos'],
  opciones: { senal?: AbortSignal; alProgresar?: (p: Progreso) => void } = {},
): Promise<Operaciones[O]['resultado']> {
  const id = siguiente++;
  return new Promise((resolver, rechazar) => {
    pendientes.set(id, {
      resolver: resolver as (valor: unknown) => void,
      rechazar,
      alProgresar: opciones.alProgresar,
    });
    opciones.senal?.addEventListener('abort', () => motor.postMessage({ cancelar: id }), { once: true });
    motor.postMessage({ id, operacion, datos });
  });
}
