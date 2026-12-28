import logotipo from '../../../marca/iayo-logotipo.png?inline';
import { CODIGOS, IDIOMAS, type Idioma } from '../../i18n/idiomas.ts';
import { t } from '../../i18n/indice.ts';
import { Icono, conAyuda } from '../iconos.tsx';
import { idiomaDe, type Preferencias } from '../preferencias.ts';

/** «IAyo» en texto corrido: siempre con sus dos colores. */
export function IAyo() {
  return (
    <span class="iayo">
      <span class="ia">IA</span>
      <span class="yo">yo</span>
    </span>
  );
}

export function Cabecera({
  alInicio,
  preferencias,
  alPreferir,
  alSaltar,
}: {
  alInicio: () => void;
  preferencias: Preferencias;
  alPreferir: (cambio: Partial<Preferencias>) => void;
  alSaltar: () => void;
}) {
  const oscuro = preferencias.tema === 'oscuro';
  return (
    <header class="cabecera">
      <button type="button" class="boton saltar" data-prueba="saltar" onClick={alSaltar}>
        {t.saltar}
      </button>
      <button type="button" class="marca" {...conAyuda(t.irAlInicio)} onClick={alInicio}>
        <img src={logotipo} width="1000" height="479" alt="IAyo" />
        <span>Gram</span>
      </button>
      <p class="subtitulo">{t.subtitulo}</p>
      <div class="ajustes">
        <label class="idioma" title={t.ajustes.idioma}>
          <Icono nombre="idioma" />
          <span class="solo-lectores">{t.ajustes.idioma}</span>
          <select data-prueba="idioma" value={idiomaDe(preferencias)} onChange={(e) => alPreferir({ idioma: e.currentTarget.value as Idioma })}>
            {CODIGOS.map((c) => (
              <option key={c} value={c} lang={c}>
                {IDIOMAS[c].nombre}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          class="redondo"
          data-prueba="tema"
          {...conAyuda(oscuro ? t.ajustes.claro : t.ajustes.oscuro)}
          onClick={() => alPreferir({ tema: oscuro ? 'claro' : 'oscuro' })}
        >
          <Icono nombre={oscuro ? 'sol' : 'luna'} />
        </button>
      </div>
    </header>
  );
}

export function Pie() {
  return (
    <footer class="pie">
      <p>
        {t.pie.proyecto}{' '}
        <a href="https://iayo.es" target="_blank" rel="noopener noreferrer">
          <IAyo />
        </a>
      </p>
      <p>{t.pie.afiliacion}</p>
    </footer>
  );
}
