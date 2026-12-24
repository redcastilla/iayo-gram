import type { Tarjeta } from './galeria.ts';

const LARGO_MAXIMO = 120;
const RESERVADOS = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** Caracteres de control y los que invierten el texto: «foto‮gpj.exe» parecería una foto. */
const INVISIBLES = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/** Nombre válido en Windows, macOS y Linux. Los de los adjuntos los escribe quien los envía. */
export function nombreSeguro(nombre: string): string {
  let limpio = nombre
    .normalize('NFC')
    .replace(INVISIBLES, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/, '')
    .trimStart();
  if (/^\.*$/.test(limpio)) limpio = 'archivo';
  if (RESERVADOS.test(limpio)) limpio = `_${limpio}`;
  if (limpio.length <= LARGO_MAXIMO) return limpio;
  const { base, extension } = partir(limpio);
  return `${base.slice(0, LARGO_MAXIMO - extension.length).replace(/[\ud800-\udbff]$/, '')}${extension}`;
}

function partir(nombre: string): { base: string; extension: string } {
  const punto = nombre.lastIndexOf('.');
  if (punto <= 0 || nombre.length - punto > 12) return { base: nombre, extension: '' };
  return { base: nombre.slice(0, punto), extension: nombre.slice(punto) };
}

/** Reparte los archivos en el ZIP sin que dos compartan nombre, ni siquiera en un disco que no distinga mayúsculas. */
export function rutasDeZip(tarjetas: Tarjeta[], carpetaDe: ((t: Tarjeta) => string) | null): string[] {
  const usadas = new Set<string>();
  const siguiente = new Map<string, number>();
  return tarjetas.map((t) => {
    const nombre = nombreSeguro(t.nombre);
    const completa = carpetaDe ? `${carpetaDe(t)}/${nombre}` : nombre;
    const clave = completa.toLowerCase();
    let ruta = completa;
    if (usadas.has(clave)) {
      const { base, extension } = partir(completa);
      let n = siguiente.get(clave) ?? 2;
      do ruta = `${base} (${n++})${extension}`;
      while (usadas.has(ruta.toLowerCase()));
      siguiente.set(clave, n);
    }
    usadas.add(ruta.toLowerCase());
    return ruta;
  });
}

/** `iayo-gram-fotos-20261224-114355.zip`: la fecha y la hora evitan que coincida con otro archivo. */
export function nombreDeZip(contenido: string, ahora: Date, ocupados: ReadonlySet<string>, extension = '.zip'): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  const fecha = `${ahora.getFullYear()}${dos(ahora.getMonth() + 1)}${dos(ahora.getDate())}`;
  const hora = `${dos(ahora.getHours())}${dos(ahora.getMinutes())}${dos(ahora.getSeconds())}`;
  const base = `iayo-gram-${nombreSeguro(contenido).toLowerCase().replace(/\s+/g, '-')}-${fecha}-${hora}`;
  let nombre = `${base}${extension}`;
  for (let n = 2; ocupados.has(nombre.toLowerCase()); n++) nombre = `${base}-${n}${extension}`;
  return nombre;
}
