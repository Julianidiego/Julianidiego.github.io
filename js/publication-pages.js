// @ts-check

import { renderPosts } from "./content-engine.js";

const POSTS_MANIFEST_URL = new URL("../data/posts.json", import.meta.url);

/**
 * Loads the publication index and activates blog or taxonomy controls.
 *
 * @returns {Promise<void>}
 */
async function initializePublicationPage() {
  const list = document.querySelector("[data-post-list]");
  const status = document.querySelector("[data-post-status]");
  if (!(list instanceof HTMLElement) || !(status instanceof HTMLElement)) {
    return;
  }

  try {
    const response = await fetch(POSTS_MANIFEST_URL);
    if (!response.ok) {
      throw new Error(`No se pudo cargar el índice de publicaciones (${response.status}).`);
    }
    const data = await response.json();
    if (!Array.isArray(data.posts) || data.posts.length === 0) {
      throw new Error("El índice de publicaciones está vacío o malformado.");
    }
    const posts = data.posts;
    validatePosts(posts);
    posts.sort((left, right) => right.date.localeCompare(left.date) || left.title.localeCompare(right.title));

    const categorySelect = document.querySelector("#category-filter, #archive-category");
    const searchInput = document.querySelector("#post-search");
    if (categorySelect instanceof HTMLSelectElement) {
      for (const category of [...new Set(posts.map((post) => post.category))].sort()) {
        const option = document.createElement("option");
        option.value = category;
        option.textContent = category;
        categorySelect.append(option);
      }
      const requestedCategory = new URL(location.href).searchParams.get("category");
      if (requestedCategory && posts.some((post) => post.category === requestedCategory)) {
        categorySelect.value = requestedCategory;
      }
      categorySelect.addEventListener("change", () => void renderFilteredPosts(posts, list, status, categorySelect, searchInput));
    }
    if (searchInput instanceof HTMLInputElement) {
      searchInput.addEventListener("input", () => void renderFilteredPosts(posts, list, status, categorySelect, searchInput));
    }

    if (document.querySelector("[data-category-list]")) {
      renderCategoryIndex(posts);
    }
    const requestedPost = new URL(location.href).searchParams.get("post");
    if (requestedPost && posts.some((post) => post.slug === requestedPost)) {
      await renderPosts([requestedPost], list, status);
      list.querySelector(`#${CSS.escape(requestedPost)}`)?.scrollIntoView();
      return;
    }
    await renderFilteredPosts(posts, list, status, categorySelect, searchInput);
  } catch (error) {
    list.setAttribute("aria-busy", "false");
    status.textContent = "No se pudieron cargar las publicaciones.";
    console.error("Error al inicializar el archivo editorial:", error);
  }
}

/**
 * @param {unknown[]} posts
 * @returns {asserts posts is PostIndexEntry[]}
 */
function validatePosts(posts) {
  const seen = new Set();
  for (const value of posts) {
    if (
      !value ||
      typeof value !== "object" ||
      !("slug" in value) ||
      typeof value.slug !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slug) ||
      seen.has(value.slug) ||
      !("file" in value) ||
      value.file !== `${value.slug}.md` ||
      !("title" in value) ||
      typeof value.title !== "string" ||
      !("date" in value) ||
      typeof value.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.date) ||
      !("category" in value) ||
      typeof value.category !== "string" ||
      !("summary" in value) ||
      typeof value.summary !== "string"
    ) {
      throw new Error("El índice contiene metadatos de publicación no válidos.");
    }
    seen.add(value.slug);
  }
}

/**
 * @typedef {object} PostIndexEntry
 * @property {string} slug
 * @property {string} file
 * @property {string} title
 * @property {string} date
 * @property {string} category
 * @property {string} summary
 * @property {string} readingTime
 * @property {string[]} tags
 */

/**
 * Renders current filter results; empty results are a valid state.
 *
 * @param {PostIndexEntry[]} posts
 * @param {HTMLElement} list
 * @param {HTMLElement} status
 * @param {Element | null} categorySelect
 * @param {Element | null} searchInput
 * @returns {Promise<void>}
 */
async function renderFilteredPosts(posts, list, status, categorySelect, searchInput) {
  const category = categorySelect instanceof HTMLSelectElement ? categorySelect.value : "";
  const query = searchInput instanceof HTMLInputElement ? searchInput.value.trim().toLocaleLowerCase("es") : "";
  const filtered = filterPublicationRecords(posts, category, query);
  if (filtered.length === 0) {
    list.replaceChildren();
    list.setAttribute("aria-busy", "false");
    status.textContent = "No hay publicaciones que coincidan con esos filtros.";
    return;
  }
  await renderPosts(filtered.map((post) => post.slug), list, status);
  status.textContent = `${filtered.length} publicaciones encontradas.`;
}

/**
 * Filters post metadata by category and case-insensitive editorial text.
 *
 * @param {PostIndexEntry[]} posts
 * @param {string} category
 * @param {string} query
 * @returns {PostIndexEntry[]}
 */
export function filterPublicationRecords(posts, category = "", query = "") {
  const normalizedQuery = query.trim().toLocaleLowerCase("es");
  return posts.filter((post) => {
    const matchesCategory = !category || post.category === category;
    const searchable =
      `${post.title} ${post.summary} ${post.tags.join(" ")}`.toLocaleLowerCase("es");
    return matchesCategory && (!normalizedQuery || searchable.includes(normalizedQuery));
  });
}

/**
 * Builds the category index and dated archive using text-only DOM APIs.
 *
 * @param {PostIndexEntry[]} posts
 * @returns {void}
 */
function renderCategoryIndex(posts) {
  const list = document.querySelector("[data-category-list]");
  const count = document.querySelector("[data-category-count]");
  if (!(list instanceof HTMLElement)) {
    return;
  }
  const categories = new Map();
  for (const post of posts) {
    categories.set(post.category, [...(categories.get(post.category) ?? []), post]);
  }
  const fragment = document.createDocumentFragment();
  for (const [category, entries] of [...categories.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const item = document.createElement("li");
    const group = document.createElement("section");
    group.className = "archive-group";
    const heading = document.createElement("h3");
    heading.className = "archive-year";
    const link = document.createElement("a");
    link.href = `blog.html?category=${encodeURIComponent(category)}`;
    link.textContent = category;
    heading.append(link);
    const countLabel = document.createElement("span");
    countLabel.textContent = ` — ${entries.length} ${entries.length === 1 ? "ensayo" : "ensayos"}`;
    heading.append(countLabel);
    const chronology = renderChronology(entries);
    group.append(heading, chronology);
    item.append(group);
    fragment.append(item);
  }
  list.replaceChildren(fragment);
  list.setAttribute("aria-busy", "false");
  if (count instanceof HTMLElement) {
    count.textContent = `${categories.size} categorías · ${posts.length} publicaciones`;
  }
}

/**
 * @param {PostIndexEntry[]} posts
 * @returns {HTMLOListElement}
 */
function renderChronology(posts) {
  const list = document.createElement("ol");
  list.className = "archive-list";
  const fragment = document.createDocumentFragment();
  for (const post of posts) {
    const item = document.createElement("li");
    item.className = "archive-item";
    const date = document.createElement("time");
    date.dateTime = post.date;
    date.textContent = post.date;
    const link = document.createElement("a");
    link.href = `blog.html?post=${encodeURIComponent(post.slug)}`;
    link.textContent = post.title;
    item.append(date, link);
    fragment.append(item);
  }
  list.append(fragment);
  return list;
}

if (typeof document !== "undefined") {
  void initializePublicationPage();
}
