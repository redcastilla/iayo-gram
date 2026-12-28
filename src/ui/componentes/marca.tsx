import { useState } from 'preact/hooks';
import licencia from '../../../LICENSE?raw';
import logotipo from '../../../marca/iayo-logotipo.png?inline';
import avisos from '../../../THIRD_PARTY_NOTICES.txt?raw';
import { CODIGOS, IDIOMAS, type Idioma } from '../../i18n/idiomas.ts';
import { t } from '../../i18n/indice.ts';
import { VERSION } from '../../version.ts';
import { Icono, conAyuda } from '../iconos.tsx';
import { idiomaDe, type Preferencias } from '../preferencias.ts';
import { Dialogo } from './dialogo.tsx';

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
  const [abiertas, setAbiertas] = useState(false);
  return (
    <footer class="pie">
      <p>
        {t.pie.proyecto}{' '}
        <a href="https://iayo.es" target="_blank" rel="noopener noreferrer">
          <IAyo />
        </a>
      </p>
      <p>{t.pie.afiliacion}</p>
      <button type="button" class="enlace" data-prueba="licencias" onClick={() => setAbiertas(true)}>
        {t.pie.licencias}
      </button>
      {abiertas && (
        // Quien solo tenga este archivo debe poder leer los avisos que exigen esas licencias.
        <Dialogo etiqueta={t.pie.licencias} clase="dialogo panel licencias" prueba="dialogo-licencias" alCerrar={() => setAbiertas(false)}>
          <h2>
            {t.pie.licencias} · IAyo Gram {VERSION}
          </h2>
          <p>{t.licencias.texto}</p>
          <pre tabIndex={0} role="group" aria-label={t.pie.licencias}>
            {`${licencia}\n${avisos}`}
          </pre>
          <div class="acciones">
            <button type="button" class="boton principal" onClick={() => setAbiertas(false)}>
              {t.cerrarAviso}
            </button>
          </div>
        </Dialogo>
      )}
    </footer>
  );
}
