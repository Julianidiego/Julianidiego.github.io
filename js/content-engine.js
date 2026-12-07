// @ts-check

/**
 * @typedef {object} Post
 * @property {string} title
 * @property {string} date
 * @property {string} category
 * @property {string} summary
 * @property {string} slug
 * @property {string} content
 * @property {string} readingTime
 */

/**
 * @typedef {object} PostOptions
 * @property {URL} [baseUrl]
 * @property {(url: URL) => Promise<{ok: boolean, status: number, text: () => Promise<string>}>} [fetchImpl]
 * @property {HTMLElement} [statusElement]
 */

/**
 * @typedef {"FCP" | "CLS"} WebVitalName
 */

/**
 * @typedef {PerformanceEntry & {value: number, hadRecentInput: boolean}} LayoutShiftEntry
 */

/**
 * @typedef {object} WebVital
 * @property {WebVitalName} name
 * @property {number} value
 */

/**
 * @typedef {object} WebVitalOptions
 * @property {(metric: WebVital) => void} [onMetric]
 * @property {typeof PerformanceObserver} [Observer]
 */

const REQUIRED_FIELDS = ["title", "date", "category", "summary", "slug"];
const OPTIONAL_FIELDS = ["reading_time"];
const DEFAULT_POSTS_URL = new URL("../posts/", import.meta.url);

/**
 * Parses a deliberately strict YAML frontmatter subset and the Markdown body.
 *
 * @param {string} source
 * @returns {Post}
 */
export function parsePost(source) {
  if (typeof source !== "string") {
    throw new TypeError("El contenido del artículo debe ser texto.");
  }

  const normalizedSource = source.replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/.exec(
    normalizedSource,
  );
  if (!match) {
    throw new Error("Frontmatter YAML ausente o delimitadores malformados.");
  }

  /** @type {Record<string, string>} */
  const metadata = {};
  const lines = match[1].split("\n");

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === "" || line.trimStart().startsWith("#")) {
      continue;
    }

    const fieldMatch = /^([a-z][a-z0-9_-]*):[ \t]*(.*)$/.exec(line);
    if (!fieldMatch) {
      throw new Error(`Línea YAML malformada en frontmatter: ${index + 1}.`);
    }

    const [, field, rawValue] = fieldMatch;
    if (!REQUIRED_FIELDS.includes(field) && !OPTIONAL_FIELDS.includes(field)) {
      throw new Error(`Campo YAML no permitido: ${field}.`);
    }
    if (Object.hasOwn(metadata, field)) {
      throw new Error(`Campo YAML duplicado: ${field}.`);
    }
    metadata[field] = parseYamlString(rawValue, field);
  }

  for (const field of REQUIRED_FIELDS) {
    if (!Object.hasOwn(metadata, field)) {
      throw new Error(`Falta el campo YAML obligatorio: ${field}.`);
    }
  }

  if (!isValidDate(metadata.date)) {
    throw new Error("El campo date debe ser una fecha válida con formato YYYY-MM-DD.");
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(metadata.slug)) {
    throw new Error("El campo slug solo puede contener minúsculas, números y guiones.");
  }
  if (
    metadata.reading_time &&
    !/^\d+\s+min$/.test(metadata.reading_time)
  ) {
    throw new Error("El campo reading_time debe usar el formato 'N min'.");
  }

  return {
    title: metadata.title,
    date: metadata.date,
    category: metadata.category,
    summary: metadata.summary,
    slug: metadata.slug,
    content: match[2].trim(),
    readingTime: metadata.reading_time ?? "",
  };
}

/**
 * Parses a scalar string using quoted YAML strings or unambiguous plain strings.
 *
 * @param {string} rawValue
 * @param {string} field
 * @returns {string}
 */
