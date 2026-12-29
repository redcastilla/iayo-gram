# IAyo Gram

Gestor de conversaciones exportadas de Telegram: léelas, busca, analiza, exporta y documenta. Es un único archivo HTML
que se abre con doble clic. Todo se procesa en tu equipo, sin servidor, sin analítica y sin conexión a internet.

[English summary](#english-summary) · [Cambios de cada versión](CHANGELOG.md)

![Pantalla de inicio, con la zona para arrastrar la exportación](docs/capturas/inicio.webp)

## Empezar

1. En Telegram Desktop, abre el chat, pulsa el menú de los tres puntos y elige «Exportar historial del chat». Para la
   cuenta completa, ve a «Ajustes > Avanzado > Exportar datos de Telegram».
2. Elige el formato JSON y marca los adjuntos que quieras conservar. También sirve el HTML, pero trae menos datos.
3. Descarga `IAyo-Gram.html` desde [Releases](https://github.com/redcastilla/iayo-gram/releases/latest). No hay que instalar
   nada.
4. Ábrelo con doble clic en Edge, Chrome o Firefox y arrastra la carpeta exportada, o su ZIP.

El `index.html` que ves en la raíz de este repositorio es código fuente: si lo abres directamente, no funciona.
Las notas de cada versión incluyen la huella SHA-256 del archivo, para comprobar tu copia.

## Qué hace

| Galería | Lector |
| --- | --- |
| ![Galería con fotos, documentos y audio](docs/capturas/galeria.webp) | ![Lector del chat con una búsqueda](docs/capturas/lector.webp) |
| **Análisis** | **Tema oscuro, en inglés** |
| ![Análisis de la actividad del chat](docs/capturas/analisis.webp) | ![Lector en tema oscuro y en inglés](docs/capturas/tema-oscuro.webp) |

Las capturas son de un chat inventado: ni las personas ni los mensajes existen.

- **Importaciones** en un panel lateral: cambia de una a otra, ponles nombre, ordénalas, fíjalas y exporta sus
  adjuntos o sus conversaciones sin entrar en ellas.
- **Ficha** de cada chat: participantes, fechas, mensajes y adjuntos.
- **Galería** por categorías, con búsqueda, visor de fotos, vídeo y audio, pegatinas animadas, enlaces y lista de
  archivos que faltan con su motivo. Los archivos con contenido idéntico comparten tarjeta.
- **Lector del chat**: mensajes con su formato, respuestas, reenvíos, reacciones, encuestas y archivos. Tiene
  búsqueda, filtro por participante, salto a una fecha y marcadores. Aguanta más de 100.000 mensajes.
- **Búsqueda en todos los chats** de una cuenta completa.
- **Análisis** de cada chat, entero o entre fechas: evolución, mapa de calor, picos de actividad, comparación de
  periodos, participación, palabras y emojis, adjuntos, reacciones, mensajes más respondidos, reenvíos y dominios.
  Cada cifra lleva a sus mensajes y cada apartado se descarga en CSV.
- **Exportar conversaciones** a HTML, PDF, TXT y CSV: enteras, los resultados de una búsqueda, los marcadores o un
  intervalo de fechas, con fotos o sin ellas.
- **Informe técnico** de un chat: un PDF y un `manifest.json` con la huella SHA-256 de cada archivo, todos los mensajes,
  los adjuntos que faltan y las direcciones, IP y hashes citados.
- **Descargas** de un archivo, de la selección o de una categoría en ZIP, con carpetas por tipo.
- **Siete idiomas**: español, inglés, catalán, francés, alemán, italiano y portugués de Portugal. Lo que exportas sale
  en el idioma elegido. Las traducciones no las ha revisado una persona nativa: si ves un error, avisa.
- **Tema claro y oscuro**, y manejo completo con el teclado.
- **Papelera** que solo oculta archivos en la galería y en las descargas. La aplicación nunca borra ni modifica
  tu exportación.

## Privacidad

- Nada sale de tu equipo: la aplicación no se conecta a internet.
- Por defecto no guarda nada. Al cerrar o recargar la página, la lista de importaciones y los marcadores se
  pierden.
- Con la casilla «Recordar mis importaciones en este navegador» (Edge y Chrome), guarda en el navegador el nombre
  de cada importación, su posición en la lista, su fecha, las del primer y el último mensaje, cuál se abrió la última
  y el acceso a su carpeta o ZIP. De los mensajes marcados solo guarda su identificador numérico y la posición de su
  chat en la exportación. Nunca guarda textos, autores ni adjuntos.
- La primera vez usa el idioma del navegador, si es uno de los siete, o inglés, y el tema claro. Lo que elijas a mano
  se guarda igual: solo con la casilla. Sin ella va al final de la dirección (`#en-oscuro`), que puedes añadir a tus
  favoritos.
- Al volver o recargar, se abre sola la última importación si el navegador aún permite leerla. Si no, el botón
  «Continuar con…» vuelve a pedir ese permiso.
- Edge y Chrome pueden retirar el permiso de lectura al recargar o cerrar la página. Entonces lo piden una vez por
  importación, la primera vez que la abres o la exportas. Lo leído se conserva en memoria hasta la próxima recarga.
- Los navegadores comparten ese espacio entre todos los HTML abiertos desde el disco: otro HTML local, abierto en el
  mismo navegador, podría ver las fechas, los nombres de la lista y de las carpetas, y esos
  identificadores. No actives la casilla en un equipo compartido.
- Al desactivar la casilla se borra todo lo guardado, y «Quitar de la lista» borra lo de esa importación. Tus
  exportaciones no se tocan. Ninguna página puede volver a leer lo borrado, pero el navegador puede tardar en
  eliminar los restos de sus archivos internos.
- Firefox no ofrece el acceso necesario, así que allí la casilla no aparece.

## Cómo se cuenta en el análisis

- Los avisos de servicio no se cuentan. Los mensajes sin fecha cuentan en el total, pero no en los gráficos por tiempo.
- Un reenvío cuenta como mensaje de quien lo envía, pero sus palabras no.
- En las palabras no entran las direcciones web, los dominios, los correos ni los textos ocultos. Las más comunes de
  siete idiomas (español, catalán, inglés, francés, alemán, italiano y portugués) se ocultan si no marcas la casilla.
- Puedes ocultar a mano otras palabras y volver a mostrarlas. Esa lista no se guarda en el navegador.
- Las horas son las de la exportación. «Últimos 30 días» y «Último año» se cuentan desde el último mensaje del chat.
- De los dominios solo se cuentan las veces: la aplicación no visita ninguna dirección.

## Conversaciones exportadas

- **HTML**: un archivo que se abre en cualquier navegador, sin scripts ni conexión, con las fotos dentro (reducidas a
  1.280 píxeles). Los textos ocultos aparecen plegados.
- **PDF**: en A4, con texto que se puede seleccionar, copiar y buscar, también los emojis y otros alfabetos.
- **TXT**: solo texto.
- **CSV**: una fila por mensaje, en UTF-8 con BOM y separado por punto y coma, para abrirlo con Excel en español. En
  otros idiomas, Excel puede pedir que indiques el separador al importarlo. Un texto que Excel tomaría por una fórmula
  lleva un apóstrofo delante.

En PDF, TXT y CSV, los textos ocultos se escriben con la marca «Oculto». HTML y PDF se dividen en partes de 5.000
mensajes, o menos si hay muchas fotos. Las fotos de la papelera no se incluyen. En Windows, las banderas se ven en el
PDF como dos letras, porque el sistema no trae su dibujo.

Los documentos contienen tus mensajes sin cifrar: guárdalos y compártelos con el mismo cuidado que el chat.

## Informe técnico

Se crea con el botón de la cabecera del chat, visible en todas las pestañas, y abarca siempre el chat entero, también lo que esté en la papelera.

- El PDF recoge el origen y su integridad, los participantes, la cronología, los adjuntos, el inventario de archivos y
  las referencias citadas (URL, dominios, IP y posibles hashes). Sus enlaces no se pueden pulsar. Se divide en partes de
  5.000 mensajes.
- `manifest.json` contiene lo mismo para leerlo con un programa, más la huella de cada PDF. Los nombres de sus campos no
  cambian con el idioma.
- Al terminar se muestra la huella de `manifest.json`. No está dentro del ZIP: anótala aparte para comprobar más
  adelante que nada ha cambiado. En Windows, con `Get-FileHash manifest.json`; en macOS, `shasum -a 256 manifest.json`;
  en Linux, `sha256sum manifest.json`.
- Sin la casilla «Incluir el texto de los mensajes» no sale lo que se escribió, pero sí las referencias que contenía.
- En una cuenta completa solo se detallan los archivos de ese chat; de los demás se indica cuántos son. Eso sí, la huella
  del origen es la de toda la exportación.

El informe describe los archivos que se abrieron: no demuestra que la exportación sea auténtica, ni lleva firma
electrónica o sello de tiempo. Para aportarlo como prueba puede hacer falta un peritaje informático.

## Descargas grandes

A partir de 500 MB, en Edge y Chrome el ZIP se escribe directamente en el disco con «Guardar como». Usa el nombre
propuesto: si eliges un archivo que ya existe, el navegador lo vacía antes de que la aplicación pueda evitarlo. En
Firefox el ZIP se prepara entero antes de guardarse, así que conviene descargar por categorías.

## Desarrollo

```
npm install
npm test             # tests unitarios
npm run build        # genera dist/index.html
npm run test:e2e     # prueba dist/index.html en Edge, Chrome y Firefox
npm run publicar     # genera también dist/IAyo-Gram.html y las notas de la versión, con su huella
node scripts/capturas.mts          # rehace las capturas, con un chat inventado
node scripts/ejemplo-informe.mts   # crea un informe técnico de ejemplo
```

Los textos están en `src/i18n/`, un archivo por idioma. Los tests usan solo datos inventados: no incluyas nunca una
exportación real en el repositorio ni en un aviso de error.

## English summary

IAyo Gram is a local manager for conversations exported from Telegram Desktop (JSON or HTML; a single chat or a full
account; folder or ZIP). It is one HTML file: no server, no analytics, no network requests.

**To use it**, download `IAyo-Gram.html` from [Releases](https://github.com/redcastilla/iayo-gram/releases/latest) and open it
with a double click in Edge, Chrome or Firefox. There is nothing to install. The `index.html` in the root of this
repository is source code and does not work if you open it directly.

- Read and search chats with their formatting, replies, reactions, polls and attachments, even with 100,000 messages.
- Browse photos, videos, voice messages, stickers, documents and links, and download them as a ZIP.
- Analyse activity, participation, words and emojis, reactions and shared domains.
- Export to HTML, PDF, TXT and CSV, or create a technical report with SHA-256 hashes.
- Use it in Spanish, English, Catalan, French, German, Italian or Portuguese. It starts in your browser's language, or in
  English. The translations have not been reviewed by native speakers.
- By default nothing is saved in the browser. An optional checkbox remembers your list of imports, never your messages.

To build it from source, run `npm install` and `npm run build`; the result is `dist/index.html`. When reporting an issue,
never attach a real export. The code is under the MIT licence.
The IAyo name and logo are not covered by it. This project is not affiliated with Telegram.

## Licencia

Código bajo licencia [MIT](LICENSE). Los avisos de terceros están en
[THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) y, dentro de la aplicación, en «Licencias», al pie. Las funciones y la
estructura parten de [WhatsApp Media Extractor](https://github.com/sirvishiny/whatsApp-media-extractor) de
[Jordi Sirvent](https://www.linkedin.com/in/sirvi/). El nombre y el logotipo de IAyo no se ceden con la licencia del código.

IAyo Gram no está afiliado a Telegram.

Un proyecto del hub [IAyo](https://iayo.es) desarrollado por [Eladio Llamas](https://eladiollamas.com) en colaboración con
[Claude](https://claude.com)
