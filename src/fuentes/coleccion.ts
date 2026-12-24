import { ErrorApp } from '../modelo/errores.ts';
import { normalizarRuta } from './rutas.ts';

export interface EntradaArchivo {
  ruta: string;
  tamano: number;
  /** Solo en un ZIP: lo declara su índice, así que sirve para descartar, no para confirmar. */
  crc?: number;
  /** Los archivos de una carpeta se leen del disco; los de un ZIP se descomprimen al pedirlos. */
  obtener(opciones?: { senal?: AbortSignal; alProgresar?: (hechos: number, total: number) => void }): Promise<Blob>;
}

/** Conjunto de archivos cargados, vengan de una carpeta, de un ZIP o sueltos. */
export class Coleccion {
  /** Rutas de origen descartadas por apuntar fuera de la carpeta. */
  readonly rechazadas: number;
  private readonly exactas = new Map<string, EntradaArchivo>();
  /** Windows y macOS no distinguen mayúsculas; `null` marca una coincidencia ambigua. */
  private readonly flexibles = new Map<string, EntradaArchivo | null>();

  constructor(entradas: Iterable<EntradaArchivo>) {
    let rechazadas = 0;
    for (const original of entradas) {
      const ruta = normalizarRuta(original.ruta);
      if (ruta === null || this.exactas.has(ruta)) {
        rechazadas++;
        continue;
      }
      const entrada = { ...original, ruta };
      this.exactas.set(ruta, entrada);
      const flexible = ruta.toLowerCase();
      this.flexibles.set(flexible, this.flexibles.has(flexible) ? null : entrada);
    }
    this.rechazadas = rechazadas;
  }

  get cantidad(): number {
    return this.exactas.size;
  }

  rutas(): string[] {
    return [...this.exactas.keys()];
  }

  buscar(ruta: string): EntradaArchivo | null {
    return this.exactas.get(ruta) ?? this.flexibles.get(ruta.toLowerCase()) ?? null;
  }

  obtener(ruta: string): EntradaArchivo {
    const entrada = this.buscar(ruta);
    if (!entrada) throw new ErrorApp('archivo_no_encontrado');
    return entrada;
  }
}

export interface ArchivoSuelto {
  ruta: string;
  archivo: File;
}

export function coleccionDeArchivos(archivos: ArchivoSuelto[]): Coleccion {
  return new Coleccion(
    archivos.map(({ ruta, archivo }) => ({
      ruta,
      tamano: archivo.size,
      obtener: () => Promise.resolve(archivo),
    })),
  );
}
