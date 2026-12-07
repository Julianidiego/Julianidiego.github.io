// @ts-check

const PROJECTS_URL = new URL("../data/projects.json", import.meta.url);

/**
 * Loads project records and initializes the accessible portfolio filters.
 *
 * @returns {Promise<void>}
 */
async function initializePortfolio() {
  const container = document.querySelector("[data-project-records]");
  const form = document.querySelector("[data-project-filters]");
  const status = document.querySelector("[data-project-status]");
  if (
    !(container instanceof HTMLElement) ||
    !(form instanceof HTMLFormElement) ||
    !(status instanceof HTMLElement)
  ) {
    return;
  }

  try {
    const response = await fetch(PROJECTS_URL);
    if (!response.ok) {
      throw new Error(`No se pudo cargar el portfolio (${response.status}).`);
    }
    const data = await response.json();
    if (!Array.isArray(data.projects) || data.projects.length === 0) {
      throw new Error("El catálogo de proyectos está vacío o malformado.");
    }
    const projects = data.projects;
    for (const project of projects) {
      validateProject(project);
    }

    const technologySelect = form.querySelector("#technology-filter");
    const statusSelect = form.querySelector("#status-filter");
    if (
      !(technologySelect instanceof HTMLSelectElement) ||
      !(statusSelect instanceof HTMLSelectElement)
    ) {
      throw new Error("No se encontraron los filtros de proyectos.");
    }
    appendOptions(
      technologySelect,
      [...new Set(projects.flatMap((project) => project.technologies))].sort(),
    );
    appendOptions(statusSelect, [...new Set(projects.map((project) => project.status))].sort());

    const render = () => {
      const selectedTechnology = technologySelect.value;
      const selectedStatus = statusSelect.value;
      const filtered = filterProjectRecords(
        projects,
        selectedTechnology,
        selectedStatus,
      );
      const fragment = document.createDocumentFragment();
      for (const project of filtered) {
        fragment.append(renderProject(project));
      }
      container.replaceChildren(fragment);
      container.setAttribute("aria-busy", "false");
      status.textContent = `${filtered.length} de ${projects.length} proyectos.`;
    };

    form.addEventListener("change", render);
    render();
  } catch (error) {
    container.setAttribute("aria-busy", "false");
    status.textContent = "No se pudo cargar el portfolio.";
    console.error("Error al inicializar el portfolio:", error);
  }
}

/**
 * Filters portfolio records by exact technology and status values.
 *
 * @param {ProjectRecord[]} projects
 * @param {string} technology
 * @param {string} status
 * @returns {ProjectRecord[]}
 */
export function filterProjectRecords(projects, technology = "", status = "") {
  return projects.filter(
    (project) =>
      (!technology || project.technologies.includes(technology)) &&
      (!status || project.status === status),
  );
}

/**
 * Checks required data before rendering any project into the page.
 *
 * @param {Record<string, unknown>} project
 * @returns {asserts project is ProjectRecord}
 */
function validateProject(project) {
  if (
    typeof project.id !== "string" ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.id) ||
    typeof project.title !== "string" ||
    typeof project.summary !== "string" ||
    typeof project.problem !== "string" ||
    typeof project.architecture !== "string" ||
    typeof project.year !== "number" ||
    typeof project.status !== "string" ||
    typeof project.metrics !== "string" ||
    typeof project.evidence !== "string" ||
    !Array.isArray(project.technologies) ||
    !project.technologies.every((item) => typeof item === "string") ||
    !Array.isArray(project.decisions) ||
    !project.decisions.every((item) => typeof item === "string") ||
    !Array.isArray(project.links)
  ) {
    throw new Error("Un registro del portfolio no cumple el esquema esperado.");
  }
  for (const link of project.links) {
    if (
      !link ||
      typeof link.label !== "string" ||
      typeof link.url !== "string" ||
      !["repository", "source"].includes(String(link.kind))
    ) {
      throw new Error(`Enlace no válido en el proyecto ${project.id}.`);
    }
    const url = new URL(link.url);
    if (url.protocol !== "https:" || url.username || url.password) {
      throw new Error(`URL no segura en el proyecto ${project.id}.`);
    }
  }
}

