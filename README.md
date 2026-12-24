# IAyo Gram

Gestor de conversaciones exportadas de Telegram. Todo se procesa en tu equipo: un único archivo HTML, sin
servidor, sin analítica y sin conexión a internet.

**En desarrollo.** De momento abre exportaciones de Telegram Desktop en formato JSON o HTML, de un chat o de la
cuenta completa (carpeta, ZIP o archivos sueltos). Si puedes elegir, exporta en
JSON: el HTML trae menos datos.

- **Ficha** de cada chat: participantes, fechas, mensajes y adjuntos.
- **Galería** por categorías, con búsqueda, visor de fotos, vídeo y audio, pegatinas animadas, enlaces y lista de
  archivos que faltan con su motivo. Los archivos con contenido idéntico comparten tarjeta.
- **Descargas** de un archivo, de la selección o de una categoría en ZIP, con carpetas por tipo.
- **Papelera** que solo oculta archivos en la galería y en las descargas. La aplicación nunca borra ni modifica
  tu exportación.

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
