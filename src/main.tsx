import { render } from 'preact';
import { App } from './ui/app.tsx';
import './ui/estilos.css';
import { aplicar, leerPreferencias } from './ui/preferencias.ts';

// Antes de pintar nada, para que no se vea un cambio de idioma ni de tema.
void leerPreferencias().then((preferencias) => {
  aplicar(preferencias);
  render(<App elegidas={preferencias} />, document.getElementById('app')!);
});
