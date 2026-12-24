# IAyo Gram

Gestor de conversaciones exportadas de Telegram. Todo se procesa en tu equipo: un único archivo HTML, sin
servidor, sin analítica y sin conexión a internet.

**En desarrollo.** De momento abre exportaciones de Telegram Desktop en formato JSON o HTML, de un chat o de la
cuenta completa (carpeta, ZIP o archivos sueltos), y muestra la ficha de cada chat. Si puedes elegir, exporta en
JSON: el HTML trae menos datos.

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
