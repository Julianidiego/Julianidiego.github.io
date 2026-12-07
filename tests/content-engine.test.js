// @ts-check

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  loadPost,
  estimateReadingTime,
  observeWebVitals,
  parsePost,
  renderPosts,
  buildBibTeXCitation,
} from "../js/content-engine.js";

/**
 * @typedef {{name: "FCP" | "CLS", value: number}} TestWebVital
 */

const VALID_POST = `---
title: "Artículo: prueba"
date: "2026-12-01"
category: "Ensayo"
summary: "Resumen con comillas: \\"sí\\" y acentos."
slug: "articulo-prueba"
---

# Texto especial

Contenido <script>alert("x")</script> & caracteres Unicode: ñ.
`;

test("parsePost valida frontmatter y conserva el cuerpo Markdown", () => {
  const post = parsePost(VALID_POST);

  assert.equal(post.title, "Artículo: prueba");
  assert.equal(post.date, "2026-12-01");
  assert.equal(post.summary, 'Resumen con comillas: "sí" y acentos.');
  assert.match(post.content, /<script>alert\("x"\)<\/script> & caracteres Unicode: ñ/);
});

test("el artículo de prueba cumple el esquema publicado", async () => {
  const source = await readFile(
    new URL("../content/posts/primer-articulo-de-prueba.md", import.meta.url),
    "utf8",
  );
  const post = parsePost(source);

  assert.equal(post.slug, "primer-articulo-de-prueba");
  assert.equal(post.category, "Ensayo");
});

test("la reflexión editorial cumple el esquema publicado", async () => {
  const source = await readFile(
    new URL(
      "../content/posts/2026-12-01-arquitectura-editorial.md",
      import.meta.url,
    ),
    "utf8",
  );
  const post = parsePost(source);

  assert.equal(post.title, "Arquitectura Editorial y Sobriedad Digital");
  assert.equal(post.date, "2026-12-01");
  assert.equal(post.category, "Tecnología & Arquitectura");
  assert.equal(post.slug, "2026-12-01-arquitectura-editorial");
});

test("el ensayo fechado renderiza fecha, categoría y tiempo estimado", async () => {
  const source = await readFile(
    new URL(
      "../content/posts/2026-12-01-arquitectura-editorial.md",
      import.meta.url,
    ),
    "utf8",
  );
  const document = new FakeDocument();
  const container = new FakeElement("div", document);
  const statusElement = new FakeElement("p", document);
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    text: async () => source,
  });

  await renderPosts(
    ["2026-12-01-arquitectura-editorial"],
    container,
    statusElement,
    {
      baseUrl: new URL("https://example.test/content/posts/"),
      fetchImpl,
    },
  );

  const metadata = container.children[0].children[0].children[0];
  assert.equal(metadata.children[0].textContent, "Tecnología & Arquitectura");
  assert.equal(metadata.children[2].dateTime, "2026-12-01");
  assert.equal(metadata.children[2].textContent, "2026-12-01");
  assert.equal(metadata.children[4].textContent, "1 min de lectura");
});

test("las tres publicaciones nuevas cumplen el esquema y el manifiesto", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../data/posts.json", import.meta.url), "utf8"),
  );
  assert.equal(manifest.posts.length, 3);

  for (const entry of manifest.posts) {
    const source = await readFile(
      new URL(`../posts/${entry.file}`, import.meta.url),
      "utf8",
    );
    const post = parsePost(source);
    assert.equal(post.slug, entry.slug);
    assert.equal(post.title, entry.title);
    assert.equal(post.date, entry.date);
    assert.equal(post.category, entry.category);
    assert.equal(post.summary, entry.summary);
    assert.equal(post.readingTime, entry.readingTime);
    assert.ok(post.content.split(/\s+/).length > 350);
  }
});

