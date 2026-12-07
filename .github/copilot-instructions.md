# Reglas de Arquitectura y Diseño - Portfolio Personal

## Estética y UI (Cero Clichés de IA)
- **Prohibiciones estrictas:** NO utilizar glassmorphism (`backdrop-filter`), degradados neón, sombras difusas multicolores (`box-shadow` exagerados), bordes excesivamente redondeados (`border-radius > 4px`), tarjetas flotantes genéricas ni emojis en la interfaz.
- **Inspiración visual:** Diseño editorial clásico, sobrio y técnico, inspirado en publicaciones académicas, manuales de ingeniería de mediados del siglo XX y blogs minimalistas como *vonneumannmachine.wordpress.com*.
- **Tipografía y Color:** Alto contraste (fondo papel crudo `#F9F8F6` o blanco puro `#FFFFFF` con tinta negra `#111111` y un único color de acento sobrio, como azul cobalto `#003366` o rojo óxido `#8B2635`). Uso de tipografías serif clásicas para lectura de ensayos y monoespaciadas para metadatos, fechas, etiquetas y código.
- **Stack técnico:** HTML5 semántico, CSS3 puro (Grid/Flexbox, variables CSS) y Vanilla JavaScript (ES6+). Cero frameworks pesados (sin React, Tailwind ni Bootstrap) para garantizar carga instantánea en GitHub Pages.

## Automatización y Bots (GitHub Actions + Python/Node)
- Los bots que extraen ideas, referencias o metadatos de fuentes externas (como el feed RSS o páginas de etiquetas de *vonneumannmachine.wordpress.com*) deben ejecutarse mediante **GitHub Actions** programados (`cron`), nunca mediante *scraping* en el navegador del cliente.
- Todo bot debe respetar `robots.txt`, extraer únicamente títulos, fechas, enlaces y conceptos clave (sin plagiar artículos completos) y guardar los resultados estructurados en `/data/ideas-feed.json` para que el frontend los renderice de forma estática.

## Estándares de Ingeniería (Para evaluación de calidad)
- Todo script de procesamiento de datos o bot debe incluir pruebas unitarias (`pytest` o `node --test`).
- Mantener funciones puras, modulares y documentadas con docstrings/JSDoc claros.
