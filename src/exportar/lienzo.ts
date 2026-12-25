import type { Dibujar, Dibujo, Foto } from './pdf.ts';

const LETRAS = 'system-ui, "Segoe UI", "Noto Sans", sans-serif, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji"';
const EMOJIS = `"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", ${LETRAS}`;
/** Píxeles por unidad de tamaño de letra: a 10 puntos, unos 460 y 690 por pulgada. */
const ESCALA_COLOR = 64;
const ESCALA_MASCARA = 96;
const ANCHO_MAXIMO = 8000;

/** Dibuja con las letras del equipo lo que el PDF no sabe escribir. */
export function crearDibujar(): Dibujar {
  const lienzo = new OffscreenCanvas(256, 256);
  const c = lienzo.getContext('2d', { willReadFrequently: true })!;
  return (texto, { negrita, color }) => {
    const escala = color ? ESCALA_COLOR : ESCALA_MASCARA;
    const preparar = () => {
      c.font = `${negrita ? '700' : '400'} ${escala}px ${color ? EMOJIS : LETRAS}`;
      c.direction = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(texto) ? 'rtl' : 'ltr';
      c.textAlign = 'left';
      c.fillStyle = '#34394c';
    };
    preparar();
    const m = c.measureText(texto);
    const izquierda = Math.floor(-m.actualBoundingBoxLeft) - 1;
    const base = Math.ceil(m.actualBoundingBoxAscent) + 1;
    const ancho = Math.min(ANCHO_MAXIMO, Math.max(1, Math.ceil(m.actualBoundingBoxRight) + 1 - izquierda));
    const alto = Math.max(1, base + Math.ceil(m.actualBoundingBoxDescent) + 1);
    if (lienzo.width < ancho || lienzo.height < alto) {
      lienzo.width = Math.max(lienzo.width, ancho);
      lienzo.height = Math.max(lienzo.height, alto);
      preparar();
    }
    c.clearRect(0, 0, ancho, alto);
    c.fillText(texto, -izquierda, base);
    const { data } = c.getImageData(0, 0, ancho, alto);
    return { ancho, alto, izquierda, base, escala, avance: m.width / escala, ...(color ? { color: conColor(data) } : { mascara: aMascara(data, ancho, alto) }) };
  };
}

function conColor(data: Uint8ClampedArray): NonNullable<Dibujo['color']> {
  const total = data.length / 4;
  const [rgb, alfa] = [new Uint8Array(total * 3), new Uint8Array(total)];
  for (let i = 0; i < total; i++) {
    rgb.set(data.subarray(i * 4, i * 4 + 3), i * 3);
    alfa[i] = data[i * 4 + 3]!;
  }
  return { rgb, alfa };
}

function aMascara(data: Uint8ClampedArray, ancho: number, alto: number): Uint8Array<ArrayBuffer> {
  const fila = Math.ceil(ancho / 8);
  const salida = new Uint8Array(fila * alto);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) if (data[(y * ancho + x) * 4 + 3]! > 110) salida[y * fila + (x >> 3)]! |= 128 >> (x & 7);
  }
  return salida;
}

/** Lado mayor de las fotos en los documentos. */
const LADO = 1280;

/** Reduce una foto y la convierte a JPEG, sin sus metadatos. `null` si no es una imagen que se pueda leer. */
export async function prepararFoto(blob: Blob): Promise<Foto | null> {
  let original: ImageBitmap;
  try {
    original = await createImageBitmap(blob);
  } catch {
    return null;
  }
  try {
    const escala = Math.min(1, LADO / Math.max(original.width, original.height));
    const ancho = Math.max(1, Math.round(original.width * escala));
    const alto = Math.max(1, Math.round(original.height * escala));
    const lienzo = new OffscreenCanvas(ancho, alto);
    const c = lienzo.getContext('2d', { alpha: false })!;
    c.fillStyle = '#fff';
    c.fillRect(0, 0, ancho, alto);
    c.imageSmoothingQuality = 'high';
    c.drawImage(original, 0, 0, ancho, alto);
    const jpeg = await lienzo.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    return { jpeg: new Uint8Array(await jpeg.arrayBuffer()), ancho, alto };
  } finally {
    original.close();
  }
}
