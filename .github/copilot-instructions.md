# Reglas de Arquitectura, Ingeniería y Diseño - Portfolio Personal

## Estética y UI (Cero Clichés de IA)
- **Prohibiciones estrictas:** NO utilizar glassmorphism (`backdrop-filter`), degradados neón, sombras difusas multicolores (`box-shadow` exagerados), bordes excesivamente redondeados (`border-radius > 4px`), tarjetas flotantes genéricas ni emojis en la interfaz.
- **Inspiración visual:** Diseño editorial clásico, sobrio y técnico, inspirado en publicaciones académicas, manuales de ingeniería de mediados del siglo XX y blogs minimalistas como *vonneumannmachine.wordpress.com*.
- **Tipografía y Color:** Alto contraste (fondo papel crudo `#F9F8F6` o blanco puro `#FFFFFF` con tinta negra `#111111` y un único color de acento sobrio, como azul cobalto `#003366` o rojo óxido `#8B2635`). Uso de tipografías serif clásicas para lectura de ensayos y monoespaciadas para metadatos, fechas, etiquetas y código.
- **Stack técnico:** HTML5 semántico, CSS3 puro (Grid/Flexbox, variables CSS) y Vanilla JavaScript (ES6+). Cero frameworks pesados (sin React, Tailwind ni Bootstrap) para garantizar carga instantánea en GitHub Pages.
- **Sistema editorial:** Mantener cabecera de boletín, navegación común, grilla de contenido/índice, filetes de 1 px o dobles de 3 px, capitulares en cuerpos largos, notas marginales y colofón. Las páginas multipágina comparten `css/editorial.css`.
- **Accesibilidad:** HTML semántico, un `h1` por página, landmarks con nombres accesibles, navegación por teclado, estados anunciados con `aria-live`, enlaces descriptivos y controles con etiquetas explícitas. Contraste objetivo WCAG AAA (7:1 texto normal y 4.5:1 texto grande); no transmitir estado solo con color. Incluir foco visible y respetar `prefers-reduced-motion`.
- **Contenido:** Las fichas y ensayos deben distinguir hechos publicados, alcance descrito por el autor, hipótesis y trabajo en progreso. No inventar métricas, clientes, despliegues, credenciales ni impacto. No publicar datos operativos confidenciales.
- **Datos estáticos:** Validar entradas antes de renderizar; construir contenido con APIs DOM y `textContent`, nunca interpolar datos externos en `innerHTML`. `data/projects.json`, `data/posts.json` y `data/credentials.json` son manifiestos versionados para GitHub Pages. Publicar credenciales solo con emisor, fecha y fuente de verificación respaldados.

## Automatización y Bots (GitHub Actions + Python/Node)
- Los bots que extraen ideas, referencias o metadatos de fuentes externas (como el feed RSS o páginas de etiquetas de *vonneumannmachine.wordpress.com*) deben ejecutarse mediante **GitHub Actions** programados (`cron`), nunca mediante scraping en el navegador.
- Todo bot debe comprobar y respetar `robots.txt`, usar una frecuencia baja e identificarse con un User-Agent claro. Preferir RSS/Atom; usar reintentos limitados con backoff solo para errores temporales y fallar explícitamente ante errores permanentes.
- Almacenar solo metadatos y extractos breves atribuidos; nunca republicar artículos completos. Deduplicar por SHA-256 de una identidad canónica, conservar procedencia y escribir JSON determinista solo cuando existan novedades en `/data/ideas-feed.json`.
- Conceder `contents: write` únicamente al job de publicación automatizada; CI y pull requests usan permisos de solo lectura. No incluir secretos en código, logs ni artefactos.

## Estándares de Ingeniería (Para evaluación de calidad)
- Todo script de procesamiento de datos o bot debe incluir pruebas unitarias (`pytest` o `node --test`).
- Mantener funciones pequeñas, modulares, tipadas cuando el lenguaje lo permita y documentadas con docstrings/JSDoc claros.
- Probar parseo y validación con datos simulados; las pruebas unitarias no deben depender de la red ni acceder a datos reales.
- Ejecutar `npm test` y `python -m unittest discover -s tests -p 'test_*.py' -v` antes de integrar cambios de frontend o del bot.
- Las páginas deben funcionar como HTML estático bajo una subruta de GitHub Pages: usar rutas relativas a la ubicación del módulo/página y no depender de directory listing del servidor.