test("el catálogo publica cinco fichas técnicas completas sin métricas inventadas", async () => {
  const catalog = JSON.parse(
    await readFile(new URL("../data/projects.json", import.meta.url), "utf8"),
  );
  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.projects.length, 5);
  for (const project of catalog.projects) {
    assert.ok(project.id);
    assert.ok(project.architecture);
    assert.ok(project.problem);
    assert.ok(project.decisions.length > 0);
    assert.ok(project.technologies.length > 0);
    assert.ok(project.year);
    assert.ok(project.status);
    assert.ok(project.metrics);
    assert.ok(project.links.length > 0);
  }
  assert.match(catalog.projects[0].metrics, /No se publican métricas/);
});

test("las páginas editoriales principales comparten estilos y navegación", async () => {
  const pages = ["index.html", "portfolio.html", "blog.html", "categorias.html", "radar.html", "credenciales.html"];
  for (const page of pages) {
    const html = await readFile(new URL(`../${page}`, import.meta.url), "utf8");
    assert.match(html, /<html lang="es">/);
    assert.match(html, /href="css\/editorial\.css"/);
    assert.match(html, /<main\b[^>]*id="contenido"/);
    assert.match(html, /<h1\b/);
    for (const target of pages) {
      assert.match(html, new RegExp(`href="${target}"`));
    }
  }
});

