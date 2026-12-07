// @ts-check

/**
 * Adds a reading-progress indicator and keeps the local page index in sync.
 *
 * @param {Document} documentRef
 * @param {Window & typeof globalThis} windowRef
 * @returns {() => void}
 */
export function initializeEditorialInteractions(documentRef, windowRef) {
  const progress = documentRef.createElement("div");
  progress.className = "reading-progress";
  progress.setAttribute("aria-hidden", "true");
  const progressFill = documentRef.createElement("span");
  progress.append(progressFill);
  documentRef.body.prepend(progress);

  const updateProgress = () => {
    const scrollableHeight =
      documentRef.documentElement.scrollHeight - windowRef.innerHeight;
    const percentage =
      scrollableHeight > 0
        ? Math.min(1, Math.max(0, windowRef.scrollY / scrollableHeight))
        : 0;
    progressFill.style.transform = `scaleX(${percentage})`;
  };

  let framePending = false;
  const scheduleProgressUpdate = () => {
    if (framePending) {
      return;
    }
    if (typeof windowRef.requestAnimationFrame !== "function") {
      updateProgress();
      return;
    }
    framePending = true;
    windowRef.requestAnimationFrame(() => {
      framePending = false;
      updateProgress();
    });
  };

  windowRef.addEventListener("scroll", scheduleProgressUpdate, {
    passive: true,
  });
  windowRef.addEventListener("resize", scheduleProgressUpdate);
  updateProgress();

  const indexLinks = [
    ...documentRef.querySelectorAll('.page-index a[href^="#"]'),
  ];
  const indexedSections = indexLinks.flatMap((link) => {
    const target = documentRef.getElementById(link.hash.slice(1));
    return target ? [{ link, target }] : [];
  });
  let observer;

  if (
    indexedSections.length > 0 &&
    typeof windowRef.IntersectionObserver === "function"
  ) {
    observer = new windowRef.IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (left, right) =>
              left.boundingClientRect.top - right.boundingClientRect.top,
          )[0];
        if (!visible) {
          return;
        }

        for (const link of indexLinks) {
          link.removeAttribute("aria-current");
        }
        indexedSections
          .find(({ target }) => target === visible.target)
          ?.link.setAttribute("aria-current", "location");
      },
      { rootMargin: "-18% 0px -68% 0px", threshold: 0 },
    );
    for (const { target } of indexedSections) {
      observer.observe(target);
    }
  }

  return () => {
    windowRef.removeEventListener("scroll", scheduleProgressUpdate);
    windowRef.removeEventListener("resize", scheduleProgressUpdate);
    observer?.disconnect();
    progress.remove();
  };
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  const initialize = () => initializeEditorialInteractions(document, window);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
}