/**
 * @typedef {object} ProjectRecord
 * @property {string} id
 * @property {string} title
 * @property {string} summary
 * @property {string} problem
 * @property {string} architecture
 * @property {string[]} decisions
 * @property {string[]} technologies
 * @property {number} year
 * @property {string} status
 * @property {string} metrics
 * @property {string} evidence
 * @property {{label: string, url: string, kind: string}[]} links
 */

/**
 * @param {HTMLSelectElement} select
 * @param {string[]} values
 * @returns {void}
 */
function appendOptions(select, values) {
  const fragment = document.createDocumentFragment();
  for (const value of values) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    fragment.append(option);
  }
  select.append(fragment);
}

/**
 * Builds one semantic case-study record without interpreting data as HTML.
 *
 * @param {ProjectRecord} project
 * @returns {HTMLElement}
 */
function renderProject(project) {
  const article = document.createElement("article");
  article.className = "project-record";
  article.id = project.id;
  const title = document.createElement("h3");
  title.className = "project-title";
  title.id = `${project.id}-title`;
  title.textContent = project.title;
  article.setAttribute("aria-labelledby", title.id);

  const summary = document.createElement("p");
  summary.className = "project-summary";
  summary.textContent = project.summary;
  article.append(title, summary);

  const facts = document.createElement("dl");
  appendFact(facts, "Año", String(project.year));
  appendFact(facts, "Estado", project.status, "project-status");
  appendFact(facts, "Evidencia", project.evidence);
  article.append(facts);

  appendSection(article, "Problema", project.problem);
  appendSection(article, "Arquitectura", project.architecture);
  appendListSection(article, "Decisiones técnicas", project.decisions);
  appendSection(article, "Impacto y métricas", project.metrics);

  const technologiesHeading = document.createElement("h4");
  technologiesHeading.textContent = "Tecnologías";
  const technologies = document.createElement("ul");
  technologies.className = "tech-list";
  technologies.setAttribute("aria-label", `Tecnologías de ${project.title}`);
  for (const technology of project.technologies) {
    const item = document.createElement("li");
    item.textContent = technology;
    technologies.append(item);
  }
  article.append(technologiesHeading, technologies);

  const linksHeading = document.createElement("h4");
  linksHeading.textContent = "Referencias y código";
  const links = document.createElement("ul");
  links.className = "link-list";
  for (const link of project.links) {
    const item = document.createElement("li");
    const anchor = document.createElement("a");
    anchor.href = link.url;
    anchor.textContent = link.label;
    anchor.rel = "noopener noreferrer";
    item.append(anchor);
    links.append(item);
  }
  article.append(linksHeading, links);
  return article;
}

/**
 * @param {HTMLElement} list
 * @param {string} label
 * @param {string} value
 * @param {string} [className]
 * @returns {void}
 */
function appendFact(list, label, value, className = "") {
  const wrapper = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  description.textContent = value;
  if (className) {
    description.className = className;
  }
  wrapper.append(term, description);
  list.append(wrapper);
}

/**
 * @param {HTMLElement} article
 * @param {string} titleText
 * @param {string} text
 * @returns {void}
 */
function appendSection(article, titleText, text) {
  const heading = document.createElement("h4");
  heading.textContent = titleText;
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  article.append(heading, paragraph);
}

/**
 * @param {HTMLElement} article
 * @param {string} titleText
 * @param {string[]} values
 * @returns {void}
 */
function appendListSection(article, titleText, values) {
  const heading = document.createElement("h4");
  heading.textContent = titleText;
  const list = document.createElement("ul");
  for (const value of values) {
    const item = document.createElement("li");
    item.textContent = value;
    list.append(item);
  }
  article.append(heading, list);
}

if (typeof document !== "undefined") {
  void initializePortfolio();
}
