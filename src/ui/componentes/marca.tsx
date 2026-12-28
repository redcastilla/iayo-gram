import logotipo from '../../../marca/iayo-logotipo.png?inline';
import { t } from '../../i18n/indice.ts';
import { conAyuda } from '../iconos.tsx';

/** «IAyo» en texto corrido: siempre con sus dos colores. */
export function IAyo() {
  return (
    <span class="iayo">
      <span class="ia">IA</span>
      <span class="yo">yo</span>
    </span>
  );
}

export function Cabecera({ alInicio }: { alInicio: () => void }) {
  return (
    <header class="cabecera">
      <button type="button" class="marca" {...conAyuda(t.irAlInicio)} onClick={alInicio}>
        <img src={logotipo} width="1000" height="479" alt="IAyo" />
        <span>Gram</span>
      </button>
      <p class="subtitulo">{t.subtitulo}</p>
    </header>
  );
}

export function Pie() {
  return (
    <footer class="pie">
      <p>
        {t.pie.proyecto}{' '}
        <a href="https://iayo.es" target="_blank" rel="noopener noreferrer">
          <IAyo /> (iayo.es)
        </a>
      </p>
      <p>{t.pie.afiliacion}</p>
    </footer>
  );
}
