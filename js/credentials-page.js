// @ts-check

const CREDENTIALS_URL = new URL("../data/credentials.json", import.meta.url);
const CREDLY_PROFILE_URL = "https://www.credly.com/users/julianidiego";
const CREDENTIAL_CATEGORIES = new Set([
  "Análisis de datos",
  "Premios Kusto",
  "Insignias Microsoft",
]);
const VERIFIED_ISSUERS = new Set([
  "Microsoft",
  "Microsoft Azure Data Explorer",
]);

/**
 * Loads the verified credential catalog for the home page and credentials page.
 *
 * @returns {Promise<void>}
 */
async function initializeCredentials() {
  const containers = [
    ...document.querySelectorAll(
      "[data-credential-showcase], [data-credential-category]",
    ),
  ];
  const status = document.querySelector("[data-credentials-status]");
  if (containers.length === 0) {
    return;
  }

  try {
    const response = await fetch(CREDENTIALS_URL);
    if (!response.ok) {
      throw new Error(`No se pudo cargar el catálogo de insignias (${response.status}).`);
    }
    const data = await response.json();
    validateCredentialCatalog(data);

    for (const container of containers) {
      if (container.hasAttribute("data-credential-showcase")) {
        const selectedIds = new Set(
          (container.getAttribute("data-credential-showcase") ?? "")
            .split(",")
            .map((id) => id.trim())
            .filter(Boolean),
        );
        const featured = [...selectedIds]
          .map((id) =>
            data.credentials.find((credential) => credential.id === id),
          )
          .filter((credential) => credential !== undefined);
        renderCredentialRecords(featured, container);
        continue;
      }

      const category = container.getAttribute("data-credential-category") ?? "";
      const matching = filterCredentialsByCategory(data.credentials, category);
      renderCredentialRecords(matching, container);
    }

    if (status instanceof HTMLElement) {
      const showcase = document.querySelector("[data-credential-showcase]");
      status.textContent = showcase
        ? `${showcase.children.length} insignias destacadas; ${data.credentials.length} en el catálogo público de Credly.`
        : `${data.credentials.length} insignias seleccionadas; verificación en el perfil público de Credly.`;
    }
  } catch (error) {
    if (status instanceof HTMLElement) {
      status.textContent = "No se pudieron cargar las insignias.";
    }
    console.error("Error al cargar las credenciales:", error);
  }
}

/**
 * Validates catalog metadata and prevents unverified issuers or links.
 *
 * @param {unknown} value
 * @returns {asserts value is CredentialCatalog}
 */
function validateCredentialCatalog(value) {
  if (
    !value ||
    typeof value !== "object" ||
    !("schemaVersion" in value) ||
    value.schemaVersion !== 1 ||
    !("credlyProfile" in value) ||
    value.credlyProfile !== CREDLY_PROFILE_URL ||
    !("credentials" in value) ||
    !Array.isArray(value.credentials) ||
    value.credentials.length === 0
  ) {
    throw new Error("El catálogo de credenciales no cumple el esquema esperado.");
  }

  const seen = new Set();
  for (const credential of value.credentials) {
    if (
      !credential ||
      typeof credential !== "object" ||
      !("id" in credential) ||
      typeof credential.id !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(credential.id) ||
      seen.has(credential.id) ||
      !("title" in credential) ||
      typeof credential.title !== "string" ||
      credential.title.trim() === "" ||
      !("issuer" in credential) ||
      typeof credential.issuer !== "string" ||
      !VERIFIED_ISSUERS.has(credential.issuer) ||
      !("category" in credential) ||
      typeof credential.category !== "string" ||
      !CREDENTIAL_CATEGORIES.has(credential.category) ||
      !("issuedAt" in credential) ||
      typeof credential.issuedAt !== "string" ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(credential.issuedAt) ||
      !("issuedLabel" in credential) ||
      typeof credential.issuedLabel !== "string" ||
      !("summary" in credential) ||
      typeof credential.summary !== "string" ||
      credential.summary.trim() === "" ||
      !("skills" in credential) ||
      !Array.isArray(credential.skills) ||
      !credential.skills.every(
        (skill) => typeof skill === "string" && skill.trim() !== "",
      )
    ) {
      throw new Error("Una insignia contiene metadatos incompletos o no verificados.");
    }
    seen.add(credential.id);
  }
}

/**
 * Filters credential metadata by its editorial category.
 *
 * @param {Credential[]} credentials
 * @param {string} category
 * @returns {Credential[]}
 */
export function filterCredentialsByCategory(credentials, category) {
  return credentials.filter((credential) => credential.category === category);
}

/**
 * Renders credential records using DOM nodes and text-only content.
 *
 * @param {Credential[]} credentials
 * @param {Element} container
 * @returns {number}
 */
export function renderCredentialRecords(credentials, container) {
  const fragment = container.ownerDocument.createDocumentFragment();
  for (const [index, credential] of credentials.entries()) {
    const item = container.ownerDocument.createElement("li");
    item.className = "credential-item";
    const article = container.ownerDocument.createElement("article");
    article.className = "credential-card";

    const number = container.ownerDocument.createElement("span");
    number.className = "credential-index";
    number.setAttribute("aria-hidden", "true");
    number.textContent = String(index + 1).padStart(2, "0");

    const content = container.ownerDocument.createElement("div");
    content.className = "credential-content";
    const issuer = container.ownerDocument.createElement("p");
    issuer.className = "credential-issuer";
    issuer.textContent = credential.issuer;

    const title = container.ownerDocument.createElement("h3");
    title.id = `${credential.id}-title`;
    title.textContent = credential.title;
    article.setAttribute("aria-labelledby", title.id);

    const metadata = container.ownerDocument.createElement("p");
    metadata.className = "credential-meta";
    const time = container.ownerDocument.createElement("time");
    time.dateTime = credential.issuedAt;
    time.textContent = credential.issuedLabel;
    metadata.append(time);

    const summary = container.ownerDocument.createElement("p");
    summary.className = "credential-summary";
    summary.textContent = credential.summary;

    const skills = container.ownerDocument.createElement("ul");
    skills.className = "credential-skills";
    skills.setAttribute("aria-label", `Competencias de ${credential.title}`);
    for (const skill of credential.skills) {
      const skillItem = container.ownerDocument.createElement("li");
      skillItem.textContent = skill;
      skills.append(skillItem);
    }

    const verification = container.ownerDocument.createElement("a");
    verification.href = CREDLY_PROFILE_URL;
    verification.rel = "noopener noreferrer";
    verification.textContent = "Ver perfil público en Credly";

    content.append(issuer, title, metadata, summary, skills, verification);
    article.append(number, content);
    item.append(article);
    fragment.append(item);
  }
  container.replaceChildren(fragment);
  return credentials.length;
}

/**
 * @typedef {object} Credential
 * @property {string} id
 * @property {string} title
 * @property {string} issuer
 * @property {string} category
 * @property {string} issuedAt
 * @property {string} issuedLabel
 * @property {string} summary
 * @property {string[]} skills
 */

/**
 * @typedef {object} CredentialCatalog
 * @property {1} schemaVersion
 * @property {string} credlyProfile
 * @property {Credential[]} credentials
 */

if (typeof document !== "undefined") {
  void initializeCredentials();
}
