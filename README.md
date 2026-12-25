# IAyo Gram

Gestor de conversaciones exportadas de Telegram. Todo se procesa en tu equipo: un único archivo HTML, sin
servidor, sin analítica y sin conexión a internet.

**En desarrollo.** De momento abre exportaciones de Telegram Desktop en formato JSON o HTML, de un chat o de la
cuenta completa (carpeta, ZIP o archivos sueltos). Si puedes elegir, exporta en
JSON: el HTML trae menos datos.

- **Importaciones** en un panel lateral: cambia de una a otra, ponles nombre, ordénalas, fíjalas y exporta sus
  adjuntos sin entrar en ellas.
- **Ficha** de cada chat: participantes, fechas, mensajes y adjuntos.
- **Galería** por categorías, con búsqueda, visor de fotos, vídeo y audio, pegatinas animadas, enlaces y lista de
  archivos que faltan con su motivo. Los archivos con contenido idéntico comparten tarjeta.
- **Lector del chat**: mensajes con su formato, respuestas, reenvíos, reacciones, encuestas y archivos. Tiene
  búsqueda, filtro por participante, salto a una fecha y marcadores. Aguanta más de 100.000 mensajes.
- **Búsqueda en todos los chats** de una cuenta completa.
- **Descargas** de un archivo, de la selección o de una categoría en ZIP, con carpetas por tipo.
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
- Al volver o recargar, se abre sola la última importación si el navegador aún permite leerla. Si no, el botón
  «Continuar con…» vuelve a pedir ese permiso.
- Los navegadores comparten ese espacio entre todos los HTML abiertos desde el disco: otro HTML local, abierto en el
  mismo navegador, podría ver las fechas, los nombres de la lista y de las carpetas, y esos
  identificadores. No actives la casilla en un equipo
  compartido.
- Al desactivar la casilla se borra todo lo guardado, y «Quitar de la lista» borra lo de esa importación. Tus
  exportaciones no se tocan. Ninguna página puede volver a leer lo borrado, pero el navegador puede tardar en
  eliminar los restos de sus archivos internos.
- Firefox no ofrece el acceso necesario, así que allí la casilla no aparece.

## Descargas grandes

A partir de 500 MB, en Edge y Chrome el ZIP se escribe directamente en el disco con «Guardar como». Usa el nombre
propuesto: si eliges un archivo que ya existe, el navegador lo vacía antes de que la aplicación pueda evitarlo. En
Firefox el ZIP se prepara entero antes de guardarse, así que conviene descargar por categorías.

## Desarrollo

```
npm install
npm test             # tests unitarios
npm run build        # genera dist/index.html
npm run test:e2e     # prueba dist/index.html en Edge y Firefox
```

## Licencia

Código bajo licencia [MIT](LICENSE). Los avisos de terceros están en
[THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt). El nombre y el logotipo de IAyo no se ceden con la
licencia del código.

IAyo Gram es un proyecto de [IAyo](https://iayo.es) y no está afiliado a Telegram.
