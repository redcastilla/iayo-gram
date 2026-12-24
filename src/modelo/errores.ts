export type CodigoError =
  | 'sin_archivos'
  | 'sin_exportacion'
  | 'carpeta_no_legible'
  | 'zip_danado'
  | 'zip_cifrado'
  | 'zip_no_admitido'
  | 'varios_zip'
  | 'json_no_valido'
  | 'html_no_valido'
  | 'sin_chats'
  | 'chat_no_encontrado'
  | 'archivo_no_encontrado'
  | 'lectura_fallida'
  | 'escritura_fallida'
  | 'sin_permiso'
  | 'importacion_movida'
  | 'recuerdo_fallido'
  | 'olvido_fallido'
  | 'cancelado'
  | 'desconocido';

/** Error con un código que la interfaz traduce. Nunca lleva contenido del chat. */
export class ErrorApp extends Error {
  readonly codigo: CodigoError;
  constructor(codigo: CodigoError, causa?: unknown) {
    super(codigo, { cause: causa });
    this.name = 'ErrorApp';
    this.codigo = codigo;
  }
}

export function codigoDe(error: unknown): CodigoError {
  if (error instanceof ErrorApp) return error.codigo;
  if (error instanceof DOMException || error instanceof Error) {
    if (error.name === 'AbortError') return 'cancelado';
    if (error.name === 'QuotaExceededError' || error.name === 'NotAllowedError') return 'escritura_fallida';
    if (error.name === 'NotReadableError' || error.name === 'NotFoundError') return 'lectura_fallida';
  }
  return 'desconocido';
}

export function comprobarCancelacion(senal?: AbortSignal): void {
  if (senal?.aborted) throw new ErrorApp('cancelado');
}