test("la portada presenta navegación, experiencia profesional y responsividad", async () => {
  const html = await readFile(
    new URL("../index.html", import.meta.url),
    "utf8",
  );
  const stylesheet = await readFile(
    new URL("../css/editorial.css", import.meta.url),
    "utf8",
  );

  for (const section of ["ensayos", "proyectos", "experiencia", "credenciales"]) {
    assert.match(html, new RegExp(`href="#${section}"`));
    assert.match(html, new RegExp(`id="${section}"`));
  }
  assert.match(html, /aria-current="page">Inicio/);
  assert.match(html, /<main class="page-layout" id="contenido">/);
  assert.match(html, /<aside class="editorial-rail"[^>]*>/);
  assert.match(html, /<nav class="page-index"[^>]*>/);
  assert.match(html, /<aside class="margin-note">/);
  assert.ok(html.indexOf('class="profile-intro"') < html.indexOf('id="ensayos"'));
  assert.match(html, /id="intro-title">Sistemas útiles empiezan con datos confiables/);
  assert.match(html, /href="css\/editorial\.css"/);
  assert.match(stylesheet, /\.page-layout\s*\{[^}]*7fr\)[^}]*3fr\)/s);
  assert.match(stylesheet, /\.profile-intro\s*\{[^}]*border-bottom:\s*3px double/s);
  assert.match(stylesheet, /\.essay\s*\{[^}]*border-top:\s*1px solid/s);
  assert.match(stylesheet, /\.essay-body > p:first-of-type::first-letter/);
  assert.match(stylesheet, /\.colophon\s*\{[^}]*border-top:\s*3px double/s);
  assert.match(stylesheet, /--accent:\s*#003366/);
  assert.match(stylesheet, /@media \(max-width: 54rem\)\s*\{[\s\S]*?\.page-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
});

test("estimateReadingTime cuenta palabras Unicode y redondea a minutos", () => {
  assert.equal(estimateReadingTime(""), 1);
  assert.equal(estimateReadingTime("á ".repeat(199)), 1);
  assert.equal(estimateReadingTime(`${"palabra ".repeat(200)}fin`), 2);
});

test("loadPost resuelve artículos desde posts/", async () => {
  const source = await readFile(
    new URL("../posts/post-1.md", import.meta.url),
    "utf8",
  );
  const fetchImpl = async (url) => {
    assert.ok(url.pathname.endsWith("/posts/post-1.md"));
    return { ok: true, status: 200, text: async () => source };
  };

  const post = await loadPost("post-1", { fetchImpl });
  assert.equal(post.slug, "post-1");
});

test("parsePost rechaza frontmatter ausente o malformado", () => {
  assert.throws(() => parsePost("# Sin metadatos"), /Frontmatter YAML ausente/);
  assert.throws(
    () =>
      parsePost(`---
title: "Título"
línea inválida
---`),
    /Línea YAML malformada/,
  );
  assert.throws(
    () =>
      parsePost(`---
title: "Título"
date: "2026-12-01"
category: "Ensayo"
summary: "Resumen"
---`),
    /Falta el campo YAML obligatorio: slug/,
  );
});

test("parsePost rechaza claves duplicadas, campos desconocidos y fechas imposibles", () => {
  const duplicate = VALID_POST.replace(
    'title: "Artículo: prueba"',
    'title: "Primero"\ntitle: "Duplicado"',
  );
  const unknown = VALID_POST.replace(
    'slug: "articulo-prueba"',
    'slug: "articulo-prueba"\nauthor: "Desconocido"',
  );
  const invalidDate = VALID_POST.replace("2026-12-01", "2026-02-30");
  const nonString = VALID_POST.replace(
    'category: "Ensayo"',
    "category: true",
  );

  assert.throws(() => parsePost(duplicate), /Campo YAML duplicado/);
  assert.throws(() => parsePost(unknown), /Campo YAML no permitido/);
  assert.throws(() => parsePost(invalidDate), /fecha válida/);
  assert.throws(() => parsePost(nonString), /Cadena YAML simple ambigua/);
});

test("buildBibTeXCitation genera BibTeX válido y escapa caracteres especiales", () => {
  const post = parsePost(
    VALID_POST.replace(
      'title: "Artículo: prueba"',
      'title: "Matrices {A_%} & lógica"',
    ).replace('category: "Ensayo"', 'category: "Datos & sistemas_2"'),
  );
  const citation = buildBibTeXCitation(
    post,
    "https://example.test/cuaderno/blog.html?post=articulo-prueba",
  );

  assert.match(citation, /^@misc\{julianidiego-articulo-prueba-2026,/);
  assert.match(citation, /author = \{Juliani, Diego Hernán\}/);
  assert.ok(
    citation.includes(String.raw`  title = {Matrices \{A\_\%\} \& lógica},`),
  );
  assert.match(citation, /month = dec,/);
  assert.match(
    citation,
    /url = \{https:\/\/example\.test\/cuaderno\/blog\.html\?post=articulo-prueba\}/,
  );
  assert.match(citation, /note = \{Categoría: Datos \\& sistemas\\_2\}/);
  assert.throws(
    () => buildBibTeXCitation(post, "javascript:alert(1)"),
    /URL HTTP\(S\) válida/,
  );
  assert.throws(
    () => buildBibTeXCitation({ ...post, slug: "../bad" }, "https://example.test/"),
    /metadatos no válidos/,
  );
});

test("loadPost anuncia y rechaza una respuesta de artículo inexistente", async () => {
  const statusElement = { textContent: "" };
  const fetchImpl = async () => ({
    ok: false,
    status: 404,
    text: async () => "",
  });

  await assert.rejects(
    loadPost("no-existe", { fetchImpl, statusElement }),
    /404/,
  );
  assert.equal(statusElement.textContent, "No se pudo cargar el artículo (404).");
});

test("loadPost valida el slug antes de solicitar el archivo", async () => {
  let fetchCalled = false;
  const fetchImpl = async () => {
    fetchCalled = true;
    return { ok: true, status: 200, text: async () => VALID_POST };
  };

  await assert.rejects(loadPost("../secreto", { fetchImpl }), /Slug.*no válido/);
  assert.equal(fetchCalled, false);
});

test("loadPost anuncia los fallos de red", async () => {
  const statusElement = { textContent: "" };
  const fetchImpl = async () => {
    throw new Error("network unavailable");
  };

  await assert.rejects(
    loadPost("articulo-prueba", { fetchImpl, statusElement }),
    /network unavailable/,
  );
  assert.equal(
    statusElement.textContent,
    "No se pudo conectar para cargar el artículo.",
  );
});

test("renderPosts anuncia estados y trata el cuerpo como texto, no como HTML", async () => {
  const document = new FakeDocument();
  const container = new FakeElement("div", document);
  const statusElement = new FakeElement("p", document);
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    text: async () => VALID_POST,
  });

  const posts = await renderPosts(
    ["articulo-prueba"],
    container,
    statusElement,
    { baseUrl: new URL("https://example.test/content/posts/"), fetchImpl },
  );

  assert.equal(posts.length, 1);
  assert.equal(statusElement.getAttribute("aria-live"), "polite");
  assert.equal(statusElement.getAttribute("role"), "status");
  assert.equal(statusElement.textContent, "Se cargaron 1 artículos.");
  assert.equal(container.getAttribute("aria-busy"), "false");

  const article = container.children[0];
  assert.equal(article.tagName, "ARTICLE");
  assert.equal(article.tabIndex, 0);
  assert.equal(article.getAttribute("aria-labelledby"), "articulo-prueba-title");
  const renderedText = collectText(article);
  assert.match(renderedText, /<script>alert\("x"\)<\/script>/);
  assert.equal(findByTag(article, "SCRIPT"), undefined);
  assert.equal(findByTag(article, "H3")?.textContent, "Texto especial");
  assert.equal(findByTag(article, "SPAN")?.textContent, "Ensayo");
  assert.match(renderedText, /1 min de lectura/);
});

