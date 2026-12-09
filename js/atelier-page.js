// @ts-check

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const IMAGE_PATH_PATTERN = /^assets\/(?:fondos|galeria)\/[a-zA-Z0-9._-]+\.(?:avif|gif|jpe?g|png|webp)$/i;

/**
 * @typedef {{date: string, text: string}} ShortNote
 * @typedef {{image: string, alt: string, caption: string}} GalleryItem
 */

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isValidDate(value) {
  const match = DATE_PATTERN.exec(value);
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
 * @param {unknown} notes
 * @returns {ShortNote[]}
 */
function validateNotes(notes) {
  if (!Array.isArray(notes)) {
    throw new TypeError("Las notas breves deben ser una lista.");
  }

  return notes.map((note, index) => {
    if (
      typeof note !== "object" ||
      note === null ||
      !("date" in note) ||
      !("text" in note) ||
      typeof note.date !== "string" ||
      !isValidDate(note.date) ||
      !isNonEmptyString(note.text) ||
      [...note.text].length > 280
    ) {
      throw new TypeError(`La nota breve ${index + 1} no es válida.`);
    }
    return { date: note.date, text: note.text.trim() };
  });
}

/**
 * @param {unknown} items
 * @returns {GalleryItem[]}
 */
function validateGallery(items) {
  if (!Array.isArray(items)) {
    throw new TypeError("La galería debe ser una lista.");
  }

  return items.map((item, index) => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("image" in item) ||
      !("alt" in item) ||
      !("caption" in item) ||
      typeof item.image !== "string" ||
      !IMAGE_PATH_PATTERN.test(item.image) ||
      !isNonEmptyString(item.alt) ||
      !isNonEmptyString(item.caption)
    ) {
      throw new TypeError(`La imagen ${index + 1} de la galería no es válida.`);
    }
    return {
      image: item.image,
      alt: item.alt.trim(),
      caption: item.caption.trim(),
    };
  });
}

/**
 * @param {unknown} notes
 * @param {HTMLOListElement} list
 * @param {HTMLElement} status
 */
export function renderShortNotes(notes, list, status) {
  const validatedNotes = validateNotes(notes).sort((left, right) =>
    right.date.localeCompare(left.date),
  );
  const fragment = list.ownerDocument.createDocumentFragment();
  const dateFormatter = new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  for (const note of validatedNotes) {
    const item = list.ownerDocument.createElement("li");
    item.className = "short-note";
    const date = list.ownerDocument.createElement("time");
    date.dateTime = note.date;
    date.textContent = dateFormatter.format(new Date(`${note.date}T00:00:00Z`));
    const text = list.ownerDocument.createElement("p");
    text.textContent = note.text;
    item.append(date, text);
    fragment.append(item);
  }

  list.replaceChildren(fragment);
  list.setAttribute("aria-busy", "false");
  status.textContent = validatedNotes.length
    ? `Se publicaron ${validatedNotes.length} notas breves.`
    : "Todavía no hay notas breves publicadas.";
}

/**
 * @param {unknown} items
 * @param {HTMLUListElement} list
 * @param {HTMLElement} status
 */
export function renderGalleryItems(items, list, status) {
  const validatedItems = validateGallery(items);
  const fragment = list.ownerDocument.createDocumentFragment();

  for (const galleryItem of validatedItems) {
    const item = list.ownerDocument.createElement("li");
    item.className = "gallery-item";
    const figure = list.ownerDocument.createElement("figure");
    const image = list.ownerDocument.createElement("img");
    image.src = galleryItem.image;
    image.alt = galleryItem.alt;
    image.loading = "lazy";
    const caption = list.ownerDocument.createElement("figcaption");
    caption.textContent = galleryItem.caption;
    figure.append(image, caption);
    item.append(figure);
    fragment.append(item);
  }

  list.replaceChildren(fragment);
  list.setAttribute("aria-busy", "false");
  status.textContent = validatedItems.length
    ? `Se cargaron ${validatedItems.length} imágenes en el archivo visual.`
    : "Todavía no hay imágenes en el archivo visual.";
}

/**
 * @param {Document} documentRef
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<void>}
 */
export async function initializeAtelierPage(
  documentRef,
  fetchImpl = globalThis.fetch,
) {
  const notesList = documentRef.querySelector("[data-short-notes]");
  const notesStatus = documentRef.querySelector("[data-notes-status]");
  const galleryList = documentRef.querySelector("[data-gallery-items]");
  const galleryStatus = documentRef.querySelector("[data-gallery-status]");

  if (
    !(notesList instanceof documentRef.defaultView.HTMLOListElement) ||
    !(notesStatus instanceof documentRef.defaultView.HTMLElement) ||
    !(galleryList instanceof documentRef.defaultView.HTMLUListElement) ||
    !(galleryStatus instanceof documentRef.defaultView.HTMLElement)
  ) {
    throw new Error("No se encontraron los elementos de notas y galería.");
  }

  if (typeof fetchImpl !== "function") {
    throw new Error("No se pudo cargar el archivo editorial.");
  }

  try {
    const response = await fetchImpl(new URL("../data/atelier.json", import.meta.url));
    if (!response.ok) {
      throw new Error(`Error HTTP ${response.status} al cargar el archivo editorial.`);
    }
    const content = await response.json();

    if (
      typeof content !== "object" ||
      content === null ||
      !("notes" in content) ||
      !("gallery" in content)
    ) {
      throw new TypeError("El archivo editorial no tiene el formato esperado.");
    }

    renderShortNotes(content.notes, notesList, notesStatus);
    renderGalleryItems(content.gallery, galleryList, galleryStatus);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error desconocido al cargar el archivo editorial.";
    notesStatus.textContent = `No se pudieron cargar las notas: ${message}`;
    galleryStatus.textContent = `No se pudo cargar la galería: ${message}`;
    notesList.setAttribute("aria-busy", "false");
    galleryList.setAttribute("aria-busy", "false");
  }
}

if (typeof document !== "undefined") {
  const initialize = () => {
    initializeAtelierPage(document).catch((error) => {
      console.error("No se pudo inicializar el cuaderno visual.", error);
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
}
