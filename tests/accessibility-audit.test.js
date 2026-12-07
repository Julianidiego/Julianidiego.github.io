import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

import {
  FEATURED_PROJECTS,
  renderProjects,
} from "../js/projects-grid.js";
import { initializeEditorialInteractions } from "../js/editorial-interactions.js";
import {
  filterCredentialsByCategory,
  renderCredentialRecords,
} from "../js/credentials-page.js";
import { renderPosts } from "../js/content-engine.js";
import { filterProjectRecords } from "../js/portfolio-page.js";
import { filterPublicationRecords } from "../js/publication-pages.js";

const pageUrl = new URL("../index.html", import.meta.url);
const stylesheetUrl = new URL("../css/editorial.css", import.meta.url);
const postUrl = new URL(
  "../content/posts/2026-12-01-arquitectura-editorial.md",
  import.meta.url,
);

/**
 * @returns {Promise<{document: Document, dom: JSDOM}>}
 */
async function createPage() {
  const html = await readFile(pageUrl, "utf8");
  const dom = new JSDOM(html, { url: "https://example.test/" });
  const { document } = dom.window;
  const projectGrid = document.querySelector("[data-project-grid]");
  const projectStatus = document.querySelector("[data-project-status]");

  if (!(projectGrid instanceof dom.window.HTMLElement)) {
    throw new Error("No se encontró la lista de proyectos.");
  }
  if (!(projectStatus instanceof dom.window.HTMLElement)) {
    throw new Error("No se encontró el estado accesible de proyectos.");
  }

  renderProjects(FEATURED_PROJECTS, projectGrid, projectStatus);
  return { document, dom };
}

/**
 * @returns {Promise<void>}
 */
async function renderSamplePost(document) {
  const postSource = await readFile(postUrl, "utf8");
  const postList = document.querySelector(".essay-list");
  const statusElement = document.querySelector("[data-content-status]");

  if (
    !(postList instanceof document.defaultView.HTMLElement) ||
    !(statusElement instanceof document.defaultView.HTMLElement)
  ) {
    throw new Error("No se encontraron los elementos del feed de ensayos.");
  }

  await renderPosts(
    ["2026-12-01-arquitectura-editorial"],
    postList,
    statusElement,
    {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => postSource,
      }),
    },
  );
}