function parseYamlString(rawValue, field) {
  if (rawValue.length === 0 || rawValue !== rawValue.trim()) {
    throw new Error(`El campo ${field} debe tener un valor escalar no vacío.`);
  }

  /** @type {unknown} */
  let value;
  if (rawValue.startsWith('"')) {
    try {
      value = JSON.parse(rawValue);
    } catch {
      throw new Error(`Cadena YAML entre comillas dobles malformada: ${field}.`);
    }
    if (typeof value !== "string") {
      throw new Error(`El campo ${field} debe ser una cadena YAML.`);
    }
  } else if (rawValue.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(rawValue)) {
      throw new Error(`Cadena YAML entre comillas simples malformada: ${field}.`);
    }
    value = rawValue.slice(1, -1).replace(/''/g, "'");
  } else {
    if (
      /^[\[\]{}#&*!|>@`"%']|:\s|\s#/.test(rawValue) ||
      /^(?:~|null|true|false|[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)$/i.test(
        rawValue,
      )
    ) {
      throw new Error(`Cadena YAML simple ambigua: ${field}.`);
    }
    value = rawValue;
  }

  if (value.length === 0) {
    throw new Error(`El campo ${field} no puede estar vacío.`);
  }
  return value;
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isValidDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Loads and validates one Markdown post.
 *
 * @param {string} slug
 * @param {PostOptions} [options]
 * @returns {Promise<Post>}
 */
export async function loadPost(slug, options = {}) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("Slug de artículo no válido.");
  }

  const statusElement = options.statusElement;
  announce(statusElement, "Cargando artículo.");

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    announce(statusElement, "No se pudo cargar el artículo en este entorno.");
    throw new Error("La API fetch no está disponible en este entorno.");
  }

  const baseUrl = options.baseUrl ?? DEFAULT_POSTS_URL;
  /** @type {Response} */
  let response;
  try {
    response = await fetchImpl(new URL(`${slug}.md`, baseUrl));
  } catch (error) {
    announce(statusElement, "No se pudo conectar para cargar el artículo.");
    throw error;
  }
  if (!response.ok) {
    const message = `No se pudo cargar el artículo (${response.status}).`;
    announce(statusElement, message);
    throw new Error(message);
  }

  try {
    const post = parsePost(await response.text());
    if (post.slug !== slug) {
      throw new Error("El slug del frontmatter no coincide con el archivo.");
    }
    announce(statusElement, `Artículo cargado: ${post.title}.`);
    return post;
  } catch (error) {
    announce(statusElement, "No se pudo leer el artículo: los metadatos no son válidos.");
    throw error;
  }
}

/**
 * Loads posts and replaces the target container with safely rendered articles.
 *
 * @param {string[]} slugs
 * @param {HTMLElement} container
 * @param {HTMLElement} statusElement
 * @param {PostOptions} [options]
 * @returns {Promise<Post[]>}
 */
export async function renderPosts(slugs, container, statusElement, options = {}) {
  if (!Array.isArray(slugs) || slugs.length === 0) {
    throw new Error("Se requiere al menos un slug de artículo.");
  }
  statusElement.setAttribute("aria-live", "polite");
  statusElement.setAttribute("aria-atomic", "true");
  statusElement.setAttribute("role", "status");
  container.setAttribute("aria-busy", "true");
  announce(statusElement, `Cargando ${slugs.length} artículos.`);

  try {
    const posts = await Promise.all(
      slugs.map((slug) =>
        loadPost(slug, { ...options, statusElement: undefined }),
      ),
    );
    const document = container.ownerDocument;
    const fragment = document.createDocumentFragment();
    for (const post of posts) {
      fragment.append(renderPost(post, document));
    }
    container.replaceChildren(fragment);
    container.setAttribute("aria-busy", "false");
    announce(statusElement, `Se cargaron ${posts.length} artículos.`);
    return posts;
  } catch (error) {
    container.setAttribute("aria-busy", "false");
    announce(statusElement, "No se pudieron cargar los artículos. Inténtalo más tarde.");
    throw error;
  }
}

/**
 * Estimates reading time at 200 words per minute, with a one-minute minimum.
 *
 * @param {string} content
 * @returns {number}
 */
export function estimateReadingTime(content) {
  const words = content.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? [];
  return Math.max(1, Math.ceil(words.length / 200));
}

/**
 * Builds a BibTeX @misc citation for one validated post.
 *
 * @param {Post} post
 * @param {string} articleUrl
 * @returns {string}
 */