test("renderPosts crea bloques semánticos para títulos, listas, citas y código", async () => {
  const document = new FakeDocument();
  const container = new FakeElement("div", document);
  const statusElement = new FakeElement("p", document);
  const source = VALID_POST.replace(
    "Contenido <script>alert(\"x\")</script> & caracteres Unicode: ñ.",
    [
      "Contenido.",
      "",
      "> Una cita",
      "",
      "- Primer elemento",
      "1. Segundo elemento",
      "",
      "```js",
      "const value = 1;",
      "```",
    ].join("\n"),
  );
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    text: async () => source,
  });

  await renderPosts(["articulo-prueba"], container, statusElement, {
    baseUrl: new URL("https://example.test/content/posts/"),
    fetchImpl,
  });

  const article = container.children[0];
  assert.ok(findByTag(article, "BLOCKQUOTE"));
  assert.ok(findByTag(article, "UL"));
  assert.ok(findByTag(article, "OL"));
  assert.equal(findByTag(article, "PRE")?.children[0].textContent, "const value = 1;");
});

test("renderPosts interpreta énfasis en línea sin inyectar HTML", async () => {
  const document = new FakeDocument();
  const container = new FakeElement("div", document);
  const statusElement = new FakeElement("p", document);
  const source = VALID_POST.replace(
    "Contenido <script>alert(\"x\")</script> & caracteres Unicode: ñ.",
    "Texto **en negrita**, *en cursiva* y `en código`.",
  );
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    text: async () => source,
  });

  await renderPosts(["articulo-prueba"], container, statusElement, {
    baseUrl: new URL("https://example.test/content/posts/"),
    fetchImpl,
  });

  const article = container.children[0];
  assert.equal(findByTag(article, "STRONG")?.textContent, "en negrita");
  assert.equal(findByTag(article, "EM")?.textContent, "en cursiva");
  assert.equal(findByTag(article, "CODE")?.textContent, "en código");
  assert.equal(findByTag(article, "SCRIPT"), undefined);
});

test("renderPosts solo convierte enlaces HTTPS válidos y mantiene esquemas activos como texto", async () => {
  const document = new FakeDocument();
  const container = new FakeElement("div", document);
  const statusElement = new FakeElement("p", document);
  const source = VALID_POST.replace(
    'Contenido <script>alert("x")</script> & caracteres Unicode: ñ.',
    "[Fuente segura](https://example.test/referencia) y [enlace rechazado](javascript:alert(1)).",
  );
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    text: async () => source,
  });

  await renderPosts(["articulo-prueba"], container, statusElement, {
    baseUrl: new URL("https://example.test/posts/"),
    fetchImpl,
  });

  const article = container.children[0];
  const links = findAllByTag(article, "A");
  assert.equal(links.length, 1);
  assert.equal(links[0].href, "https://example.test/referencia");
  assert.equal(links[0].rel, "noopener noreferrer");
  assert.match(collectText(article), /javascript:alert/);
});

