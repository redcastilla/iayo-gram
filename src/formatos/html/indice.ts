import type { TipoChat } from '../../modelo/tipos.ts';
import { hijo, recortado } from './dom.ts';

/** Un chat de `lists/chats.html`. */
export interface EntradaIndice {
  nombre: string | null;
  tipo: TipoChat;
  mensajes: number;
  abandonado: boolean;
  /** Tal como viene escrito; `null` si el chat no tiene mensajes exportados. */
  enlace: string | null;
}

/** El HTML no distingue grupos de supergrupos ni públicos de privados. */
const TIPOS: Record<string, TipoChat> = { private: 'personal_chat', bot: 'bot_chat', group: 'grupo', channel: 'canal' };

const PROPIOS: Record<string, TipoChat> = {
  'Saved messages': 'saved_messages',
  Replies: 'replies',
  'Verification Codes': 'verification_codes',
};
const ELIMINADOS = new Set(['Deleted Account', 'Deleted Group', 'Deleted Channel']);

export function leerIndice(doc: Document): EntradaIndice[] | null {
  const listas = Array.from(doc.querySelectorAll('.list_page .entry_list'));
  if (!doc.querySelector('.list_page')) return null;
  return listas.flatMap((lista, n) => {
    // Los chats abandonados van en una segunda lista. Si es la única, solo lo dice su texto.
    const presentacion = lista.previousElementSibling;
    const abandonado = n > 0 || /\bleft\b/i.test(recortado(presentacion));
    return Array.from(lista.children)
      .filter((e) => e.classList.contains('entry'))
      .map((entrada) => {
        const cuerpo = hijo(entrada, 'body');
        const nombre = recortado(hijo(cuerpo, 'name'));
        const tipo = TIPOS[recortado(hijo(cuerpo, 'info'))] ?? 'desconocido';
        // Un contacto puede llamarse igual, pero los chats propios llevan siempre el cuarto color.
        const propio = tipo === 'personal_chat' && entrada.querySelector('.userpic4') ? PROPIOS[nombre] : undefined;
        return {
          nombre: propio || !nombre || ELIMINADOS.has(nombre) ? null : nombre,
          tipo: propio ?? tipo,
          mensajes: Number(/\d+/.exec(recortado(hijo(cuerpo, 'details_entry')))?.[0] ?? 0),
          abandonado,
          enlace: entrada.getAttribute('href')?.replace(/#allow_back$/, '') || null,
        };
      });
  });
}