describe("auditoría DOM y accesibilidad", () => {
  it("mantiene los contrastes de texto en el umbral AAA", async () => {
    const stylesheet = await readFile(stylesheetUrl, "utf8");
    const variables = Object.fromEntries(
      [...stylesheet.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(
        ([, name, value]) => [name, value],
      ),
    );
    const ratio = (foreground, background) => {
      const luminance = (hex) => {
        const channels = hex.match(/[0-9a-f]{2}/gi).map((value) => parseInt(value, 16) / 255);
        const linear = channels.map((channel) =>
          channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
      };
      const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    };

    for (const foreground of [variables.ink, variables.muted, variables.accent]) {
      for (const background of [
        variables.paper,
        variables["paper-shade"],
        variables["paper-blue"],
        variables["paper-sand"],
        "#ffffff",
      ]) {
        expect(
          ratio(foreground, background),
          `${foreground} on ${background}`,
        ).toBeGreaterThanOrEqual(7);
      }
    }
    expect(ratio(variables.paper, variables.accent)).toBeGreaterThanOrEqual(7);
  });

  it("aplica filtros funcionales a proyectos y publicaciones", async () => {
    const projectData = JSON.parse(
      await readFile(new URL("../data/projects.json", import.meta.url), "utf8"),
    );
    const postData = JSON.parse(
      await readFile(new URL("../data/posts.json", import.meta.url), "utf8"),
    );

    expect(filterProjectRecords(projectData.projects, "QGIS")).toHaveLength(1);
    expect(filterProjectRecords(projectData.projects, "", "Análisis en desarrollo"))
      .toHaveLength(1);
    expect(filterPublicationRecords(postData.posts, "Álgebra lineal")).toHaveLength(1);
    expect(filterPublicationRecords(postData.posts, "", "von neumann")).toHaveLength(1);
    expect(filterPublicationRecords(postData.posts, "No existe")).toHaveLength(0);
  });

  it("muestra sólo credenciales Microsoft verificables y agrupa por categoría", async () => {
    const catalog = JSON.parse(
      await readFile(new URL("../data/credentials.json", import.meta.url), "utf8"),
    );
    const dom = new JSDOM("<ol></ol>");
    const list = dom.window.document.querySelector("ol");

    expect(catalog.credentials).toHaveLength(5);
    expect(
      catalog.credentials.every((credential) =>
        ["Microsoft", "Microsoft Azure Data Explorer"].includes(credential.issuer),
      ),
    ).toBe(true);
    expect(filterCredentialsByCategory(catalog.credentials, "Análisis de datos"))
      .toHaveLength(3);
    expect(filterCredentialsByCategory(catalog.credentials, "Premios Kusto"))
      .toHaveLength(1);
    expect(filterCredentialsByCategory(catalog.credentials, "Insignias Microsoft"))
      .toHaveLength(1);

    const injectedRecord = {
      ...catalog.credentials[0],
      summary: 'Texto <img src=x onerror="alert(1)">',
    };
    renderCredentialRecords([injectedRecord], list);

    expect(list.querySelectorAll(".credential-card")).toHaveLength(1);
    expect(list.querySelector("img, svg")).toBeNull();
    expect(list.textContent).toContain(injectedRecord.summary);
    expect(list.querySelector("a")?.getAttribute("href"))
      .toBe("https://www.credly.com/users/julianidiego");
    dom.window.close();
  });

  it("marca una sola sección activa y enlaza con la portada", async () => {
    const { document, dom } = await createPage();
    const activeTabs = document.querySelectorAll(
      '.site-tabs a[aria-current="page"]',
    );

    expect(activeTabs).toHaveLength(1);
    const activeTab = activeTabs[0];
    expect(activeTab.textContent.trim()).toBe("Inicio");
    expect(activeTab.getAttribute("href")).toBe("index.html");
    dom.window.close();
  });

  it("mantiene la jerarquía h1-h3 al renderizar ensayos y proyectos", async () => {
    const { document, dom } = await createPage();
    await renderSamplePost(document);

    const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")];
    const levels = headings.map((heading) => Number(heading.tagName.slice(1)));

    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(levels).toEqual(expect.arrayContaining([1, 2, 3]));
    for (let index = 1; index < levels.length; index += 1) {
      expect(levels[index]).toBeLessThanOrEqual(levels[index - 1] + 1);
    }
    dom.window.close();
  });

  it("copia una cita BibTeX o expone un campo seleccionable si falla el portapapeles", async () => {
    const source = `---
title: "Lógica & datos {computables}"
date: "2026-12-01"
category: "Computación & lógica"
summary: "Una nota técnica."
slug: "logica-datos"
---

Contenido del ensayo.
`;
    const renderCitation = async (clipboard) => {
      const dom = new JSDOM("<main><div id='posts'></div><p id='status'></p></main>", {
        url: "https://example.test/edicion/blog.html",
      });
      Object.defineProperty(dom.window.navigator, "clipboard", {
        configurable: true,
        value: clipboard,
      });
      const container = dom.window.document.querySelector("#posts");
      const status = dom.window.document.querySelector("#status");
      await renderPosts(["logica-datos"], container, status, {
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          text: async () => source,
        }),
      });
      return { dom, container, status };
    };

    const copied = [];
    const successful = await renderCitation({
      writeText: async (text) => copied.push(text),
    });
    const button = successful.container.querySelector(".citation-button");
    expect(button.textContent).toBe("Citar BibTeX");
    expect(button.children).toHaveLength(0);
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(copied).toHaveLength(1);
    expect(copied[0]).toContain("@misc{julianidiego-logica-datos-2026,");
    expect(copied[0]).toContain(
      "url = {https://example.test/edicion/blog.html?post=logica-datos}",
    );
    expect(successful.container.querySelector(".citation-status").textContent)
      .toBe("Cita BibTeX copiada al portapapeles.");
    successful.dom.window.close();

    const fallback = await renderCitation({
      writeText: async () => {
        throw new Error("clipboard permission denied");
      },
    });
    fallback.container.querySelector(".citation-button").click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fallback.container.querySelector(".citation-fallback").hidden).toBe(false);
    expect(fallback.container.querySelector("textarea").value)
      .toContain("title = {Lógica \\& datos \\{computables\\}}");
    expect(fallback.container.querySelector(".citation-status").textContent)
      .toContain("No se pudo copiar automáticamente.");
    fallback.dom.window.close();
  });

  it("da a cada elemento interactivo un selector focus-visible con outline", async () => {
    const { document, dom } = await createPage();
    await renderSamplePost(document);
    const stylesheet = await readFile(stylesheetUrl, "utf8");
    const focusSelectors = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(
        ([, selector, declarations]) =>
          selector.includes(":focus-visible") && /\boutline\s*:/.test(declarations),
      )
      .flatMap(([, selectors]) =>
        selectors
          .split(",")
          .map((selector) => selector.replaceAll(":focus-visible", "").trim()),
      );
    const interactiveElements = document.querySelectorAll(
      'a[href], area[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])',
    );

    expect(interactiveElements.length).toBeGreaterThan(0);
    for (const element of interactiveElements) {
      expect(
        focusSelectors.some((selector) => element.matches(selector)),
        `${element.tagName.toLowerCase()}${element.className ? `.${element.className}` : ""}`,
      ).toBe(true);
    }
    dom.window.close();
  });

  it("renderiza tarjetas enlazadas con descripciones y badges de texto", async () => {
    const { document, dom } = await createPage();
    const cards = document.querySelectorAll(".project-grid > li > article");

    expect(cards).toHaveLength(FEATURED_PROJECTS.length);
    for (const card of cards) {
      expect(card.querySelector("h3 a")?.textContent.trim()).not.toBe("");
      expect(card.querySelector("h3 a")?.getAttribute("href"))
        .toMatch(/^https:\/\/github\.com\/Julianidiego\/[^/]+$/);
      expect(card.querySelector(".project-description")?.textContent.trim())
        .not.toBe("");
      expect(card.querySelector(".project-language-badge")?.textContent.trim())
        .not.toBe("");
    }
    expect(document.querySelector("[data-project-status]").textContent)
      .toBe(`Se cargaron ${FEATURED_PROJECTS.length} repositorios destacados.`);
    dom.window.close();
  });

  it("rechaza datos inválidos antes de modificar la lista existente", async () => {
    const { document, dom } = await createPage();
    const projectGrid = document.querySelector("[data-project-grid]");
    const originalContent = projectGrid.textContent;

    expect(() =>
      renderProjects(
        [
          {
            ...FEATURED_PROJECTS[0],
            url: "javascript:alert(1)",
          },
        ],
        projectGrid,
      ),
    ).toThrow(/URL de repositorio no válida/);
    expect(projectGrid.textContent).toBe(originalContent);
    expect(() => renderProjects([], projectGrid)).toThrow(/al menos un repositorio/);
    dom.window.close();
  });

  it("muestra el progreso de lectura y resalta el índice activo", () => {
    const dom = new JSDOM(`
      <body>
        <nav class="page-index">
          <a href="#projects">Proyectos</a>
        </nav>
        <main>
          <section id="projects">Casos</section>
        </main>
      </body>
    `);
    const { document } = dom.window;
    const { window } = dom;
    const observers = [];

    class TestIntersectionObserver {
      constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        this.targets = [];
        observers.push(this);
      }

      observe(target) {
        this.targets.push(target);
      }

      disconnect() {}
    }

    Object.defineProperty(window, "IntersectionObserver", {
      configurable: true,
      value: TestIntersectionObserver,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: 100,
    });
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      writable: true,
      value: 0,
    });
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: 1100,
    });
    Object.defineProperty(window, "requestAnimationFrame", {
      configurable: true,
      value: (callback) => {
        callback();
        return 1;
      },
    });

    const dispose = initializeEditorialInteractions(document, window);
    const progress = document.querySelector(".reading-progress > span");
    const indexLink = document.querySelector('.page-index a[href="#projects"]');
    expect(progress.style.transform).toBe("scaleX(0)");

    window.scrollY = 500;
    window.dispatchEvent(new window.Event("scroll"));
    expect(progress.style.transform).toBe("scaleX(0.5)");

    observers[0].callback([
      {
        target: document.getElementById("projects"),
        isIntersecting: true,
        boundingClientRect: { top: 0 },
      },
    ]);
    expect(indexLink.getAttribute("aria-current")).toBe("location");

    dispose();
    expect(document.querySelector(".reading-progress")).toBeNull();
    dom.window.close();
  });
});
