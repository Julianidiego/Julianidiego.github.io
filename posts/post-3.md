---
title: "Automatización ética en la web moderna: diseño de bots recolectores resilientes con Python y GitHub Actions"
date: "2026-12-07"
category: "Sistemas y automatización"
summary: "Un diseño incremental para recolectar metadatos públicos con límites, respeto por robots.txt, reintentos acotados, deduplicación y revisión humana."
slug: "post-3"
reading_time: "6 min"
---

Que una página sea pública no significa que cualquier forma de recolección sea razonable. Un bot responsable minimiza solicitudes, identifica su propósito, observa las reglas publicadas por el sitio y conserva únicamente lo necesario. En vez de copiar artículos completos, puede registrar título, fecha, URL, etiquetas y un extracto breve para orientar una lectura posterior. La automatización debe ayudar a descubrir fuentes, no sustituirlas.

## Empezar por la interfaz más barata

Antes de analizar HTML conviene buscar un feed RSS o Atom. Un feed ofrece entradas estructuradas, evita descargar páginas de archivo y suele incluir título, enlace, fecha, categorías y resumen. Si el feed no está disponible, un cliente puede consultar una página pública de índice con una frecuencia baja. No debería seguir enlaces indiscriminadamente, recorrer páginas completas ni intentar eludir restricciones.

El flujo comienza por `robots.txt`. La política de exclusión de robots no es un mecanismo de autorización ni una especificación completa de uso, pero es una señal operativa que debe respetarse en este tipo de curaduría. Un bot puede consultar esa política antes de solicitar el feed, usar un identificador de agente claro y detener la ejecución si la ruta está prohibida o la política no se puede comprobar.

El principio de minimización también afecta a la salida. Los fragmentos deben ser breves y atribuibles a su fuente original. Si el resumen del feed es muy largo, se recorta; no se descarga el cuerpo completo solo para construir un resumen alternativo. Cuando el feed no ofrece un extracto, las palabras clave pueden derivarse del título y las etiquetas sin copiar el artículo.

## Funciones pequeñas y fallos explícitos

Separar el código en operaciones comprobables evita que una rutina de red decida también cómo transformar datos y escribir archivos. Una función consulta; otra interpreta XML; otra normaliza texto; otra calcula una huella; una última escribe JSON. El comportamiento de cada parte puede probarse con ejemplos falsos sin conectarse a una fuente externa.

Las respuestas de red fallan por razones distintas: tiempo de espera, desconexión, límite de solicitudes o error temporal del servidor. Reintentar todo de manera inmediata empeora la carga y no corrige errores permanentes. Un cliente prudente limita los intentos y aplica backoff exponencial con variación aleatoria:

```text
espera(n) = min(tope, base × 2^n) + variación
```

Errores 429 y ciertos 5xx pueden justificar reintento; una respuesta 404 no. Si se recibe `Retry-After`, se debe preferir ese tiempo, con un límite operacional explícito. Tras agotar los intentos, el proceso falla de manera visible y el workflow informa el resultado. No debe transformar una caída en un archivo exitoso pero vacío.

## Identidad y deduplicación

El título no es una clave estable: puede cambiar, repetirse o variar en puntuación. El enlace canónico de la entrada sirve como identidad inicial. Normalizar el URL —eliminar fragmentos, resolver redirecciones solo si se necesita y conservar parámetros que alteren realmente el recurso— permite calcular un SHA-256 reproducible. Una huella criptográfica no garantiza identidad semántica; simplemente ofrece una clave compacta y estable para comparar el historial.

El archivo de ideas puede guardar esa huella junto con el registro. En cada ejecución, se leen las huellas existentes, se comparan las nuevas entradas y solo se escriben novedades. La operación debe ser idempotente: ejecutar el proceso dos veces con el mismo feed no duplica datos. Si no existen novedades, el archivo no necesita actualizar una marca temporal que produzca ruido en cada cron.

Los campos de salida deben estar normalizados y acotados: título limpio, fecha de publicación si la fuente la aporta, URL, etiquetas, extracto corto, minutos de lectura estimados y términos destacados. El tiempo de lectura de un extracto pequeño no representa el artículo completo; por eso es más honesto describirlo como estimación del texto disponible, o usar la longitud declarada por el feed si existe.

## Automatizar sin perder revisión

GitHub Actions puede ejecutar el recolector con una programación semanal, además de permitir activación manual. El workflow debe tener permisos mínimos: lectura de contenido para CI y escritura solo para el job que publica novedades. Antes de crear un commit, verifica que `git diff` contenga cambios reales. Los errores no deben activar una publicación de datos incompletos.

Las pruebas unitarias no consultan la web real. Una respuesta RSS simulada prueba la extracción; XML malformado prueba el error; HTTP 503 seguido de 200 prueba la política de reintentos; una respuesta 404 prueba que no se repite; dos entradas con el mismo enlace prueban deduplicación. El `sleep`, el cliente HTTP, el reloj y la ruta de salida se inyectan para que estas pruebas sean rápidas y deterministas.

También se prueban límites: campos ausentes, caracteres HTML, fecha no parseable, etiqueta duplicada y extracto excesivo. El contenido debe insertarse como texto en la interfaz, no convertirse en HTML confiable. Los enlaces externos deben validarse como HTTP o HTTPS, y la página debe indicar que la idea fue curada desde una fuente externa con acceso al original.

## Un índice, no un oráculo

La clasificación por palabras frecuentes es una ayuda modesta. Puede eliminar palabras comunes, normalizar tildes y contar términos de un vocabulario técnico, pero no comprende argumentos ni determina relevancia intelectual. Su resultado debe presentarse como pista de búsqueda, no como conclusión editorial.

Una bitácora automatizada útil mantiene procedencia, fecha y contexto suficiente para que una persona abra la fuente, confirme el pasaje y decida si merece un ensayo. Debe permitir borrar registros obsoletos y explicar cómo se recolectaron. La calidad del sistema no se mide por la cantidad de enlaces acumulados, sino por el tiempo que ahorra sin ocultar el origen, distorsionar el contenido o cargar indebidamente el sitio consultado.

La automatización ética es, en consecuencia, una propiedad del diseño completo: lo que se solicita, lo que se guarda, lo que se publica, cómo se recupera de errores y qué decisiones reserva a una persona. Un bot pequeño, limitado y verificable puede ser más valioso que un crawler amplio cuyo comportamiento nadie puede explicar.

### Fuentes para continuar

- [RFC 9309: Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309).
- [RSS 2.0 Specification](https://www.rssboard.org/rss-specification).
- [GitHub Actions: controlar permisos de GITHUB_TOKEN](https://docs.github.com/actions/security-guides/automatic-token-authentication).
