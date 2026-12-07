// @ts-check

const IDEAS_URL = new URL("../data/ideas-feed.json", import.meta.url);

/**
 * Loads the static, attributed idea feed. The browser never scrapes the source.
 *
 * @returns {Promise<void>}
 */
async function initializeRadar() {
  const list = document.querySelector("[data-ideas-list]");
  const status = document.querySelector("[data-ideas-status]");
  if (!(list instanceof HTMLOListElement) || !(status instanceof HTMLElement)) {
    return;
  }

  try {
    const response = await fetch(IDEAS_URL);
    if (!response.ok) {
      throw new Error(`No se pudo cargar la bitácora (${response.status}).`);
    }
    const data = await response.json();
    if (!Array.isArray(data.ideas)) {
      throw new Error("El archivo de ideas no contiene una lista válida.");
    }
    const fragment = document.createDocumentFragment();
    for (const idea of data.ideas) {
      validateIdea(idea);
      fragment.append(renderIdea(idea));
    }
    list.replaceChildren(fragment);
    list.setAttribute("aria-busy", "false");
    status.textContent = data.ideas.length
      ? `${data.ideas.length} referencias disponibles.`
      : "Todavía no hay referencias curadas. La sección se actualizará cuando el recolector detecte novedades.";
  } catch (error) {
    list.setAttribute("aria-busy", "false");
    status.textContent = "No se pudo cargar la bitácora de ideas.";
    console.error("Error al inicializar el radar editorial:", error);
  }
}

/**
 * @param {Record<string, unknown>} idea
 * @returns {asserts idea is IdeaRecord}
 */
function validateIdea(idea) {
  if (
    typeof idea.title !== "string" ||
    typeof idea.url !== "string" ||
    typeof idea.summary !== "string" ||
    typeof idea.published !== "string" ||
    !Array.isArray(idea.tags) ||
    !idea.tags.every((tag) => typeof tag === "string") ||
    !Array.isArray(idea.keywords) ||
    !idea.keywords.every((keyword) => typeof keyword === "string")
  ) {
    throw new Error("La bitácora contiene una referencia no válida.");
  }
  const url = new URL(idea.url);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("La bitácora contiene un enlace no seguro.");
  }
}

/**
 * @typedef {object} IdeaRecord
 * @property {string} title
 * @property {string} url
 * @property {string} summary
 * @property {string} published
 * @property {string[]} tags
 * @property {string[]} keywords
 * @property {string} [reading_time]
 * @property {string} [content_hash]
 */

/**
 * @param {IdeaRecord} idea
 * @returns {HTMLElement}
 */
function renderIdea(idea) {
  const item = document.createElement("li");
  item.className = "project-record";
  const article = document.createElement("article");
  const heading = document.createElement("h3");
  const link = document.createElement("a");
  link.href = idea.url;
  link.textContent = idea.title;
  link.rel = "noopener noreferrer";
  heading.append(link);

  const metadata = document.createElement("p");
  metadata.className = "article-meta";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(idea.published)
    ? document.createElement("time")
    : document.createElement("span");
  if (date instanceof HTMLTimeElement) {
    date.dateTime = idea.published;
  }
  date.textContent = idea.published || "Fecha no indicada";
  const reading = document.createElement("span");
  reading.textContent = ` · ${idea.reading_time || "Tiempo de lectura no disponible"}`;
  metadata.append(date, reading);

  const summary = document.createElement("p");
  summary.textContent = idea.summary;
  const keywords = document.createElement("p");
  keywords.className = "source-note";
  keywords.textContent = `Términos detectados: ${idea.keywords.join(", ") || "sin términos destacados"}`;
  const tags = document.createElement("p");
  tags.className = "source-note";
  tags.textContent = `Etiquetas de la fuente: ${idea.tags.join(", ") || "ninguna"}`;
  article.append(heading, metadata, summary, keywords, tags);
  item.append(article);
  return item;
}

if (typeof document !== "undefined") {
  void initializeRadar();
}
