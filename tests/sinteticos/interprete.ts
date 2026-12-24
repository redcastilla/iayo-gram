import { JSDOM } from 'jsdom';
import { crearInterprete } from '../../src/formatos/html/interprete.ts';

// Una sola ventana, sin ejecutar scripts ni cargar recursos: igual que el DOMParser del navegador.
const analizador = new new JSDOM('').window.DOMParser();
export const interprete = crearInterprete((html) => analizador.parseFromString(html, 'text/html'));
