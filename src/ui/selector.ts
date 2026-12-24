import { IDIOMA, t } from '../i18n/indice.ts';
import type { ResumenChat, TipoChat } from '../modelo/tipos.ts';

export const GRUPOS = ['personales', 'grupos', 'canales', 'bots', 'otros'] as const;
export type Grupo = (typeof GRUPOS)[number];
export type Orden = 'original' | 'nombre' | 'mensajes';

export interface Filtro {
  busqueda: string;
  grupo: Grupo | 'todos';
  orden: Orden;
}
export const SIN_FILTRO: Filtro = { busqueda: '', grupo: 'todos', orden: 'original' };

const GRUPO_DE: Record<TipoChat, Grupo> = {
  saved_messages: 'personales',
  replies: 'personales',
  verification_codes: 'personales',
  personal_chat: 'personales',
  bot_chat: 'bots',
  private_group: 'grupos',
  private_supergroup: 'grupos',
  public_supergroup: 'grupos',
  grupo: 'grupos',
  private_channel: 'canales',
  public_channel: 'canales',
  canal: 'canales',
  desconocido: 'otros',
};
export const grupoDe = (chat: ResumenChat): Grupo => GRUPO_DE[chat.tipo];

export function nombreDeChat(chat: ResumenChat): string {
  if (chat.nombre) return chat.nombre;
  if (['saved_messages', 'replies', 'verification_codes', 'desconocido'].includes(chat.tipo)) return t.tipos[chat.tipo];
  const grupo = grupoDe(chat);
  return grupo === 'grupos' ? t.sinNombre.grupo : grupo === 'canales' ? t.sinNombre.canal : t.sinNombre.cuenta;
}

const simplificar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const alfabetico = new Intl.Collator(IDIOMA, { numeric: true, sensitivity: 'base' });

/** Busca sin distinguir acentos ni mayúsculas; con varias palabras, deben aparecer todas. */
export function filtrarChats(chats: ResumenChat[], { busqueda, grupo, orden }: Filtro): ResumenChat[] {
  const palabras = simplificar(busqueda).split(/\s+/).filter(Boolean);
  const salida = chats.filter((chat) => {
    if (grupo !== 'todos' && grupoDe(chat) !== grupo) return false;
    const nombre = simplificar(nombreDeChat(chat));
    return palabras.every((p) => nombre.includes(p));
  });
  if (orden === 'nombre') salida.sort((a, b) => alfabetico.compare(nombreDeChat(a), nombreDeChat(b)));
  if (orden === 'mensajes') salida.sort((a, b) => (b.mensajes ?? -1) - (a.mensajes ?? -1));
  return salida;
}