test("los artículos son tabulables en orden y muestran foco visible", async () => {
  const document = new FakeDocument();
  const container = new FakeElement("div", document);
  const statusElement = new FakeElement("p", document);
  const fetchImpl = async (url) => {
    const slug = url.pathname.endsWith("/primero.md")
      ? "primero"
      : "segundo-articulo";
    return {
      ok: true,
      status: 200,
      text: async () =>
        VALID_POST.replace(
          'slug: "articulo-prueba"',
          `slug: "${slug}"`,
        ),
    };
  };

  await renderPosts(
    ["primero", "segundo-articulo"],
    container,
    statusElement,
    { baseUrl: new URL("https://example.test/content/posts/"), fetchImpl },
  );

  assert.deepEqual(container.children.map((article) => article.tabIndex), [0, 0]);
  assert.deepEqual(container.children.map((article) => article.id), ["primero", "segundo-articulo"]);
  const stylesheet = await readFile(
    new URL("../css/editorial.css", import.meta.url),
    "utf8",
  );
  assert.match(stylesheet, /\[tabindex\]:focus-visible\s*\{[^}]*outline:/s);
});

test("renderPosts expone el estado de carga mientras espera la respuesta", async () => {
  const document = new FakeDocument();
  const container = new FakeElement("div", document);
  const statusElement = new FakeElement("p", document);
  /** @type {((value: {ok: boolean, status: number, text: () => Promise<string>}) => void) | undefined} */
  let resolveResponse;
  const responsePromise = new Promise((resolve) => {
    resolveResponse = resolve;
  });
  const fetchImpl = () => responsePromise;

  const renderPromise = renderPosts(
    ["articulo-prueba"],
    container,
    statusElement,
    { baseUrl: new URL("https://example.test/content/posts/"), fetchImpl },
  );
  assert.equal(container.getAttribute("aria-busy"), "true");
  assert.equal(statusElement.textContent, "Cargando 1 artículos.");
  assert.ok(resolveResponse);

  resolveResponse({
    ok: true,
    status: 200,
    text: async () => VALID_POST,
  });
  await renderPromise;
  assert.equal(container.getAttribute("aria-busy"), "false");
});

test("observeWebVitals mide FCP y CLS e ignora cambios tras interacción", () => {
  /** @type {FakePerformanceObserver[]} */
  const observers = [];
  /** @type {TestWebVital[]} */
  const metrics = [];

  class FakePerformanceObserver {
    /**
     * @param {PerformanceObserverCallback} callback
     */
    constructor(callback) {
      this.callback = callback;
      this.type = "";
      this.disconnected = false;
      observers.push(this);
    }

    /**
     * @param {PerformanceObserverInit} options
     * @returns {void}
     */
    observe(options) {
      this.type = options.type ?? "";
    }

    /**
     * @param {PerformanceEntry[]} entries
     * @returns {void}
     */
    emit(entries) {
      this.callback(
        /** @type {PerformanceObserverEntryList} */ ({
          getEntries: () => entries,
          getEntriesByName: () => [],
          getEntriesByType: () => [],
        }),
        this,
      );
    }

    /**
     * @returns {void}
     */
    disconnect() {
      this.disconnected = true;
    }
  }

  const stop = observeWebVitals({
    Observer: /** @type {typeof PerformanceObserver} */ (
      /** @type {unknown} */ (FakePerformanceObserver)
    ),
    onMetric: (metric) => metrics.push(metric),
  });
  const paintObserver = observers.find((observer) => observer.type === "paint");
  const layoutObserver = observers.find(
    (observer) => observer.type === "layout-shift",
  );
  assert.ok(paintObserver);
  assert.ok(layoutObserver);

  paintObserver.emit([
    createEntry({ name: "first-contentful-paint", startTime: 320 }),
  ]);
  layoutObserver.emit([
    createEntry({ startTime: 100, value: 0.1, hadRecentInput: false }),
    createEntry({ startTime: 200, value: 0.5, hadRecentInput: true }),
    createEntry({ startTime: 500, value: 0.2, hadRecentInput: false }),
    createEntry({ startTime: 2000, value: 0.05, hadRecentInput: false }),
  ]);

  assert.deepEqual(metrics, [
    { name: "FCP", value: 320 },
    { name: "CLS", value: 0.1 },
    { name: "CLS", value: 0.30000000000000004 },
    { name: "CLS", value: 0.05 },
  ]);
  stop();
  assert.ok(observers.every((observer) => observer.disconnected));
});

