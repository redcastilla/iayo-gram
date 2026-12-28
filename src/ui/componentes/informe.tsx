import { useRef, useState } from 'preact/hooks';
import { t } from '../../i18n/indice.ts';
import type { ResumenChat } from '../../modelo/tipos.ts';
import { Icono } from '../iconos.tsx';
import { nombreDeChat } from '../selector.ts';
import { Dialogo } from './dialogo.tsx';

/** Explica qué lleva el informe y deja decidir si sale lo escrito. */
export function CrearInforme({ chat, alCrear, alCerrar }: { chat: ResumenChat; alCrear: (conTexto: boolean) => void; alCerrar: () => void }) {
  const [conTexto, setConTexto] = useState(true);
  return (
    <Dialogo etiqueta={t.informe.titulo} clase="dialogo panel exportar" prueba="crear-informe" alCerrar={alCerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          alCrear(conTexto);
        }}
      >
        <h2>{t.informe.dialogo.titulo.replace('{detalle}', () => nombreDeChat(chat))}</h2>
        <p>{t.informe.dialogo.contenido}</p>
        <p class="tenue">{t.informe.dialogo.alcance}</p>
        <label class="opcion">
          <input type="checkbox" checked={conTexto} aria-labelledby="con-texto" aria-describedby="ayuda-con-texto" onChange={(e) => setConTexto(e.currentTarget.checked)} />
          <span>
            <strong id="con-texto">{t.informe.dialogo.conTexto}</strong>
            <span class="tenue" id="ayuda-con-texto">
              {t.informe.dialogo.ayudaTexto}
            </span>
          </span>
        </label>
        <p class="cuidado">{t.informe.dialogo.limites}</p>
        <div class="acciones">
          <button type="button" class="boton" onClick={alCerrar}>
            {t.cancelar}
          </button>
          <button type="submit" class="boton principal">
            <Icono nombre="descargar" />
            {t.informe.dialogo.crear}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

/** La huella de `manifest.json` no puede ir dentro de él: solo se ve aquí. */
export function InformeListo({ huella, alCerrar }: { huella: string; alCerrar: () => void }) {
  const codigo = useRef<HTMLElement>(null);
  const [copia, setCopia] = useState<string>('');
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(huella);
      setCopia(t.informe.dialogo.copiada);
    } catch {
      // Sin acceso al portapapeles, queda seleccionada para copiarla a mano.
      getSelection()?.selectAllChildren(codigo.current!);
      setCopia(t.informe.dialogo.aMano);
    }
  };
  return (
    <Dialogo etiqueta={t.informe.dialogo.guardado} clase="dialogo panel exportar" prueba="informe-listo" alCerrar={alCerrar}>
      <h2>{t.informe.dialogo.guardado}</h2>
      <p>{t.informe.dialogo.anotar}</p>
      <p class="huella">
        <span class="tenue">{t.informe.dialogo.huella}</span>
        <code ref={codigo} data-prueba="huella">
          {huella}
        </code>
      </p>
      <p class="tenue" role="status" data-prueba="copia">
        {copia}
      </p>
      <div class="acciones">
        <button type="button" class="boton" onClick={() => void copiar()}>
          {t.informe.dialogo.copiar}
        </button>
        <button type="button" class="boton principal" onClick={alCerrar}>
          {t.informe.dialogo.cerrar}
        </button>
      </div>
    </Dialogo>
  );
}