export function buildBibTeXCitation(post, articleUrl) {
  const dateMatch = /^(\d{4})-(0[1-9]|1[0-2])-\d{2}$/.exec(post.date);
  if (
    !dateMatch ||
    !isValidDate(post.date) ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) ||
    typeof post.title !== "string" ||
    typeof post.category !== "string"
  ) {
    throw new Error("No se puede citar el artículo con metadatos no válidos.");
  }
  const url = new URL(articleUrl);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new Error("La cita requiere una URL HTTP(S) válida.");
  }

  const months = [
    "jan", "feb", "mar", "apr", "may", "jun",
    "jul", "aug", "sep", "oct", "nov", "dec",
  ];
  const month = months[Number(dateMatch[2]) - 1];
  return [
    `@misc{julianidiego-${post.slug}-${dateMatch[1]},`,
    "  author = {Juliani, Diego Hernán},",
    `  title = {${escapeBibTeX(post.title)}},`,
    `  year = {${dateMatch[1]}},`,
    `  month = ${month},`,
    "  howpublished = {Portfolio técnico de Julianidiego},",
    `  url = {${escapeBibTeX(url.href)}},`,
    `  note = {Categoría: ${escapeBibTeX(post.category)}}`,
    "}",
  ].join("\n");
}

/**
 * Escapes LaTeX/BibTeX special characters without discarding Unicode text.
 *
 * @param {string} value
 * @returns {string}
 */
