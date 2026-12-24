/** Fotos, audio, vídeo, pegatinas y ZIP mínimos, todos sintéticos. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, gzipSync } from 'node:zlib';

/** Carta de ajuste y un tono, cuatro segundos en H.264 y AAC, como los de Telegram. Creado con ffmpeg (`testsrc` y `sine`). */
export const videomensaje = (): Buffer => readFileSync(join(import.meta.dirname, 'videomensaje.mp4'));

/** PNG de un solo color. */
export function png(rojo: number, verde: number, azul: number, lado = 64): Buffer {
  const trozo = (tipo: string, datos: Buffer) => {
    const cuerpo = Buffer.concat([Buffer.from(tipo), datos]);
    const salida = Buffer.alloc(cuerpo.length + 8);
    salida.writeUInt32BE(datos.length, 0);
    cuerpo.copy(salida, 4);
    salida.writeUInt32BE(crc32(cuerpo), cuerpo.length + 4);
    return salida;
  };
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(lado, 0);
  cabecera.writeUInt32BE(lado, 4);
  cabecera.set([8, 2, 0, 0, 0], 8);
  const fila = Buffer.concat([Buffer.from([0]), Buffer.alloc(lado * 3, Buffer.from([rojo, verde, azul]))]);
  const pixeles = Buffer.concat(Array.from({ length: lado }, () => fila));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(pixeles)),
    trozo('IEND', Buffer.alloc(0)),
  ]);
}

/** WAV con un segundo de silencio. */
export function wav(): Buffer {
  const datos = Buffer.alloc(8000, 128);
  const cabecera = Buffer.alloc(44);
  cabecera.write('RIFF', 0);
  cabecera.writeUInt32LE(36 + datos.length, 4);
  cabecera.write('WAVEfmt ', 8);
  cabecera.writeUInt32LE(16, 16);
  cabecera.writeUInt16LE(1, 20);
  cabecera.writeUInt16LE(1, 22);
  cabecera.writeUInt32LE(8000, 24);
  cabecera.writeUInt32LE(8000, 28);
  cabecera.writeUInt16LE(1, 32);
  cabecera.writeUInt16LE(8, 34);
  cabecera.write('data', 36);
  cabecera.writeUInt32LE(datos.length, 40);
  return Buffer.concat([cabecera, datos]);
}

/** Pegatina animada: un cuadrado azul que gira. */
export function tgs(): Buffer {
  const fijo = (k: unknown) => ({ a: 0, k });
  return gzipSync(
    JSON.stringify({
      tgs: 1, v: '5.5.2', fr: 60, ip: 0, op: 60, w: 512, h: 512, ddd: 0, assets: [],
      layers: [
        {
          ddd: 0, ind: 1, ty: 4, sr: 1, ip: 0, op: 60, st: 0, bm: 0,
          ks: {
            o: fijo(100), p: fijo([256, 256, 0]), a: fijo([0, 0, 0]), s: fijo([100, 100, 100]),
            r: { a: 1, k: [{ i: { x: [0.8], y: [0.8] }, o: { x: [0.2], y: [0.2] }, t: 0, s: [0] }, { t: 60, s: [360] }] },
          },
          shapes: [
            {
              ty: 'gr',
              it: [
                { ty: 'rc', d: 1, s: fijo([300, 300]), p: fijo([0, 0]), r: fijo(20) },
                { ty: 'fl', c: fijo([0, 0.3, 0.6, 1]), o: fijo(100), r: 1 },
                { ty: 'tr', p: fijo([0, 0]), a: fijo([0, 0]), s: fijo([100, 100]), r: fijo(0), o: fijo(100) },
              ],
            },
          ],
        },
      ],
    }),
  );
}

/** ZIP sin comprimir con muchas entradas, sin pasar por la biblioteca que se prueba. Máximo clásico: 65.535. */
export function zipSimple(archivos: Iterable<[ruta: string, contenido: Buffer]>): Buffer {
  const partes: Buffer[] = [];
  const indice: Buffer[] = [];
  let posicion = 0;
  for (const [ruta, contenido] of archivos) {
    const nombre = Buffer.from(ruta);
    const comun = Buffer.alloc(26);
    comun.writeUInt16LE(20, 0);
    comun.writeUInt16LE(0x0800, 2);
    comun.writeUInt16LE(0x5921, 8);
    comun.writeUInt32LE(crc32(contenido), 10);
    comun.writeUInt32LE(contenido.length, 14);
    comun.writeUInt32LE(contenido.length, 18);
    comun.writeUInt16LE(nombre.length, 22);
    partes.push(Buffer.from('PK\x03\x04', 'latin1'), comun, nombre, contenido);
    const resto = Buffer.alloc(14);
    resto.writeUInt32LE(posicion, 10);
    indice.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), comun, resto, nombre);
    posicion += 30 + nombre.length + contenido.length;
  }
  const cantidad = indice.length / 4;
  if (cantidad > 0xffff) throw new Error('Demasiadas entradas');
  const directorio = Buffer.concat(indice);
  const fin = Buffer.alloc(22);
  fin.write('PK\x05\x06', 0, 'latin1');
  fin.writeUInt16LE(cantidad, 8);
  fin.writeUInt16LE(cantidad, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(posicion, 16);
  return Buffer.concat([...partes, directorio, fin]);
}
