// @ts-check

/**
 * @typedef {object} FeaturedProject
 * @property {string} name
 * @property {string} url
 * @property {string} description
 * @property {string} language
 */

/** @type {FeaturedProject[]} */
export const FEATURED_PROJECTS = [
  {
    name: "CIUDAD-INTELIGENTE",
    url: "https://github.com/Julianidiego/CIUDAD-INTELIGENTE",
    description:
      "Álgebra lineal aplicada, transformaciones geométricas y visualización interactiva.",
    language: "JavaScript",
  },
  {
    name: "demo-gestion-certificados",
    url: "https://github.com/Julianidiego/demo-gestion-certificados",
    description:
      "Demostración pública de una herramienta de gestión de certificaciones.",
    language: "HTML",
  },
  {
    name: "Matrices",
    url: "https://github.com/Julianidiego/Matrices",
    description:
      "Ejercicios de matrices, determinantes y análisis de datos.",
    language: "HTML",
  },
];

/**
 * Renders featured repositories as a semantic list of linked project cards.
 *
 * @param {FeaturedProject[]} projects
 * @param {HTMLElement} container
 * @param {HTMLElement} [statusElement]
 * @returns {number}
 */
export function renderProjects(projects, container, statusElement) {
  if (!Array.isArray(projects) || projects.length === 0) {
    throw new Error("Se requiere al menos un repositorio destacado.");
  }

  for (const project of projects) {
    if (
      !project ||
      typeof project.name !== "string" ||
      project.name.trim() === "" ||
      typeof project.description !== "string" ||
      project.description.trim() === "" ||
      typeof project.language !== "string" ||
      project.language.trim() === "" ||
      typeof project.url !== "string"
    ) {
      throw new Error("Los repositorios destacados requieren datos completos.");
    }

    const repositoryUrl = new URL(project.url);
    const pathSegments = repositoryUrl.pathname.split("/").filter(Boolean);
    if (
      repositoryUrl.protocol !== "https:" ||
      repositoryUrl.hostname !== "github.com" ||
      repositoryUrl.username !== "" ||
      repositoryUrl.password !== "" ||
      repositoryUrl.search !== "" ||
      repositoryUrl.hash !== "" ||
      pathSegments.length !== 2 ||
      pathSegments[1].toLowerCase() !== project.name.toLowerCase()
    ) {
      throw new Error(`URL de repositorio no válida: ${project.name}.`);
    }
  }

  const document = container.ownerDocument;
  const fragment = document.createDocumentFragment();
  for (const project of projects) {
    const item = document.createElement("li");
    const card = document.createElement("article");
    card.className = "project-card";

    const heading = document.createElement("h3");
    const link = document.createElement("a");
    link.href = project.url;
    link.textContent = project.name;
    heading.append(link);

    const description = document.createElement("p");
    description.className = "project-description";
    description.textContent = project.description;

    const metadata = document.createElement("p");
    metadata.className = "project-language";
    const label = document.createElement("span");
    label.className = "visually-hidden";
    label.textContent = "Lenguaje principal: ";
    const badge = document.createElement("span");
    badge.className = "project-language-badge";
    badge.textContent = project.language;
    metadata.append(label, badge);

    card.append(heading, description, metadata);
    item.append(card);
    fragment.append(item);
  }

  container.replaceChildren(fragment);
  if (statusElement) {
    statusElement.textContent =
      `Se cargaron ${projects.length} repositorios destacados.`;
  }
  return projects.length;
}

/**
 * @returns {void}
 */
function initializeProjectsGrid() {
  const container = document.querySelector("[data-project-grid]");
  const statusElement = document.querySelector("[data-project-status]");
  if (!(container instanceof HTMLElement)) {
    return;
  }

  renderProjects(
    FEATURED_PROJECTS,
    container,
    statusElement instanceof HTMLElement ? statusElement : undefined,
  );
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeProjectsGrid, {
      once: true,
    });
  } else {
    initializeProjectsGrid();
  }
}