/**
 * Minimal DOM test double used to verify safe node construction without
 * introducing a browser or UI dependency into the test suite.
 */
class FakeElement {
  /**
   * @param {string} tagName
   * @param {FakeDocument} ownerDocument
   */
  constructor(tagName, ownerDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    /** @type {FakeElement[]} */
    this.children = [];
    /** @type {Map<string, string>} */
    this.attributes = new Map();
    this.textContent = "";
    this.className = "";
    this.id = "";
    this.dateTime = "";
    this.tabIndex = -1;
  }

  /**
   * @param {...FakeElement} elements
   * @returns {void}
   */
  append(...elements) {
    for (const element of elements) {
      if (element.tagName === "#FRAGMENT") {
        this.children.push(...element.children);
      } else {
        this.children.push(element);
      }
    }
  }

  /**
   * @param {...FakeElement} elements
   * @returns {void}
   */
  replaceChildren(...elements) {
    this.children = [];
    this.append(...elements);
  }

  /**
   * @param {string} name
   * @param {string} value
   * @returns {void}
   */
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  /**
   * @param {string} name
   * @returns {boolean}
   */
  hasAttribute(name) {
    return this.attributes.has(name);
  }

  /**
   * @param {string} _type
   * @param {(event: Event) => void} _listener
   * @returns {void}
   */
  addEventListener(_type, _listener) {}

  /**
   * @param {string} name
   * @returns {string | null}
   */
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
}

class FakeDocument {
  constructor() {
    this.baseURI = "https://example.test/";
  }

  /**
   * @param {string} tagName
   * @returns {FakeElement}
   */
  createElement(tagName) {
    return new FakeElement(tagName, this);
  }

  /**
   * @returns {FakeElement}
   */
  createDocumentFragment() {
    return new FakeElement("#fragment", this);
  }
}

/**
 * @param {FakeElement} element
 * @returns {string}
 */
function collectText(element) {
  return [
    element.textContent,
    ...element.children.map((child) => collectText(child)),
  ].join(" ");
}

/**
 * @param {FakeElement} element
 * @param {string} tagName
 * @returns {FakeElement | undefined}
 */
function findByTag(element, tagName) {
  if (element.tagName === tagName) {
    return element;
  }
  for (const child of element.children) {
    const found = findByTag(child, tagName);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/**
 * @param {FakeElement} element
 * @param {string} tagName
 * @returns {FakeElement[]}
 */
function findAllByTag(element, tagName) {
  const results = [];
  for (const child of element.children) {
    if (child.tagName === tagName) {
      results.push(child);
    }
    results.push(...findAllByTag(child, tagName));
  }
  return results;
}

/**
 * @param {Record<string, unknown>} values
 * @returns {PerformanceEntry}
 */
function createEntry(values) {
  return /** @type {PerformanceEntry} */ (
    /** @type {unknown} */ ({
      name: "",
      startTime: 0,
      entryType: "",
      duration: 0,
      toJSON: () => ({}),
      ...values,
    })
  );
}