function escapeBibTeX(value) {
  const escapedCharacters = {
    "\\": "\\textbackslash{}",
    "{": "\\{",
    "}": "\\}",
    "%": "\\%",
    "&": "\\&",
    "#": "\\#",
    "_": "\\_",
    "$": "\\$",
    "^": "\\textasciicircum{}",
    "~": "\\textasciitilde{}",
  };
  return value.replace(/[\\{}%&#_$^~]/g, (character) => escapedCharacters[character]);
}

/**
 * Creates an article node without interpreting Markdown as HTML.
 *
 * @param {Post} post
 * @param {Document} document
 * @returns {HTMLElement}
 */
function renderPost(post, document) {
  const article = document.createElement("article");
  article.className = "essay";
  article.id = post.slug;
  article.tabIndex = 0;

  const header = document.createElement("header");
  const title = document.createElement("h2");
  title.id = `${post.slug}-title`;
  title.textContent = post.title;
  article.setAttribute("aria-labelledby", title.id);

  const metadata = document.createElement("p");
  metadata.className = "essay-meta";

  const category = document.createElement("span");
  category.textContent = post.category;
  const separator = document.createElement("span");
  separator.setAttribute("aria-hidden", "true");
  separator.textContent = " · ";
  const readingSeparator = document.createElement("span");
  readingSeparator.setAttribute("aria-hidden", "true");
  readingSeparator.textContent = " · ";
  const date = document.createElement("time");
  date.dateTime = post.date;
  date.textContent = post.date;
  const readingTime = document.createElement("span");
  readingTime.textContent =
    `${post.readingTime || `${estimateReadingTime(post.content)} min`} de lectura`;

  metadata.append(category, separator, date, readingSeparator, readingTime);
  header.append(metadata, title);

  const summary = document.createElement("p");
  summary.className = "essay-summary";
  summary.textContent = post.summary;
  const citationTools = renderCitationTools(post, document);
  article.append(header, summary, citationTools);

  if (post.content !== "") {
    const body = document.createElement("div");
    body.className = "essay-body";
    renderMarkdownBody(post.content, body, document);
    article.append(body);
  }
  return article;
}

/**
 * Adds a text-only citation button with an accessible manual-copy fallback.
 *
 * @param {Post} post
 * @param {Document} document
 * @returns {HTMLElement}
 */
function renderCitationTools(post, document) {
  const articleUrl = new URL("blog.html", document.baseURI);
  articleUrl.searchParams.set("post", post.slug);
  const citation = buildBibTeXCitation(post, articleUrl.href);

  const tools = document.createElement("div");
  tools.className = "citation-tools";
  const button = document.createElement("button");
  button.className = "citation-button";
  button.type = "button";
  button.textContent = "Citar BibTeX";
  button.setAttribute("aria-label", `Copiar cita BibTeX: ${post.title}`);

  const status = document.createElement("p");
  status.className = "citation-status";
  status.setAttribute("aria-live", "polite");
  status.setAttribute("aria-atomic", "true");
  status.setAttribute("role", "status");

  const fallback = document.createElement("details");
  fallback.className = "citation-fallback";
  fallback.hidden = true;
  const fallbackSummary = document.createElement("summary");
  fallbackSummary.textContent = "Copia manualmente";
  const label = document.createElement("label");
  label.className = "visually-hidden";
  label.textContent = `Cita BibTeX de ${post.title}`;
  const textarea = document.createElement("textarea");
  textarea.id = `${post.slug}-bibtex`;
  label.htmlFor = textarea.id;
  textarea.readOnly = true;
  textarea.rows = 8;
  textarea.value = citation;
  fallback.append(fallbackSummary, label, textarea);

  button.addEventListener("click", async () => {
    const clipboard = document.defaultView?.navigator.clipboard;
    try {
      if (!clipboard || typeof clipboard.writeText !== "function") {
        throw new Error("La API del portapapeles no está disponible.");
      }
      await clipboard.writeText(citation);
      fallback.hidden = true;
      status.textContent = "Cita BibTeX copiada al portapapeles.";
    } catch {
      fallback.hidden = false;
      status.textContent =
        "No se pudo copiar automáticamente. Selecciona la cita para copiarla.";
      textarea.focus();
      textarea.select();
    }
  });

  tools.append(button, status, fallback);
  return tools;
}

/**
 * Renders Markdown block structure as text-only DOM nodes.
 *
 * @param {string} markdown
 * @param {HTMLElement} container
 * @param {Document} document
 * @returns {void}
 */
function renderMarkdownBody(markdown, container, document) {
  const firstHeadingMatch = /^(#{1,6})\s+.+$/m.exec(markdown);
  const firstHeadingLevel = firstHeadingMatch
    ? firstHeadingMatch[1].length
    : 0;
  /** @type {string[]} */
  let paragraph = [];
  /** @type {HTMLElement | null} */
  let list = null;
  /** @type {string[] | null} */
  let codeLines = null;
  /** @type {string[]} */
  let quoteLines = [];

  /**
   * @returns {void}
   */
  function flushParagraph() {
    if (paragraph.length > 0) {
      const element = document.createElement("p");
      appendInlineMarkdown(paragraph.join(" "), element, document);
      container.append(element);
      paragraph = [];
    }
  }

  /**
   * @returns {void}
   */
  function flushQuote() {
    if (quoteLines.length > 0) {
      const quote = document.createElement("blockquote");
      const text = document.createElement("p");
      appendInlineMarkdown(quoteLines.join(" "), text, document);
      quote.append(text);
      container.append(quote);
      quoteLines = [];
    }
  }

  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) {
      flushParagraph();
      flushQuote();
      list = null;
      if (codeLines === null) {
        codeLines = [];
      } else {
        const pre = document.createElement("pre");
        const code = document.createElement("code");
        code.textContent = codeLines.join("\n");
        pre.append(code);
        container.append(pre);
        codeLines = null;
      }
      continue;
    }
    if (codeLines !== null) {
      codeLines.push(line);
      continue;
    }
    if (line.trim() === "") {
      flushParagraph();
      flushQuote();
      list = null;
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line);
    if (headingMatch) {
      flushParagraph();
      flushQuote();
      list = null;
      const headingLevel = Math.max(
        3,
        headingMatch[1].length - firstHeadingLevel + 3,
      );
      const heading = document.createElement(
        `h${Math.min(6, headingLevel)}`,
      );
      appendInlineMarkdown(headingMatch[2], heading, document);
      container.append(heading);
      continue;
    }

    const quoteMatch = /^\s*>\s?(.*)$/.exec(line);
    if (quoteMatch) {
      flushParagraph();
      list = null;
      quoteLines.push(quoteMatch[1]);
      continue;
    }

    const listMatch = /^\s*(?:([-*+])|(\d+)\.)\s+(.+)$/.exec(line);
    if (listMatch) {
      flushParagraph();
      flushQuote();
      const listTag = listMatch[2] ? "OL" : "UL";
      if (list === null || list.tagName !== listTag) {
        list = document.createElement(listTag.toLowerCase());
        container.append(list);
      }
      const item = document.createElement("li");
      appendInlineMarkdown(listMatch[3], item, document);
      list.append(item);
      continue;
    }

    flushQuote();
    list = null;
    paragraph.push(line.trim());
  }
  flushParagraph();
  flushQuote();

  if (codeLines !== null) {
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = codeLines.join("\n");
    pre.append(code);
    container.append(pre);
  }
}

/**
 * Renders a safe subset of inline Markdown without parsing HTML.
 *
 * @param {string} source
 * @param {HTMLElement} container
 * @param {Document} document
 * @returns {void}
 */
function appendInlineMarkdown(source, container, document) {
  const pattern = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let previousIndex = 0;
  let match = pattern.exec(source);

  if (!match) {
    container.textContent = source;
    return;
  }

  while (match) {
    appendInlineText(source.slice(previousIndex, match.index), container, document);
    const token = match[0];
    const markdownLink = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
    if (token.startsWith("[")) {
      try {
        const url = markdownLink ? new URL(markdownLink[2]) : null;
        if (markdownLink && url && (
          (url.protocol === "https:" || url.protocol === "http:") &&
          url.username === "" &&
          url.password === ""
        )) {
          const anchor = document.createElement("a");
          anchor.href = url.href;
          anchor.rel = "noopener noreferrer";
          anchor.textContent = markdownLink[1];
          container.append(anchor);
        } else {
          appendInlineText(token, container, document);
        }
      } catch {
        appendInlineText(token, container, document);
      }
      previousIndex = match.index + token.length;
      match = pattern.exec(source);
      continue;
    }
    const element = document.createElement(
      token.startsWith("**") ? "strong" : token.startsWith("*") ? "em" : "code",
    );
    const delimiterLength = token.startsWith("**") ? 2 : 1;
    element.textContent = token.slice(delimiterLength, -delimiterLength);
    container.append(element);
    previousIndex = match.index + token.length;
    match = pattern.exec(source);
  }
  appendInlineText(source.slice(previousIndex), container, document);
}

/**
 * @param {string} text
 * @param {HTMLElement} container
 * @param {Document} document
 * @returns {void}
 */
function appendInlineText(text, container, document) {
  if (text !== "") {
    const span = document.createElement("span");
    span.textContent = text;
    container.append(span);
  }
}

/**
 * Updates a polite live region when one is available.
 *
 * @param {HTMLElement | undefined} element
 * @param {string} message
 * @returns {void}
 */
function announce(element, message) {
  if (element) {
    element.textContent = message;
  }
}

/**
 * Observes First Contentful Paint and Cumulative Layout Shift.
 *
 * @param {WebVitalOptions} [options]
 * @returns {() => void} Stops active observers.
 */
export function observeWebVitals(options = {}) {
  const Observer = options.Observer ?? globalThis.PerformanceObserver;
  if (typeof Observer !== "function") {
    return () => {};
  }

  const onMetric =
    options.onMetric ??
    ((metric) => {
      console.info(`[web-vitals] ${metric.name}: ${metric.value}`);
    });
  /** @type {PerformanceObserver[]} */
  const observers = [];

  try {
    const paintObserver = new Observer((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "first-contentful-paint") {
          onMetric({ name: "FCP", value: entry.startTime });
          paintObserver.disconnect();
        }
      }
    });
    paintObserver.observe({ type: "paint", buffered: true });
    observers.push(paintObserver);
  } catch {
    // This browser does not support observing paint entries.
  }

  /** @type {number} */
  let sessionValue = 0;
  /** @type {number} */
  let sessionStart = 0;
  /** @type {number} */
  let previousShift = 0;

  try {
    const layoutObserver = new Observer((list) => {
      for (const entry of list.getEntries()) {
        const shift = /** @type {LayoutShiftEntry} */ (entry);
        if (shift.hadRecentInput) {
          continue;
        }
        if (
          sessionValue === 0 ||
          shift.startTime - previousShift >= 1000 ||
          shift.startTime - sessionStart >= 5000
        ) {
          sessionStart = shift.startTime;
          sessionValue = shift.value;
        } else {
          sessionValue += shift.value;
        }
        previousShift = shift.startTime;
        onMetric({ name: "CLS", value: sessionValue });
      }
    });
    layoutObserver.observe({ type: "layout-shift", buffered: true });
    observers.push(layoutObserver);
  } catch {
    // This browser does not support observing layout-shift entries.
  }

  return () => {
    for (const observer of observers) {
      observer.disconnect();
    }
  };
}

/**
 * Boots the feed when its data attributes are present in the document.
 *
 * @returns {void}
 */
function initializeContentEngine() {
  const listing = document.querySelector("[data-content-posts]");
  const statusElement = document.querySelector("[data-content-status]");
  if (!(listing instanceof HTMLElement) || !(statusElement instanceof HTMLElement)) {
    return;
  }

  const slugs = (listing.dataset.contentPosts ?? "")
    .split(",")
    .map((slug) => slug.trim())
    .filter((slug) => slug !== "");
  if (slugs.length > 0) {
    void renderPosts(slugs, listing, statusElement).catch((error) => {
      console.error("Error al inicializar el feed de artículos:", error);
    });
  }
}

if (typeof document !== "undefined") {
  observeWebVitals();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeContentEngine, {
      once: true,
    });
  } else {
    initializeContentEngine();
  }
}
