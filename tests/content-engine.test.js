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

test("la página presenta navegación de perfil accesible y feed responsivo", async () => {
  const html = await readFile(
    new URL("../index.html", import.meta.url),
    "utf8",
  );
  const stylesheet = await readFile(
    new URL("../css/editorial.css", import.meta.url),
    "utf8",
  );

  for (const section of ["ensayos", "proyectos", "sobre-mi"]) {
    assert.match(html, new RegExp(`href="#${section}"`));
    assert.match(html, new RegExp(`id="${section}"`));
  }
  assert.match(html, /aria-current="page">Ensayos/);
  assert.match(html, /<main class="profile-layout" id="contenido">/);
  assert.match(html, /<aside class="editorial-rail"[^>]*>/);
  assert.match(html, /<nav class="page-index"[^>]*>/);
  assert.match(html, /<aside class="margin-note">/);
  assert.ok(html.indexOf('class="profile-intro"') < html.indexOf('id="ensayos"'));
  assert.match(html, /id="intro-title">Tecnología, sistemas y escritura/);
  assert.match(html, /href="css\/editorial\.css"/);
  assert.match(stylesheet, /\.profile-layout\s*\{[^}]*7fr\)[^}]*3fr\)/s);
  assert.match(stylesheet, /\.profile-intro\s*\{[^}]*border-bottom:\s*3px double/s);
  assert.match(stylesheet, /\.essay\s*\{[^}]*border-top:\s*1px solid/s);
  assert.match(stylesheet, /\.essay-body > p:first-of-type::first-letter/);
  assert.match(stylesheet, /\.colophon\s*\{[^}]*border-top:\s*3px double/s);
  assert.match(stylesheet, /--accent:\s*#003366/);
  assert.match(stylesheet, /@media \(max-width: 52rem\)\s*\{[\s\S]*?\.profile-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
});

test("estimateReadingTime cuenta palabras Unicode y redondea a minutos", () => {
  assert.equal(estimateReadingTime(""), 1);
  assert.equal(estimateReadingTime("á ".repeat(199)), 1);
  assert.equal(estimateReadingTime(`${"palabra ".repeat(200)}fin`), 2);
});

test("loadPost resuelve el archivo desde content/posts/", async () => {
  const source = await readFile(
    new URL("../content/posts/primer-articulo-de-prueba.md", import.meta.url),
    "utf8",
  );
  const fetchImpl = async (url) => {
    assert.ok(url.pathname.endsWith("/content/posts/primer-articulo-de-prueba.md"));
    return { ok: true, status: 200, text: async () => source };
  };

  const post = await loadPost("primer-articulo-de-prueba", { fetchImpl });
  assert.equal(post.slug, "primer-articulo-de-prueba");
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
    new URL("../css/style.css", import.meta.url),
    "utf8",
  );
  assert.match(stylesheet, /\.essay:focus-visible\s*\{[^}]*outline:/s);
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
   * @param {string} name
   * @returns {string | null}
   */
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
}

class FakeDocument {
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
