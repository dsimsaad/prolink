"use client";

/**
 * Single shared IntersectionObserver for all below-the-fold reveal elements.
 * - threshold: 0.2, rootMargin: "0px 0px -10% 0px"
 * - Each element animates ONCE and is immediately unobserved.
 * - Elements already in the viewport at registration reveal immediately.
 * - 2.5s post-load safety timeout guarantees no element stays hidden.
 */

let sharedObserver: IntersectionObserver | null = null;
let safetyTimerId: number | null = null;
let reducedMotionMql: MediaQueryList | null = null;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  if (!reducedMotionMql) {
    reducedMotionMql = window.matchMedia("(prefers-reduced-motion: reduce)");
  }
  return reducedMotionMql.matches;
}

function shouldSkipReveal(): boolean {
  if (typeof window === "undefined") return true;
  const root = document.documentElement;
  if (root.dataset.reveal === "skip" || root.dataset.saveData === "1") {
    return true;
  }
  if (prefersReducedMotion()) {
    return true;
  }
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } })
    .connection;
  if (conn?.saveData === true) return true;
  return false;
}

function revealElement(el: Element) {
  (el as HTMLElement).dataset.revealState = "visible";
}

function scheduleSafetyReveal() {
  if (typeof window === "undefined") return;
  if (safetyTimerId !== null) {
    window.clearTimeout(safetyTimerId);
  }

  const arm = () => {
    safetyTimerId = window.setTimeout(() => {
      safetyTimerId = null;
      const hidden = document.querySelectorAll<HTMLElement>(
        '[data-reveal-trigger="view"]:not([data-reveal-state="visible"])'
      );
      hidden.forEach(revealElement);
    }, 2500);
  };

  if (document.readyState === "complete") {
    arm();
  } else {
    window.addEventListener("load", arm, { once: true });
  }
}

function getObserver(): IntersectionObserver | null {
  if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
    return null;
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            revealElement(entry.target);
            obs.unobserve(entry.target);
          }
        }
      },
      {
        threshold: 0.2,
        rootMargin: "0px 0px -10% 0px",
      }
    );
  }
  return sharedObserver;
}

export function observeRevealElement(el: HTMLElement): () => void {
  if (shouldSkipReveal()) {
    revealElement(el);
    return () => {};
  }

  scheduleSafetyReveal();

  const obs = getObserver();
  if (!obs) {
    revealElement(el);
    return () => {};
  }

  obs.observe(el);
  return () => {
    obs.unobserve(el);
  };
}
