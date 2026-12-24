/** Una pegatina ocupa unos 64 KB comprimida; el límite evita que un archivo manipulado agote la memoria. */
const MAXIMO = 8 * 1024 * 1024;

/** Descomprime una pegatina `.tgs` (Lottie en gzip). `null` si no lo es. */
export async function leerPegatina(blob: Blob): Promise<object | null> {
  try {
    const lector = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const texto = new TextDecoder();
    let salida = '';
    let leidos = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      leidos += value.length;
      if (leidos > MAXIMO) {
        await lector.cancel();
        return null;
      }
      salida += texto.decode(value, { stream: true });
    }
    const datos = JSON.parse(salida + texto.decode()) as Record<string, unknown>;
    if (!datos || typeof datos !== 'object' || !Array.isArray(datos['layers'])) return null;
    // Telegram no admite imágenes, sonidos ni tipos de letra en sus pegatinas: aquí solo podrían venir de fuera.
    const recursos = Array.isArray(datos['assets']) ? datos['assets'] : [];
    datos['assets'] = recursos.filter((r) => Array.isArray((r as Record<string, unknown> | null)?.['layers']));
    delete datos['fonts'];
    delete datos['chars'];
    return datos;
  } catch {
    return null;
  }
}
