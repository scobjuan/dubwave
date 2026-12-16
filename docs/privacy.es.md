# Política de privacidad

Última actualización: 2026-12-16

Dubwave está construido para que tus datos nunca salgan de tu dispositivo.

- **Qué lee.** En páginas con video, Dubwave lee los subtítulos del video y el estado del
  reproductor (tiempo, reproducción y pausa, volumen) para mostrar subtítulos traducidos y
  doblarlos.
- **Dónde funciona.** Solo en los sitios que permitas: todos los sitios con un clic, o un
  sitio a la vez desde el popup. Sin ese permiso solo funciona en la pestaña actual cuando
  usas el popup o el atajo de teclado, y solo durante esa visita. Puedes retirar el acceso
  en la página de configuración o en tu navegador cuando quieras.
- **Dónde se procesa.** La traducción y la voz se ejecutan en tu dispositivo, con el
  traductor y las voces de tu navegador y de tu sistema operativo, o con modelos de idioma
  que Dubwave descarga una sola vez y guarda localmente. En los navegadores Chromium la
  traducción se ejecuta en una página oculta de la extensión (el permiso "offscreen"), nunca
  dentro de los sitios que visitas.
- **Qué guarda.** Tu configuración y tus preferencias por sitio (sincronizadas por tu
  navegador si activaste la sincronización), una caché local de traducciones y los modelos
  descargados. La caché guarda las líneas traducidas bajo una huella de la línea original, no
  el texto original, y nada de las ventanas privadas. Puedes borrarlos desde la página de
  configuración o quitando la extensión.
- **Qué envía.** Nada sobre ti ni sobre lo que ves. Dubwave hace dos tipos de peticiones
  de red. Para leer los subtítulos, puede pedir al sitio que estás viendo el archivo de
  subtítulos del video, como hace el reproductor del sitio cuando activas los subtítulos. Fuera
  de eso, solo descarga modelos de idioma y voces, desde direcciones públicas, sin
  identificadores ni cookies, y solo después de que eliges **Descargar** en el video. Los
  modelos de traducción vienen de los servidores públicos de descargas de Mozilla, los mismos
  archivos que Firefox usa para sus propias traducciones:
  `firefox-settings-attachments.cdn.mozilla.net` en Firefox, y el almacenamiento de modelos de
  Mozilla en `storage.googleapis.com` en Chrome, Edge, Brave, Opera y Vivaldi. En esos
  navegadores Dubwave pide al instalarse acceso a ese almacenamiento, solo para descargar
  modelos; nunca envía allí contenido de las páginas. Dubwave comprueba cada archivo con una
  huella que trae incluida antes de guardarlo.
- **Qué nunca hace.** Sin cuentas, sin analítica, sin publicidad, sin rastreo, sin venta
  ni cesión de datos, sin código cargado de forma remota.

Preguntas: abre un issue en https://github.com/scobjuan/dubwave/issues o escribe a
scobjuan@gmail.com.
